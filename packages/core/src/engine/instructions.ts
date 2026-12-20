import * as fs from 'node:fs';
import * as path from 'node:path';

import {and, desc, eq, sql} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  canonicalJson,
  characterCount,
  errorCode,
  isInside,
  isLilCaddieError,
  lf,
  MAX_UTF8_BYTES_PER_CHARACTER,
  sha256,
  whyUnread,
  type RunId,
} from '@lilcaddie/shared';

import {renderArtifact, type ArtifactTemplate} from '../artifact/artifact.js';
import {compileTemplate} from '../artifact/template.js';
import {type Loop, type Phase, type Reviewer} from '../loop/definition.js';
import {type IssuedInstructions, type NowFingerprint} from '../loop/gates.js';
import {changeSince, quotedPath} from '../orchestrator/worktree.js';
import {parsePayload} from '../store/ledger.js';
import {artifacts, events, type RunRow} from '../store/schema.js';
import {startCommit} from './attach.js';
import {
  assertTrusted,
  fileMatches,
  outputsFor,
  phaseEntry,
  positionOf,
  requireActive,
  resolveRun,
  type EngineContext,
} from './context.js';
import {writtenPaths} from './observe.js';
import {earlierFindings} from './review_findings.js';
import {assertTurn} from './roles.js';
import {artifactTemplate, recordRendered} from './run_artifacts.js';

/** The longest specification a reviewer's instructions hold. */
const MAX_SPEC_CHARS = 100_000;
/** Past this, the instructions list the changed files in place of the change's text. */
const MAX_CHANGE_CHARS = 200_000;
/** The most changed files the instructions list; the rest are counted. */
const MAX_LISTED_FILES = 2_000;
const FINGERPRINT_CHARS = 16;
/** Bytes read of a specification at most: as many as its longest text can take. */
const MAX_SPEC_BYTES = MAX_SPEC_CHARS * MAX_UTF8_BYTES_PER_CHARACTER;

const SPEC_LIMIT = `the ${MAX_SPEC_CHARS.toLocaleString('en-US')} characters a reviewer's instructions hold`;

export interface Instructions {
  /** Where the instructions were written, relative to the repository. */
  readonly path: string;
  /** What the reviewer's document must name. */
  readonly fingerprint: string;
  /** The phase they were issued in. */
  readonly phase: string;
  /** The document the reviewer writes. */
  readonly document: string;
}

export interface ShownInstructions {
  readonly text: string;
  readonly fingerprint: string;
  readonly phase: string;
}

/** What the reviewer is given, worked out from the specification and the change alone. */
interface Material {
  readonly template: ArtifactTemplate;
  readonly document: string;
  readonly spec: {readonly path: string; readonly text: string};
  readonly change: {
    /** The commit the run began at, which the change is measured from. */
    readonly since: string;
    readonly files: readonly string[];
    readonly text: string | null;
  };
  readonly fingerprint: string;
}

type Gathered =
  | {readonly ok: true; readonly material: Material}
  | {
      readonly ok: false;
      readonly problem: string;
      readonly code: 'E_NOT_FOUND' | 'E_INVALID_INPUT';
      readonly hint: string;
      /** What went wrong underneath, when something threw. */
      readonly cause?: unknown;
    };

/** What every issue records; other rendered artifacts do not parse as it. */
const issuedDataSchema = z.object({
  run: z.object({id: z.string()}),
  phase: z.string(),
  visit: z.number(),
  fingerprint: z.string(),
  document: z.string(),
  spec: z.object({path: z.string(), text: z.string()}),
  change: z.object({
    since: z.string(),
    files: z.array(z.string()),
    unlisted: z.number(),
    text: z.string().nullable(),
  }),
  // Absent from instructions issued before earlier findings were given.
  earlier: z
    .object({
      findings: z.array(
        z.object({id: z.string(), severity: z.string(), problem: z.string()})
      ),
      total: z.number(),
    })
    .optional(),
});

function reviewerOf(ctx: EngineContext, loop: Loop, phase: Phase): Reviewer {
  if (phase.reviewer !== undefined) return phase.reviewer;
  const reviewed = [...ctx.loops.values()].flatMap(each =>
    each.phases
      .filter(other => other.reviewer !== undefined)
      .map(other => `"${other.id}" in loop "${each.name}"`)
  );
  const where =
    reviewed.length === 0
      ? 'no loop here has a phase with a reviewer'
      : `phases with a reviewer: ${reviewed.join(', ')}`;
  throw new LilCaddieError(
    `Phase "${phase.id}" of loop "${loop.name}" has no reviewer, so lilcaddie writes no instructions here; ${where}.`,
    {
      code: 'E_INVALID_INPUT',
      hint: 'Ask for the instructions in a phase that has a reviewer, once the work it reviews is done.',
    }
  );
}

function renderedPath(
  source: string,
  run: RunRow,
  outputs: Readonly<Record<string, unknown>>
): string {
  return compileTemplate(
    source,
    'reviewer path'
  )({
    run: {id: run.id},
    outputs,
  }).trim();
}

/** Why a specification was not read, each with its own next step. */
type SpecUnread = 'missing' | 'outside' | 'too long' | 'unreadable';

function readSpec(
  root: string,
  relative: string
):
  | {text: string}
  | {
      problem: string;
      code: 'E_NOT_FOUND' | 'E_INVALID_INPUT';
      why: SpecUnread;
      cause?: unknown;
    } {
  const absolute = path.resolve(root, relative);
  if (!isInside(root, absolute)) {
    return {
      problem: `The specification "${relative}" is not inside the repository.`,
      code: 'E_INVALID_INPUT',
      why: 'outside',
    };
  }
  let text: string;
  try {
    if (fs.statSync(absolute).size > MAX_SPEC_BYTES) {
      return {
        problem: `The specification ${relative} is longer than ${SPEC_LIMIT}.`,
        code: 'E_INVALID_INPUT',
        why: 'too long',
      };
    }
    text = fs.readFileSync(absolute, 'utf8');
  } catch (error) {
    const missing = errorCode(error) === 'ENOENT';
    return {
      problem: `The specification ${relative} cannot be read: ${whyUnread(error)}.`,
      code: missing ? 'E_NOT_FOUND' : 'E_INVALID_INPUT',
      why: missing ? 'missing' : 'unreadable',
      cause: error,
    };
  }
  // Counted as the reviewer is given it: line endings made LF, each character once.
  const given = lf(text);
  const characters = characterCount(given);
  if (characters > MAX_SPEC_CHARS) {
    return {
      problem: `The specification ${relative} is ${characters.toLocaleString('en-US')} characters, longer than ${SPEC_LIMIT}.`,
      code: 'E_INVALID_INPUT',
      why: 'too long',
    };
  }
  return {text: given};
}

/** The specification and the change as they are now, and their fingerprint. Writes nothing. */
function gather(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase,
  reviewer: Reviewer
): Gathered {
  const template = artifactTemplate(ctx, reviewer.template);
  const outputs = outputsFor(ctx, run.id);
  const specPath = renderedPath(reviewer.spec, run, outputs);
  const document = renderedPath(reviewer.document, run, outputs);
  // The reviewer's own document and the specification are never part of the change.
  const exclude = [
    ...reviewer.exclude.map(source => renderedPath(source, run, outputs)),
    document,
    specPath,
  ];
  const spec = readSpec(ctx.root, specPath);
  if ('problem' in spec) {
    const hints: Readonly<Record<SpecUnread, string>> = {
      missing: `Write the specification at ${specPath}, where phase "${phase.id}"'s reviewer looks for it, and ask again.`,
      outside: `Put the specification inside the repository, and have phase "${phase.id}"'s reviewer name it there.`,
      'too long':
        'Shorten the specification, or split the work into smaller pieces, and ask again.',
      unreadable: `Make ${specPath} a file lilcaddie can read, and ask again.`,
    };
    return {
      ok: false,
      problem: spec.problem,
      code: spec.code,
      hint: hints[spec.why],
      ...(spec.cause === undefined ? {} : {cause: spec.cause}),
    };
  }
  const start = startCommit(ctx, run.id);
  if (start === null) {
    return {
      ok: false,
      problem: `Run ${run.id} did not start at a git commit, so lilcaddie cannot tell what the work changed.`,
      code: 'E_INVALID_INPUT',
      hint: 'A reviewer is given the change since the run began. Start the run in a git repository that has a commit.',
    };
  }
  // Files lilcaddie wrote for this run (reports, earlier instructions) are not
  // the builder's work; this reviewer's instructions are left out even once edited.
  const issuedPaths = ctx.store.db
    .select({path: artifacts.path})
    .from(artifacts)
    .where(
      and(eq(artifacts.runId, run.id), eq(artifacts.name, reviewer.template))
    )
    .all()
    .map(row => row.path);
  const change = changeSince(
    ctx.root,
    start,
    exclude,
    MAX_CHANGE_CHARS,
    new Set([...writtenPaths(ctx, run.id), ...issuedPaths])
  );
  if (!change.ok) {
    return {
      ok: false,
      problem: change.problem,
      code: 'E_INVALID_INPUT',
      hint: 'Check that git works in this folder, then ask again.',
    };
  }
  if (change.files.length === 0) {
    return {
      ok: false,
      problem: `Nothing has changed since run ${run.id} began, so there is nothing to review.`,
      code: 'E_INVALID_INPUT',
      hint: 'Instructions are issued for work that has been done. Do the work first.',
    };
  }
  const fingerprint = sha256(
    canonicalJson({
      template: template.sha256,
      phase: phase.id,
      spec: spec.text,
      change: {files: change.files, digest: change.digest},
    })
  ).slice(0, FINGERPRINT_CHARS);
  return {
    ok: true,
    material: {
      template,
      document,
      spec: {path: specPath, text: spec.text},
      change: {since: start, files: change.files, text: change.text},
      fingerprint,
    },
  };
}

/**
 * Writes the instructions for the current phase's reviewer from the
 * specification and the change alone, and records them as a rendered artifact.
 * Asked for again in the same visit with nothing changed, it gives the same
 * instructions and records nothing; in a later visit it records them again,
 * so that visit's gate can pass.
 */
export function issueInstructions(
  ctx: EngineContext,
  runId?: RunId
): Instructions {
  assertTrusted(ctx);
  const run = requireActive(ctx, runId);
  const {loop, phase} = positionOf(ctx, run);
  assertTurn(ctx, run, phase);
  const reviewer = reviewerOf(ctx, loop, phase);
  const gathered = gather(ctx, run, phase, reviewer);
  if (!gathered.ok) {
    throw new LilCaddieError(gathered.problem, {
      code: gathered.code,
      hint: gathered.hint,
      ...(gathered.cause === undefined ? {} : {cause: gathered.cause}),
    });
  }
  const {material} = gathered;
  const listed = material.change.files.slice(0, MAX_LISTED_FILES);
  // Printed inside a tag: a problem that held the closing tag would end the
  // material early, so its angle brackets are replaced here. The record and
  // the status keep the problem as it was written.
  const earlier = earlierFindings(ctx.store.db, run.id, phase.id).map(
    finding => ({
      ...finding,
      problem: finding.problem.replaceAll('<', '‹').replaceAll('>', '›'),
    })
  );
  // Typed by the schema it is read back through, so the two cannot drift.
  const data: z.infer<typeof issuedDataSchema> = {
    run: {id: run.id},
    phase: phase.id,
    visit: phaseEntry(ctx, run.id, phase.id).seq,
    document: material.document,
    fingerprint: material.fingerprint,
    spec: material.spec,
    change: {
      since: material.change.since,
      files: listed.map(quotedPath),
      unlisted: material.change.files.length - listed.length,
      text: material.change.text,
    },
    // What earlier reviews of this phase found, for the reviewer to answer. Not part of the fingerprint.
    earlier: {findings: earlier, total: earlier.length},
  };
  // The visit is in the data and not in the text: a new visit is recorded anew.
  const recorded = recordRendered(ctx, run.id, material.template, data, true);
  return {
    path: recorded.path,
    fingerprint: material.fingerprint,
    phase: phase.id,
    document: material.document,
  };
}

interface IssuedRecord {
  readonly path: string;
  readonly sha256: string;
  readonly templateSha256: string;
  readonly name: string;
  readonly data: unknown;
  readonly issued: z.infer<typeof issuedDataSchema>;
}

function recordOf(
  row: {
    readonly path: string;
    readonly sha256: string;
    readonly templateSha256: string;
    readonly name: string;
  },
  payload: string
): IssuedRecord | null {
  const data = parsePayload(payload)['data'];
  const issued = issuedDataSchema.safeParse(data);
  return issued.success ? {...row, data, issued: issued.data} : null;
}

const RECORD_COLUMNS = {
  path: artifacts.path,
  sha256: artifacts.sha256,
  templateSha256: artifacts.templateSha256,
  name: artifacts.name,
  payload: events.payload,
};

/**
 * The last instructions a run issued, written by the template `name` when
 * one is given. They are known by the shape of their data, not by the loops
 * defined now, so a loop or template renamed since does not hide them.
 */
function lastIssued(
  ctx: EngineContext,
  runId: RunId,
  name?: string
): IssuedRecord | null {
  const row = ctx.store.db
    .select(RECORD_COLUMNS)
    .from(artifacts)
    .innerJoin(events, eq(events.seq, artifacts.eventSeq))
    .where(
      and(
        eq(artifacts.runId, runId),
        name === undefined ? undefined : eq(artifacts.name, name),
        sql`json_type(${events.payload}, '$.data.fingerprint') = 'text'`,
        sql`json_type(${events.payload}, '$.data.visit') = 'integer'`
      )
    )
    .orderBy(desc(artifacts.id))
    .limit(1)
    .get();
  return row === undefined ? null : recordOf(row, row.payload);
}

/** The fingerprint of the specification and change as they are now, or why it cannot be worked out. */
function fingerprintNow(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase,
  reviewer: Reviewer
): NowFingerprint {
  try {
    const gathered = gather(ctx, run, phase, reviewer);
    return gathered.ok
      ? {fingerprint: gathered.material.fingerprint}
      : {problem: `${gathered.problem} ${gathered.hint}`};
  } catch (error) {
    if (!isLilCaddieError(error)) throw error;
    return {problem: `${error.message} ${error.hint}`};
  }
}

/**
 * What a gate is told: the instructions issued in this visit to the phase,
 * whether their file is unedited, and the fingerprint as things are now.
 */
export function issuedThisVisit(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): IssuedInstructions | null {
  const reviewer = phase.reviewer;
  if (reviewer === undefined) return null;
  const record = lastIssued(ctx, run.id, reviewer.template);
  if (record === null) return null;
  const visit = phaseEntry(ctx, run.id, phase.id).seq;
  if (record.issued.phase !== phase.id || record.issued.visit !== visit) {
    return null;
  }
  return {
    path: record.path,
    fingerprint: record.issued.fingerprint,
    unedited: fileMatches(ctx.root, record.path, record.sha256),
    now: fingerprintNow(ctx, run, phase, reviewer),
    document: record.issued.document,
  };
}

/**
 * The instructions last issued in a run, exactly as they were written: from
 * the recorded data while their template is unchanged, otherwise from their
 * file while it is unedited. Null when none were issued.
 */
export function shownInstructions(
  ctx: EngineContext,
  runId: RunId
): ShownInstructions | null {
  const run = resolveRun(ctx, runId);
  const record = lastIssued(ctx, run.id);
  if (record === null) return null;
  const shown = {
    fingerprint: record.issued.fingerprint,
    phase: record.issued.phase,
  };
  const template = ctx.artifactTemplates.get(record.name);
  if (template?.sha256 === record.templateSha256) {
    const rendered = renderArtifact(ctx.root, template, record.data);
    if (rendered.sha256 === record.sha256) {
      return {...shown, text: rendered.content};
    }
  }
  if (fileMatches(ctx.root, record.path, record.sha256)) {
    return {
      ...shown,
      text: fs.readFileSync(path.resolve(ctx.root, record.path), 'utf8'),
    };
  }
  throw new LilCaddieError(
    `The instructions issued in run ${run.id} cannot be shown: their template has changed since and their file ${record.path} is gone or edited.`,
    {
      code: 'E_NOT_FOUND',
      hint: `The data they were written from is in the ledger: \`lilcaddie ledger query --run ${run.id} --kind artifact.rendered\`.`,
    }
  );
}
