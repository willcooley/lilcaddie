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

const REASON = 'The marker is quoted in a test fixture.';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-waiver-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
  writeFixture(root, '.lilcaddie/loops/tidy.json', {
    name: 'tidy',
    phases: [
      {
        id: 'do',
        gates: [
          {
            id: 'no-todo',
            type: 'grep',
            path: 'src/**',
            pattern: 'TODO',
            absent: true,
          },
        ],
      },
    ],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

interface Kept {
  readonly id: string;
  readonly gate: string;
  readonly scope: string;
  readonly path: string | null;
  readonly state: string;
  readonly agent: boolean;
  readonly by: string;
}

function kept(): Kept[] {
  const session = openProject(root);
  try {
    return session.engine.waivers().waivers.map(waiver => ({
      id: waiver.id,
      gate: waiver.gate,
      scope: waiver.scope,
      path: waiver.path,
      state: waiver.state,
      agent: waiver.agent,
      by: waiver.by,
    }));
  } finally {
    session.close();
  }
}

/** An agent's waiver of one file, recorded the way the MCP server does. */
async function agentWaives(): Promise<string> {
  await lilcaddie('start', 'tidy');
  const session = openProject(root, {actor: 'mcp:claude'});
  try {
    return session.engine.recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    }).id;
  } finally {
    session.close();
  }
}

function liveRunId(): string | null {
  const session = openProject(root);
  try {
    return session.engine.status().run?.id ?? null;
  } finally {
    session.close();
  }
}

const asAgent = (): void => {
  vi.stubEnv('CLAUDECODE', '1');
};

describe('lilcaddie waive', () => {
  it('records a path waiver that is in force at once', async () => {
    // Arrange: the project of beforeEach.

    // Act
    const result = await lilcaddie(
      'waive',
      'no-todo',
      '--scope',
      'path',
      '--path',
      'src/**',
      '--reason',
      REASON
    );

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(
      kept().map(waiver => [
        waiver.gate,
        waiver.scope,
        waiver.path,
        waiver.state,
        waiver.agent,
      ])
    ).toEqual([['no-todo', 'path', 'src/**', 'in-force', false]]);
  });

  it('records an everywhere waiver', async () => {
    // Arrange: the project of beforeEach.

    // Act
    await lilcaddie(
      'waive',
      'no-todo',
      '--scope',
      'everywhere',
      '--reason',
      REASON
    );

    // Assert
    expect(kept().map(waiver => [waiver.scope, waiver.state])).toEqual([
      ['everywhere', 'in-force'],
    ]);
  });

  it('says what it recorded', async () => {
    // Arrange: the project of beforeEach.

    // Act
    const result = await lilcaddie(
      'waive',
      'no-todo',
      '--scope',
      'everywhere',
      '--reason',
      REASON
    );

    // Assert
    expect(result.out).toBe(
      `Waiver ${kept()[0]?.id ?? ''} recorded for the gate "no-todo", everywhere. It is in force now.`
    );
  });

  it('refuses a reason shorter than 20 characters and keeps nothing', async () => {
    // Arrange: the project of beforeEach.

    // Act
    const result = await lilcaddie(
      'waive',
      'no-todo',
      '--scope',
      'everywhere',
      '--reason',
      'too short'
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(kept()).toEqual([]);
  });

  it('is refused from inside an agent process, and keeps nothing', async () => {
    // Arrange
    asAgent();

    // Act
    const result = await lilcaddie(
      'waive',
      'no-todo',
      '--scope',
      'everywhere',
      '--reason',
      REASON
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('from inside an agent process');
    expect(kept()).toEqual([]);
  });
});

describe('lilcaddie waiver', () => {
  it('confirms an agent’s waiver, which is then in force', async () => {
    // Arrange
    const id = await agentWaives();

    // Act
    const result = await lilcaddie('waiver', 'confirm', id);

    // Assert
    expect(result.out).toBe(
      `Waiver ${id} confirmed: it is in force in every run.`
    );
    expect(kept().map(waiver => waiver.state)).toEqual(['in-force']);
  });

  it('refuses an agent’s waiver, which then shows as refused', async () => {
    // Arrange
    const id = await agentWaives();

    // Act
    const result = await lilcaddie('waiver', 'refuse', id);

    // Assert
    expect(result.out).toBe(`Waiver ${id} refused: it covers nothing.`);
    expect(kept().map(waiver => waiver.state)).toEqual(['refused']);
  });

  it('revokes a waiver in force, which then shows as revoked', async () => {
    // Arrange
    const id = await agentWaives();
    await lilcaddie('waiver', 'confirm', id);

    // Act
    const result = await lilcaddie('waiver', 'revoke', id);

    // Assert
    expect(result.out).toBe(`Waiver ${id} revoked: it covers nothing.`);
    expect(kept().map(waiver => waiver.state)).toEqual(['revoked']);
  });

  it.each(['confirm', 'refuse', 'revoke'])(
    'refuses to %s from inside an agent process, and the waiver stays as it was',
    async action => {
      // Arrange
      const id = await agentWaives();
      asAgent();

      // Act
      const result = await lilcaddie('waiver', action, id);

      // Assert
      expect(result.code).toBe(EXIT_ERROR);
      expect(result.err).toContain('from inside an agent process');
      expect(kept().map(waiver => waiver.state)).toEqual(['awaiting']);
    }
  );

  it('refuses an action it does not know, and the waiver stays as it was', async () => {
    // Arrange
    const id = await agentWaives();

    // Act
    const result = await lilcaddie('waiver', 'delete', id);

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(kept().map(waiver => waiver.state)).toEqual(['awaiting']);
  });
});

describe('lilcaddie waivers', () => {
  it('says that no waiver is recorded when there is none', async () => {
    // Arrange: the project of beforeEach.

    // Act
    const result = await lilcaddie('waivers');

    // Assert
    expect(result.out).toBe('No waiver is recorded.');
  });

  it('lists each waiver with its state, gate, scope, who, when and reason', async () => {
    // Arrange
    const id = await agentWaives();

    // Act
    const result = await lilcaddie('waivers');

    // Assert
    expect(result.out.split('\n')).toEqual([
      '1 waiver(s), newest first:',
      `  ${id}  awaiting a person  no-todo  file src/a.ts  mcp:claude  2026-01-10T12:00:00.000Z  ${REASON}`,
    ]);
  });

  it('marks a waiver in force that covered nothing the last time its gate was judged', async () => {
    // Arrange
    const id = await agentWaives();
    await lilcaddie('waiver', 'confirm', id);
    writeFixture(root, 'src/a.ts', 'export const a = 1;\n');
    await lilcaddie('advance');

    // Act
    const result = await lilcaddie('waivers');

    // Assert
    expect(result.out.split('\n')).toEqual([
      '1 waiver(s), newest first:',
      `  ${id}  in force  no-todo  file src/a.ts  mcp:claude  2026-01-10T12:00:00.000Z  ${REASON}  (covered nothing the last time its gate was judged)`,
    ]);
  });

  it('prints the same list as JSON', async () => {
    // Arrange
    const id = await agentWaives();
    const runId = liveRunId();

    // Act
    const result = await lilcaddie('waivers', '--json');

    // Assert
    expect(JSON.parse(result.out)).toEqual({
      schema: 'lilcaddie.waivers/1',
      more: false,
      waivers: [
        {
          id,
          gate: {untrusted: true, text: 'no-todo'},
          scope: 'file',
          rule: null,
          file: {untrusted: true, text: 'src/a.ts'},
          text: null,
          path: null,
          reason: {
            untrusted: true,
            text: 'The marker is quoted in a test fixture.',
          },
          by: 'mcp:claude',
          agent: true,
          runId,
          state: 'awaiting',
          unused: false,
          at: '2026-01-10T12:00:00.000Z',
        },
      ],
    });
  });
});
