import {
  LilCaddieError,
  errorChain,
  firstLine,
  type WorkId,
} from '@lilcaddie/shared';

import type {Engine} from '../engine/engine.js';
import {MAX_CLAIM_MINUTES} from '../work/work.js';

export const DEFAULT_QUEUE_PIECES = 3;
export const MAX_QUEUE_PIECES = 12;
const MAX_LOOKED_AT = 100;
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
  'taken',
] as const;
export type QueueOutcome = (typeof QUEUE_OUTCOMES)[number];

export interface QueueResult {
  readonly id: WorkId;
  readonly goal: string;
  readonly outcome: QueueOutcome;
  readonly branch: string | null;
}

export interface QueueDriveOptions {
  readonly pieces?: number | undefined;
  readonly loop?: string | undefined;
  readonly by: string;
  readonly withEngine: <T>(use: (engine: Engine) => T) => T;
  readonly drive: (piece: QueuePiece) => Promise<boolean>;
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

export function queueBranch(id: WorkId): string {
  return `sandbox/${id}`;
}

export async function driveQueue(
  options: QueueDriveOptions
): Promise<QueueDrive> {
  const pieces = queuePieces(options.pieces);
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
  for (let looked = 0; looked < MAX_LOOKED_AT && driven < pieces; looked++) {
    const item = ready()[0];
    if (item === undefined) break;
    seen.add(item.id);
    const loop = item.loop ?? options.loop;
    if (loop === undefined) {
      tell({id: item.id, goal: item.goal, outcome: 'no-loop', branch: null});
      continue;
    }
    const piece: QueuePiece = {
      id: item.id,
      goal: item.goal,
      loop,
      branch: queueBranch(item.id),
    };
    try {
      withEngine(engine =>
        engine.claimWork(item.id, options.by, MAX_CLAIM_MINUTES)
      );
    } catch {
      tell({id: item.id, goal: item.goal, outcome: 'taken', branch: null});
      continue;
    }
    driven += 1;
    options.onTake?.(piece);
    let finished = false;
    let problem: string | null = null;
    try {
      finished = await options.drive(piece);
    } catch (error) {
      problem = firstLine(errorChain(error), MAX_PROBLEM_CHARS);
    }
    if (finished) {
      withEngine(engine =>
        engine.finishWork(item.id, {
          note: `Driven from the queue in the sandbox; its run completed. Its work is on the branch ${piece.branch}, not merged.`,
        })
      );
      completed.add(item.id);
    } else {
      withEngine(engine =>
        engine.releaseWork(
          item.id,
          problem === null
            ? `Driven from the queue in the sandbox, and its run did not complete. What it left is on the branch ${piece.branch}, if it committed anything.`
            : `Its driving could not be started: ${problem}`
        )
      );
    }
    tell({
      id: item.id,
      goal: item.goal,
      outcome: finished ? 'done' : 'given-back',
      branch: piece.branch,
    });
  }
  return {results, left: ready().length};
}
