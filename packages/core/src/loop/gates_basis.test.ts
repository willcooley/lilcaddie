import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {hashFiles, newId, sha256} from '@lilcaddie/shared';
import {exitWith, writeFixture} from '@lilcaddie/testing';

import {latestGateBases} from '../engine/residue.js';
import {gateResults} from '../store/schema.js';
import {openStore} from '../store/store.js';
import {parseLoop, type GateType, type Phase} from './definition.js';
import {
  GATE_BASES,
  evaluateGates,
  execCommand,
  instructionsLine,
  type GateContext,
  type GateRegistry,
  type GateResult,
} from './gates.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-gates-basis-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

function phaseOf(fields: Record<string, unknown>): Phase {
  const phase = parseLoop(
    {name: 'test', phases: [{id: 'work', ...fields}]},
    'test'
  ).phases[0];
  if (phase === undefined) throw new Error('no phase');
  return phase;
}

/** The result of the one gate of this type that the phase's fields give it. */
async function judged(
  type: GateType,
  fields: Record<string, unknown>,
  overrides: Partial<GateContext> = {},
  registry: GateRegistry = {}
): Promise<GateResult> {
  const phase = phaseOf(fields);
  const context: GateContext = {
    root,
    phase,
    exec: (command, options) => execCommand(root, command, options),
    evidence: () => [],
    outputs: () => ({}),
    approvals: () => [],
    approvalProblems: () => [],
    artifact: () => null,
    phaseSnapshot: () => ({}),
    fingerprint: () => null,
    changes: () => null,
    runChanges: () => null,
    memories: () => [],
    instructions: () => null,
    wrote: () => undefined,
    ...overrides,
  };
  const results = await evaluateGates(context, phase.gates, registry);
  const result = results.find(each => each.type === type);
  if (result === undefined) throw new Error(`no ${type} gate was judged`);
  return result;
}

const FINGERPRINT = 'f'.repeat(16);

describe('the words a basis may be', () => {
  it('are observed, reported, exit-code, files and approval', () => {
    // Arrange
    const expected = ['observed', 'reported', 'exit-code', 'files', 'approval'];

    // Act
    const bases: unknown = GATE_BASES;

    // Assert
    expect(bases).toEqual(expected);
  });
});

describe('a command gate', () => {
  const fields = {gates: [{type: 'command', id: 'tests', run: exitWith(0)}]};

  it('that passes on the exit code alone says it was judged by exit code only', async () => {
    // Arrange
    const type = 'command';

    // Act
    const result = await judged(type, fields);

    // Assert
    expect(result.pass).toBe(true);
    expect(result.message).toContain('`exit 0` exited 0.');
    expect(result.message).toContain('exit code only');
  });

  it('that passes states the basis exit-code in its evidence', async () => {
    // Arrange
    const type = 'command';

    // Act
    const result = await judged(type, fields);

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('exit-code');
  });

  it('that fails states the basis exit-code in its evidence too', async () => {
    // Arrange
    const failing = {gates: [{type: 'command', id: 'tests', run: exitWith(3)}]};

    // Act
    const result = await judged('command', failing);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.evidence['basis']).toBe('exit-code');
  });
});

describe('an evidence gate', () => {
  it('that counts records the agent recorded states the basis reported', async () => {
    // Arrange
    const fields = {gates: [{type: 'evidence', kind: 'review'}]};
    const records = [{id: 1, source: 'reported'} as const];

    // Act
    const result = await judged('evidence', fields, {evidence: () => records});

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('reported');
  });

  it('that counts runs lilcaddie observed states the basis observed', async () => {
    // Arrange
    const fields = {
      gates: [
        {
          type: 'evidence',
          kind: 'test-run',
          observed: true,
          fresh: false,
          commands: [exitWith(0)],
        },
      ],
    };
    const records = [
      {id: 1, source: 'observed', command: exitWith(0), exitCode: 0} as const,
    ];

    // Act
    const result = await judged('evidence', fields, {evidence: () => records});

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('observed');
  });
});

describe('an output gate', () => {
  it('states the basis reported, the value being the agent’s', async () => {
    // Arrange
    const fields = {outputs: {kind: {enum: ['bug', 'feature']}}};

    // Act
    const result = await judged('output', fields, {
      outputs: () => ({kind: 'bug'}),
    });

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('reported');
  });
});

describe('an approval gate', () => {
  it('states the basis approval', async () => {
    // Arrange
    const fields = {gates: [{type: 'approval'}]};

    // Act
    const result = await judged('approval', fields, {
      approvals: () => [{id: 1, by: 'ada'}],
    });

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('approval');
  });
});

describe('a gate that judges the content of files states the basis files', () => {
  it('as a file gate', async () => {
    // Arrange
    write('README.md', '# Read me\n');
    const fields = {gates: [{type: 'file', path: 'README.md'}]};

    // Act
    const result = await judged('file', fields);

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('files');
  });

  it('as a grep gate', async () => {
    // Arrange
    write('src/a.ts', 'export const a = 1;\n');
    const fields = {
      gates: [{type: 'grep', path: 'src/**', pattern: 'TODO', absent: true}],
    };

    // Act
    const result = await judged('grep', fields);

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('files');
  });

  it('as an unchanged gate', async () => {
    // Arrange
    write('test/a.test.ts', 'export const a = 1;\n');
    const fields = {protect: ['test/**']};
    const snapshot = {protect: hashFiles(root, ['test/**'])};

    // Act
    const result = await judged('unchanged', fields, {
      phaseSnapshot: () => snapshot,
    });

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('files');
  });

  it('as a scope gate', async () => {
    // Arrange
    const fields = {allow: ['src/**']};

    // Act
    const result = await judged('scope', fields, {
      changes: () => ['src/a.ts'],
    });

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('files');
  });

  it('as an artifact gate', async () => {
    // Arrange
    write('docs/report.md', 'report v1');
    const fields = {gates: [{type: 'artifact', name: 'run-report'}]};
    const record = {path: 'docs/report.md', sha256: sha256('report v1')};

    // Act
    const result = await judged('artifact', fields, {artifact: () => record});

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('files');
  });

  it('as an instructed gate', async () => {
    // Arrange
    write('docs/review.md', `${instructionsLine(FINGERPRINT)}\nNo findings.\n`);
    const fields = {
      reviewer: {
        template: 'instructions',
        spec: 'docs/spec.md',
        document: 'docs/review.md',
      },
      gates: [{type: 'instructed'}],
    };
    const issued = {
      path: 'docs/instructions.md',
      fingerprint: FINGERPRINT,
      unedited: true,
      now: {fingerprint: FINGERPRINT},
      document: 'docs/review.md',
    };

    // Act
    const result = await judged('instructed', fields, {
      instructions: () => issued,
    });

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('files');
  });
});

describe('a custom gate that states its own basis', () => {
  it('keeps the basis it stated', async () => {
    // Arrange
    const fields = {gates: [{type: 'custom', name: 'asked'}]};
    const registry: GateRegistry = {
      asked: () => ({
        pass: true,
        message: 'The agent said so.',
        evidence: {basis: 'reported'},
      }),
    };

    // Act
    const result = await judged('custom', fields, {}, registry);

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['basis']).toBe('reported');
  });
});

describe('a gate that could not judge states the basis not-judged', () => {
  it('as a built-in gate that threw', async () => {
    // Arrange
    const fields = {gates: [{type: 'approval'}]};
    const approvals = (): never => {
      throw new Error('The record of approvals cannot be read.');
    };

    // Act
    const result = await judged('approval', fields, {approvals});

    // Assert
    expect(result.pass).toBe(false);
    expect(result.evidence['basis']).toBe('not-judged');
  });

  it('as a command gate whose command could not be run', async () => {
    // Arrange
    const fields = {
      gates: [
        {type: 'command', id: 'tests', run: 'nothing-here', expectExit: 1},
      ],
    };
    const exec = (): Promise<{
      code: number;
      timedOut: boolean;
      output: string;
    }> =>
      Promise.resolve({
        code: 127,
        timedOut: false,
        output: 'nothing-here: command not found',
      });

    // Act
    const result = await judged('command', fields, {exec});

    // Assert
    expect(result.pass).toBe(false);
    expect(result.evaluated).toBe(false);
    expect(result.evidence['basis']).toBe('not-judged');
  });

  it('as a custom gate that is not registered', async () => {
    // Arrange
    const fields = {gates: [{type: 'custom', name: 'nobody'}]};

    // Act
    const result = await judged('custom', fields, {}, {});

    // Assert
    expect(result.pass).toBe(false);
    expect(result.evidence['basis']).toBe('not-judged');
  });

  it('as a custom gate that says it did not evaluate, whatever basis it stated', async () => {
    // Arrange
    const fields = {gates: [{type: 'custom', name: 'unsure'}]};
    const registry: GateRegistry = {
      unsure: () => ({
        pass: false,
        evaluated: false,
        message: 'The suite could not be started.',
        evidence: {basis: 'exit-code'},
      }),
    };

    // Act
    const result = await judged('custom', fields, {}, registry);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.evaluated).toBe(false);
    expect(result.message).toBe('The suite could not be started.');
    expect(result.evidence['basis']).toBe('not-judged');
  });

  it('as a custom gate that answered something other than a result', async () => {
    // Arrange
    const fields = {gates: [{type: 'custom', name: 'odd'}]};
    const registry: GateRegistry = {odd: () => ({verdict: 'yes'})};

    // Act
    const result = await judged('custom', fields, {}, registry);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.evidence['basis']).toBe('not-judged');
  });
});

/** How deep the nested evidence is: deeper than its canonical form can be written. */
const TOO_DEEP = 100_000;

/** Evidence nested `depth` objects deep, which cannot be recorded. */
function nested(depth: number): Record<string, unknown> {
  let value: Record<string, unknown> = {};
  for (let level = 0; level < depth; level++) value = {inner: value};
  return value;
}

describe('a gate whose evidence is too large to record', () => {
  it('keeps the basis it stated beside what is recorded in place of the evidence', async () => {
    // Arrange
    const fields = {gates: [{type: 'custom', name: 'vast'}]};
    const registry: GateRegistry = {
      vast: () => ({
        pass: true,
        message: 'The agent said so.',
        evidence: {basis: 'reported', detail: nested(TOO_DEEP)},
      }),
    };

    // Act
    const result = await judged('custom', fields, {}, registry);

    // Assert
    expect(result.pass).toBe(true);
    expect(Object.keys(result.evidence).sort()).toEqual([
      'basis',
      'unrecorded',
    ]);
    expect(result.evidence['basis']).toBe('reported');
    expect(typeof result.evidence['unrecorded']).toBe('string');
  });
});

interface BuiltInCase {
  readonly name: string;
  readonly type: GateType;
  readonly fields: Record<string, unknown>;
  readonly overrides: Partial<GateContext>;
  /** The files the gate reads, written before it is judged. */
  readonly files: Readonly<Record<string, string>>;
  readonly basis: string;
}

const BUILT_IN_CASES: readonly BuiltInCase[] = [
  {
    name: 'a command gate',
    type: 'command',
    fields: {gates: [{type: 'command', id: 'tests', run: exitWith(0)}]},
    overrides: {},
    files: {},
    basis: 'exit-code',
  },
  {
    name: 'an evidence gate counting records the agent recorded',
    type: 'evidence',
    fields: {gates: [{type: 'evidence', kind: 'review'}]},
    overrides: {evidence: () => [{id: 1, source: 'reported'} as const]},
    files: {},
    basis: 'reported',
  },
  {
    name: 'an evidence gate counting runs lilcaddie observed',
    type: 'evidence',
    fields: {
      gates: [
        {
          type: 'evidence',
          kind: 'test-run',
          observed: true,
          fresh: false,
          commands: [exitWith(0)],
        },
      ],
    },
    overrides: {
      evidence: () => [
        {
          id: 1,
          source: 'observed',
          command: exitWith(0),
          exitCode: 0,
        } as const,
      ],
    },
    files: {},
    basis: 'observed',
  },
  {
    name: 'an output gate',
    type: 'output',
    fields: {outputs: {kind: {enum: ['bug', 'feature']}}},
    overrides: {outputs: () => ({kind: 'bug'})},
    files: {},
    basis: 'reported',
  },
  {
    name: 'an approval gate',
    type: 'approval',
    fields: {gates: [{type: 'approval'}]},
    overrides: {approvals: () => [{id: 1, by: 'ada'}]},
    files: {},
    basis: 'approval',
  },
  {
    name: 'a file gate',
    type: 'file',
    fields: {gates: [{type: 'file', path: 'README.md'}]},
    overrides: {},
    files: {'README.md': '# Read me\n'},
    basis: 'files',
  },
  {
    name: 'a grep gate',
    type: 'grep',
    fields: {
      gates: [{type: 'grep', path: 'src/**', pattern: 'TODO', absent: true}],
    },
    overrides: {},
    files: {'src/a.ts': 'export const a = 1;\n'},
    basis: 'files',
  },
  {
    name: 'an unchanged gate',
    type: 'unchanged',
    fields: {protect: ['test/**']},
    overrides: {
      phaseSnapshot: () => ({
        protect: {'test/a.test.ts': sha256('export const a = 1;\n')},
      }),
    },
    files: {'test/a.test.ts': 'export const a = 1;\n'},
    basis: 'files',
  },
  {
    name: 'a scope gate',
    type: 'scope',
    fields: {allow: ['src/**']},
    overrides: {changes: () => ['src/a.ts']},
    files: {},
    basis: 'files',
  },
  {
    name: 'an artifact gate',
    type: 'artifact',
    fields: {gates: [{type: 'artifact', name: 'run-report'}]},
    overrides: {
      artifact: () => ({path: 'docs/report.md', sha256: sha256('report v1')}),
    },
    files: {'docs/report.md': 'report v1'},
    basis: 'files',
  },
  {
    name: 'an instructed gate',
    type: 'instructed',
    fields: {
      reviewer: {
        template: 'instructions',
        spec: 'docs/spec.md',
        document: 'docs/review.md',
      },
      gates: [{type: 'instructed'}],
    },
    overrides: {
      instructions: () => ({
        path: 'docs/instructions.md',
        fingerprint: FINGERPRINT,
        unedited: true,
        now: {fingerprint: FINGERPRINT},
        document: 'docs/review.md',
      }),
    },
    files: {
      'docs/review.md': `${instructionsLine(FINGERPRINT)}\nNo findings.\n`,
    },
    basis: 'files',
  },
];

describe('the basis the residue gives a stored result of a built-in gate that states none', () => {
  it.each(BUILT_IN_CASES.map(each => [each.name, each] as const))(
    'is the basis %s states when it judges',
    async (_, {type, fields, overrides, files, basis}) => {
      // Arrange
      for (const [file, content] of Object.entries(files)) write(file, content);
      const result = await judged(type, fields, overrides);
      const loop = parseLoop(
        {name: 'test', phases: [{id: 'work', ...fields}]},
        'test'
      );
      const runId = newId('run');
      const store = openStore(
        path.join(root, '.lilcaddie', 'state', 'lilcaddie.db')
      );
      try {
        store.db
          .insert(gateResults)
          .values({
            runId,
            phase: 'work',
            attempt: 0,
            gate: result.gate,
            pass: true,
            message: 'Passed, in a version that stated no basis.',
            evidence: '{}',
            eventSeq: 1,
            createdAt: '2026-01-10T12:00:00.000Z',
          })
          .run();

        // Act
        const given = latestGateBases(
          store.db,
          runId,
          loop
        )('work', result.gate);

        // Assert
        expect(result.evidence['basis']).toBe(basis);
        expect(given).toBe(basis);
      } finally {
        store.close();
      }
    }
  );
});
