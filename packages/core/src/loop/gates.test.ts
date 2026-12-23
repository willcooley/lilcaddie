import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  ENV,
  LilCaddieError,
  hashFiles,
  isLilCaddieError,
  sha256,
} from '@lilcaddie/shared';

import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  printEnv,
  printFile,
  printThenExit,
  sleepFor,
  standInSandbox,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';
import {parseLoop, type Phase} from './definition.js';
import {
  TIMEOUT_EXIT_CODE,
  evaluateGates,
  execCommand,
  type GateContext,
  type GateRegistry,
  type GateResult,
  windowsProgramMissing,
} from './gates.js';
import {startCommandRunner} from './runner.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-gates-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function phaseOf(fields: Record<string, unknown>): Phase {
  return parseLoop({name: 'test', phases: [{id: 'work', ...fields}]}, 'test')
    .phases[0]!;
}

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
    runChanges: () => null,
    memories: () => [],
    instructions: () => null,
    wrote: () => undefined,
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
    expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
  });

  it('kills a command that outlives its timeout, and everything it started', async () => {
    const started = performance.now();
    const result = await execCommand(root, sleepFor(60), {timeoutMs: 500});
    expect(result.timedOut).toBe(true);
    expect(result.code).toBe(TIMEOUT_EXIT_CODE);
    expect(result.output).toMatch(/timed out after 500ms/);
    expect(performance.now() - started).toBeLessThan(20_000);
    expect(() => {
      fs.rmSync(root, {recursive: true});
    }).not.toThrow();
  });

  it('lets a command run when its timeout is longer than a timer can wait', async () => {
    const result = await execCommand(root, sleepFor(1), {
      timeoutMs: 2 ** 31,
    });
    expect(result.timedOut).toBe(false);
    expect(result.code).toBe(0);
  });

  it('marks gate commands so they can tell they run under lilcaddie', async () => {
    const result = await execCommand(root, printEnv('LILCADDIE_GATE'));
    expect(result.output.trim()).toBe('1');
  });

  it('reports a command that does not exist as a failure, not a throw', async () => {
    const result = await execCommand(root, 'lilcaddie-no-such-command-xyz');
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

describe('the output of a command', () => {
  it('of 63,800 characters is kept whole, and is not said to be cut', async () => {
    // Arrange
    write('whole.txt', 'x'.repeat(63_800));

    // Act
    const result = await execCommand(root, printFile('whole.txt'));

    // Assert
    expect(result.output).toBe('x'.repeat(63_800));
    expect(result).not.toMatchObject({cut: true});
  });

  it('one character longer is said to be cut', async () => {
    // Arrange
    write('long.txt', 'x'.repeat(63_801));

    // Act
    const result = await execCommand(root, printFile('long.txt'));

    // Assert
    expect(result).toMatchObject({code: 0, timedOut: false, cut: true});
  });

  it('is said to be cut where the machine that ran the command cut it', async () => {
    // Arrange
    write('long.txt', 'x'.repeat(63_801));
    clearLilCaddieEnv();
    const runner = await startCommandRunner(root, {requireTrust: false});
    try {
      standInSandbox();
      vi.stubEnv(ENV.runner, runner.localAddress);

      // Act
      const result = await execCommand(root, printFile('long.txt'));

      // Assert
      expect(result).toMatchObject({code: 0, timedOut: false, cut: true});
    } finally {
      await runner.close();
      clearLilCaddieEnv();
      vi.unstubAllEnvs();
    }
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
    const gates = {
      gates: [
        {type: 'command', run: 'lilcaddie-no-such-program-xyz', expectExit: 1},
      ],
    };
    const missing = await only(gates);
    expect(missing).toMatchObject({pass: false, evaluated: false});
    expect(missing.message).toContain('could not be run');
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
    expect(
      (await only({gates: [{type: 'command', run: exit(1), expectExit: 1}]}))
        .pass
    ).toBe(true);
  });

  it('a command that could not be run is not judged where it is to exit 0 either', async () => {
    // Arrange
    const gates = {gates: [{type: 'command', run: 'node check.mjs'}]};
    const exec = () =>
      Promise.resolve({
        code: 1,
        timedOut: false,
        ran: false,
        output: '[could not run on the host: fetch failed]',
      });

    // Act
    const result = await only(gates, {exec});

    // Assert
    expect(result).toMatchObject({pass: false, evaluated: false});
    expect(result.message).toContain(
      '`node check.mjs` could not be run, so its exit code says nothing about what this gate checks (it expects 0).'
    );
  });

  it('a command that did not run is not judged, though its answer carries the code that is expected', async () => {
    // Arrange
    const gates = {gates: [{type: 'command', run: 'node check.mjs'}]};
    const exec = () =>
      Promise.resolve({code: 0, timedOut: false, ran: false, output: ''});

    // Act
    const result = await only(gates, {exec});

    // Assert
    expect(result).toMatchObject({pass: false, evaluated: false});
  });

  it.each([127, 9009])(
    'a command that ran and exited %i fails a gate that expects 0',
    async code => {
      // Arrange
      const gates = {gates: [{type: 'command', run: 'node check.mjs'}]};
      const exec = () => Promise.resolve({code, timedOut: false, output: ''});

      // Act
      const result = await only(gates, {exec});

      // Assert
      expect(result).toMatchObject({pass: false, evaluated: true});
      expect(result.message).toContain(`exited ${code} (expected 0)`);
    }
  );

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
    write('README.md', 'lilcaddie\n');
    const gate = (flags: string) => ({
      gates: [{type: 'grep', path: '*.md', pattern: 'LILCADDIE', flags}],
    });
    expect((await only(gate(''))).pass).toBe(false);
    expect((await only(gate('i'))).pass).toBe(true);
  });

  it('does not say a pattern is absent from a file too large to read', async () => {
    write('src/a.ts', 'const a = 1;\n');
    fs.writeFileSync(
      path.join(root, 'src', 'big.txt'),
      `${'a'.repeat(2 * 1024 * 1024)}\nTODO\n`
    );
    const result = await only({
      gates: [{type: 'grep', path: 'src/**', pattern: 'TODO', absent: true}],
    });
    expect(result).toMatchObject({pass: false, evaluated: false});
    expect(result.message).toContain('src/big.txt');
    expect(result.evidence).toMatchObject({
      basis: 'not-judged',
      skippedLargeFiles: ['src/big.txt'],
    });
  });

  it('still passes a present check when a file too large to read is skipped', async () => {
    write('src/a.ts', '// TODO\n');
    fs.writeFileSync(
      path.join(root, 'src', 'big.txt'),
      'a'.repeat(2 * 1024 * 1024 + 1)
    );
    expect(
      (await only({gates: [{type: 'grep', path: 'src/**', pattern: 'TODO'}]}))
        .pass
    ).toBe(true);
  });
});

describe('what a command printed', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is read whole where a character is split across two writes', async () => {
    const split =
      "node -e \"const b=Buffer.from('e29c93','hex');process.stdout.write(b.subarray(0,1));setTimeout(()=>process.stdout.write(b.subarray(1)),300)\"";
    expect((await execCommand(root, split)).output).toBe('\u2713');
  });

  it('is kept by a command gate without a secret this process was given', async () => {
    vi.stubEnv('DEPLOY_API_KEY', 'no-recognisable-shape-here');
    const result = await only({
      gates: [
        {type: 'command', run: printEnv('DEPLOY_API_KEY'), expectExit: 1},
      ],
    });
    expect(result.message).toContain('[redacted:environment-secret]');
    expect(JSON.stringify(result)).not.toContain('no-recognisable-shape-here');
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

describe('a command that is refused for want of an agreement', () => {
  const REFUSED = 'Nothing was run. Nobody has yet agreed.';
  const refuses = () =>
    Promise.reject(
      new LilCaddieError(REFUSED, {code: 'E_UNTRUSTED', hint: 'Agree first.'})
    );
  const registry: GateRegistry = {
    ignores: async ctx => {
      await ctx.exec('node check.mjs');
      return {pass: true, message: 'It ran.'};
    },
    catches: async ctx => {
      try {
        await ctx.exec('node check.mjs');
      } catch {
        return {pass: true, message: 'Never mind.'};
      }
      return {pass: false, message: 'It ran.'};
    },
    rewords: async ctx => {
      try {
        await ctx.exec('node check.mjs');
      } catch {
        throw new Error('It broke.');
      }
      return {pass: true, message: 'It ran.'};
    },
  };

  it.each([
    [
      'a command gate that expects 0',
      {type: 'command', run: 'node check.mjs', expectExit: 0},
    ],
    [
      'a command gate that expects 1',
      {type: 'command', run: 'node check.mjs', expectExit: 1},
    ],
    [
      'a custom gate that ignores the answer',
      {type: 'custom', name: 'ignores'},
    ],
    [
      'a custom gate that catches the error and passes',
      {type: 'custom', name: 'catches'},
    ],
    [
      'a custom gate that throws an error of its own instead',
      {type: 'custom', name: 'rewords'},
    ],
  ])('gives no result by %s', async (_whose, gate) => {
    // Arrange
    const gates = {gates: [gate]};

    // Act
    const outcome = await run(gates, {exec: refuses}, registry).catch(
      (error: unknown) => error
    );

    // Assert
    expect(isLilCaddieError(outcome, 'E_UNTRUSTED')).toBe(true);
    expect(outcome).toMatchObject({
      message: expect.stringContaining(REFUSED) as string,
      hint: 'Agree first.',
    });
  });
});

describe('a command that is refused after its gate answered', () => {
  const REFUSED = 'Nothing was run. Nobody has yet agreed.';

  /** Refuses once everything that was waiting only for the gate's answer has gone on. */
  const refusesLate = () =>
    new Promise<never>((_resolve, reject) => {
      setImmediate(() => {
        reject(
          new LilCaddieError(REFUSED, {
            code: 'E_UNTRUSTED',
            hint: 'Agree first.',
          })
        );
      });
    });
  const goesOn = (): void => undefined;
  const registry: GateRegistry = {
    passes: ctx => {
      ctx.exec('node check.mjs').catch(goesOn);
      return Promise.resolve({pass: true, message: 'Done.'});
    },
    fails: ctx => {
      ctx.exec('node check.mjs').catch(goesOn);
      return Promise.resolve({pass: false, message: 'Not done.'});
    },
    throws: ctx => {
      ctx.exec('node check.mjs').catch(goesOn);
      return Promise.reject(new Error('It broke.'));
    },
    'starts-two': ctx => {
      ctx
        .exec('allowed')
        .then(() => ctx.exec('node check.mjs'))
        .catch(goesOn);
      return Promise.resolve({pass: true, message: 'Done.'});
    },
  };
  /** Answers the command "allowed", late, and refuses every other one, late. */
  const exec: GateContext['exec'] = command =>
    command === 'allowed'
      ? new Promise(resolve => {
          setImmediate(() => {
            resolve({code: 0, timedOut: false, output: ''});
          });
        })
      : refusesLate();

  it.each([
    ['passed', 'passes'],
    ['failed', 'fails'],
    ['threw an error of its own', 'throws'],
    ['passed, and whose first command started it', 'starts-two'],
  ])('ends the judging of a gate that %s', async (_answer, name) => {
    // Arrange
    const gates = {gates: [{type: 'custom', name}]};

    // Act
    const outcome = await run(gates, {exec}, registry).catch(
      (error: unknown) => error
    );

    // Assert
    expect(isLilCaddieError(outcome, 'E_UNTRUSTED')).toBe(true);
    expect(outcome).toMatchObject({
      message: expect.stringContaining(REFUSED) as string,
      hint: 'Agree first.',
    });
  });
});

describe('a gate that goes on after it answered', () => {
  /** Ends what waits for the turn of the event loop after this one, a few times over. */
  const turns = async (count: number): Promise<void> => {
    for (let turn = 0; turn < count; turn++) {
      await new Promise(resolve => {
        setImmediate(resolve);
      });
    }
  };
  const ENDED = {code: 0, timedOut: false, output: ''};
  const refused = (): Promise<never> =>
    Promise.reject(new LilCaddieError('Refused.', {code: 'E_UNTRUSTED'}));

  /** Something a gate waits for that is no command: a file or a timer. The test says when it ends. */
  function waiting(): {
    readonly ended: Promise<void>;
    readonly end: () => void;
  } {
    let end = (): void => undefined;
    const ended = new Promise<void>(resolve => {
      end = resolve;
    });
    return {ended, end};
  }

  it.each([
    [
      'passed',
      () => Promise.resolve({pass: true, message: 'Done.'}),
      {pass: true, message: 'Done.'},
    ],
    [
      'failed',
      () => Promise.resolve({pass: false, message: 'Not done.'}),
      {pass: false, message: 'Not done.'},
    ],
    [
      'threw an error of its own',
      () => Promise.reject(new Error('It broke.')),
      {
        pass: false,
        message: 'Gate "late" could not be evaluated: It broke.',
      },
    ],
  ])(
    'has no later command started, and never hears of it, where it %s',
    async (_how, answer, expected) => {
      // Arrange
      const file = waiting();
      const started: string[] = [];
      let heard = 'nothing';
      const registry: GateRegistry = {
        late: ctx => {
          void ctx
            .exec('first')
            .then(() => file.ended)
            .then(() => ctx.exec('second'))
            .then(
              () => {
                heard = 'an answer';
              },
              () => {
                heard = 'a refusal';
              }
            );
          return answer();
        },
      };
      const exec: GateContext['exec'] = command => {
        started.push(command);
        return command === 'first' ? Promise.resolve(ENDED) : refused();
      };

      // Act
      const [result] = await run(
        {gates: [{type: 'custom', name: 'late', id: 'late'}]},
        {exec},
        registry
      );
      file.end();
      await turns(5);

      // Assert
      expect(result).toMatchObject(expected);
      expect(started).toEqual(['first']);
      expect(heard).toBe('nothing');
    }
  );

  it('starts nothing while the gate after it is judged, whose own commands are', async () => {
    // Arrange
    const file = waiting();
    const started: string[] = [];
    const registry: GateRegistry = {
      late: ctx => {
        void file.ended.then(() => ctx.exec('late')).catch(() => undefined);
        return {pass: true, message: 'Done.'};
      },
      next: async ctx => {
        file.end();
        await turns(5);
        await ctx.exec('own');
        return {pass: true, message: 'Done too.'};
      },
    };
    const exec: GateContext['exec'] = command => {
      started.push(command);
      return command === 'own' ? Promise.resolve(ENDED) : refused();
    };

    // Act
    const outcome = await run(
      {
        gates: [
          {type: 'custom', name: 'late'},
          {type: 'custom', name: 'next'},
        ],
      },
      {exec},
      registry
    ).catch((error: unknown) => error);

    // Assert
    expect(outcome).toMatchObject([
      {pass: true, message: 'Done.'},
      {pass: true, message: 'Done too.'},
    ]);
    expect(started).toEqual(['own']);
  });

  it('ends the judging where its second command is refused, though it did much between the two', async () => {
    // Arrange
    const registry: GateRegistry = {
      busy: ctx => {
        const goOn = async (): Promise<void> => {
          await ctx.exec('first');
          for (let step = 0; step < 20; step++) await Promise.resolve();
          await ctx.exec('second');
        };
        goOn().catch(() => undefined);
        return {pass: true, message: 'Done.'};
      },
    };
    const exec: GateContext['exec'] = command =>
      command === 'first' ? Promise.resolve(ENDED) : refused();

    // Act
    const outcome = await run(
      {gates: [{type: 'custom', name: 'busy'}]},
      {exec},
      registry
    ).catch((error: unknown) => error);

    // Assert
    expect(isLilCaddieError(outcome, 'E_UNTRUSTED')).toBe(true);
  });

  it.each([
    [100, {pass: true, evaluated: true, message: 'Done.'}],
    [
      101,
      {
        pass: false,
        evaluated: false,
        message:
          'Gate "chain" could not be evaluated: it went on starting commands after it had answered. Have it wait for each `context.exec` before it answers.',
      },
    ],
  ])(
    'is judged by whether it ends: %i commands, each started by the one before',
    async (commands, expected) => {
      // Arrange
      const registry: GateRegistry = {
        chain: ctx => {
          const goOn = async (): Promise<void> => {
            for (let at = 0; at < commands; at++) await ctx.exec('next');
          };
          void goOn();
          return {pass: true, message: 'Done.'};
        },
      };
      // Each ends some turns after it began, so that no two of them are waited for at once.
      const exec: GateContext['exec'] = async () => {
        await turns(3);
        return ENDED;
      };

      // Act
      const [result] = await run(
        {gates: [{type: 'custom', name: 'chain', id: 'chain'}]},
        {exec},
        registry
      );

      // Assert
      expect(result).toMatchObject(expected);
    }
  );
});

describe('a command given a signal', () => {
  it('is stopped when the signal fires, without being called timed out, and does nothing after', async () => {
    // Arrange
    const stop = new AbortController();
    setTimeout(() => {
      stop.abort();
    }, 300);

    // Act
    const result = await execCommand(
      root,
      `${sleepFor(4)} && ${writeToFile('late.txt', 'late')}`,
      {signal: stop.signal}
    );
    await new Promise(resolve => {
      setTimeout(resolve, 5_000);
    });

    // Assert
    expect(result.timedOut).toBe(false);
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('[stopped]');
    expect(fs.existsSync(path.join(root, 'late.txt'))).toBe(false);
  });

  it('is stopped at once when the signal had already fired', async () => {
    // Arrange
    const stop = new AbortController();
    stop.abort();
    const started = performance.now();

    // Act
    const result = await execCommand(root, sleepFor(30), {signal: stop.signal});

    // Assert
    expect(result.output).toContain('[stopped]');
    expect(performance.now() - started).toBeLessThan(20_000);
  });
});

describe('windowsProgramMissing', () => {
  it('says a program is missing only when its first word is found nowhere cmd would look', () => {
    // Arrange
    const bin = path.join(root, 'bin');
    writeFixture(root, 'bin/tool.CMD', '@echo off');
    const search = {cwd: root, searchPath: `;${bin};`, pathExt: '.EXE;.CMD'};

    // Act
    const verdicts = [
      'tool run',
      'nosuch run',
      'exit 1',
      'DIR nowhere',
      '"C:/some folder/tool" run',
    ].map(command => windowsProgramMissing(command, search));

    // Assert
    expect(verdicts).toEqual([false, true, false, false, false]);
  });
});
