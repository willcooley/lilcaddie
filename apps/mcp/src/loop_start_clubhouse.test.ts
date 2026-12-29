import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, recordTrust} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {createMcpServer} from './server.js';

allowLongTests();

const WAITS = 'note: 1 record waits to be sent to Clubhouse.';

let home: string;
let root: string;
let client: Client;
let clubhouse: http.Server;
/** How the stand-in for the organisation's server answers a record. */
let recordStatus: number;
let recordsReceived: number;

async function textOf(name: string): Promise<string> {
  const args = name === 'loop_start' ? {loop: 'jot', goal: 'Write it'} : {};
  const result = await client.callTool({name, arguments: args});
  return JSON.stringify(result.content);
}

function statusOfTheRun(): string | undefined {
  const session = openProject(root);
  try {
    return session.engine.currentRun()?.status;
  } finally {
    session.close();
  }
}

beforeEach(async () => {
  clearLilCaddieEnv();
  home = stubHome();
  recordStatus = 200;
  recordsReceived = 0;
  clubhouse = http.createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      const isRecord = request.url === '/api/records';
      if (isRecord) recordsReceived += 1;
      response.writeHead(isRecord ? recordStatus : 200, {
        'content-type': 'application/json',
      });
      response.end('{"checkout":"c1","repository":"shop","mark":"signed"}');
    });
  });
  await new Promise<void>(resolve => {
    clubhouse.listen(0, '127.0.0.1', resolve);
  });
  const bound = clubhouse.address();
  const port = typeof bound === 'object' && bound !== null ? bound.port : 0;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-mcp-clubhouse-'));
  writeFixture(root, '.lilcaddie/loops/jot.json', {
    name: 'jot',
    phases: [{id: 'write', gates: [{type: 'evidence', kind: 'written'}]}],
  });
  writeFixture(root, '.lilcaddie/orchestrator.json', {
    routes: [{id: 'go', to: 'jot'}],
  });
  const session = openProject(root, {actor: 'test'});
  try {
    await session.engine.linkCheckout({
      server: `http://127.0.0.1:${port}`,
      code: 'A'.repeat(22),
    });
    session.engine.setForwardLevel('results');
  } finally {
    session.close();
  }
  recordTrust(root);
  const server = createMcpServer(actor => openProject(root, {actor}));
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  client = new Client({name: 'test-harness', version: '0.0.0'});
  await client.connect(clientSide);
});

afterEach(async () => {
  await client.close();
  clubhouse.closeAllConnections();
  await new Promise<void>(resolve => {
    clubhouse.close(() => {
      resolve();
    });
  });
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe.each(['loop_start', 'loop_route'])(
  'a run %s starts in a linked checkout',
  tool => {
    it('has its record sent, and nothing said of it', async () => {
      // Act
      const text = await textOf(tool);

      // Assert
      expect(recordsReceived).toBe(1);
      expect(text).not.toContain('note:');
    });

    it('is started where the server fails, saying that its record waits', async () => {
      // Arrange
      recordStatus = 503;

      // Act
      const text = await textOf(tool);

      // Assert
      expect(text).toContain(WAITS);
      expect(statusOfTheRun()).toBe('active');
    });
  }
);

describe('a run started once another has completed, in a linked checkout', () => {
  it('is started where the server fails, saying that both records wait', async () => {
    // Arrange
    recordStatus = 503;
    await textOf('loop_start');
    await client.callTool({
      name: 'evidence_add',
      arguments: {kind: 'written', summary: 'Wrote it.'},
    });

    // Act
    const text = await textOf('loop_advance');

    // Assert
    expect(text).toContain('orchestrator: start → jot');
    expect(text).toContain('note: 2 records wait to be sent to Clubhouse.');
    expect(statusOfTheRun()).toBe('active');
  });
});
