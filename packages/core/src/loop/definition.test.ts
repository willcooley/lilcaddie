import {describe, expect, it} from 'vitest';

import {errorChain, isLooprigError} from '@looprig/shared';
import {thrownBy} from '@looprig/testing';

import {
  DEFAULT_GATE_TIMEOUT_MS,
  PROTECT_GATE_ID,
  checkOutput,
  parseLoop,
} from './definition.js';

/** Asserts `input` is rejected as an invalid definition; returns the message. */
function rejection(input: unknown): string {
  const error = thrownBy(() => parseLoop(input, 'test.json'));
  expect(isLooprigError(error, 'E_INVALID_DEFINITION')).toBe(true);
  return errorChain(error);
}

const minimal = {
  name: 'bugfix',
  phases: [{id: 'fix', gates: [{type: 'command', run: 'npm test'}]}],
};

describe('parseLoop', () => {
  it('fills in defaults so the rest of the engine never handles absence', () => {
    const loop = parseLoop(minimal, 'test.json');
    expect(loop.version).toBe('1');
    expect(loop.description).toBe('');
    expect(loop.budget).toEqual({});
    const phase = loop.phases[0]!;
    expect(phase.title).toBe('fix');
    expect(phase.instructions).toBe('');
    expect(phase.protect).toEqual([]);
    expect(phase.gates).toEqual([
      {
        type: 'command',
        id: 'command:npm test',
        run: 'npm test',
        expectExit: 0,
        timeoutMs: DEFAULT_GATE_TIMEOUT_MS,
        tailLines: 40,
      },
    ]);
  });

  it('normalizes a single glob and a numeric version', () => {
    const loop = parseLoop(
      {
        name: 'docs',
        version: 2,
        phases: [{id: 'write', gates: [{type: 'file', path: 'docs/*.md'}]}],
      },
      'test.json'
    );
    expect(loop.version).toBe('2');
    expect(loop.phases[0]!.gates[0]).toMatchObject({path: ['docs/*.md']});
  });

  it('turns required outputs and protected paths into implicit gates', () => {
    const loop = parseLoop(
      {
        name: 'triage',
        phases: [
          {
            id: 'classify',
            protect: ['test/**'],
            outputs: {
              kind: {enum: ['bug', 'feature']},
              notes: {required: false},
            },
          },
        ],
      },
      'test.json'
    );
    expect(loop.phases[0]!.gates).toEqual([
      {type: 'output', key: 'kind', id: 'output:kind'},
      {type: 'unchanged', paths: ['test/**'], id: PROTECT_GATE_ID},
    ]);
  });

  it('hashes behaviour, not provenance', () => {
    const a = parseLoop(minimal, 'a.json');
    const b = parseLoop(structuredClone(minimal), 'somewhere/else.json');
    expect(a.hash).toBe(b.hash);
    expect(a.hash).toMatch(/^[0-9a-f]{16}$/);

    const changed = structuredClone(minimal);
    changed.phases[0]!.gates[0]!.run = 'npm run test:all';
    expect(parseLoop(changed, 'a.json').hash).not.toBe(a.hash);
  });

  it('gives the same hash whether a default is written out or omitted', () => {
    const explicit = structuredClone(minimal) as Record<string, unknown>;
    explicit['version'] = '1';
    explicit['description'] = '';
    expect(parseLoop(explicit, 'a.json').hash).toBe(
      parseLoop(minimal, 'a.json').hash
    );
  });

  it.each([
    ['null', null],
    ['a string', 'bugfix'],
    ['an array', []],
    ['no phases', {name: 'x'}],
    ['an empty phase list', {name: 'x', phases: []}],
    ['an uppercase name', {name: 'BugFix', phases: [{id: 'a'}]}],
  ])('rejects %s', (_, input) => {
    expect(rejection(input)).toMatch(/the loop definition is invalid/);
  });

  it('names the offending field so the author can find it', () => {
    const message = rejection({
      name: 'x',
      phases: [{id: 'a', gates: [{type: 'command'}]}],
    });
    expect(message).toMatch(/phases\[0\]\.gates\[0\]\.run|phases.*gates.*run/);
  });

  it('rejects unknown keys instead of silently ignoring a typo', () => {
    // `gate` for `gates` would otherwise produce a phase with no exit checks,
    // which passes instantly — the most dangerous kind of silent default.
    const message = rejection({
      name: 'x',
      phases: [{id: 'a', gate: [{type: 'approval'}]}],
    });
    expect(message).toMatch(/gate/);
  });

  it('rejects an unknown gate type', () => {
    rejection({name: 'x', phases: [{id: 'a', gates: [{type: 'vibes'}]}]});
  });

  it('rejects a pattern that is not a valid regular expression', () => {
    const message = rejection({
      name: 'x',
      phases: [
        {id: 'a', gates: [{type: 'grep', path: 'src/**', pattern: '('}]},
      ],
    });
    expect(message).toMatch(/not a valid regular expression/);
  });

  it('rejects the stateful g flag on grep gates', () => {
    rejection({
      name: 'x',
      phases: [
        {
          id: 'a',
          gates: [{type: 'grep', path: 'src/**', pattern: 'x', flags: 'g'}],
        },
      ],
    });
  });

  it('rejects budgets and timeouts beyond their ceilings', () => {
    rejection({
      name: 'x',
      budget: {maxIterations: 100_000},
      phases: [{id: 'a'}],
    });
    rejection({
      name: 'x',
      phases: [
        {
          id: 'a',
          gates: [{type: 'command', run: 'x', timeoutMs: 999_999_999}],
        },
      ],
    });
    rejection({name: 'x', phases: [{id: 'a', onFail: {retry: -1}}]});
  });

  it('rejects duplicate phase ids', () => {
    expect(rejection({name: 'x', phases: [{id: 'a'}, {id: 'a'}]})).toMatch(
      /two phases share the id "a"/
    );
  });

  it('rejects a goto to a phase that does not exist, listing the real ones', () => {
    const message = rejection({
      name: 'x',
      phases: [{id: 'a'}, {id: 'b', onFail: {then: {goto: 'nowhere'}}}],
    });
    expect(message).toMatch(/unknown phase "nowhere"/);
    expect(message).toMatch(/Use one of: a, b/);
  });

  it('accepts a goto to an earlier phase', () => {
    const loop = parseLoop(
      {
        name: 'x',
        phases: [{id: 'a'}, {id: 'b', onFail: {retry: 1, then: {goto: 'a'}}}],
      },
      'test.json'
    );
    expect(loop.phases[1]!.onFail).toEqual({retry: 1, then: {goto: 'a'}});
  });

  it('rejects two gates that would record results under one id', () => {
    const message = rejection({
      name: 'x',
      phases: [
        {
          id: 'a',
          gates: [
            {type: 'command', run: 'npm test'},
            {type: 'command', run: 'npm test', expectExit: 1},
          ],
        },
      ],
    });
    expect(message).toMatch(/two gates share the id "command:npm test"/);
  });

  it('rejects an explicit gate that collides with an implicit one', () => {
    rejection({
      name: 'x',
      phases: [
        {
          id: 'a',
          outputs: {kind: {}},
          gates: [{type: 'output', key: 'kind'}],
        },
      ],
    });
  });

  it('rejects an output gate for an output the phase never declares', () => {
    expect(
      rejection({
        name: 'x',
        phases: [{id: 'a', gates: [{type: 'output', key: 'kind'}]}],
      })
    ).toMatch(/does not declare/);
  });

  it('rejects an enum whose values contradict the declared type', () => {
    expect(
      rejection({
        name: 'x',
        phases: [{id: 'a', outputs: {count: {type: 'number', enum: ['one']}}}],
      })
    ).toMatch(/declared as number but its enum contains "one"/);
  });

  it('rejects a pattern on a non-string output', () => {
    rejection({
      name: 'x',
      phases: [{id: 'a', outputs: {count: {type: 'number', pattern: '^1'}}}],
    });
  });

  it('prefixes every error with where the definition came from', () => {
    const error = thrownBy(() => parseLoop(null, '.looprig/loops/bad.json'));
    expect(errorChain(error)).toMatch(/^\.looprig\/loops\/bad\.json: /);
  });
});

describe('checkOutput', () => {
  const parse = (outputs: Record<string, unknown>) =>
    parseLoop({name: 'x', phases: [{id: 'a', outputs}]}, 't').phases[0]!
      .outputs;

  it('accepts a value of the declared type', () => {
    const specs = parse({
      kind: {enum: ['bug', 'feature']},
      count: {type: 'number'},
      done: {type: 'boolean'},
      ticket: {pattern: '^[A-Z]+-\\d+$'},
    });
    expect(checkOutput(specs['kind']!, 'bug')).toBeNull();
    expect(checkOutput(specs['count']!, 0)).toBeNull();
    expect(checkOutput(specs['done']!, false)).toBeNull();
    expect(checkOutput(specs['ticket']!, 'ENG-42')).toBeNull();
  });

  it('says what is wrong and what was received', () => {
    const specs = parse({
      kind: {enum: ['bug', 'feature']},
      count: {type: 'number'},
      ticket: {pattern: '^[A-Z]+-\\d+$'},
    });
    expect(checkOutput(specs['kind']!, 'chore')).toBe(
      'must be one of "bug", "feature", got "chore"'
    );
    expect(checkOutput(specs['count']!, '3')).toBe('must be a number, got "3"');
    expect(checkOutput(specs['ticket']!, 'eng-42')).toMatch(/must match/);
  });

  it('does not coerce: the string "true" is not a boolean', () => {
    const specs = parse({done: {type: 'boolean'}});
    expect(checkOutput(specs['done']!, 'true')).toMatch(/must be a boolean/);
    expect(checkOutput(specs['done']!, null)).toMatch(/must be a boolean/);
    expect(checkOutput(specs['done']!, undefined)).toMatch(/must be a boolean/);
  });
});
