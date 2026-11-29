import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {hashFiles, isLooprigError, sha256} from '@looprig/shared';

import {
  allowLongTests,
  exitWith,
  printEnv,
  printFile,
  printThenExit,
  sleepFor,
  writeFixture,
} from '@looprig/testing';
import {parseLoop, type Phase} from './definition.js';
import {
  TIMEOUT_EXIT_CODE,
  evaluateGates,
  execCommand,
  type GateContext,
  type GateRegistry,
  type GateResult,
} from './gates.js';

// Command gates run shell commands, some of them until they are timed out.
allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-gates-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

/** Builds a one-phase loop from raw phase fields and returns the phase. */
function phaseOf(fields: Record<string, unknown>): Phase {
  return parseLoop({name: 'test', phases: [{id: 'work', ...fields}]}, 'test')
    .phases[0]!;
}

/** A context backed by the real filesystem and real commands. */
function contextFor(
  phase: Phase,
  overrides: Partial<GateContext> = {}
): GateContext {
  return {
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
    memories: () => [],
    ...overrides,
  };
}

async function run(
  fields: Record<string, unknown>,
  overrides: Partial<GateContext> = {},
  registry: GateRegistry = {}
): Promise<GateResult[]> {
  const phase = phaseOf(fields);
  return evaluateGates(contextFor(phase, overrides), phase.gates, registry);
}

async function only(
  fields: Record<string, unknown>,
  overrides: Partial<GateContext> = {},
  registry: GateRegistry = {}
): Promise<GateResult> {
  const results = await run(fields, overrides, registry);
  expect(results).toHaveLength(1);
  return results[0]!;
}

// Commands come from @looprig/testing, which explains why no test here
// launches `node`.
const exit = exitWith;

describe('execCommand', () => {
  it('reports the exit code and captures both streams', async () => {
    const result = await execCommand(
      root,
      'echo to-stdout&& echo to-stderr 1>&2&& exit 3'
    );
    expect(result.code).toBe(3);
    expect(result.timedOut).toBe(false);
    expect(result.output).toContain('to-stdout');
    expect(result.output).toContain('to-stderr');
  });

  it('runs in the repository root, or a directory inside it', async () => {
    write('sub/marker.txt', 'x');
    // Each command drops a file where it runs; where the files land is the
    // evidence of the working directory.
    await execCommand(root, 'echo here> at-root.txt');
    await execCommand(root, 'echo here> in-sub.txt', {cwd: 'sub'});
    expect(fs.existsSync(path.join(root, 'at-root.txt'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'sub', 'in-sub.txt'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'in-sub.txt'))).toBe(false);
  });

  it('refuses a working directory outside the repository', async () => {
    let caught: unknown;
    try {
      await execCommand(root, exit(0), {cwd: '..'});
    } catch (error) {
      caught = error;
    }
    expect(isLooprigError(caught, 'E_INVALID_INPUT')).toBe(true);
  });

  it('kills a command that outlives its timeout, and everything it started', async () => {
    const started = performance.now();
    const result = await execCommand(root, sleepFor(60), {timeoutMs: 500});
    expect(result.timedOut).toBe(true);
    expect(result.code).toBe(TIMEOUT_EXIT_CODE);
    expect(result.output).toMatch(/timed out after 500ms/);
    expect(performance.now() - started).toBeLessThan(20_000);
    // Regression: the command runs under a shell, so the real process is a
    // grandchild. Killing only the shell left it running for the full 60s,
    // holding this directory open, which makes the removal below fail on
    // Windows. Succeeding here means the whole tree is gone.
    expect(() => {
      fs.rmSync(root, {recursive: true});
    }).not.toThrow();
  });

  it('marks gate commands so they can tell they run under looprig', async () => {
    const result = await execCommand(root, printEnv('LOOPRIG_GATE'));
    expect(result.output.trim()).toBe('1');
  });

  it('reports a command that does not exist as a failure, not a throw', async () => {
    const result = await execCommand(root, 'looprig-no-such-command-xyz');
    expect(result.code).not.toBe(0);
    expect(result.timedOut).toBe(false);
  });

  it('bounds captured output, keeping the end', async () => {
    write('big.txt', `${'x'.repeat(200_000)}THE-END`);
    const result = await execCommand(root, printFile('big.txt'));
    expect(result.code).toBe(0);
    expect(result.output.length).toBeLessThanOrEqual(64_000);
    expect(result.output).toMatch(/earlier output truncated/);
    expect(result.output.endsWith('THE-END')).toBe(true);
  });
});

describe('command gate', () => {
  it('passes on the expected exit code', async () => {
    const result = await only({gates: [{type: 'command', run: exit(0)}]});
    expect(result).toMatchObject({pass: true, type: 'command'});
  });

  it('fails on any other exit code, with the output and what to do', async () => {
    const result = await only({
      gates: [{type: 'command', run: printThenExit('3 tests failed', 1)}],
    });
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/exited 1 \(expected 0\)/);
    expect(result.message).toMatch(/fix the cause, not the check/);
    expect(result.message).toContain('3 tests failed');
    expect(result.evidence).toMatchObject({exit: 1, timedOut: false});
  });

  it('can require a failure: a reproduction must exit non-zero', async () => {
    const gates = (code: number) => ({
      gates: [{type: 'command', run: exit(code), expectExit: 1}],
    });
    expect((await only(gates(1))).pass).toBe(true);
    expect((await only(gates(0))).pass).toBe(false);
  });

  it('a command that never started does not meet a gate that expects a failing exit', async () => {
    // "The test fails first", "the scanner finds nothing": each would be
    // met by a missing program, which also does not exit 0.
    const gates = {
      gates: [
        {type: 'command', run: 'looprig-no-such-program-xyz', expectExit: 1},
      ],
    };
    const missing = await only(gates);
    expect(missing).toMatchObject({pass: false, evaluated: false});
    expect(missing.message).toContain('could not be run');
    // The same for a runner that did not answer, and a shell's own code.
    for (const result of [
      {code: 1, timedOut: false, output: '[could not run]', ran: false},
      {code: 127, timedOut: false, output: 'sh: 1: nosuch: not found'},
    ]) {
      const unreached = await only(
        {gates: [{type: 'command', run: 'x', expectExit: result.code}]},
        {exec: () => Promise.resolve(result)}
      );
      expect(unreached).toMatchObject({pass: false, evaluated: false});
    }
    // A command that ran and failed is still what such a gate asks for.
    expect(
      (await only({gates: [{type: 'command', run: exit(1), expectExit: 1}]}))
        .pass
    ).toBe(true);
  });

  it('a timeout fails the gate even when the expected exit matches', async () => {
    const result = await only({
      gates: [
        {
          type: 'command',
          run: sleepFor(60),
          timeoutMs: 500,
          expectExit: 0,
        },
      ],
    });
    expect(result.pass).toBe(false);
    expect(result.evidence).toMatchObject({timedOut: true});
  });

  it("uses the gate's own message when it has one", async () => {
    const result = await only({
      gates: [{type: 'command', run: exit(1), message: 'Run the linter.'}],
    });
    expect(result.message).toMatch(/^Run the linter\./);
  });
});

describe('file gate', () => {
  it('passes when a file matches and fails when none does', async () => {
    const gates = {gates: [{type: 'file', path: 'docs/adr/*.md'}]};
    expect(await only(gates)).toMatchObject({
      pass: false,
      message: 'Create a file matching docs/adr/*.md.',
    });
    write('docs/adr/0001-store.md', '# ADR');
    expect((await only(gates)).pass).toBe(true);
  });

  it('with absent, names the files that must go', async () => {
    write('debug.log', 'x');
    const result = await only({
      gates: [{type: 'file', path: '*.log', absent: true}],
    });
    expect(result.pass).toBe(false);
    expect(result.message).toContain('debug.log');
  });
});

describe('grep gate', () => {
  it('reports each match with its file and line', async () => {
    write('src/a.ts', 'const a = 1;\n// TODO: remove\n');
    const result = await only({
      gates: [{type: 'grep', path: 'src/**', pattern: 'TODO', absent: true}],
    });
    expect(result.pass).toBe(false);
    expect(result.message).toContain('src/a.ts:2: // TODO: remove');
  });

  it('passes an absent check when nothing matches', async () => {
    write('src/a.ts', 'const a = 1;\n');
    expect(
      (
        await only({
          gates: [
            {type: 'grep', path: 'src/**', pattern: 'TODO', absent: true},
          ],
        })
      ).pass
    ).toBe(true);
  });

  it('honours flags', async () => {
    write('README.md', 'looprig\n');
    const gate = (flags: string) => ({
      gates: [{type: 'grep', path: '*.md', pattern: 'LOOPRIG', flags}],
    });
    expect((await only(gate(''))).pass).toBe(false);
    expect((await only(gate('i'))).pass).toBe(true);
  });
});

describe('evidence gate', () => {
  it('fails with instructions until enough evidence is recorded', async () => {
    const gates = {gates: [{type: 'evidence', kind: 'reproduction', min: 2}]};
    const missing = await only(gates, {evidence: () => [{id: 1}]});
    expect(missing.pass).toBe(false);
    expect(missing.message).toMatch(/Found 1 .* 2 required/);
    expect(missing.message).toMatch(/evidence_add/);
    const enough = await only(gates, {evidence: () => [{id: 1}, {id: 2}]});
    expect(enough.pass).toBe(true);
  });

  it('asks the context for the declared kind and scope', async () => {
    const asked: string[] = [];
    await only(
      {gates: [{type: 'evidence', kind: 'benchmark', scope: 'run'}]},
      {
        evidence: (kind, scope) => {
          asked.push(`${kind}/${scope}`);
          return [];
        },
      }
    );
    expect(asked).toEqual(['benchmark/run']);
  });
});

describe('output gate', () => {
  const fields = {outputs: {kind: {enum: ['bug', 'feature']}}};

  it('fails until the output is set, listing the allowed values', async () => {
    const result = await only(fields);
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/Set the "kind" output/);
    expect(result.message).toContain('"bug", "feature"');
  });

  it('fails a value outside the spec and passes one inside it', async () => {
    expect(
      await only(fields, {outputs: () => ({kind: 'chore'})})
    ).toMatchObject({
      pass: false,
      message: 'Output "kind" must be one of "bug", "feature", got "chore".',
    });
    expect((await only(fields, {outputs: () => ({kind: 'bug'})})).pass).toBe(
      true
    );
  });

  it('treats a falsy value as set', async () => {
    const result = await only(
      {outputs: {count: {type: 'number'}}},
      {outputs: () => ({count: 0})}
    );
    expect(result.pass).toBe(true);
  });
});

describe('unchanged gate', () => {
  const fields = {protect: ['test/**']};
  const snapshot = () => ({protect: hashFiles(root, ['test/**'])});

  it('passes when protected files are byte-identical', async () => {
    write('test/a.test.ts', 'expect(1).toBe(1)');
    const before = snapshot();
    expect((await only(fields, {phaseSnapshot: () => before})).pass).toBe(true);
  });

  it.each([
    [
      'edited',
      () => {
        write('test/a.test.ts', 'expect(1).toBe(2)');
      },
    ],
    [
      'deleted',
      () => {
        fs.rmSync(path.join(root, 'test/a.test.ts'));
      },
    ],
    [
      'added',
      () => {
        write('test/b.test.ts', 'new');
      },
    ],
  ])('fails when a protected file is %s', async (_, change) => {
    write('test/a.test.ts', 'expect(1).toBe(1)');
    const before = snapshot();
    change();
    const result = await only(fields, {phaseSnapshot: () => before});
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/protected in phase "work"/);
  });

  it('ignores changes outside the protected paths', async () => {
    write('test/a.test.ts', 'x');
    const before = snapshot();
    write('src/a.ts', 'changed');
    expect((await only(fields, {phaseSnapshot: () => before})).pass).toBe(true);
  });

  it('fails closed when no entry snapshot exists', async () => {
    // With no baseline, "nothing changed" cannot be proven. Treating a
    // missing snapshot as empty would instead pass any repo with no matches.
    const result = await only(fields, {phaseSnapshot: () => ({})});
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/cannot be proven/);
  });
});

describe('approval gate', () => {
  it('fails until a human approves', async () => {
    const fields = {gates: [{type: 'approval'}]};
    expect((await only(fields)).pass).toBe(false);
    expect(
      await only(fields, {approvals: () => [{id: 7, by: 'chris'}]})
    ).toMatchObject({pass: true, message: 'Approved by chris.'});
  });
});

describe('artifact gate', () => {
  const fields = {gates: [{type: 'artifact', name: 'run-report'}]};
  const record = (content: string) => ({
    path: 'docs/report.md',
    sha256: sha256(content),
  });

  it('fails until the artifact is rendered', async () => {
    expect((await only(fields)).message).toMatch(/has not been rendered/);
  });

  it('passes when the file on disk matches the recorded hash', async () => {
    write('docs/report.md', 'report v1');
    const result = await only(fields, {artifact: () => record('report v1')});
    expect(result.pass).toBe(true);
  });

  it('fails when the artifact was hand-edited or deleted', async () => {
    write('docs/report.md', 'report v1 (touched up)');
    const edited = await only(fields, {artifact: () => record('report v1')});
    expect(edited.pass).toBe(false);
    expect(edited.message).toMatch(/was edited after it was rendered/);

    fs.rmSync(path.join(root, 'docs/report.md'));
    const deleted = await only(fields, {artifact: () => record('report v1')});
    expect(deleted.message).toMatch(/was deleted after it was rendered/);
  });

  it('refuses a recorded path that escapes the repository', async () => {
    const result = await only(fields, {
      artifact: () => ({path: '../outside.md', sha256: 'x'}),
    });
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/outside the repository/);
  });
});

describe('custom gate', () => {
  const fields = {
    gates: [{type: 'custom', name: 'coverage', options: {min: 80}}],
  };

  it('runs a registered gate, sync or async, with its options', async () => {
    const seen: unknown[] = [];
    const registry: GateRegistry = {
      coverage: async (_, gate) => {
        seen.push(gate.options);
        return Promise.resolve({pass: true, message: 'Coverage 91%.'});
      },
    };
    expect(await only(fields, {}, registry)).toMatchObject({
      pass: true,
      message: 'Coverage 91%.',
    });
    expect(seen).toEqual([{min: 80}]);
  });

  it('fails when the named gate is not registered, listing what is', async () => {
    const result = await only(fields, {}, {lint: () => ({})});
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/No custom gate named "coverage"/);
    expect(result.message).toMatch(/registered: lint/);
  });

  it.each([
    ['undefined', undefined],
    ['true', true],
    ['a truthy string', 'ok'],
    ['pass without a message', {pass: true}],
    ['a string for pass', {pass: 'yes', message: 'ok'}],
  ])('fails closed when the gate returns %s', async (_, returned) => {
    // A gate author who forgets `return` must not get a passing gate.
    const result = await only(fields, {}, {coverage: () => returned});
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/instead of \{ pass: boolean/);
  });

  it('does not resolve gate names through the prototype chain', async () => {
    const result = await only(
      {gates: [{type: 'custom', name: 'constructor'}]},
      {},
      {}
    );
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/No custom gate named "constructor"/);
  });
});

describe('evaluateGates', () => {
  it('fails closed when a gate throws, and keeps evaluating the rest', async () => {
    const results = await run(
      {
        gates: [
          {type: 'custom', name: 'explodes'},
          {type: 'command', run: exit(0)},
        ],
      },
      {},
      {
        explodes: () => {
          throw new Error('disk on fire', {cause: new Error('EIO')});
        },
      }
    );
    expect(results.map(r => r.pass)).toEqual([false, true]);
    // The root cause is surfaced, not just the wrapper.
    expect(results[0]!.message).toMatch(
      /could not be evaluated: disk on fire ← EIO/
    );
  });

  it('fails closed when an async gate rejects', async () => {
    const result = await only(
      {gates: [{type: 'custom', name: 'rejects'}]},
      {},
      {rejects: () => Promise.reject(new Error('network down'))}
    );
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/network down/);
  });

  it('fails closed when the context itself throws', async () => {
    const result = await only(
      {gates: [{type: 'evidence', kind: 'reproduction'}]},
      {
        evidence: () => {
          throw new Error('store is closed');
        },
      }
    );
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/store is closed/);
  });

  it('returns results in definition order, declared before implicit', async () => {
    const results = await run({
      protect: ['test/**'],
      outputs: {kind: {}},
      gates: [{type: 'approval'}],
    });
    expect(results.map(r => r.gate)).toEqual([
      'approval',
      'output:kind',
      'protect',
    ]);
  });

  it('a phase with no gates yields no results', async () => {
    expect(await run({})).toEqual([]);
  });
});
