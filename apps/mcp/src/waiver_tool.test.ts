import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {allowLongTests, writeFixture} from '@lilcaddie/testing';

import {connectRecorded} from './serve.js';
import {createMcpServer} from './server.js';

allowLongTests();

const REASON = 'The marker is quoted in a test fixture.';

let root: string;
let client: Client;

async function call(
  name: string,
  args: Record<string, unknown> = {}
): Promise<{text: string; isError: boolean}> {
  const result = await client.callTool({name, arguments: args});
  const content = Array.isArray(result.content) ? result.content : [];
  const text = content
    .map((part: unknown) =>
      typeof part === 'object' &&
      part !== null &&
      'text' in part &&
      typeof part.text === 'string'
        ? part.text
        : ''
    )
    .join('');
  return {text, isError: result.isError === true};
}

function kept(): ReadonlyArray<{
  readonly gate: string;
  readonly scope: string;
  readonly file: string | null;
  readonly state: string;
  readonly agent: boolean;
}> {
  const session = openProject(root);
  try {
    return session.engine.waivers().waivers.map(waiver => ({
      gate: waiver.gate,
      scope: waiver.scope,
      file: waiver.file,
      state: waiver.state,
      agent: waiver.agent,
    }));
  } finally {
    session.close();
  }
}

function start(): void {
  const session = openProject(root);
  try {
    session.engine.startRun('tidy');
  } finally {
    session.close();
  }
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-mcp-waiver-'));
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
  const server = createMcpServer(actor => {
    const session = openProject(root, {actor});
    return {
      engine: session.engine,
      close: () => {
        session.close();
      },
    };
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await connectRecorded(server, serverSide, {cwd: root, warn: () => undefined});
  client = new Client({name: 'test-harness', version: '0.0.0'});
  await client.connect(clientSide);
});

afterEach(async () => {
  await client.close();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('waiver_record', () => {
  it('records a one-file waiver as an agent’s, waiting for a person', async () => {
    // Arrange
    start();

    // Act
    const answer = await call('waiver_record', {
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });

    // Assert
    expect(answer.isError).toBe(false);
    expect(kept()).toEqual([
      {
        gate: 'no-todo',
        scope: 'file',
        file: 'src/a.ts',
        state: 'awaiting',
        agent: true,
      },
    ]);
  });

  it('tells the agent that the run cannot complete until a person confirms the waiver', async () => {
    // Arrange
    start();

    // Act
    const answer = await call('waiver_record', {
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });

    // Assert
    expect(answer.text).toContain(
      'The run cannot complete until a person confirms or refuses it'
    );
  });

  it.each(['path', 'everywhere'])(
    'refuses the scope "%s" and keeps nothing',
    async scope => {
      // Arrange
      start();

      // Act
      const answer = await call('waiver_record', {
        gate: 'no-todo',
        scope,
        path: 'src/**',
        reason: REASON,
      });

      // Assert
      expect(answer.isError).toBe(true);
      expect(kept()).toEqual([]);
    }
  );

  it('refuses when no run is live and keeps nothing', async () => {
    // Arrange: no run was started.

    // Act
    const answer = await call('waiver_record', {
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });

    // Assert
    expect(answer.isError).toBe(true);
    expect(kept()).toEqual([]);
  });
});

describe('waiver_list', () => {
  it('says that no waiver is recorded when there is none', async () => {
    // Arrange: nothing recorded.

    // Act
    const answer = await call('waiver_list');

    // Assert
    expect(answer).toEqual({text: 'No waiver is recorded.', isError: false});
  });

  it('lists a waiver with its gate, scope, reason and state', async () => {
    // Arrange
    start();
    await call('waiver_record', {
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });

    // Act
    const answer = await call('waiver_list');

    // Assert
    expect(answer.isError).toBe(false);
    expect(answer.text).toContain('no-todo');
    expect(answer.text).toContain('file src/a.ts');
    expect(answer.text).toContain('awaiting a person');
    expect(answer.text).toContain(REASON);
  });
});
