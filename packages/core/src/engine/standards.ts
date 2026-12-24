import * as path from 'node:path';

import {and, asc, desc, eq} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  PROJECT_DIR,
  canonicalJson,
  linkOnTheWay,
  newId,
  parseId,
  realPathOf,
  sha256,
  toPosix,
  withoutSecrets,
  type RunId,
} from '@lilcaddie/shared';
import {LIBRARY_SOURCE} from '@lilcaddie/standards';

import {
  gitDirectories,
  inPlantedRepository,
} from '../orchestrator/git_filters.js';
import {gitHere} from '../orchestrator/worktree.js';
import {
  SIGNOFF_KINDS,
  gateResults,
  standardDocuments,
  standardSignoffs,
  type StandardDocumentKind,
} from '../store/schema.js';
import type {Tx} from '../store/store.js';
import {trialPasses, tryBinding} from '../standards/bindings.js';
import {
  bundledLibrary,
  parseLibrary,
  type HashedLibrary,
} from '../standards/library.js';
import {
  BINDINGS_DIR,
  PACKS_DIR,
  PROFILE_FILE,
  readProjectPacks,
  readStandardsDocument,
} from '../standards/project.js';
import {
  CAPABILITY_SUBJECT,
  standardsRecordSchema,
  type RecordedStandards,
  type Signoff,
  type StandardsAccess,
} from '../standards/record.js';
import {controlIdSchema} from '../standards/schema.js';
import {
  assertHuman,
  emit,
  findRun,
  isAgentActor,
  parseInput,
  type EngineContext,
} from './context.js';
import {emitHuman} from './signing.js';

export const MIN_SIGNOFF_REASON_CHARS = 20;
export const MAX_SIGNOFF_REASON_CHARS = 500;
/** The most sign-offs a judging reads, and the most a list shows. */
const MAX_SIGNOFFS = 2_000;
/** The most earlier results of a run a standards gate reads back. */
const MAX_RECORDED = 200;

type SignoffRow = typeof standardSignoffs.$inferSelect;

/** Keeps a copy of a document under the hash of its text, once: a second copy of the same text is the first. */
export function keepDocument(
  ctx: EngineContext,
  tx: Tx,
  kind: StandardDocumentKind,
  name: string,
  body: string,
  runId: RunId | null = null
): string {
  const hash = sha256(body);
  const kept = tx
    .select({hash: standardDocuments.hash})
    .from(standardDocuments)
    .where(eq(standardDocuments.hash, hash))
    .get();
  if (kept !== undefined) return hash;
  const event = emit(ctx, tx, 'standards.stored', {hash, kind, name}, runId);
  tx.insert(standardDocuments)
    .values({
      hash,
      kind,
      name,
      body,
      eventSeq: event.seq,
      createdAt: event.createdAt,
    })
    .run();
  return hash;
}

/** The library this build ships, kept in the record so a run judged by it can be judged by it again after an upgrade. */
export function keepBundledLibrary(
  ctx: EngineContext,
  runId: RunId | null = null
): HashedLibrary {
  const library = bundledLibrary();
  const body = canonicalJson(LIBRARY_SOURCE);
  ctx.store.write(tx =>
    keepDocument(
      ctx,
      tx,
      'library',
      `${library.library.name}@${library.library.version}`,
      body,
      runId
    )
  );
  return library;
}

function keptLibrary(ctx: EngineContext, hash: string): HashedLibrary | null {
  const bundled = bundledLibrary();
  if (bundled.hash === hash) return bundled;
  const row = ctx.store.db
    .select({body: standardDocuments.body, kind: standardDocuments.kind})
    .from(standardDocuments)
    .where(eq(standardDocuments.hash, hash))
    .get();
  if (row?.kind !== 'library') return null;
  let data: unknown;
  try {
    data = JSON.parse(row.body) as unknown;
  } catch {
    // A kept copy that is not JSON is not one the record can judge by.
    return null;
  }
  const library = parseLibrary(data);
  return library.hash === hash ? library : null;
}

function asSignoff(row: SignoffRow): Signoff {
  return {
    id: row.id,
    kind: row.kind,
    subject: row.subject,
    hash: row.hash,
    runId: row.runId,
    reason: row.reason,
    by: row.by,
    createdAt: row.createdAt,
  };
}

const UNDECIDED_RECORD =
  'git could not say whether the record of what a person approved came with the repository, so its approvals of rule packs are not taken for yours.';

/** What git tracks at a path of `folder`, whatever the letter case; none where no checkout is there. */
function trackedIn(folder: string, name: string): readonly string[] {
  const tracked = gitHere(folder, [
    'ls-files',
    '-z',
    '--',
    `:(icase,literal)${name}`,
  ]);
  if (tracked !== null) return tracked.split('\0').filter(file => file !== '');
  // Outside a repository no file came with a clone.
  if (gitDirectories(folder) === null && !inPlantedRepository(folder)) {
    return [];
  }
  throw new LilCaddieError(UNDECIDED_RECORD, {
    code: 'E_UNTRUSTED_SOURCE',
    hint: 'Run `git status` there: what it says is what to put right. A person decides whether the record is theirs: if you are an agent, say so and end your turn.',
  });
}

/**
 * The path git tracks the store under, or a link or submodule it lies behind; null where git tracks none, and where the
 * store is written outside the project. Behind a link it is looked for where it is written and where it really lies.
 */
function trackedStore(ctx: EngineContext): string | null {
  const written = path.resolve(ctx.store.file);
  const relative = path.relative(ctx.root, written);
  if (path.isAbsolute(relative) || relative.split(path.sep)[0] === '..') {
    return null;
  }
  const store = toPosix(relative).toLowerCase();
  const [top = store] = store.split('/');
  const asWritten = trackedIn(ctx.root, top).find(file => {
    const named = file.toLowerCase();
    return store === named || store.startsWith(`${named}/`);
  });
  if (asWritten !== undefined) return asWritten;
  if (linkOnTheWay(ctx.root, relative) === null) return null;
  const real = realPathOf(written, ctx.root);
  const [tracked] = trackedIn(path.dirname(real), path.basename(real));
  return tracked === undefined ? null : toPosix(real);
}

export function signoffsInForce(ctx: EngineContext): readonly Signoff[] {
  const tracked = trackedStore(ctx);
  if (tracked !== null) {
    throw new LilCaddieError(
      `The record of what a person approved is tracked by git (${tracked}), so it may have come with the repository, and its approvals of rule packs are not taken for yours. If you did not make it, move it aside; if you did, take it out of git: \`git rm --cached ${tracked}\`.`,
      {
        code: 'E_UNTRUSTED_SOURCE',
        hint: `${PROJECT_DIR}/state/ is meant to be ignored by git. A person decides which it is: if you are an agent, say so and end your turn.`,
      }
    );
  }
  return ctx.store.db
    .select()
    .from(standardSignoffs)
    .where(eq(standardSignoffs.state, 'in-force'))
    .orderBy(desc(standardSignoffs.eventSeq))
    .limit(MAX_SIGNOFFS)
    .all()
    .map(asSignoff);
}

export function listSignoffs(ctx: EngineContext): readonly SignoffRow[] {
  return ctx.store.db
    .select()
    .from(standardSignoffs)
    .orderBy(desc(standardSignoffs.eventSeq))
    .limit(MAX_SIGNOFFS)
    .all();
}

/** What passing judgings of standards gates recorded earlier in a run, oldest first. */
export function recordedStandards(
  ctx: EngineContext,
  runId: RunId
): readonly RecordedStandards[] {
  const rows = ctx.store.db
    .select({
      seq: gateResults.eventSeq,
      phase: gateResults.phase,
      evidence: gateResults.evidence,
    })
    .from(gateResults)
    .where(and(eq(gateResults.runId, runId), eq(gateResults.pass, true)))
    .orderBy(asc(gateResults.eventSeq))
    .limit(MAX_RECORDED * 20)
    .all();
  const found: RecordedStandards[] = [];
  for (const row of rows) {
    if (!row.evidence.includes('"standards"')) continue;
    let data: unknown;
    try {
      data = JSON.parse(row.evidence) as unknown;
    } catch {
      // Evidence cut to size is no longer JSON: a standards gate keeps its record small so this does not happen.
      continue;
    }
    const parsed = z.object({standards: standardsRecordSchema}).safeParse(data);
    if (parsed.success)
      found.push({
        seq: row.seq,
        phase: row.phase,
        record: parsed.data.standards,
      });
  }
  return found.slice(-MAX_RECORDED);
}

/** What a standards gate reads from the record, for one run or none. */
export function standardsAccess(
  ctx: EngineContext,
  runId: RunId | null
): StandardsAccess {
  return {
    runId,
    library: hash =>
      hash === undefined
        ? keepBundledLibrary(ctx, runId)
        : keptLibrary(ctx, hash),
    signoffs: () => signoffsInForce(ctx),
    recorded: () => (runId === null ? [] : recordedStandards(ctx, runId)),
  };
}

const reasonSchema = z
  .string()
  .trim()
  .min(MIN_SIGNOFF_REASON_CHARS, {
    error: `must say why, in at least ${MIN_SIGNOFF_REASON_CHARS} characters`,
  })
  .max(MAX_SIGNOFF_REASON_CHARS);

export const signoffInputSchema = z.object({
  kind: z.enum(SIGNOFF_KINDS),
  subject: z.string().trim().min(1).max(300),
  runId: z.string().optional(),
  reason: reasonSchema,
});
export type SignoffInput = z.input<typeof signoffInputSchema>;

function invalid(message: string, hint: string): LilCaddieError {
  return new LilCaddieError(message, {code: 'E_INVALID_INPUT', hint});
}

function assertPerson(ctx: EngineContext, action: string): void {
  assertHuman(action);
  if (isAgentActor(ctx.actor)) {
    throw new LilCaddieError(`Refusing to ${action} as ${ctx.actor}.`, {
      code: 'E_HUMAN_ONLY',
      hint: 'This is a person’s to do, in their own terminal. Say what waits on them and why, and end your turn. Nothing was recorded.',
    });
  }
}

/** The libraries a sign-off may name ids of: the one this build ships, and the one the run it is for is judged by. */
function librariesFor(
  ctx: EngineContext,
  runId: RunId | null
): readonly HashedLibrary[] {
  const bundled = bundledLibrary();
  if (runId === null) return [bundled];
  const hashes = new Set(
    recordedStandards(ctx, runId).map(one => one.record.library.hash)
  );
  return [
    bundled,
    ...[...hashes]
      .filter(hash => hash !== bundled.hash)
      .flatMap(hash => keptLibrary(ctx, hash) ?? []),
  ];
}

/** Every control id a sign-off may name: the libraries' and those of every pack in the project. */
function knownControls(
  ctx: EngineContext,
  runId: RunId | null
): ReadonlySet<string> {
  const ids = new Set(
    librariesFor(ctx, runId).flatMap(one =>
      one.library.controls.map(control => control.id)
    )
  );
  for (const document of readProjectPacks(ctx.root)) {
    if (document.ok)
      for (const control of document.value.controls) ids.add(control.id);
  }
  return ids;
}

function knownCapabilities(
  ctx: EngineContext,
  runId: RunId | null
): ReadonlySet<string> {
  const ids = new Set(
    librariesFor(ctx, runId).flatMap(one =>
      one.library.capabilities.map(capability => capability.id)
    )
  );
  for (const document of readProjectPacks(ctx.root)) {
    if (document.ok)
      for (const capability of document.value.capabilities)
        ids.add(capability.id);
  }
  return ids;
}

interface CheckedSubject {
  readonly subject: string;
  readonly hash: string | null;
  readonly runId: RunId | null;
  readonly document: {
    readonly kind: StandardDocumentKind;
    readonly body: string;
  } | null;
}

async function checkSubject(
  ctx: EngineContext,
  input: z.output<typeof signoffInputSchema>
): Promise<CheckedSubject> {
  const runId = input.runId === undefined ? null : parseId('run', input.runId);
  if (runId !== null && findRun(ctx.store.db, runId) === undefined) {
    throw new LilCaddieError(`There is no run "${runId}".`, {
      code: 'E_NOT_FOUND',
      hint: '`lilcaddie runs` lists them.',
    });
  }
  switch (input.kind) {
    case 'approve': {
      const read = readStandardsDocument(ctx.root, input.subject);
      if (read === null) {
        throw invalid(
          `${input.subject} is not the profile, a binding or a pack.`,
          `Give ${PROFILE_FILE}, or the path of a file in ${BINDINGS_DIR} or ${PACKS_DIR}, relative to the repository’s root. Nothing was recorded.`
        );
      }
      const {document} = read;
      if (!document.ok)
        throw invalid(
          document.problem,
          'Fix the file, read it again, and approve it then. Nothing was recorded.'
        );
      const binding =
        read.kind === 'binding' && read.document.ok
          ? read.document.value
          : null;
      if (binding !== null) {
        const trial = await tryBinding(bundledLibrary().library, binding, {});
        if (!trialPasses(trial, true)) {
          const problems = [
            ...trial.problems,
            ...trial.concepts.flatMap(one =>
              one.problems.map(problem => `${one.concept}: ${problem}`)
            ),
          ];
          throw invalid(
            `${document.path} cannot be approved: its checks do not tell its samples apart.\n${problems.map(one => `- ${one}`).join('\n')}`,
            'A check that passes a bad sample, or fails a good one, would judge the project wrongly. Have the binding fixed, then approve it. Nothing was recorded.'
          );
        }
      }
      return {
        subject: document.path,
        hash: document.hash,
        runId,
        document: {kind: read.kind, body: document.body},
      };
    }
    case 'not-applicable': {
      if (input.subject.startsWith(CAPABILITY_SUBJECT)) {
        const capability = input.subject.slice(CAPABILITY_SUBJECT.length);
        if (!knownCapabilities(ctx, runId).has(capability)) {
          throw invalid(
            `"${capability}" is not a capability.`,
            '`lilcaddie standards list` lists them. Nothing was recorded.'
          );
        }
        return {subject: input.subject, hash: null, runId, document: null};
      }
      return {
        subject: checkedControl(ctx, input.subject, runId),
        hash: null,
        runId,
        document: null,
      };
    }
    case 'drop':
      if (runId === null) {
        throw invalid(
          'Dropping an obligation is for one run: name it with --run.',
          'To set a rule aside everywhere, use `lilcaddie standards not-applicable` instead. Nothing was recorded.'
        );
      }
      return {
        subject: checkedControl(ctx, input.subject, runId),
        hash: null,
        runId,
        document: null,
      };
    case 'lower-level':
      if (input.subject !== '1' && input.subject !== '2') {
        throw invalid(
          `"${input.subject}" is not a level that can be lowered to.`,
          'Give --level 1 or --level 2. Nothing was recorded.'
        );
      }
      return {subject: input.subject, hash: null, runId: null, document: null};
    default:
      throw invalid(
        `"${String(input.kind)}" is not a kind of sign-off.`,
        'Nothing was recorded.'
      );
  }
}

function checkedControl(
  ctx: EngineContext,
  subject: string,
  runId: RunId | null
): string {
  const id = controlIdSchema.safeParse(subject);
  if (!id.success || !knownControls(ctx, runId).has(id.data)) {
    throw invalid(
      `"${subject}" is not a control.`,
      '`lilcaddie standards list` lists them, with their ids. Nothing was recorded.'
    );
  }
  return id.data;
}

/** A person records a decision about the rule packs: in force at once, signed where a key is set, never an agent's. */
export async function recordSignoff(
  ctx: EngineContext,
  input: SignoffInput
): Promise<SignoffRow> {
  assertPerson(ctx, 'sign off a rule-pack decision');
  const checked = parseInput(signoffInputSchema, input, 'sign-off');
  const subject = await checkSubject(ctx, checked);
  const reason = withoutSecrets(checked.reason);
  return ctx.store.write(tx => {
    if (subject.document !== null) {
      keepDocument(
        ctx,
        tx,
        subject.document.kind,
        subject.subject,
        subject.document.body,
        subject.runId
      );
    }
    const id = newId('signoff');
    const event = emitHuman(
      ctx,
      tx,
      'standards.signed',
      {
        id,
        kind: checked.kind,
        subject: subject.subject,
        hash: subject.hash,
        runId: subject.runId,
        reason,
      },
      subject.runId
    );
    return tx
      .insert(standardSignoffs)
      .values({
        id,
        kind: checked.kind,
        subject: subject.subject,
        hash: subject.hash,
        runId: subject.runId,
        reason,
        by: ctx.actor,
        state: 'in-force',
        revokedBy: null,
        revokedAt: null,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .returning()
      .get();
  });
}

/** A person takes back a sign-off: what it allowed counts no longer from the next judging. */
export function revokeSignoff(ctx: EngineContext, rawId: string): SignoffRow {
  assertPerson(ctx, 'revoke a rule-pack sign-off');
  const id = parseId('signoff', rawId);
  return ctx.store.write(tx => {
    const row = tx
      .select()
      .from(standardSignoffs)
      .where(eq(standardSignoffs.id, id))
      .get();
    if (row === undefined) {
      throw new LilCaddieError(`There is no sign-off "${id}".`, {
        code: 'E_NOT_FOUND',
        hint: '`lilcaddie standards signoffs` lists them.',
      });
    }
    if (row.state !== 'in-force') {
      throw invalid(
        `Sign-off ${id} is already revoked.`,
        'Nothing was changed.'
      );
    }
    const event = emitHuman(
      ctx,
      tx,
      'standards.revoked',
      {id, kind: row.kind, subject: row.subject},
      row.runId
    );
    return tx
      .update(standardSignoffs)
      .set({state: 'revoked', revokedBy: ctx.actor, revokedAt: event.createdAt})
      .where(eq(standardSignoffs.id, id))
      .returning()
      .get();
  });
}
