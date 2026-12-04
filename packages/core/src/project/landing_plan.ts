/** The most candidates one landing takes: what the queue's driving brings back at once. */
export const MAX_LANDING_CANDIDATES = 12;

/**
 * The most combinations a landing of `count` candidates judges, the base's own
 * judgement included. Splitting a failing list in halves judges `2 * count - 1`
 * lists at worst, so the search cannot pass this; it is what a person is told.
 */
export function landingJudgementLimit(count: number): number {
  return 2 * count + 2;
}

export interface Held<T> {
  /** The candidates that hold, in the order given: a list that was judged and passed. */
  readonly holding: readonly T[];
  /** The candidates the failure follows, in the order given. */
  readonly failing: readonly T[];
  readonly judged: number;
}

/**
 * Finds which candidates hold. `judge` is asked whether `suspects` pass on top
 * of `holding`, the candidates found to hold so far. The whole list is judged
 * first; a list that fails is split in halves, and a single candidate that
 * fails is left out.
 */
export async function holdingCandidates<T>(
  candidates: readonly T[],
  judge: (holding: readonly T[], suspects: readonly T[]) => Promise<boolean>
): Promise<Held<T>> {
  const holding: T[] = [];
  const failing: T[] = [];
  let judged = 0;
  const search = async (suspects: readonly T[]): Promise<void> => {
    const [only] = suspects;
    if (only === undefined) return;
    judged += 1;
    if (await judge([...holding], suspects)) {
      holding.push(...suspects);
      return;
    }
    if (suspects.length === 1) {
      failing.push(only);
      return;
    }
    const half = Math.ceil(suspects.length / 2);
    await search(suspects.slice(0, half));
    await search(suspects.slice(half));
  };
  await search(candidates);
  return {holding, failing, judged};
}
