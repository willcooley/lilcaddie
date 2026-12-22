import {z} from 'zod';

import type {AppProfile} from '../profile/profile.js';
import type {ControlStatus} from '../standards/record.js';
import {adviceFor, type Advice, type AdviceCheck} from './advice.js';
import {
  filesOf,
  levelOf,
  partWith,
  type Connection,
  type FeatureFiles,
  type Graph,
  type Level,
  type PartSummary,
} from './graph.js';
import {
  closestParts,
  formatPart,
  type PartKind,
  type PartRef,
} from './parts.js';
import type {BrokenRule} from './rule_output.js';
import {
  RULE_COMMANDS,
  type PackRule,
  type RuleCommand,
  type RulesFiles,
} from './rules.js';
import {topicsOf, type TopicName} from './topics.js';

export const STATEMENT_BASES = ['measured', 'written'] as const;

export interface Statement {
  readonly basis: (typeof STATEMENT_BASES)[number];
  readonly text: string;
}

/** Text a person approved. */
export interface ApprovedNote {
  readonly text: string;
  readonly by: string | null;
  readonly approvedAt: string;
  /** Whether a file it describes has changed since it was written. */
  readonly outdated: boolean;
}

export interface WrittenNote extends ApprovedNote {
  readonly basis: 'written';
}

export const RULE_STATES = ['broken', 'met', 'not-checked'] as const;
export type RuleState = (typeof RULE_STATES)[number];

export const RULE_JUDGES = [...RULE_COMMANDS, 'rule-pack', 'agent'] as const;

export interface RulePlace {
  readonly file: string | null;
  readonly line: number | null;
}

export interface RuleView {
  readonly id: string;
  readonly title: string;
  readonly file: string;
  readonly line: number | null;
  readonly state: RuleState;
  readonly judgedBy: (typeof RULE_JUDGES)[number] | null;
  readonly outdated: boolean;
  readonly places: readonly RulePlace[];
  readonly restates: readonly string[];
  /** What an agent wrote about the rule, where its reading is what is shown. */
  readonly reading: string | null;
}

export interface MarkedPart extends PartSummary {
  /** How many rules are broken in the files it holds. */
  readonly broken: number;
}

export interface Walkthrough {
  readonly steps: ReadonlyArray<{readonly part: string; readonly text: string}>;
  readonly outdated: boolean;
}

export interface ArchitectureView {
  readonly state: 'part';
  readonly application: string;
  readonly indexedAt: string | null;
  readonly part: MarkedPart;
  readonly path: Level['path'];
  readonly parts: readonly MarkedPart[];
  readonly outside: readonly MarkedPart[];
  readonly connections: readonly Connection[];
  readonly leftOut: number;
  /** The relative imports of the part's files that lead to no indexed file. */
  readonly unresolved: number;
  readonly facts: readonly Statement[];
  readonly explanation: WrittenNote | null;
  readonly writeWith: string;
  readonly features: readonly MarkedPart[];
  readonly topics: ReadonlyArray<{
    readonly topic: TopicName;
    readonly statements: readonly Statement[];
  }>;
  readonly walkthrough: Walkthrough | null;
  readonly advice: readonly Advice[];
  readonly clear: readonly AdviceCheck[];
  readonly rules: readonly RuleView[];
  readonly rulesFiles: RulesFiles;
  readonly checkedAt: string | null;
  readonly waiting: number;
}

export type ArchitectureAnswer =
  | ArchitectureView
  | {readonly state: 'unindexed'; readonly command: string}
  | {
      readonly state: 'missing';
      readonly asked: string;
      readonly closest: readonly string[];
    };

/** What a rule check found. */
export interface RuleCheck {
  readonly at: string;
  readonly commands: ReadonlyArray<{
    readonly kind: RuleCommand;
    readonly run: string;
    readonly code: number;
  }>;
  readonly broken: readonly BrokenRule[];
  /** The ids of the rules whose every command ended without an error. */
  readonly met: readonly string[];
}

/** What a `rules.checked` event says, beside its time. */
export const checkedRulesSchema = z.object({
  commands: z.array(
    z.object({kind: z.enum(RULE_COMMANDS), run: z.string(), code: z.int()})
  ),
  broken: z.array(
    z.object({
      rule: z.string(),
      file: z.string().nullable(),
      line: z.int().nullable(),
      by: z.enum(RULE_COMMANDS),
    })
  ),
  met: z.array(z.string()),
  /** The fingerprint of the indexed source that was checked. */
  source: z.string(),
});
export type CheckedRules = Readonly<z.infer<typeof checkedRulesSchema>>;

export const READING_VERDICTS = ['broken', 'met'] as const;

export interface ApprovedReading extends ApprovedNote {
  readonly verdict: (typeof READING_VERDICTS)[number];
  readonly file: string | null;
  readonly line: number | null;
}

/** The newest approved text on each subject. */
export interface ApprovedNotes {
  /** By the id of the part. */
  readonly explanations: ReadonlyMap<string, ApprovedNote>;
  readonly features: readonly FeatureFiles[];
  readonly walkthrough: Walkthrough | null;
  /** By the id of the rule. */
  readonly readings: ReadonlyMap<string, ApprovedReading>;
}

/** The rules of a project with those of its rule packs. */
export interface ProjectRules extends RulesFiles {
  readonly rules: readonly PackRule[];
  readonly packRules: readonly PackRule[];
}

export interface ViewInput {
  readonly graph: Graph;
  readonly part: PartRef;
  readonly application: string;
  readonly profile: AppProfile | null;
  readonly indexedAt: string | null;
  readonly notes: ApprovedNotes;
  readonly waiting: number;
  readonly rules: ProjectRules;
  readonly check:
    (CheckedRules & {readonly at: string; readonly outdated: boolean}) | null;
  /** What the last standards gate found for each control, by its id. */
  readonly judging: {
    readonly results: ReadonlyMap<string, ControlStatus>;
    readonly outdated: boolean;
  } | null;
  /** The length of each file that could be too long; `complete` is false where one could not be measured. */
  readonly lengths: {
    readonly lines: ReadonlyMap<string, number>;
    readonly complete: boolean;
  };
}

const PROPOSE_EXPLANATION = 'lilcaddie map propose explanation';
const PLAIN_WORD = /^[\w@+=:./-]+$/;
const EXPANDS_IN_DOUBLE_QUOTES = /["$`\\!%]/;
/** Ends the quotes, writes a quote and opens them again; PowerShell writes it as two. */
const QUOTE_IN_SINGLE_QUOTES = process.platform === 'win32' ? "''" : "'\\''";

/** An id as one word of a command, which a shell hands over as it is and never runs. */
function shellWord(text: string): string {
  if (PLAIN_WORD.test(text)) return text;
  return EXPANDS_IN_DOUBLE_QUOTES.test(text)
    ? `'${text.replaceAll("'", QUOTE_IN_SINGLE_QUOTES)}'`
    : `"${text}"`;
}

/** The parts of an application whose names are closest to the one asked for. */
export function closestTo(
  asked: string,
  graph: Graph,
  features: readonly FeatureFiles[]
): readonly string[] {
  return closestParts(asked, [
    ...graph.held.keys(),
    ...[...graph.files.keys()].map(name => formatPart({kind: 'file', name})),
    ...features.map(({slug}) => formatPart({kind: 'feature', name: slug})),
  ]);
}

const UNJUDGED = {
  state: 'not-checked',
  judgedBy: null,
  outdated: false,
  places: [],
  reading: null,
} as const satisfies Partial<RuleView>;

type Judged = Pick<
  RuleView,
  'state' | 'judgedBy' | 'outdated' | 'places' | 'reading'
>;

const CONTROL_STATES: Readonly<Record<ControlStatus, RuleState>> = {
  pass: 'met',
  fail: 'broken',
  unjudged: 'not-checked',
  'not-applicable': 'not-checked',
};

/** What the commands of the last rule check say about a rule, or null where they say nothing. */
function judgedByCommand(
  rule: PackRule,
  check: ViewInput['check']
): Judged | null {
  if (check === null) return null;
  const {outdated} = check;
  const broken = check.broken.filter(one => one.rule === rule.id);
  const [first] = broken;
  if (first !== undefined) {
    return {
      ...UNJUDGED,
      state: 'broken',
      judgedBy: first.by,
      outdated,
      places: broken.map(({file, line}) => ({file, line})),
    };
  }
  // An id can stand in two files, and only one of the two rules may name a command.
  const [command] = rule.enforcedBy;
  const passed = rule.enforcedBy.every(kind =>
    check.commands.some(one => one.kind === kind && one.code === 0)
  );
  return command !== undefined && passed && check.met.includes(rule.id)
    ? {...UNJUDGED, state: 'met', judgedBy: command, outdated}
    : null;
}

function judgedByPack(
  rule: PackRule,
  judging: ViewInput['judging']
): Judged | null {
  const status = judging?.results.get(rule.id);
  if (judging === null || status === undefined) return null;
  return {
    ...UNJUDGED,
    state: CONTROL_STATES[status],
    judgedBy: 'rule-pack',
    outdated: judging.outdated,
  };
}

function judgedByAgent(reading: ApprovedReading | undefined): Judged | null {
  if (reading === undefined) return null;
  const {verdict, file, line, outdated, text} = reading;
  return {
    // An agent that found nothing broken has not checked the rule as a tool would.
    state: verdict === 'broken' ? 'broken' : 'not-checked',
    judgedBy: 'agent',
    outdated,
    places: file === null ? [] : [{file, line}],
    reading: text,
  };
}

function ruleViews(input: ViewInput): readonly RuleView[] {
  const {rules, packRules} = input.rules;
  const viewOf = (rule: PackRule, byTool: Judged | null): RuleView => {
    const byAgent = judgedByAgent(input.notes.readings.get(rule.id));
    const [judged = UNJUDGED] = [
      byTool?.state === 'broken' ? byTool : null,
      byAgent?.state === 'broken' ? byAgent : null,
      byTool?.state === 'met' ? byTool : null,
      byAgent,
      byTool,
    ].filter(one => one !== null);
    const {id, title, file, line, restates} = rule;
    return {id, title, file, line, restates, ...judged};
  };
  return [
    ...rules.map(rule => viewOf(rule, judgedByCommand(rule, input.check))),
    ...packRules.map(rule => viewOf(rule, judgedByPack(rule, input.judging))),
  ];
}

const UNITS: Readonly<Record<Exclude<PartKind, 'app'>, string>> = {
  package: 'package',
  module: 'module',
  file: 'file',
  feature: 'file',
};

function counted(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function factsOf(part: PartSummary): readonly string[] {
  const holds = `It holds ${counted(part.files, 'file')}.`;
  if (part.kind === 'app') return [holds];
  const unit = UNITS[part.kind];
  return [
    ...(part.kind === 'file' ? [] : [holds]),
    `It depends on ${counted(part.dependsOn, unit)}.`,
    `${counted(part.dependedOnBy, unit)} ${part.dependedOnBy === 1 ? 'depends' : 'depend'} on it.`,
  ];
}

const measured = (text: string): Statement => ({basis: 'measured', text});

/** What the map shows of one part, or null where there is no such part. */
export function architectureView(input: ViewInput): ArchitectureView | null {
  const {graph, part, notes, profile, lengths} = input;
  const {features} = notes;
  const level = levelOf(graph, part, features);
  const files = filesOf(graph, part, features);
  if (level === null || files === null) return null;

  const isApp = part.kind === 'app';
  const id = formatPart(part);
  const inside = new Set(files);
  const rules = ruleViews(input);
  const broken = rules.filter(rule => rule.state === 'broken');
  const brokenIn = new Map<string, Set<RuleView>>();
  for (const rule of broken) {
    for (const {file} of rule.places) {
      if (file === null) continue;
      const known = brokenIn.get(file) ?? new Set<RuleView>();
      brokenIn.set(file, known.add(rule));
    }
  }
  const mark = (summary: PartSummary): MarkedPart => {
    const held =
      brokenIn.size === 0
        ? null
        : filesOf(graph, partWith(summary.id), features);
    const found = new Set(
      (held ?? []).flatMap(file => [...(brokenIn.get(file) ?? [])])
    );
    return {...summary, broken: found.size};
  };

  const explanation = notes.explanations.get(id);
  const {advice, clear} = adviceFor(graph, part, lengths.lines, features);
  return {
    state: 'part',
    application: input.application,
    indexedAt: input.indexedAt,
    part: mark(level.part),
    path: level.path,
    parts: level.parts.map(mark),
    outside: level.outside.map(mark),
    connections: level.connections,
    leftOut: level.leftOut,
    unresolved: files.reduce(
      (total, file) =>
        total +
        (graph.unresolved.get(file) ?? []).filter(target =>
          target.startsWith('.')
        ).length,
      0
    ),
    facts: factsOf(level.part).map(measured),
    explanation:
      explanation === undefined ? null : {basis: 'written', ...explanation},
    writeWith: `${PROPOSE_EXPLANATION} ${shellWord(id)}`,
    features: isApp
      ? features.flatMap(({slug}) => {
          const opened = levelOf(
            graph,
            {kind: 'feature', name: slug},
            features
          );
          return opened === null ? [] : [mark(opened.part)];
        })
      : [],
    topics: isApp
      ? topicsOf({
          graph,
          profile,
          rules: {total: rules.length, broken: broken.length},
        }).map(({topic, facts}) => ({topic, statements: facts.map(measured)}))
      : [],
    walkthrough: notes.walkthrough,
    advice,
    clear: clear.filter(check => check !== 'long-file' || lengths.complete),
    rules: isApp
      ? rules
      : broken.flatMap(rule => {
          const places = rule.places.filter(
            ({file}) => file !== null && inside.has(file)
          );
          return places.length === 0 ? [] : [{...rule, places}];
        }),
    rulesFiles: {
      files: input.rules.files,
      lookedFor: input.rules.lookedFor,
      unread: input.rules.unread,
    },
    checkedAt: input.check?.at ?? null,
    waiting: input.waiting,
  };
}
