import {describe, expect, it} from 'vitest';

import {errorChain, isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy} from '@lilcaddie/testing';

import {
  ALLOW_GATE_ID,
  DEFAULT_GATE_TIMEOUT_MS,
  PROTECT_GATE_ID,
  checkOutput,
  isEnforced,
  parseLoop,
  wantedRunIn,
} from './definition.js';

function rejection(input: unknown): string {
  const error = thrownBy(() => parseLoop(input, 'test.json'));
  expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
  return errorChain(error);
}

const minimal = {
  name: 'bugfix',
  phases: [{id: 'fix', gates: [{type: 'command', run: 'npm test'}]}],
};

describe('a shell line with a long run of brackets', () => {
  it('is read in time that does not grow with the square of its length', () => {
    const long = `npm test ${')'.repeat(100_000)}x`;
    const began = performance.now();
    wantedRunIn({gates: []}, long);
    expect(performance.now() - began).toBeLessThan(2_000);
  });
});

describe('wantedRunIn', () => {
  const phase = parseLoop(
    {
      name: 'tested',
      phases: [
        {
          id: 'test',
          gates: [
            {type: 'evidence', kind: 'note'},
            {
              type: 'evidence',
              kind: 'test-run',
              observed: true,
              commands: ['npm  test', 'pnpm verify'],
            },
          ],
        },
      ],
    },
    'test'
  ).phases[0] ?? {gates: []};

  it('finds a wanted command, alone, with arguments, or inside a line', () => {
    const hit = {kind: 'test-run', command: 'npm test'};
    expect(wantedRunIn(phase, 'npm test')).toEqual(hit);
    expect(wantedRunIn(phase, '  npm   test -- --run')).toEqual(hit);
    expect(wantedRunIn(phase, 'cd app && npm test | tail -5')).toEqual(hit);
    expect(wantedRunIn(phase, 'git status; pnpm verify')).toEqual({
      kind: 'test-run',
      command: 'pnpm verify',
    });
  });

  it('sees through what commonly stands in front of a command', () => {
    for (const line of [
      'CI=1 npm test',
      'CI=1 NODE_ENV="a b" npm test -- --run',
      'env CI=1 npm test',
      'time npm test',
      'sh -c "npm test"',
      "bash -lc 'cd app && npm test'",
      'cmd /c "npm test"',
      'pwsh -NoProfile -Command "npm test"',
      '(cd app && npm test)',
      'sudo env CI=1 sh -c "npm test"',
    ]) {
      expect(wantedRunIn(phase, line), line).toEqual({
        kind: 'test-run',
        command: 'npm test',
      });
    }
  });

  it('does not take a quoted mention for a run', () => {
    for (const line of [
      'git commit -m "npm test fix"',
      'grep -r "npm test" docs',
      'sh -c "echo npm test"',
      'NPM=1 echo npm test',
    ]) {
      expect(wantedRunIn(phase, line), line).toBeNull();
    }
  });

  it('is not fooled by a longer word, a mention, or a run through lilcaddie', () => {
    expect(wantedRunIn(phase, 'npm testing')).toBeNull();
    expect(wantedRunIn(phase, 'echo npm test')).toBeNull();
    expect(
      wantedRunIn(phase, 'lilcaddie observe --kind test-run -- npm test')
    ).toBeNull();
    expect(wantedRunIn(phase, 'git status')).toBeNull();
  });

  it('is refused on a gate that is not observed', () => {
    expect(
      rejection({
        name: 'tested',
        phases: [
          {
            id: 'test',
            gates: [{type: 'evidence', kind: 'note', commands: ['npm test']}],
          },
        ],
      })
    ).toContain('commands or cwd without "observed": true');
  });
});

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

  it('rejects a grep pattern that its flags make invalid', () => {
    const gate = (flags: string) => ({
      name: 'x',
      phases: [
        {
          id: 'a',
          gates: [{type: 'grep', path: 'src/**', pattern: 'foo\\-bar', flags}],
        },
      ],
    });
    expect(parseLoop(gate(''), 'test.json').name).toBe('x');
    expect(rejection(gate('u'))).toMatch(
      /not a valid regular expression with the flags "u"/
    );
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
    const error = thrownBy(() => parseLoop(null, '.lilcaddie/loops/bad.json'));
    expect(errorChain(error)).toMatch(/^\.lilcaddie\/loops\/bad\.json: /);
  });
});

describe('parseLoop: what was added without disturbing what was there', () => {
  it('hashes a loop exactly as it did before gates had a mode', () => {
    const loop = parseLoop(
      {
        name: 'bugfix',
        phases: [
          {
            id: 'reproduce',
            instructions: 'x',
            gates: [
              {type: 'command', run: 'npm test', expectExit: 1},
              {type: 'evidence', kind: 'reproduction'},
            ],
          },
          {
            id: 'fix',
            protect: ['test/**'],
            gates: [
              {type: 'command', run: 'npm test'},
              {type: 'grep', path: 'src/**', pattern: 'TODO', absent: true},
              {type: 'file', path: 'a.md'},
              {type: 'approval'},
              {type: 'artifact', name: 'report'},
              {type: 'custom', name: 'x'},
            ],
            onFail: {retry: 3, then: 'escalate'},
            outputs: {summary: {type: 'string'}},
          },
        ],
      },
      't'
    );
    expect(loop.hash).toBe('34114af0e0075d28');
  });

  it('turns `allow` into a scope gate, as `protect` becomes an unchanged gate', () => {
    const phase = parseLoop(
      {name: 'l', phases: [{id: 'build', allow: ['src/**', 'test/**']}]},
      'test.json'
    ).phases[0];
    expect(phase?.gates).toEqual([
      {type: 'scope', paths: ['src/**', 'test/**'], id: ALLOW_GATE_ID},
    ]);
  });

  it('enforces a gate unless it says observe', () => {
    const [enforced, observed] =
      parseLoop(
        {
          name: 'l',
          phases: [
            {
              id: 'p',
              gates: [
                {type: 'file', path: 'a'},
                {type: 'file', path: 'b', mode: 'observe'},
              ],
            },
          ],
        },
        'test.json'
      ).phases[0]?.gates ?? [];
    expect(enforced === undefined ? null : isEnforced(enforced)).toBe(true);
    expect(observed === undefined ? null : isEnforced(observed)).toBe(false);
  });

  it('refuses an approval that only observes: it would wait for nobody', () => {
    expect(
      rejection({
        name: 'l',
        phases: [{id: 'p', gates: [{type: 'approval', mode: 'observe'}]}],
      })
    ).toContain('an approval gate is in observe mode');
  });

  it('refuses options for an observed run on evidence that is not observed', () => {
    expect(
      rejection({
        name: 'l',
        phases: [
          {
            id: 'p',
            gates: [{type: 'evidence', kind: 'test-run', fresh: false}],
          },
        ],
      })
    ).toContain('without "observed": true');
  });

  it('refuses an empty allow list, which would forbid every change', () => {
    expect(rejection({name: 'l', phases: [{id: 'p', allow: []}]})).toContain(
      'allow'
    );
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

  it('refuses a number that is not finite, which would be stored as null', () => {
    const specs = parse({count: {type: 'number'}});
    expect(checkOutput(specs['count']!, Number.NaN)).toBe(
      'must be a finite number, got NaN'
    );
    expect(checkOutput(specs['count']!, Infinity)).toBe(
      'must be a finite number, got Infinity'
    );
  });

  it('does not coerce: the string "true" is not a boolean', () => {
    const specs = parse({done: {type: 'boolean'}});
    expect(checkOutput(specs['done']!, 'true')).toMatch(/must be a boolean/);
    expect(checkOutput(specs['done']!, null)).toMatch(/must be a boolean/);
    expect(checkOutput(specs['done']!, undefined)).toMatch(/must be a boolean/);
  });
});

describe('a gate marked as a quick check', () => {
  const marked = (gate: Record<string, unknown>) => ({
    name: 'x',
    phases: [{id: 'build', gates: [{id: 'marked', quick: true, ...gate}]}],
  });

  it('is accepted on a grep gate that wants its pattern absent', () => {
    // Arrange
    const input = marked({
      type: 'grep',
      path: 'src/**',
      pattern: 'TODO',
      absent: true,
    });

    // Act
    const loop = parseLoop(input, 'test.json');

    // Assert
    expect(loop.phases[0]!.gates[0]).toMatchObject({id: 'marked', quick: true});
  });

  it('is refused on a grep gate that wants its pattern present, naming the gate', () => {
    // Arrange
    const input = marked({type: 'grep', path: 'src/**', pattern: 'TODO'});

    // Act
    const message = rejection(input);

    // Assert
    expect(message).toContain(
      'gate "marked" of phase "build" is marked quick, but only a grep gate with "absent": true can be judged from a list of files.'
    );
  });

  it('is refused on a command gate, naming the gate', () => {
    // Arrange
    const input = marked({type: 'command', run: 'npm test'});

    // Act
    const message = rejection(input);

    // Assert
    expect(message).toContain(
      'gate "marked" of phase "build" is marked quick, but only a grep gate with "absent": true can be judged from a list of files.'
    );
  });
});

describe('a phase whose onFail goes to another phase', () => {
  it('refuses the loop, naming the phase and the later phase it would go to', () => {
    // Arrange
    const input = {
      name: 'x',
      phases: [
        {id: 'plan'},
        {id: 'build', onFail: {then: {goto: 'ship'}}},
        {id: 'ship'},
      ],
    };

    // Act
    const said = rejection(input);

    // Assert
    expect(said).toContain('"build"');
    expect(said).toContain('"ship"');
  });

  it('refuses the loop when the later phase is the one just after it', () => {
    // Arrange
    const input = {
      name: 'x',
      phases: [{id: 'a', onFail: {retry: 1, then: {goto: 'b'}}}, {id: 'b'}],
    };

    // Act
    const said = rejection(input);

    // Assert
    expect(said).toContain('"a"');
    expect(said).toContain('"b"');
  });

  it('accepts a goto to the same phase', () => {
    // Arrange
    const input = {
      name: 'x',
      phases: [{id: 'a'}, {id: 'b', onFail: {then: {goto: 'b'}}}],
    };

    // Act
    const loop = parseLoop(input, 'test.json');

    // Assert
    expect(loop.phases[1]?.onFail).toEqual({then: {goto: 'b'}});
  });

  it('accepts a goto to the first phase from the last', () => {
    // Arrange
    const input = {
      name: 'x',
      phases: [{id: 'a'}, {id: 'b'}, {id: 'c', onFail: {then: {goto: 'a'}}}],
    };

    // Act
    const loop = parseLoop(input, 'test.json');

    // Assert
    expect(loop.phases[2]?.onFail).toEqual({then: {goto: 'a'}});
  });
});
