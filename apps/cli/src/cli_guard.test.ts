import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

const PROTECTED_REASON =
  'lilcaddie: "locked/a.ts" is protected during phase "do" of loop "easy". Solve the task without modifying it.';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-guard-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do', protect: ['locked/**']}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

function monitor(): void {
  writeFixture(root, '.lilcaddie/config.json', {guard: {mode: 'monitor'}});
}

const writesLocked = (at: string) => {
  vi.stubEnv(ENV.now, at);
  return runIn(
    root,
    ['hook', 'claude', 'pre-tool'],
    JSON.stringify({
      cwd: root,
      session_id: 'session-a',
      tool_name: 'Edit',
      tool_input: {file_path: path.join(root, 'locked', 'a.ts')},
    })
  );
};

describe('lilcaddie guard', () => {
  it('says the guard refuses, and that none was kept, in a project that names no mode', async () => {
    // Arrange: the project of beforeEach.

    // Act
    const result = await lilcaddie('guard');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.split('\n')).toEqual([
      'The guard refuses: guard.mode is "enforce".',
      'No would-be refusal was kept in the last 24 hours.',
    ]);
  });

  it('lists the would-be refusals newest first, each with its time, harness, tool and reason', async () => {
    // Arrange
    monitor();
    await lilcaddie('start', 'easy');
    await writesLocked('2026-01-10T10:00:00.000Z');
    await writesLocked('2026-01-10T11:00:00.000Z');
    vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');

    // Act
    const result = await lilcaddie('guard');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.split('\n')).toEqual([
      'The guard refuses nothing: guard.mode is "monitor". To have it refuse again, set "guard": {"mode": "enforce"} in .lilcaddie/config.json, or take the setting out.',
      '2 would-be refusal(s) in the last 24 hours, newest first:',
      `  2026-01-10T11:00:00.000Z  claude  Edit  ${PROTECTED_REASON}`,
      `  2026-01-10T10:00:00.000Z  claude  Edit  ${PROTECTED_REASON}`,
    ]);
  });

  it('lists only those kept in the hours asked for', async () => {
    // Arrange
    monitor();
    await lilcaddie('start', 'easy');
    await writesLocked('2026-01-10T09:00:00.000Z');
    await writesLocked('2026-01-10T11:30:00.000Z');
    vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');

    // Act
    const result = await lilcaddie('guard', '--hours', '1');

    // Assert
    expect(result.out.split('\n').slice(1)).toEqual([
      '1 would-be refusal(s) in the last 1 hours, newest first:',
      `  2026-01-10T11:30:00.000Z  claude  Edit  ${PROTECTED_REASON}`,
    ]);
  });

  it.each(['0', '673', 'soon'])(
    'refuses --hours %s, naming the range it accepts, and lists nothing',
    async hours => {
      // Arrange
      monitor();
      await lilcaddie('start', 'easy');
      await writesLocked('2026-01-10T11:30:00.000Z');

      // Act
      const result = await lilcaddie('guard', '--hours', hours);

      // Assert
      expect(result.code).toBe(EXIT_ERROR);
      expect(result.err).toContain('1 to 672');
      expect(result.out).toBe('');
    }
  );

  it('prints one versioned document for a script, each reason marked as text a session wrote', async () => {
    // Arrange
    monitor();
    await lilcaddie('start', 'easy');
    await writesLocked('2026-01-10T11:00:00.000Z');
    vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');

    // Act
    const result = await lilcaddie('guard', '--json');

    // Assert
    const json: unknown = JSON.parse(result.out);
    expect(json).toMatchObject({
      schema: 'lilcaddie.guard/1',
      mode: 'monitor',
      hours: 24,
      more: false,
      wouldRefuse: [
        {
          at: '2026-01-10T11:00:00.000Z',
          harness: 'claude',
          tool: 'Edit',
          session: 'session-a',
          phase: 'do',
          cut: false,
          reason: {untrusted: true, text: PROTECTED_REASON},
        },
      ],
    });
  });

  it('marks a reason that was cut', async () => {
    // Arrange
    const session = openProject(root, {actor: 'hook:claude'});
    try {
      session.engine.recordWouldRefuse({
        reason: `${'r'.repeat(2_000)}x`,
        tool: 'Edit',
        session: null,
        harness: 'claude',
      });
    } finally {
      session.close();
    }

    // Act
    const result = await lilcaddie('guard');

    // Assert
    expect(result.out.split('\n').at(-1)).toBe(
      `  2026-01-10T12:00:00.000Z  claude  Edit  ${'r'.repeat(2_000)} [cut]`
    );
  });

  it('says there are more where more than 500 were kept', async () => {
    // Arrange
    const session = openProject(root, {actor: 'hook:claude'});
    try {
      for (let n = 1; n <= 501; n += 1) {
        session.engine.recordWouldRefuse({
          reason: `refusal ${n}`,
          tool: 'Edit',
          session: null,
          harness: 'claude',
        });
      }
    } finally {
      session.close();
    }

    // Act
    const result = await lilcaddie('guard');

    // Assert
    const lines = result.out.split('\n');
    expect(lines.at(1)).toBe(
      '500 would-be refusal(s) in the last 24 hours, newest first:'
    );
    expect(lines.at(-1)).toBe(
      'There are more: only the newest 500 are listed. Ask for fewer hours.'
    );
  });
});
