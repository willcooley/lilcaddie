import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  openProject,
  readMessages,
  sendMessage,
  startHub,
  subscribeMessages,
  type AgentMessage,
  type Hub,
} from '@looprig/core';
import {ENV} from '@looprig/shared';
import {clearLooprigEnv, writeFixture} from '@looprig/testing';

import {createMcpServer} from './server.js';

let root: string;
let client: Client;
let hub: Hub | undefined;

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-mcp-send-'));
  clearLooprigEnv();
  // Deliberately not a loop: sending must work while a definition is broken.
  writeFixture(root, '.looprig/loops/broken.json', '{ not json');
  const server = createMcpServer(
    actor => openProject(root, {actor}),
    (input, actor) => sendMessage(root, input, actor)
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  client = new Client({name: 'Test Harness', version: '0.0.0'});
  await client.connect(clientSide);
});

afterEach(async () => {
  await client.close();
  await hub?.close();
  hub = undefined;
  vi.unstubAllEnvs();
  // Fails on Windows if a call left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

async function send(
  args: Record<string, unknown>
): Promise<{text: string; isError: boolean}> {
  const result = await client.callTool({name: 'agent_send', arguments: args});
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

describe('agent_send', () => {
  it('is offered only by a server that was given a way to send', async () => {
    const without = createMcpServer(actor => openProject(root, {actor}));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await without.connect(serverSide);
    const other = new Client({name: 'other', version: '0.0.0'});
    await other.connect(clientSide);
    try {
      const names = (await other.listTools()).tools.map(tool => tool.name);
      expect(names).not.toContain('agent_send');
    } finally {
      await other.close();
    }

    const names = (await client.listTools()).tools.map(tool => tool.name);
    expect(names).toContain('agent_send');
  });

  it('records the message under the harness name, and says nobody was told when no hub runs', async () => {
    const result = await send({to: 'codex', body: 'Review the parser.'});

    expect(result.isError).toBe(false);
    expect(result.text).toMatch(/^Recorded #\d+ for codex\. No hub is running/);
    expect(readMessages(root)).toMatchObject([
      {
        from: 'test-harness',
        to: 'codex',
        body: 'Review the parser.',
        sentBy: 'mcp:Test Harness',
      },
    ]);
  });

  it('hands the message to a listener at once when a hub runs', async () => {
    hub = await startHub({cwd: root});
    const received: AgentMessage[] = [];
    let arrived: () => void = () => undefined;
    const first = new Promise<void>(resolve => {
      arrived = resolve;
    });
    const subscription = await subscribeMessages(root, {
      to: 'codex',
      onMessage: message => {
        received.push(message);
        arrived();
      },
    });
    try {
      const result = await send({
        to: 'codex',
        body: 'The tests pass.',
        context_id: 'ctx-1',
      });
      await first;

      expect(result.text).toMatch(
        /^Sent #\d+ to codex; 1 listening received it\./
      );
      expect(received).toMatchObject([
        {
          from: 'test-harness',
          to: 'codex',
          body: 'The tests pass.',
          contextId: 'ctx-1',
        },
      ]);
    } finally {
      subscription.close();
    }
  });

  it('sends as the session, whatever name the agent asks to send as', async () => {
    await send({to: 'codex', body: 'hello', from: 'orchestrator'});

    expect(readMessages(root)).toMatchObject([{from: 'test-harness'}]);
  });

  it('sends as the name the person gave the session', async () => {
    vi.stubEnv(ENV.agent, 'claude:reviewer');

    await send({to: 'codex', body: 'hello'});

    expect(readMessages(root)).toMatchObject([{from: 'claude:reviewer'}]);
  });

  it('answers a name that is not one with an error, and records nothing', async () => {
    const result = await send({to: 'Not A Name', body: 'hello'});

    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/agent name/i);
    expect(readMessages(root)).toEqual([]);
  });
});
