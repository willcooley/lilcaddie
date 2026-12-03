import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, type Engine} from '@lilcaddie/core';
import {ENV, type HarnessId} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {handleHook} from './hooks.js';

const PROTECTED_REASON =
  'lilcaddie: "locked/a.ts" is protected during phase "do" of loop "easy". Solve the task without modifying it.';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-monitor-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [
      {
        id: 'do',
        protect: ['locked/**'],
        gates: [{type: 'evidence', kind: 'done'}],
      },
    ],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function settings(config: Record<string, unknown>): void {
  writeFixture(root, '.lilcaddie/config.json', config);
}

function withEngine<T>(use: (engine: Engine) => T, actor = 'test'): T {
  const session = openProject(root, {actor});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

const keptReasons = (): string[] =>
  withEngine(engine =>
    engine.wouldRefusals().refusals.map(refusal => refusal.reason)
  );

const writes = (
  file: string,
  options: {
    readonly session?: string;
    readonly harness?: HarnessId;
    readonly tool?: string;
  } = {}
) =>
  handleHook(
    options.harness ?? 'claude',
    'pre-tool',
    JSON.stringify({
      cwd: root,
      session_id: options.session ?? 'session-a',
      tool_name: options.tool ?? 'Edit',
      tool_input: {file_path: path.join(root, file)},
    }),
    {cwd: root}
  );

describe('the guard in enforce mode', () => {
  it('refuses a write to a protected file where no guard mode is named, and keeps no would-be refusal', async () => {
    // Arrange
    withEngine(engine => engine.startRun('easy'));

    // Act
    const reply = await writes('locked/a.ts');

    // Assert
    expect(reply.output).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: PROTECTED_REASON,
      },
    });
    expect(keptReasons()).toEqual([]);
  });

  it('refuses the same write where the guard mode is named "enforce"', async () => {
    // Arrange
    settings({guard: {mode: 'enforce'}});
    withEngine(engine => engine.startRun('easy'));

    // Act
    const reply = await writes('locked/a.ts');

    // Assert
    expect(reply.output).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: PROTECTED_REASON,
      },
    });
  });
});

describe('the guard in monitor mode', () => {
  it('lets a write to a protected file through, telling the agent it would have been refused and why', async () => {
    // Arrange
    settings({guard: {mode: 'monitor'}});
    withEngine(engine => engine.startRun('easy'));

    // Act
    const reply = await writes('locked/a.ts');

    // Assert
    expect(reply.output).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        additionalContext: `lilcaddie (monitor mode): this call was let through. It would have been refused: ${PROTECTED_REASON}`,
      },
    });
  });

  it('keeps the would-be refusal with its reason, tool, session, harness, run, phase and time', async () => {
    // Arrange
    settings({guard: {mode: 'monitor'}});
    const run = withEngine(engine => engine.startRun('easy'));

    // Act
    await writes('locked/a.ts');

    // Assert
    expect(withEngine(engine => engine.wouldRefusals().refusals)).toMatchObject(
      [
        {
          reason: PROTECTED_REASON,
          cut: false,
          tool: 'Edit',
          session: 'session-a',
          harness: 'claude',
          runId: run.id,
          phase: 'do',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ]
    );
  });

  it('lets a write to a file another agent reserved through, and keeps it', async () => {
    // Arrange
    settings({guard: {mode: 'monitor'}});
    withEngine(
      engine => engine.reserveFiles({globs: ['src/billing/**']}),
      'mcp:claude-code'
    );

    // Act
    const reply = await writes('src/billing/invoice.ts', {harness: 'codex'});

    // Assert
    expect(JSON.stringify(reply.output)).not.toContain('permissionDecision');
    expect(keptReasons()).toHaveLength(1);
    expect(keptReasons()[0]).toContain('claude reserved "src/billing/**"');
  });

  it('lets a second session write to a checkout held to one writer, and keeps it', async () => {
    // Arrange
    settings({guard: {mode: 'monitor'}, checkout: {oneWriter: true}});
    await writes('src/a.ts', {session: 'session-a'});

    // Act
    const reply = await writes('src/b.ts', {session: 'session-b'});

    // Assert
    expect(JSON.stringify(reply.output)).not.toContain('permissionDecision');
    expect(keptReasons()).toHaveLength(1);
    expect(keptReasons()[0]).toContain('Another session holds this checkout');
  });

  it('keeps nothing for a write the guard would not have refused', async () => {
    // Arrange
    settings({guard: {mode: 'monitor'}});
    withEngine(engine => engine.startRun('easy'));

    // Act
    const reply = await writes('src/free.ts');

    // Assert
    expect(reply.output).toBeNull();
    expect(keptReasons()).toEqual([]);
  });

  it('refuses again from the next write once the mode is changed back to "enforce"', async () => {
    // Arrange
    settings({guard: {mode: 'monitor'}});
    withEngine(engine => engine.startRun('easy'));
    await writes('locked/a.ts');
    settings({guard: {mode: 'enforce'}});

    // Act
    const reply = await writes('locked/a.ts');

    // Assert
    expect(reply.output).toMatchObject({
      hookSpecificOutput: {permissionDecision: 'deny'},
    });
    expect(keptReasons()).toHaveLength(1);
  });

  it('still fails a phase whose gate fails', async () => {
    // Arrange
    settings({guard: {mode: 'monitor'}});
    withEngine(engine => engine.startRun('easy'));
    const session = openProject(root, {actor: 'test'});

    // Act
    try {
      await session.engine.advance();
    } finally {
      session.close();
    }

    // Assert
    expect(
      withEngine(engine => {
        const {run} = engine.status();
        return [run?.status, run?.phase, run?.attempt];
      })
    ).toEqual(['active', 'do', 1]);
  });
});

describe('a write to the repository’s settings', () => {
  it.each(['enforce', 'monitor'])(
    'is refused in %s mode, with nothing changed and nothing kept',
    async mode => {
      // Arrange
      settings({guard: {mode}});
      const file = path.join(root, '.lilcaddie', 'config.json');
      const before = fs.readFileSync(file, 'utf8');

      // Act
      const reply = await writes('.lilcaddie/config.json', {tool: 'Write'});

      // Assert
      expect(reply.output).toEqual({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason:
            'lilcaddie: ".lilcaddie/config.json" was not written. It holds this repository’s settings, the guard mode among them, and only a person changes it. Tell the user what you would change and why.',
        },
      });
      expect(fs.readFileSync(file, 'utf8')).toBe(before);
      expect(keptReasons()).toEqual([]);
    }
  );

  it('is let through for a tool that only reads it', async () => {
    // Arrange
    settings({guard: {mode: 'monitor'}});

    // Act
    const reply = await writes('.lilcaddie/config.json', {tool: 'Read'});

    // Assert
    expect(reply).toEqual({output: null});
  });
});
