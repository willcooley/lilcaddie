import {
  LilCaddieError,
  errorChain,
  firstLine,
  type RunId,
  type WorkId,
} from '@lilcaddie/shared';

import type {RunBundle} from '../engine/bundle.js';
import type {Engine} from '../engine/engine.js';
import {MAX_CLAIM_MINUTES} from '../work/work.js';

export const DEFAULT_QUEUE_PIECES = 3;
export const MAX_QUEUE_PIECES = 12;
export const DEFAULT_QUEUE_AT_ONCE = 1;
export const MAX_QUEUE_AT_ONCE = 4;
const MAX_LOOKED_AT = 100;
const MAX_QUEUE_BRANCHES = 9;
const MAX_PROBLEM_CHARS = 300;

export interface QueuePiece {
  readonly id: WorkId;
  readonly goal: string;
  readonly loop: string;
  readonly branch: string;
}

export const QUEUE_OUTCOMES = [
  'done',
  'given-back',
  'no-loop',
  'no-room',
  'taken',
  'waits',
] as const;
export type QueueOutcome = (typeof QUEUE_OUTCOMES)[number];

export interface QueueResult {
  readonly id: WorkId;
  readonly goal: string;
  readonly outcome: QueueOutcome;
  readonly branch: string | null;
}

export interface QueueDriven {
  readonly completed: boolean;
  /** The run's record, where the driving brought one back. */
  readonly bundle: RunBundle | null;
  /** The run, where it stopped on a record of its own that is kept for a person to answer. */
  readonly kept?: RunId | null | undefined;
}

export interface QueueDriveOptions {
  readonly pieces?: number | undefined;
  readonly atOnce?: number | undefined;
  readonly loop?: string | undefined;
  readonly by: string;
  readonly withEngine: <T>(use: (engine: Engine) => T) => T;
  readonly drive: (piece: QueuePiece) => Promise<QueueDriven>;
  /** The run of a piece that stopped on a record of its own and still waits for a person: such a piece is not taken again. */
  readonly waitsOn?: ((id: WorkId) => RunId | null) | undefined;
  /** Whether the repository already has a branch of this name: a piece driven again is given a branch beside its first. */
  readonly hasBranch?: ((branch: string) => boolean) | undefined;
  readonly onTake?: ((piece: QueuePiece) => void) | undefined;
  readonly onResult?: ((result: QueueResult) => void) | undefined;
}

export interface QueueDrive {
  readonly results: readonly QueueResult[];
  readonly left: number;
}

export function queuePieces(pieces: number | undefined): number {
  const count = pieces ?? DEFAULT_QUEUE_PIECES;
  if (!Number.isInteger(count) || count < 1 || count > MAX_QUEUE_PIECES) {
    throw new LilCaddieError(`${count} is not a number of pieces of work.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give a whole number from 1 to ${MAX_QUEUE_PIECES}: how many pieces of accepted work to drive, one after another.`,
    });
  }
  return count;
}

export function queueAtOnce(atOnce: number | undefined): number {
  const count = atOnce ?? DEFAULT_QUEUE_AT_ONCE;
  if (!Number.isInteger(count) || count < 1 || count > MAX_QUEUE_AT_ONCE) {
    throw new LilCaddieError(
      `${count} is not a number of pieces to drive at once.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Give a whole number from 1 to ${MAX_QUEUE_AT_ONCE}: how many pieces of accepted work are driven at the same time, each in a container of its own.`,
      }
    );
  }
  return count;
}

export function queueBranch(
  id: WorkId,
  taken: (branch: string) => boolean = () => false
): string {
  const first = `sandbox/${id}`;
  if (!taken(first)) return first;
  for (let beside = 2; beside <= MAX_QUEUE_BRANCHES; beside++) {
    const name = `${first}-${beside}`;
    if (!taken(name)) return name;
  }
  return first;
}

export async function driveQueue(
  options: QueueDriveOptions
): Promise<QueueDrive> {
  const pieces = queuePieces(options.pieces);
  const atOnce = queueAtOnce(options.atOnce);
  const {withEngine} = options;
  const results: QueueResult[] = [];
  const seen = new Set<WorkId>();
  const completed = new Set<WorkId>();
  const tell = (result: QueueResult): void => {
    results.push(result);
    options.onResult?.(result);
  };
  const ready = (): ReturnType<Engine['listWork']> =>
    withEngine(engine => engine.listWork({show: 'ready'})).filter(
      item =>
        !seen.has(item.id) && !item.dependsOn.some(id => completed.has(id))
    );

  let driven = 0;
  let looked = 0;
  const take = (others: boolean): QueuePiece | null => {
    while (looked < MAX_LOOKED_AT && driven < pieces) {
      const item = ready()[0];
      if (item === undefined) return null;
      const room = withEngine(engine => engine.claimRoom());
      if (room === 0 && others) return null;
      looked += 1;
      seen.add(item.id);
      if (room === 0) {
        tell({id: item.id, goal: item.goal, outcome: 'no-room', branch: null});
        return null;
      }
      if ((options.waitsOn?.(item.id) ?? null) !== null) {
        tell({id: item.id, goal: item.goal, outcome: 'waits', branch: null});
        continue;
      }
      const loop = item.loop ?? options.loop;
      if (loop === undefined) {
        tell({id: item.id, goal: item.goal, outcome: 'no-loop', branch: null});
        continue;
      }
      try {
        withEngine(engine =>
          engine.claimWork(item.id, options.by, MAX_CLAIM_MINUTES)
        );
      } catch {
        tell({id: item.id, goal: item.goal, outcome: 'taken', branch: null});
        continue;
      }
      driven += 1;
      const piece: QueuePiece = {
        id: item.id,
        goal: item.goal,
        loop,
        branch: queueBranch(item.id, options.hasBranch),
      };
      options.onTake?.(piece);
      return piece;
    }
    return null;
  };

  const finish = (piece: QueuePiece, driving: QueueDriven): string | null => {
    if (!driving.completed) return null;
    const note = `Driven from the queue in the sandbox; its run completed. Its work is on the branch ${piece.branch}, not merged.`;
    const {bundle} = driving;
    try {
      withEngine(engine =>
        bundle === null
          ? engine.finishWork(piece.id, {note})
          : engine.finishWorkOnBundle(piece.id, bundle, note)
      );
    } catch (error) {
      if (bundle === null) throw error;
      return firstLine(errorChain(error), MAX_PROBLEM_CHARS);
    }
    completed.add(piece.id);
    return null;
  };

  const driveOne = async (piece: QueuePiece): Promise<void> => {
    let driving: QueueDriven = {completed: false, bundle: null};
    let problem: string | null = null;
    try {
      driving = await options.drive(piece);
    } catch (error) {
      problem = firstLine(errorChain(error), MAX_PROBLEM_CHARS);
    }
    const refused = finish(piece, driving);
    const done = completed.has(piece.id);
    if (!done) {
      withEngine(engine =>
        engine.releaseWork(
          piece.id,
          refused !== null
            ? `Driven from the queue in the sandbox, and its run’s record was not taken as proof that it completed: ${refused} What it left is on the branch ${piece.branch}.`
            : problem === null
              ? typeof driving.kept === 'string'
                ? `Driven from the queue in the sandbox, and its run ${driving.kept} stopped and waits for a person, on a record of its own. It is not taken again until that run is answered or ended: lilcaddie status --kept ${driving.kept}. What it left is on the branch ${piece.branch}.`
                : `Driven from the queue in the sandbox, and its run did not complete. What it left is on the branch ${piece.branch}, if it committed anything.`
              : `Its driving could not be started: ${problem}`
        )
      );
    }
    tell({
      id: piece.id,
      goal: piece.goal,
      outcome: done
        ? 'done'
        : typeof driving.kept === 'string'
          ? 'waits'
          : 'given-back',
      branch: piece.branch,
    });
  };

  const flying = new Set<Promise<void>>();
  try {
    for (;;) {
      while (flying.size < atOnce) {
        const piece = take(flying.size > 0);
        if (piece === null) break;
        const flight = driveOne(piece).finally(() => {
          flying.delete(flight);
        });
        flying.add(flight);
      }
      if (flying.size === 0) break;
      await Promise.race(flying);
    }
  } finally {
    await Promise.allSettled(flying);
  }
  return {results, left: ready().length};
}
