import {
  LilCaddieError,
  errorChain,
  firstLine,
  isLilCaddieError,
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
const HOUR_MS = 3_600_000;
/** A claim lasts a day and is taken again this often, so that a piece driven for longer than a day stays held. */
export const DEFAULT_RENEW_EVERY_MS = 6 * HOUR_MS;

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
  'problem',
  'taken',
  'unproven',
  'waits',
] as const;
export type QueueOutcome = (typeof QUEUE_OUTCOMES)[number];

export interface QueueResult {
  readonly id: WorkId;
  readonly goal: string;
  readonly outcome: QueueOutcome;
  readonly branch: string | null;
  /** What went wrong, where the piece could not be taken or its record of the driving could not be written. */
  readonly problem?: string | undefined;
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
  /** Whether to take no more pieces: asked before each is taken. Pieces already being driven are finished. */
  readonly stopped?: (() => boolean) | undefined;
  /** How often the claim on a piece being driven is taken again. */
  readonly renewEveryMs?: number | undefined;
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
): string | null {
  const first = `sandbox/${id}`;
  if (!taken(first)) return first;
  for (let beside = 2; beside <= MAX_QUEUE_BRANCHES; beside++) {
    const name = `${first}-${beside}`;
    if (!taken(name)) return name;
  }
  return null;
}

/** Whether a claim was refused because someone else holds the work, or took it at the same moment. */
function heldByAnother(error: unknown): boolean {
  return (
    isLilCaddieError(error) &&
    (error.code === 'E_LEASED' || error.code === 'E_CONCURRENT')
  );
}

const told = (error: unknown): string =>
  firstLine(errorChain(error), MAX_PROBLEM_CHARS);

export async function driveQueue(
  options: QueueDriveOptions
): Promise<QueueDrive> {
  const pieces = queuePieces(options.pieces);
  const atOnce = queueAtOnce(options.atOnce);
  const {withEngine} = options;
  const results: QueueResult[] = [];
  const seen = new Set<WorkId>();
  const completed = new Set<WorkId>();
  // Driven to a completed run whose record nobody enrolled signed: taken in, and left for a person.
  const unproven = new Set<WorkId>();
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
      if (options.stopped?.() === true) return null;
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
      const branch = queueBranch(item.id, options.hasBranch);
      if (branch === null) {
        tell({
          id: item.id,
          goal: item.goal,
          outcome: 'problem',
          branch: null,
          problem: `The branches sandbox/${item.id} to sandbox/${item.id}-${MAX_QUEUE_BRANCHES} all exist, so there is no name left for its work. Merge or delete the ones that are finished with.`,
        });
        continue;
      }
      try {
        withEngine(engine =>
          engine.claimWork(item.id, options.by, MAX_CLAIM_MINUTES)
        );
      } catch (error) {
        tell(
          heldByAnother(error)
            ? {id: item.id, goal: item.goal, outcome: 'taken', branch: null}
            : {
                id: item.id,
                goal: item.goal,
                outcome: 'problem',
                branch: null,
                problem: told(error),
              }
        );
        continue;
      }
      driven += 1;
      const piece: QueuePiece = {id: item.id, goal: item.goal, loop, branch};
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
      if (bundle === null) {
        withEngine(engine =>
          engine.finishWork(piece.id, {note, by: options.by})
        );
      } else {
        const taken = withEngine(engine =>
          engine.takeDrivenBundle(piece.id, bundle, note, options.by)
        );
        if (taken.item === null) {
          unproven.add(piece.id);
          return null;
        }
      }
    } catch (error) {
      if (bundle === null) throw error;
      return `Its run’s record was not taken as proof that it completed: ${told(error)}`;
    }
    completed.add(piece.id);
    return null;
  };

  const givenBack = (
    piece: QueuePiece,
    driving: QueueDriven,
    refused: string | null,
    problem: string | null
  ): string => {
    if (refused !== null) {
      return `Driven from the queue in the sandbox. ${refused} What it left is on the branch ${piece.branch}.`;
    }
    if (problem !== null) return `Its driving could not be started: ${problem}`;
    if (unproven.has(piece.id)) {
      return `Driven from the queue in the sandbox, and its run reports that it completed, but nobody enrolled signed its record: the agent that ran could have written it. Look at what it left on the branch ${piece.branch}, and mark it done if it is (lilcaddie work done ${piece.id}), or it is driven again.`;
    }
    return typeof driving.kept === 'string'
      ? `Driven from the queue in the sandbox, and its run ${driving.kept} stopped and waits for a person, on a record of its own. It is not taken again until that run is answered or ended: lilcaddie status --kept ${driving.kept}. What it left is on the branch ${piece.branch}.`
      : `Driven from the queue in the sandbox, and its run did not complete. What it left is on the branch ${piece.branch}, if it committed anything.`;
  };

  const renewEveryMs = options.renewEveryMs ?? DEFAULT_RENEW_EVERY_MS;
  const keepClaimed = (piece: QueuePiece): NodeJS.Timeout => {
    const timer = setInterval(() => {
      try {
        withEngine(engine =>
          engine.claimWork(piece.id, options.by, MAX_CLAIM_MINUTES)
        );
      } catch {
        // The claim could not be taken again. The driving goes on; if someone else holds the piece by its end, marking it done is refused and the result says so.
      }
    }, renewEveryMs);
    timer.unref();
    return timer;
  };

  const driveOne = async (piece: QueuePiece): Promise<void> => {
    let driving: QueueDriven = {completed: false, bundle: null};
    let problem: string | null = null;
    const renewing = keepClaimed(piece);
    try {
      driving = await options.drive(piece);
    } catch (error) {
      problem = told(error);
    } finally {
      clearInterval(renewing);
    }
    // A piece that completed with no record to show, and could not be marked done, ends the driving: but only once it is given back and told.
    let fault: {readonly error: unknown} | null = null;
    let refused: string | null = null;
    try {
      refused = finish(piece, driving);
    } catch (error) {
      fault = {error};
      refused = `Its run completed, and it could not be marked done: ${told(error)}`;
    }
    const done = completed.has(piece.id);
    let unrecorded: string | null = null;
    if (!done) {
      try {
        withEngine(engine =>
          engine.releaseWork(
            piece.id,
            givenBack(piece, driving, refused, problem),
            options.by
          )
        );
      } catch (error) {
        unrecorded = `Its claim could not be given back, and runs out by itself: ${told(error)}`;
      }
    }
    const wrong =
      [refused, problem, unrecorded].filter(part => part !== null).join(' ') ||
      null;
    tell({
      id: piece.id,
      goal: piece.goal,
      outcome: done
        ? 'done'
        : typeof driving.kept === 'string'
          ? 'waits'
          : unproven.has(piece.id)
            ? 'unproven'
            : 'given-back',
      branch: piece.branch,
      ...(wrong === null ? {} : {problem: wrong}),
    });
    if (fault !== null) throw fault.error;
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
