import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  inArray,
  like,
  max,
  type SQL,
} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  canonicalJson,
  characterCount,
  invariant,
  lf,
  newId,
  oneLine,
  sha256,
  withoutSecrets,
  type DecisionId,
} from '@lilcaddie/shared';

import {
  connections,
  filesOf,
  packageOf,
  partWith,
  type FeatureFiles,
  type Graph,
} from '../architecture/graph.js';
import {formatPart, parsePart, type PartRef} from '../architecture/parts.js';
import type {PackRule} from '../architecture/rules.js';
import {
  READING_VERDICTS,
  closestTo,
  type ApprovedNote,
  type ApprovedNotes,
  type ApprovedReading,
  type ProjectRules,
} from '../architecture/view.js';
import {mapPath} from '../codemap/codemap.js';
import {compareText} from '../profile/profile.js';
import {intactEvent} from '../store/ledger.js';
import {decisions, events, type DecisionRow} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {emit, parseInput, type EngineContext} from './context.js';
import {
  fingerprintOf,
  lengthsOf,
  projectRules,
  requireSource,
} from './rule_check.js';
import {INDEX_COMMAND} from './wording.js';

/** The most characters in all the text of one proposal. */
export const MAX_PROPOSAL_CHARS = 2_000;
const MAX_FEATURE_NAME_CHARS = 100;
const MAX_FEATURE_FILES = 200;
const MAX_STEPS = 20;
const MAX_RULE_ID_CHARS = 300;
/** The most proposals listed, and the most subjects whose approved text is read. */
const MAX_SUBJECTS = 500;

const SOURCE = 'map' satisfies DecisionRow['source'];
const RULE_PREFIX = 'map:';
const FEATURE_SUBJECT = 'feature ';

const written = z.string().trim().min(1);

export const mapDraftSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('explanation'), part: z.string(), text: written}),
  z.object({
    kind: z.literal('feature'),
    name: written,
    text: written,
    files: z.array(z.string()).min(1).readonly(),
  }),
  z.object({
    kind: z.literal('walkthrough'),
    steps: z
      .array(z.object({part: z.string(), text: written}))
      .min(1)
      .readonly(),
  }),
  z.object({
    kind: z.literal('reading'),
    rule: z.string(),
    verdict: z.enum(READING_VERDICTS),
    text: written,
    file: z.string().optional(),
    line: z.int().positive().optional(),
  }),
]);
/** What an agent proposes to show on the map. */
export type MapDraft = Readonly<z.infer<typeof mapDraftSchema>>;

export const MAP_DRAFT_KINDS = [
  'explanation',
  'feature',
  'walkthrough',
  'reading',
] as const satisfies ReadonlyArray<MapDraft['kind']>;

/** What the event of a proposal holds beside its decision. */
const keptSchema = z.object({
  id: z.string(),
  draft: mapDraftSchema,
  /** The fingerprint of what the text describes: its files and, for a reading, the text of its rule; for the application, its packages. */
  describes: z.string(),
});

export interface MapProposal {
  readonly id: DecisionId;
  readonly subject: string;
  readonly text: string;
  readonly createdAt: string;
}

const formatted = (count: number): string => count.toLocaleString('en-US');

function assertAtMost(
  count: number,
  limit: number,
  what: string,
  unit: string
): void {
  if (count <= limit) return;
  throw new LilCaddieError(
    `${what} has at most ${formatted(limit)} ${unit}, and this one has ${formatted(count)}. Nothing was kept.`,
    {code: 'E_INVALID_INPUT', hint: 'Shorten it, and propose it again.'}
  );
}

/** The texts of a draft that a person reads as prose. */
function textsOf(draft: MapDraft): readonly string[] {
  switch (draft.kind) {
    case 'feature':
      return [draft.name, draft.text];
    case 'walkthrough':
      return draft.steps.map(step => step.text);
    case 'explanation':
    case 'reading':
      return [draft.text];
  }
}

function assertWithinLimits(draft: MapDraft): void {
  assertAtMost(
    textsOf(draft).reduce((total, text) => total + characterCount(text), 0),
    MAX_PROPOSAL_CHARS,
    'A proposal',
    'characters in all its text'
  );
  if (draft.kind === 'feature') {
    assertAtMost(
      characterCount(draft.name),
      MAX_FEATURE_NAME_CHARS,
      'The name of a feature',
      'characters'
    );
    assertAtMost(draft.files.length, MAX_FEATURE_FILES, 'A feature', 'files');
  }
  if (draft.kind === 'walkthrough') {
    assertAtMost(draft.steps.length, MAX_STEPS, 'A walkthrough', 'steps');
  }
  if (draft.kind === 'reading') {
    assertAtMost(
      characterCount(draft.rule),
      MAX_RULE_ID_CHARS,
      'The id of a rule',
      'characters'
    );
  }
}

/** The name of a feature as its address has it. */
function slugOf(name: string): string {
  const words = name
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu);
  return (words ?? []).join('-');
}

interface Known {
  readonly graph: Graph;
  readonly features: readonly FeatureFiles[];
}

/** The id of a part, as the map writes it, once it is known to exist. */
function knownPart(asked: string, {graph, features}: Known): string {
  const part = parsePart(asked);
  if (part !== null && filesOf(graph, part, features) !== null) {
    return formatPart(part);
  }
  const closest = closestTo(asked, graph, features);
  throw new LilCaddieError(`There is no part "${asked}". Nothing was kept.`, {
    code: 'E_NOT_FOUND',
    hint: `Name a part of the map: "app" for the application${closest.length === 0 ? '' : `, or one of the closest: ${closest.join(', ')}`}.`,
  });
}

function knownFile(ctx: EngineContext, graph: Graph, asked: string): string {
  const file = mapPath(ctx.root, asked);
  if (graph.files.has(file)) return file;
  throw new LilCaddieError(
    `There is no source file "${asked}" on the map. Nothing was kept.`,
    {
      code: 'E_NOT_FOUND',
      hint: `Name a source file by its path from the repository root. If it is new, run \`${INDEX_COMMAND}\` first.`,
    }
  );
}

/** The place a reading names, once its file is known to be on the map and its line to be in that file. */
function knownPlace(
  ctx: EngineContext,
  graph: Graph,
  asked: string,
  line: number | undefined
): {file: string; line?: number} {
  const file = knownFile(ctx, graph, asked);
  if (line === undefined) return {file};
  const source = graph.files.get(file);
  const lines =
    source === undefined ? undefined : lengthsOf(ctx.root, [source]).get(file);
  if (lines !== undefined && line <= lines) return {file, line};
  throw new LilCaddieError(
    lines === undefined
      ? `The lines of "${file}" could not be counted, so line ${line} cannot be checked. Nothing was kept.`
      : `"${file}" has ${formatted(lines)} line(s), so it has no line ${line}. Nothing was kept.`,
    {
      code: 'E_INVALID_INPUT',
      hint: 'Name a line that is in the file, or the file alone.',
    }
  );
}

/** The draft as it is kept: free of secrets, naming only parts, files and rules that exist. */
function checkedDraft(
  ctx: EngineContext,
  draft: MapDraft,
  known: Known,
  textsOfRule: RuleTexts
): MapDraft {
  switch (draft.kind) {
    case 'explanation':
      return {
        ...draft,
        part: knownPart(draft.part, known),
        text: withoutSecrets(draft.text),
      };
    case 'feature': {
      const name = oneLine(withoutSecrets(draft.name));
      if (slugOf(name) === '') {
        throw new LilCaddieError(
          `"${name}" cannot name a feature: it holds no letter or digit. Nothing was kept.`,
          {
            code: 'E_INVALID_INPUT',
            hint: 'Name the feature by what it does, such as "Take orders".',
          }
        );
      }
      const files = draft.files.map(file => knownFile(ctx, known.graph, file));
      return {
        ...draft,
        name,
        text: withoutSecrets(draft.text),
        files: [...new Set(files)],
      };
    }
    case 'walkthrough':
      return {
        ...draft,
        steps: draft.steps.map(({part, text}) => ({
          part: knownPart(part, known),
          text: withoutSecrets(text),
        })),
      };
    case 'reading': {
      if (draft.line !== undefined && draft.file === undefined) {
        throw new LilCaddieError(
          'A line was given with no file. Nothing was kept.',
          {
            code: 'E_INVALID_INPUT',
            hint: 'Name the file the line is in, or give neither.',
          }
        );
      }
      if (textsOfRule(draft.rule).length === 0) {
        throw new LilCaddieError(
          `The project has no rule "${draft.rule}". Nothing was kept.`,
          {
            code: 'E_NOT_FOUND',
            hint: 'Name a rule by its id, as the architecture of the application lists it.',
          }
        );
      }
      return {
        ...draft,
        text: withoutSecrets(draft.text),
        ...(draft.file === undefined
          ? {}
          : knownPlace(ctx, known.graph, draft.file, draft.line)),
      };
    }
  }
}

function subjectOf(draft: MapDraft): string {
  switch (draft.kind) {
    case 'explanation':
      return `explanation of ${draft.part}`;
    case 'feature':
      return `${FEATURE_SUBJECT}${slugOf(draft.name)}`;
    case 'walkthrough':
      return 'walkthrough of the application';
    case 'reading':
      return `reading of ${draft.rule}`;
  }
}

/** All of a draft that a person decides on. */
function shownText(draft: MapDraft): string {
  switch (draft.kind) {
    case 'explanation':
      return draft.text;
    case 'feature':
      return `${draft.name}: ${draft.text}\nFiles:\n${draft.files.map(file => `- ${file}`).join('\n')}`;
    case 'walkthrough':
      return draft.steps
        .map(({part, text}, at) => `${at + 1}. ${part}: ${text}`)
        .join('\n');
    case 'reading': {
      const line = draft.line === undefined ? '' : `:${draft.line}`;
      const place = draft.file === undefined ? '' : ` at ${draft.file}${line}`;
      return `${draft.verdict}${place}: ${draft.text}`;
    }
  }
}

/** The files a draft describes: every file, for a rule read without naming one. */
function filesDescribed(
  draft: MapDraft,
  {graph, features}: Known
): readonly string[] {
  const held = (id: string): readonly string[] =>
    filesOf(graph, partWith(id), features) ?? [];
  switch (draft.kind) {
    case 'explanation':
      return held(draft.part);
    case 'feature':
      return draft.files;
    case 'walkthrough':
      return draft.steps.flatMap(step => held(step.part));
    case 'reading':
      return draft.file === undefined ? [...graph.files.keys()] : [draft.file];
  }
}

/** The texts of the rules with an id: none where the project has no such rule. */
type RuleTexts = (id: string) => readonly string[];

/** Reads the text of a rule from where it stands: from its line to the next rule of its file. */
export function ruleTexts(
  root: string,
  {rules, packRules}: ProjectRules
): RuleTexts {
  const byId = new Map<string, PackRule[]>();
  const startsIn = new Map<string, Set<number>>();
  for (const rule of [...rules, ...packRules]) {
    const {id, file, line} = rule;
    const known = byId.get(id);
    if (known === undefined) byId.set(id, [rule]);
    else known.push(rule);
    if (line === null) continue;
    const starts = startsIn.get(file);
    if (starts === undefined) startsIn.set(file, new Set([line]));
    else starts.add(line);
  }
  /** For each file, the line on which the rule after the one on a line begins. */
  const nextLines = new Map<string, ReadonlyMap<number, number>>();
  const nextLineIn = (file: string, line: number): number | undefined => {
    let next = nextLines.get(file);
    if (next === undefined) {
      const starts = [...(startsIn.get(file) ?? [])].sort((a, b) => a - b);
      next = new Map(
        starts.flatMap((at, index) => {
          const after = starts[index + 1];
          return after === undefined ? [] : [[at, after] as const];
        })
      );
      nextLines.set(file, next);
    }
    return next.get(line);
  };
  const linesOf = new Map<string, readonly string[] | null>();
  const linesIn = (file: string): readonly string[] | null => {
    const known = linesOf.get(file);
    if (known !== undefined) return known;
    let lines: readonly string[] | null;
    try {
      lines = lf(fs.readFileSync(path.join(root, file), 'utf8')).split('\n');
    } catch {
      // Gone since its rules were read: the title is all that is left to compare.
      lines = null;
    }
    linesOf.set(file, lines);
    return lines;
  };
  const textOf = ({title, file, line}: PackRule): string => {
    // A control of the bundled library stands in no file of the project.
    const lines = line === null ? null : linesIn(file);
    if (line === null || lines === null) return title;
    const next = nextLineIn(file, line);
    return lines
      .slice(line - 1, next === undefined ? undefined : next - 1)
      .join('\n')
      .trim();
  };
  return id => (byId.get(id) ?? []).map(textOf);
}

function isOfApplication(draft: MapDraft): boolean {
  return draft.kind === 'explanation' && partWith(draft.part).kind === 'app';
}

/** Changes when a package comes, goes or is renamed, or when one starts or stops importing from another. */
function packagesFingerprint(graph: Graph): string {
  return sha256(
    canonicalJson({
      packages: [...graph.packages].sort(([a], [b]) => compareText(a, b)),
      connections: connections(graph, graph.files.keys(), file =>
        packageOf(graph, file)
      )
        .map(({from, to}) => [from, to] as const)
        .sort((a, b) => compareText(canonicalJson(a), canonicalJson(b))),
    })
  );
}

/**
 * What is kept with a draft, so that a change in what it describes is seen
 * later. An explanation of the whole application describes its packages: held
 * to every file, it would be marked after nearly every commit.
 */
function describedBy(
  draft: MapDraft,
  graph: Graph,
  files: () => string,
  textsOfRule: RuleTexts
): string {
  if (isOfApplication(draft)) return packagesFingerprint(graph);
  return draft.kind === 'reading'
    ? sha256(canonicalJson({files: files(), rule: textsOfRule(draft.rule)}))
    : files();
}

const waitingForMap = and(
  eq(decisions.source, SOURCE),
  eq(decisions.status, 'pending-approval')
);

/** Keeps text for the map until a person approves or rejects it. One proposal at a time waits on a subject. */
export function proposeForMap(
  ctx: EngineContext,
  input: MapDraft
): {id: DecisionId} {
  const given = parseInput(mapDraftSchema, input, 'proposal');
  assertWithinLimits(given);
  const {graph} = requireSource(ctx.store.db);
  const features = readableFeatures(ctx.store.db);
  const known = {graph, features};
  let texts: RuleTexts | undefined;
  // Only a reading asks for them: reading the rules can start git.
  const textsOfRule: RuleTexts = id => {
    texts ??= ruleTexts(ctx.root, projectRules(ctx));
    return texts(id);
  };
  const draft = checkedDraft(ctx, given, known, textsOfRule);
  const describes = describedBy(
    draft,
    graph,
    () => fingerprintOf(graph, filesDescribed(draft, known)),
    textsOfRule
  );
  const subject = subjectOf(draft);
  const rule = `${RULE_PREFIX}${subject}`;
  const text = shownText(draft);
  return ctx.store.write(tx => {
    const waiting = tx
      .select({id: decisions.id})
      .from(decisions)
      .where(and(waitingForMap, eq(decisions.rule, rule)))
      .get();
    if (waiting !== undefined) {
      throw new LilCaddieError(
        `A proposal for the ${subject} already waits for a person (${waiting.id}). Nothing was kept.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Tell the user it is waiting. Only they can approve or reject it.',
        }
      );
    }
    const id = newId('decision');
    const question = `Show this on the architecture map as the ${subject}?`;
    const rationale = `Written by ${ctx.actor}, and checked by nobody yet. Approved, it is shown to people and agents, labelled as written.`;
    const event = emit(ctx, tx, 'decision.recorded', {
      id,
      source: SOURCE,
      question,
      chosen: text,
      rationale,
      status: 'pending-approval',
      rule,
      draft,
      describes,
    });
    tx.insert(decisions)
      .values({
        id,
        runId: null,
        phase: null,
        source: SOURCE,
        question,
        chosen: text,
        options: canonicalJson(['approve', 'reject']),
        rationale,
        reversibility: 'two-way',
        confidence: 0,
        status: 'pending-approval',
        rule,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
    return {id};
  });
}

/** The proposals that wait for a person, oldest first. */
export function mapProposals(conn: Conn): MapProposal[] {
  return conn
    .select({
      id: decisions.id,
      rule: decisions.rule,
      text: decisions.chosen,
      createdAt: decisions.createdAt,
    })
    .from(decisions)
    .where(waitingForMap)
    .orderBy(asc(decisions.eventSeq))
    .limit(MAX_SUBJECTS)
    .all()
    .map(({rule, ...proposal}) => ({
      ...proposal,
      subject: rule.slice(RULE_PREFIX.length),
    }));
}

/** How many proposals wait for a person, those past the limit of the list included. */
export function countMapProposals(conn: Conn): number {
  return (
    conn.select({n: count()}).from(decisions).where(waitingForMap).get()?.n ?? 0
  );
}

interface ApprovedRecord {
  readonly decision: DecisionRow;
  /** What was approved, or null where the ledger does not hold it as it was written. */
  readonly kept: z.infer<typeof keptSchema> | null;
}

const approvedForMap = and(
  eq(decisions.source, SOURCE),
  eq(decisions.status, 'approved')
);

/** The newest approved record of each subject, newest first. Those they replace are not read. */
function approvedRecords(
  conn: Conn,
  subjects?: SQL
): readonly ApprovedRecord[] {
  const approved = and(approvedForMap, subjects);
  const newest = conn
    .select({seq: max(decisions.eventSeq)})
    .from(decisions)
    .where(approved)
    .groupBy(decisions.rule);
  return conn
    .select({decision: decisions, event: events})
    .from(decisions)
    .innerJoin(events, eq(events.seq, decisions.eventSeq))
    .where(and(approved, inArray(decisions.eventSeq, newest)))
    .orderBy(desc(decisions.eventSeq))
    .limit(MAX_SUBJECTS)
    .all()
    .map(({decision, event}) => {
      const kept = keptSchema.safeParse(intactEvent(event)?.payload);
      return {
        decision,
        kept: kept.success && kept.data.id === decision.id ? kept.data : null,
      };
    });
}

function featuresIn(
  drafts: ReadonlyArray<MapDraft | undefined>
): readonly FeatureFiles[] {
  return drafts
    .flatMap(draft =>
      draft?.kind === 'feature'
        ? [{slug: slugOf(draft.name), name: draft.name, files: draft.files}]
        : []
    )
    .sort((a, b) => compareText(a.name, b.name));
}

/** The approved features a proposal can name. One whose record is damaged is no part to name, and stops no other proposal. */
function readableFeatures(conn: Conn): readonly FeatureFiles[] {
  const records = approvedRecords(
    conn,
    like(decisions.rule, `${RULE_PREFIX}${FEATURE_SUBJECT}%`)
  );
  return featuresIn(records.map(({kept}) => kept?.draft));
}

interface ApprovedDraft {
  readonly draft: MapDraft;
  readonly describes: string;
  readonly note: Omit<ApprovedNote, 'text' | 'outdated'>;
}

/** What each record holds; a damaged one is refused, never left out. */
function approvedDrafts(conn: Conn): readonly ApprovedDraft[] {
  return approvedRecords(conn).map(({decision, kept}) => {
    if (kept === null) {
      const subject = decision.rule.slice(RULE_PREFIX.length);
      throw new LilCaddieError(
        `The text a person approved in ${decision.id} is not in the ledger as it is in the store.`,
        {
          code: 'E_INVARIANT',
          hint: `Check the record with \`lilcaddie ledger verify\`. To replace the text, propose the ${subject} again with \`lilcaddie map propose\`: once a person approves it, the damaged record is not read.`,
        }
      );
    }
    invariant(
      decision.resolvedAt !== null,
      `${decision.id} was approved at some time`
    );
    return {
      draft: kept.draft,
      describes: kept.describes,
      note: {by: decision.resolvedBy, approvedAt: decision.resolvedAt},
    };
  });
}

function countApprovedSubjects(conn: Conn): number {
  return (
    conn
      .select({n: countDistinct(decisions.rule)})
      .from(decisions)
      .where(approvedForMap)
      .get()?.n ?? 0
  );
}

/**
 * The newest approved text on each subject, each marked where a file it describes, or the rule it is a reading of, has
 * changed since. Without `textsOfRule` every reading is marked.
 */
export function approvedNotes(
  conn: Conn,
  graph: Graph,
  textsOfRule: RuleTexts = () => []
): ApprovedNotes {
  const approved = approvedDrafts(conn);
  const features = featuresIn(approved.map(({draft}) => draft));
  let whole: string | null = null;
  const fingerprintOfFiles = (draft: MapDraft): string => {
    const files = new Set(filesDescribed(draft, {graph, features}));
    if (files.size < graph.files.size) return fingerprintOf(graph, files);
    // Many notes may describe the whole source, which takes the longest to hash.
    whole ??= fingerprintOf(graph, files);
    return whole;
  };
  const isOutdated = ({draft, describes}: ApprovedDraft): boolean => {
    const files = (): string => fingerprintOfFiles(draft);
    if (describedBy(draft, graph, files, textsOfRule) === describes) {
      return false;
    }
    // Until 0.1.12 the explanation of the application was kept with the hash of every file.
    return !isOfApplication(draft) || files() !== describes;
  };

  const explanations = new Map<string, ApprovedNote>();
  const readings = new Map<string, ApprovedReading>();
  let walkthrough: ApprovedNotes['walkthrough'] = null;
  const explain = (part: PartRef, note: ApprovedNote): void => {
    const id = formatPart(part);
    // The newest comes first, and a feature's own text also explains it.
    if (!explanations.has(id)) explanations.set(id, note);
  };
  for (const one of approved) {
    const {draft} = one;
    const outdated = isOutdated(one);
    switch (draft.kind) {
      case 'explanation':
        explain(partWith(draft.part), {
          ...one.note,
          text: draft.text,
          outdated,
        });
        break;
      case 'feature':
        explain(
          {kind: 'feature', name: slugOf(draft.name)},
          {...one.note, text: draft.text, outdated}
        );
        break;
      case 'walkthrough':
        walkthrough = {steps: draft.steps, outdated};
        break;
      case 'reading':
        readings.set(draft.rule, {
          ...one.note,
          text: draft.text,
          outdated,
          verdict: draft.verdict,
          file: draft.file ?? null,
          line: draft.line ?? null,
        });
        break;
    }
  }
  return {
    explanations,
    features,
    walkthrough,
    readings,
    leftOut: countApprovedSubjects(conn) - approved.length,
  };
}
