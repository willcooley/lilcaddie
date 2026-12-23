import {z} from 'zod';

import {LilCaddieError, canonicalJson, type RunId} from '@lilcaddie/shared';

import {
  MAX_RUN_COMMITS,
  assertRecordsWritable,
  commitsSince,
  writeRecord,
} from '../orchestrator/git_record.js';
import {exportBundle} from './bundle.js';
import {emit, findRun, runStartPayload, type EngineContext} from './context.js';

export interface AttachedRun {
  readonly run: RunId;
  readonly ref: string;
  readonly commits: readonly string[];
}

const startedSchema = z.object({head: z.string().optional()});

/** The commit a run began at, as its start recorded it; null when it began outside git. */
export function startCommit(ctx: EngineContext, runId: RunId): string | null {
  const payload = startedSchema.safeParse(runStartPayload(ctx.store.db, runId));
  return payload.success ? (payload.data.head ?? null) : null;
}

export function attachRun(ctx: EngineContext, runId: RunId): AttachedRun {
  const run = findRun(ctx.store.db, runId);
  if (run === undefined) {
    throw new LilCaddieError(`This record has no run ${runId}.`, {
      code: 'E_NOT_FOUND',
      hint: 'A run is attached in the checkout it was done in. `lilcaddie ledger query --kind run.started` lists the runs here.',
    });
  }
  if (run.status !== 'completed') {
    throw new LilCaddieError(
      `Run ${runId} is ${run.status}, not completed, so its record is not attached.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Finish the run, then attach it. Nothing was written.',
      }
    );
  }
  assertRecordsWritable();
  const start = startCommit(ctx, runId);
  const commits =
    start === null ? [] : commitsSince(ctx.root, start, MAX_RUN_COMMITS);
  // The record is written inside the transaction that says it was, so a record git would not take leaves no event saying it was attached.
  const ref = ctx.store.write(tx => {
    emit(ctx, tx, 'run.attached', {commits}, runId);
    return writeRecord(ctx.root, runId, canonicalJson(exportBundle(tx, runId)));
  });
  return {run: runId, ref, commits};
}
