import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, type Engine} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {handleHook} from './hooks.js';

const HEADER =
  'lilcaddie: quick checks ran on what you just changed. Nothing was refused and no attempt was used; the phase’s gates are judged in full when you stop or advance.';
const FOUND = 'Remove these matches of /TODO/:\nsrc/a.ts:1: // TODO later';
const QUICK_CHECK = 'gate:quick-check';

const NO_TODO = {
  id: 'no-todo',
  type: 'grep',
  path: 'src/**',
  pattern: 'TODO',
  absent: true,
  quick: true,
};

let root: string;

function writeLoop(gates: ReadonlyArray<Record<string, unknown>>): void {
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do', gates}],
  });
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-quick-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
  writeLoop([NO_TODO, {id: 'proof', type: 'evidence', kind: 'done'}]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function withEngine<T>(use: (engine: Engine) => T): T {
  const session = openProject(root, {actor: 'test'});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

const startRun = (): void => {
  withEngine(engine => engine.startRun('easy'));
};

const write = (file: string, content: string): void => {
  writeFixture(root, file, content);
};

const afterTool = (payload: Record<string, unknown>) =>
  handleHook(
    'claude',
    'post-tool',
    JSON.stringify({cwd: root, session_id: 'session-a', ...payload}),
    {cwd: root}
  );

const afterEdit = (file: string) =>
  afterTool({
    tool_name: 'Edit',
    tool_input: {file_path: path.join(root, file)},
  });

const told = (text: string) => ({
  hookSpecificOutput: {hookEventName: 'PostToolUse', additionalContext: text},
});

const position = () =>
  withEngine(engine => {
    const view = engine.status();
    return {
      status: view.run?.status,
      phase: view.run?.phase,
      attempt: view.run?.attempt,
      iteration: view.run?.iteration,
      evaluations: view.evaluations,
    };
  });

const quickRows = () =>
  withEngine(engine =>
    engine.activity().filter(row => row.name === QUICK_CHECK)
  );

describe('quick checks after a tool call', () => {
  it('tells the agent the check and its message when the changed file breaks it', async () => {
    // Arrange
    startRun();
    write('src/a.ts', '// TODO later\n');

    // Act
    const reply = await afterEdit('src/a.ts');

    // Assert
    expect(reply.output).toEqual(told(`${HEADER}\n\n[no-todo] ${FOUND}`));
  });

  it('adds nothing when the changed file is clean', async () => {
    // Arrange
    startRun();
    write('src/a.ts', 'export const a = 1;\n');

    // Act
    const reply = await afterEdit('src/a.ts');

    // Assert
    expect(reply.output).toBeNull();
  });

  it('uses no attempt and no gate evaluation, and leaves the run where it was', async () => {
    // Arrange
    startRun();
    write('src/a.ts', '// TODO later\n');
    const before = position();

    // Act
    await afterEdit('src/a.ts');

    // Assert
    expect(before).toEqual({
      status: 'active',
      phase: 'do',
      attempt: 0,
      iteration: 0,
      evaluations: 0,
    });
    expect(position()).toEqual({
      status: 'active',
      phase: 'do',
      attempt: 0,
      iteration: 0,
      evaluations: 0,
    });
  });

  it('records which check ran, the files it was given and what it found', async () => {
    // Arrange
    startRun();
    write('src/a.ts', '// TODO later\n');

    // Act
    await afterEdit('src/a.ts');

    // Assert
    const rows = quickRows();
    expect(rows.map(row => [row.ok, row.actor])).toEqual([
      [false, 'harness:claude'],
    ]);
    expect(JSON.parse(rows[0]!.args)).toEqual({
      gate: 'no-todo',
      files: ['src/a.ts'],
      found: FOUND,
    });
  });

  it('records nothing when the check finds nothing', async () => {
    // Arrange
    startRun();
    write('src/a.ts', 'export const a = 1;\n');

    // Act
    await afterEdit('src/a.ts');

    // Assert
    expect(quickRows()).toEqual([]);
  });

  it('still has every gate judged in full after a quick check passed', async () => {
    // Arrange
    startRun();
    write('src/a.ts', 'export const a = 1;\n');
    await afterEdit('src/a.ts');

    const session = openProject(root, {actor: 'test'});
    let results: Awaited<ReturnType<Engine['checkGates']>>;

    // Act
    try {
      results = await session.engine.checkGates();
    } finally {
      session.close();
    }

    // Assert
    expect(results.map(result => [result.gate, result.pass])).toEqual([
      ['no-todo', true],
      ['proof', false],
    ]);
  });

  it('does not run a gate that is not marked as a quick check', async () => {
    // Arrange
    writeLoop([{...NO_TODO, quick: undefined}]);
    startRun();
    write('src/a.ts', '// TODO later\n');

    // Act
    const reply = await afterEdit('src/a.ts');

    // Assert
    expect(reply.output).toBeNull();
  });

  it('runs no quick check when no run is live', async () => {
    // Arrange
    write('src/a.ts', '// TODO later\n');

    // Act
    const reply = await afterEdit('src/a.ts');

    // Assert
    expect(reply.output).toBeNull();
    expect(quickRows()).toEqual([]);
  });

  it('runs no quick check for a file outside the repository', async () => {
    // Arrange
    startRun();
    const outside = path.join(path.dirname(root), 'elsewhere', 'src', 'a.ts');

    // Act
    const reply = await afterTool({
      tool_name: 'Edit',
      tool_input: {file_path: outside},
    });

    // Assert
    expect(reply.output).toBeNull();
  });

  it('runs no quick check after a tool that only reads', async () => {
    // Arrange
    startRun();
    write('src/a.ts', '// TODO later\n');

    // Act
    const reply = await afterTool({
      tool_name: 'Read',
      tool_input: {file_path: path.join(root, 'src/a.ts')},
    });

    // Assert
    expect(reply.output).toBeNull();
  });

  it('lets the reply through without a finding when the checks cannot run', async () => {
    // Arrange
    startRun();
    write('src/a.ts', '// TODO later\n');
    fs.writeFileSync(
      path.join(root, '.lilcaddie/loops/easy.json'),
      '{ not json'
    );

    // Act
    const reply = await afterEdit('src/a.ts');

    // Assert
    expect(reply.output).toBeNull();
  });

  it('records that the checks could not run, with the files and the reason', async () => {
    // Arrange
    startRun();
    write('src/a.ts', '// TODO later\n');
    const loopFile = path.join(root, '.lilcaddie/loops/easy.json');
    const loop = fs.readFileSync(loopFile, 'utf8');
    fs.writeFileSync(loopFile, '{ not json');

    // Act
    await afterEdit('src/a.ts');

    // Assert
    fs.writeFileSync(loopFile, loop);
    const rows = quickRows();
    expect(rows.map(row => [row.ok, row.actor])).toEqual([
      [false, 'harness:claude'],
    ]);
    expect(JSON.parse(rows[0]!.args)).toEqual({files: ['src/a.ts']});
    expect(rows[0]!.errorMessage).toMatch(/^Quick checks could not run: \S/);
  });

  it('gives the checks the first 50 files of one tool call and says how many were left out', async () => {
    // Arrange
    startRun();
    const files = Array.from(
      {length: 51},
      (_, index) => `src/f${String(index).padStart(2, '0')}.ts`
    );
    for (const file of files) write(file, 'export {};\n');
    write('src/f00.ts', '// TODO later\n');
    const patch = files.map(file => `*** Update File: ${file}`).join('\n');

    // Act
    const reply = await afterTool({
      tool_name: 'apply_patch',
      tool_input: {patch},
    });

    // Assert
    expect(reply.output).toEqual(
      told(
        `${HEADER}\n\n[no-todo] Remove these matches of /TODO/:\nsrc/f00.ts:1: // TODO later\n\n1 more changed file(s) were not checked.`
      )
    );
  });

  it('shortens quick-check text longer than 4,000 characters and says so', async () => {
    // Arrange
    writeLoop([{...NO_TODO, message: 'x'.repeat(5_000)}]);
    startRun();
    write('src/a.ts', '// TODO later\n');

    // Act
    const reply = await afterEdit('src/a.ts');

    // Assert
    const text = told('').hookSpecificOutput;
    const output = reply.output as {hookSpecificOutput: typeof text};
    const added = output.hookSpecificOutput.additionalContext;
    expect(added.startsWith(`${HEADER}\n\n[no-todo] xxxx`)).toBe(true);
    expect(added.length).toBeLessThanOrEqual(4_000);
    expect(added).toMatch(/\n… \[truncated \d+ chars\]$/);
  });

  it('tells the agent the same in monitor mode', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {guard: {mode: 'monitor'}});
    startRun();
    write('src/a.ts', '// TODO later\n');

    // Act
    const reply = await afterEdit('src/a.ts');

    // Assert
    expect(reply.output).toEqual(told(`${HEADER}\n\n[no-todo] ${FOUND}`));
  });

  it('lets the file change stand when a check reports a problem', async () => {
    // Arrange
    startRun();
    write('src/a.ts', '// TODO later\n');

    // Act
    await afterEdit('src/a.ts');

    // Assert
    expect(fs.readFileSync(path.join(root, 'src/a.ts'), 'utf8')).toBe(
      '// TODO later\n'
    );
  });

  it('adds nothing about a finding the agent has waived in this run', async () => {
    // Arrange
    startRun();
    write('src/a.ts', '// TODO later\n');
    withEngine(engine =>
      engine.recordWaiver({
        gate: 'no-todo',
        scope: 'finding',
        rule: 'TODO',
        file: 'src/a.ts',
        text: '// TODO later',
        reason: 'The marker is quoted in a test fixture.',
      })
    );

    // Act
    const reply = await afterEdit('src/a.ts');

    // Assert
    expect(reply.output).toBeNull();
  });

  it('still tells the agent about a finding in the same file that it has not waived', async () => {
    // Arrange
    startRun();
    write('src/a.ts', '// TODO later\n// TODO sooner\n');
    withEngine(engine =>
      engine.recordWaiver({
        gate: 'no-todo',
        scope: 'finding',
        rule: 'TODO',
        file: 'src/a.ts',
        text: '// TODO later',
        reason: 'The marker is quoted in a test fixture.',
      })
    );

    // Act
    const reply = await afterEdit('src/a.ts');

    // Assert
    expect(reply.output).toEqual(
      told(
        `${HEADER}\n\n[no-todo] Remove these matches of /TODO/:\nsrc/a.ts:2: // TODO sooner`
      )
    );
  });
});
