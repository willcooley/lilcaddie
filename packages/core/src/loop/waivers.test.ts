import {describe, expect, it} from 'vitest';

import {parseLoop, type Gate} from './definition.js';
import {
  WAIVER_SCOPES,
  covers,
  isWaivable,
  setAside,
  type Finding,
  type WaiverMatch,
} from './waivers.js';

const FINDING: Finding = {
  rule: 'TODO',
  file: 'src/a.ts',
  line: 4,
  text: '// TODO later',
};

function waiver(fields: Partial<WaiverMatch>): WaiverMatch {
  return {
    id: 'w_one',
    gate: 'no-todo',
    scope: 'finding',
    rule: null,
    file: null,
    text: null,
    path: null,
    ...fields,
  };
}

const ONE_FINDING = waiver({
  rule: 'TODO',
  file: 'src/a.ts',
  text: '// TODO later',
});

function gateOf(fields: Record<string, unknown>): Gate {
  return parseLoop(
    {name: 'test', phases: [{id: 'work', gates: [fields]}]},
    'test'
  ).phases[0]!.gates[0]!;
}

describe('the scopes of a waiver', () => {
  it('are listed narrowest first', () => {
    // Arrange: nothing.

    // Act
    const scopes = [...WAIVER_SCOPES];

    // Assert
    expect(scopes).toEqual(['finding', 'file', 'path', 'everywhere']);
  });
});

describe('covers', () => {
  it('lets a one-finding waiver cover the finding with its rule, file and line text', () => {
    // Arrange: the waiver and the finding above.

    // Act
    const covered = covers(ONE_FINDING, 'no-todo', FINDING);

    // Assert
    expect(covered).toBe(true);
  });

  it('lets a one-finding waiver cover a line whose text was cut on a space', () => {
    // Arrange: a gate cuts a long line, and what a waiver names is trimmed when it is recorded.
    const cut = {...FINDING, text: '// TODO later ', rule: ' TODO'};

    // Act
    const covered = covers(ONE_FINDING, 'no-todo', cut);

    // Assert
    expect(covered).toBe(true);
  });

  it('follows the line text when the line number has moved', () => {
    // Arrange
    const moved: Finding = {...FINDING, line: 90};

    // Act
    const covered = covers(ONE_FINDING, 'no-todo', moved);

    // Assert
    expect(covered).toBe(true);
  });

  it('does not let a one-finding waiver cover another line of the same file', () => {
    // Arrange
    const other: Finding = {...FINDING, text: '// TODO something else'};

    // Act
    const covered = covers(ONE_FINDING, 'no-todo', other);

    // Assert
    expect(covered).toBe(false);
  });

  it('does not let a one-finding waiver cover the same line under another rule', () => {
    // Arrange
    const other: Finding = {...FINDING, rule: 'FIXME'};

    // Act
    const covered = covers(ONE_FINDING, 'no-todo', other);

    // Assert
    expect(covered).toBe(false);
  });

  it('does not let a waiver of one gate cover a finding of another', () => {
    // Arrange: the waiver names the gate "no-todo".

    // Act
    const covered = covers(ONE_FINDING, 'no-console', FINDING);

    // Assert
    expect(covered).toBe(false);
  });

  it('lets a one-file waiver cover every finding in that file', () => {
    // Arrange
    const file = waiver({scope: 'file', file: 'src/a.ts'});
    const other: Finding = {...FINDING, text: '// TODO something else'};

    // Act
    const covered = covers(file, 'no-todo', other);

    // Assert
    expect(covered).toBe(true);
  });

  it('does not let a one-file waiver cover a finding in another file', () => {
    // Arrange
    const file = waiver({scope: 'file', file: 'src/a.ts'});
    const other: Finding = {...FINDING, file: 'src/b.ts'};

    // Act
    const covered = covers(file, 'no-todo', other);

    // Assert
    expect(covered).toBe(false);
  });

  it('lets a path waiver cover a finding in a file its pattern matches', () => {
    // Arrange
    const under = waiver({scope: 'path', path: 'src/**'});

    // Act
    const covered = covers(under, 'no-todo', FINDING);

    // Assert
    expect(covered).toBe(true);
  });

  it('does not let a path waiver cover a finding in a file its pattern does not match', () => {
    // Arrange
    const under = waiver({scope: 'path', path: 'docs/**'});

    // Act
    const covered = covers(under, 'no-todo', FINDING);

    // Assert
    expect(covered).toBe(false);
  });

  it('lets an everywhere waiver cover any finding of its gate', () => {
    // Arrange
    const all = waiver({scope: 'everywhere'});

    // Act
    const covered = covers(all, 'no-todo', {...FINDING, file: 'lib/z.ts'});

    // Assert
    expect(covered).toBe(true);
  });
});

describe('setAside', () => {
  it('leaves a finding no waiver covers', () => {
    // Arrange
    const other: Finding = {...FINDING, file: 'src/b.ts'};

    // Act
    const result = setAside([FINDING, other], 'no-todo', [ONE_FINDING]);

    // Assert
    expect(result).toEqual({
      left: [other],
      waived: [{finding: FINDING, waiver: 'w_one'}],
    });
  });

  it('leaves every finding when there is no waiver', () => {
    // Arrange: one finding, no waiver.

    // Act
    const result = setAside([FINDING], 'no-todo', []);

    // Assert
    expect(result).toEqual({left: [FINDING], waived: []});
  });

  it('counts the narrowest waiver when several cover one finding', () => {
    // Arrange
    const all = waiver({id: 'w_all', scope: 'everywhere'});
    const file = waiver({id: 'w_file', scope: 'file', file: 'src/a.ts'});
    const one = {...ONE_FINDING, id: 'w_narrow'};

    // Act
    const result = setAside([FINDING], 'no-todo', [all, file, one]);

    // Assert
    expect(result).toEqual({
      left: [],
      waived: [{finding: FINDING, waiver: 'w_narrow'}],
    });
  });

  it('counts a one-file waiver before a path waiver', () => {
    // Arrange
    const under = waiver({id: 'w_path', scope: 'path', path: 'src/**'});
    const file = waiver({id: 'w_file', scope: 'file', file: 'src/a.ts'});

    // Act
    const result = setAside([FINDING], 'no-todo', [under, file]);

    // Assert
    expect(result.waived).toEqual([{finding: FINDING, waiver: 'w_file'}]);
  });
});

describe('isWaivable', () => {
  it('is true for a grep gate that wants its pattern absent', () => {
    // Arrange
    const gate = gateOf({
      type: 'grep',
      path: 'src/**',
      pattern: 'TODO',
      absent: true,
    });

    // Act
    const waivable = isWaivable(gate);

    // Assert
    expect(waivable).toBe(true);
  });

  it('is false for a grep gate that wants its pattern present', () => {
    // Arrange
    const gate = gateOf({type: 'grep', path: 'src/**', pattern: 'TODO'});

    // Act
    const waivable = isWaivable(gate);

    // Assert
    expect(waivable).toBe(false);
  });

  it('is false for a command gate', () => {
    // Arrange
    const gate = gateOf({type: 'command', run: 'node --version'});

    // Act
    const waivable = isWaivable(gate);

    // Assert
    expect(waivable).toBe(false);
  });
});
