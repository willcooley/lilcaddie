import {describe, expect, it} from 'vitest';

import {
  MAX_LANDING_CANDIDATES,
  holdingCandidates,
  landingJudgementLimit,
} from './landing_plan.js';

interface Asked {
  readonly holding: readonly string[];
  readonly suspects: readonly string[];
}

function judgeBy(
  passes: (combination: readonly string[]) => boolean,
  asked: Asked[] = []
): (
  holding: readonly string[],
  suspects: readonly string[]
) => Promise<boolean> {
  return (holding, suspects) => {
    asked.push({holding: [...holding], suspects: [...suspects]});
    return Promise.resolve(passes([...holding, ...suspects]));
  };
}

const without =
  (...bad: readonly string[]) =>
  (combination: readonly string[]): boolean =>
    !combination.some(name => bad.includes(name));

function subsets(names: readonly string[]): string[][] {
  const all: string[][] = [];
  for (let mask = 0; mask < 2 ** names.length; mask++) {
    all.push(names.filter((_, index) => (mask & (1 << index)) !== 0));
  }
  return all;
}

describe('holdingCandidates', () => {
  it('judges once when the whole combination passes', async () => {
    // Arrange
    const asked: Asked[] = [];

    // Act
    const found = await holdingCandidates(
      ['a', 'b', 'c'],
      judgeBy(() => true, asked)
    );

    // Assert
    expect(found).toEqual({holding: ['a', 'b', 'c'], failing: [], judged: 1});
    expect(asked).toEqual([{holding: [], suspects: ['a', 'b', 'c']}]);
  });

  it('judges nothing when there is no candidate', async () => {
    // Arrange
    const asked: Asked[] = [];

    // Act
    const found = await holdingCandidates(
      [],
      judgeBy(() => true, asked)
    );

    // Assert
    expect(found).toEqual({holding: [], failing: [], judged: 0});
    expect(asked).toEqual([]);
  });

  it('finds the one candidate the failure follows by judging halves', async () => {
    // Arrange
    const asked: Asked[] = [];

    // Act
    const found = await holdingCandidates(
      ['a', 'b', 'c', 'd'],
      judgeBy(without('c'), asked)
    );

    // Assert
    expect(found).toEqual({
      holding: ['a', 'b', 'd'],
      failing: ['c'],
      judged: 5,
    });
    expect(asked).toEqual([
      {holding: [], suspects: ['a', 'b', 'c', 'd']},
      {holding: [], suspects: ['a', 'b']},
      {holding: ['a', 'b'], suspects: ['c', 'd']},
      {holding: ['a', 'b'], suspects: ['c']},
      {holding: ['a', 'b'], suspects: ['d']},
    ]);
  });

  it('gives the first half of an odd number the extra candidate', async () => {
    // Arrange
    const asked: Asked[] = [];

    // Act
    const found = await holdingCandidates(
      ['a', 'b', 'c'],
      judgeBy(without('b'), asked)
    );

    // Assert
    expect(found).toEqual({holding: ['a', 'c'], failing: ['b'], judged: 5});
    expect(asked).toEqual([
      {holding: [], suspects: ['a', 'b', 'c']},
      {holding: [], suspects: ['a', 'b']},
      {holding: [], suspects: ['a']},
      {holding: ['a'], suspects: ['b']},
      {holding: ['a'], suspects: ['c']},
    ]);
  });

  it('leaves out the later of two candidates that fail only together', async () => {
    // Arrange
    const together = (combination: readonly string[]): boolean =>
      !(combination.includes('b') && combination.includes('d'));

    // Act
    const found = await holdingCandidates(
      ['a', 'b', 'c', 'd'],
      judgeBy(together)
    );

    // Assert
    expect(found).toEqual({
      holding: ['a', 'b', 'c'],
      failing: ['d'],
      judged: 5,
    });
  });

  it('leaves out a single candidate that fails, in one judgement', async () => {
    // Arrange
    const judge = judgeBy(without('a'));

    // Act
    const found = await holdingCandidates(['a'], judge);

    // Assert
    expect(found).toEqual({holding: [], failing: ['a'], judged: 1});
  });

  it('judges 23 combinations when all of 12 candidates fail', async () => {
    // Arrange
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];

    // Act
    const found = await holdingCandidates(
      names,
      judgeBy(() => false)
    );

    // Assert
    expect(found).toEqual({holding: [], failing: names, judged: 23});
  });

  it('holds only combinations it judged and saw pass, whichever candidates fail', async () => {
    // Arrange
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const wrong: string[] = [];

    // Act
    for (const bad of subsets(names)) {
      const found = await holdingCandidates(names, judgeBy(without(...bad)));
      const expected = names.filter(name => !bad.includes(name));
      if (
        found.holding.join() !== expected.join() ||
        found.failing.join() !== bad.join() ||
        found.judged + 1 > landingJudgementLimit(names.length)
      ) {
        wrong.push(bad.join());
      }
    }

    // Assert
    expect(wrong).toEqual([]);
  });
});

describe('the limits of a landing', () => {
  it('allows 12 candidates', () => {
    // Arrange, Act
    const most = MAX_LANDING_CANDIDATES;

    // Assert
    expect(most).toBe(12);
  });

  it('allows twice the candidates plus two judgements', () => {
    // Arrange, Act
    const limits = [1, 3, 12].map(count => landingJudgementLimit(count));

    // Assert
    expect(limits).toEqual([4, 8, 26]);
  });
});
