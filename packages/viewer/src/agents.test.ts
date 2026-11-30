import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  postMessage,
  startHub,
  subscribeMessages,
  type AgentMessage,
  type Hub,
} from '@looprig/core';
import {clearLooprigEnv, writeFixture} from '@looprig/testing';

import {agentsView} from './agents.js';
import {API, agentsSchema, type AgentsView} from './api.js';
import {startViewer, type Viewer} from './server.js';

/** Messages as `recentMessages` returns them: newest first. */
function newestFirst(
  ...sent: ReadonlyArray<Omit<AgentMessage, 'seq' | 'createdAt' | 'sentBy'>>
): AgentMessage[] {
  return sent
    .map((message, index) => ({
      ...message,
      seq: index + 1,
      sentBy: 'mcp:test',
      createdAt: `2026-01-01T00:00:0${index}.000Z`,
    }))
    .toReversed();
}

describe('agentsView', () => {
  it('counts what each agent sent and received, by name', () => {
    const view = agentsView(
      newestFirst(
        {from: 'orchestrator', to: 'codex', body: 'one'},
        {from: 'orchestrator', to: 'claude', body: 'two'},
        {from: 'codex', to: 'orchestrator', body: 'three'}
      ),
      null
    );

    expect(view.agents).toEqual([
      {
        name: 'claude',
        sent: 0,
        received: 1,
        lastAt: '2026-01-01T00:00:01.000Z',
      },
      {name: 'codex', sent: 1, received: 1, lastAt: '2026-01-01T00:00:02.000Z'},
      {
        name: 'orchestrator',
        sent: 2,
        received: 1,
        lastAt: '2026-01-01T00:00:02.000Z',
      },
    ]);
  });

  it('keeps each direction between two agents apart, most recently used first', () => {
    const view = agentsView(
      newestFirst(
        {from: 'a', to: 'b', body: 'one', taskId: 't-1'},
        {from: 'a', to: 'b', body: 'two', taskId: 't-1'},
        {from: 'b', to: 'a', body: 'three'}
      ),
      null
    );

    expect(view.links).toEqual([
      {
        from: 'b',
        to: 'a',
        messages: 1,
        tasks: [],
        lastSeq: 3,
        lastAt: '2026-01-01T00:00:02.000Z',
      },
      {
        from: 'a',
        to: 'b',
        messages: 2,
        tasks: ['t-1'],
        lastSeq: 2,
        lastAt: '2026-01-01T00:00:01.000Z',
      },
    ]);
  });

  it('reads a task as handed over by its first message, and answered once the other replies about it', () => {
    const view = agentsView(
      newestFirst(
        {from: 'orchestrator', to: 'codex', body: 'Review it.', taskId: 't-1'},
        {from: 'orchestrator', to: 'claude', body: 'Test it.', taskId: 't-2'},
        {from: 'orchestrator', to: 'codex', body: 'Any news?', taskId: 't-1'},
        {from: 'codex', to: 'orchestrator', body: 'Reviewed.', taskId: 't-1'}
      ),
      null
    );

    expect(view.tasks).toMatchObject([
      {
        id: 't-1',
        from: 'orchestrator',
        to: 'codex',
        messages: 3,
        answered: true,
        lastSeq: 4,
      },
      {
        id: 't-2',
        from: 'orchestrator',
        to: 'claude',
        messages: 1,
        answered: false,
        lastSeq: 2,
      },
    ]);
  });

  it('sends the messages newest first, a long one cut short with its length kept', () => {
    const long = 'x'.repeat(2_000);
    const view = agentsView(
      newestFirst(
        {from: 'a', to: 'b', body: 'short', contextId: 'ctx'},
        {from: 'b', to: 'a', body: long, replyTo: 1}
      ),
      3
    );

    expect(view.listening).toBe(3);
    expect(view.messages.map(message => message.seq)).toEqual([2, 1]);
    expect(view.messages[0]?.body).toHaveLength(1_500);
    expect(view.messages[0]?.chars).toBe(2_000);
    expect(view.messages[0]?.replyTo).toBe(1);
    expect(view.messages[1]).toMatchObject({
      body: 'short',
      contextId: 'ctx',
      taskId: null,
      replyTo: null,
    });
  });

  it('is empty, not broken, with no messages', () => {
    expect(agentsView([], null)).toEqual({
      listening: null,
      agents: [],
      links: [],
      tasks: [],
      messages: [],
    });
  });
});

describe('the agents the viewer serves', () => {
  let root: string;
  let viewer: Viewer | undefined;
  let hub: Hub | undefined;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-viewer-agents-'));
    clearLooprigEnv();
    writeFixture(root, 'page/index.html', '<!doctype html><title>page</title>');
    writeFixture(root, 'page/app.js', 'export {};');
    writeFixture(root, 'page/app.css', 'body{}');
    writeFixture(root, '.looprig/loops/idle.json', {
      name: 'idle',
      phases: [{id: 'only'}],
    });
  });

  afterEach(async () => {
    await viewer?.close();
    viewer = undefined;
    await hub?.close();
    hub = undefined;
    vi.unstubAllEnvs();
    // Fails on Windows if the server left the store open.
    fs.rmSync(root, {recursive: true, force: true});
  });

  async function read(): Promise<AgentsView> {
    viewer ??= await startViewer({
      cwd: root,
      port: 0,
      assetsDir: path.join(root, 'page'),
    });
    const response = await fetch(new URL(API.agents, viewer.url), {
      headers: {authorization: `Bearer ${viewer.key}`},
    });
    expect(response.status).toBe(200);
    return agentsSchema.parse(await response.json());
  }

  it('shows what was sent, and that no hub is running', async () => {
    postMessage(
      root,
      {from: 'orchestrator', to: 'codex', body: 'Review it.', taskId: 't-1'},
      'test'
    );

    const view = await read();

    expect(view.listening).toBeNull();
    expect(view.agents.map(agent => agent.name)).toEqual([
      'codex',
      'orchestrator',
    ]);
    expect(view.tasks).toMatchObject([{id: 't-1', answered: false}]);
    expect(view.messages).toMatchObject([{body: 'Review it.'}]);
  });

  it('says how many listen when a hub is running', async () => {
    hub = await startHub({cwd: root});
    const subscription = await subscribeMessages(root, {
      to: 'codex',
      onMessage: () => undefined,
    });
    try {
      expect((await read()).listening).toBe(1);
    } finally {
      subscription.close();
    }
  });
});
