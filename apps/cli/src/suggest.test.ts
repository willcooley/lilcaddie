import {describe, expect, it} from 'vitest';

import {closest, didYouMean, editDistance, optionProblem} from './suggest.js';

describe('editDistance', () => {
  it('counts insertions, deletions, changes, and a swap of neighbours as one', () => {
    expect(editDistance('status', 'status')).toBe(0);
    expect(editDistance('statu', 'status')).toBe(1);
    expect(editDistance('stauts', 'status')).toBe(1);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('abc', '')).toBe(3);
    expect(editDistance('kitten', 'sitting')).toBe(3);
  });
});

describe('closest', () => {
  const names = ['status', 'start', 'advance', 'work add', 'work list'];

  it('offers the names a typo is near, nearest first', () => {
    expect(closest('statu', names)).toEqual(['status', 'start']);
    expect(closest('work ad', names)).toEqual(['work add']);
  });

  it('offers the names a word begins, once it is three letters long', () => {
    expect(closest('adv', names)).toEqual(['advance']);
    expect(closest('ad', names)).toEqual([]);
  });

  it('offers nothing for a word near no name', () => {
    expect(closest('frobnicate', names)).toEqual([]);
  });
});

describe('didYouMean', () => {
  it('names the guesses, or says nothing without one', () => {
    expect(didYouMean(['a', 'b'])).toBe('Did you mean `a` or `b`?');
    expect(didYouMean([])).toBeUndefined();
  });
});

describe('optionProblem', () => {
  const options = {
    goal: {type: 'string'},
    force: {type: 'boolean'},
  } as const;

  it('names an unknown option and the one it was likely meant to be', () => {
    expect(optionProblem(['release', '--gaol', 'x'], options)).toBe(
      'this command has no option --gaol. Did you mean `--goal`?'
    );
  });

  it('lists the options there are when no guess is near', () => {
    expect(optionProblem(['--everything'], options)).toBe(
      'this command has no option --everything. It takes --force, --goal.'
    );
    expect(optionProblem(['--x'], {})).toBe('this command has no option --x.');
  });

  it('says an option needs a value, or takes none', () => {
    expect(optionProblem(['release', '--goal'], options)).toBe(
      '--goal needs a value, as in --goal <value>.'
    );
    expect(optionProblem(['--force=yes'], options)).toBe(
      '--force takes no value: write --force alone.'
    );
  });

  it('finds nothing to say about options that are right', () => {
    expect(optionProblem(['release', '--goal', 'x', '--force'], options)).toBe(
      undefined
    );
  });
});
