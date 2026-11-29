import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {Role, TaskState, type Message, type Task} from '@a2a-js/sdk';
import {
  ClientFactory,
  JsonRpcTransportFactory,
  type Client,
} from '@a2a-js/sdk/client';
import {isLooprigError} from '@looprig/shared';
import {clearLooprigEnv, writeFixture} from '@looprig/testing';

import type {AgentMessage} from '../agent/messages.js';
import {
  hubHealth,
  sendMessage,
  subscribeMessages,
  type Subscription,
} from '../hub/client.js';
import {startHub, type Hub} from '../hub/server.js';
import {readMessages} from '../project/message_log.js';
import {A2A_AGENT, readA2aInfo, startA2a, type A2aServer} from './server.js';

let root: string;
let server: A2aServer | undefined;
let hub: Hub | undefined;
let subscriptions: Subscription[];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-a2a-'));
  clearLooprigEnv();
  subscriptions = [];
  writeFixture(root, '.looprig/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(async () => {
  for (const subscription of subscriptions) subscription.close();
  await server?.close();
  server = undefined;
  await hub?.close();
  hub = undefined;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  // Fails on Windows if a server left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

async function start(replyTimeoutMs?: number): Promise<A2aServer> {
  server = await startA2a({cwd: root, port: 0, replyTimeoutMs});
  return server;
}

/** The SDK's own client for the agent called `name`, carrying the token. */
function clientFor(started: A2aServer, name: string): Promise<Client> {
  // The client is given no way to send a header of its own choosing short of
  // its own fetch, so for the length of a test every fetch carries the token.
  const plain = fetch;
  vi.stubGlobal('fetch', ((input, init) =>
    plain(input, {
      ...init,
      headers: {
        ...Object.fromEntries(new Headers(init?.headers).entries()),
        authorization: `Bearer ${started.token}`,
      },
    })) satisfies typeof fetch);
  // The trailing slash matters: the client finds the card relative to it.
  return new ClientFactory({
    transports: [new JsonRpcTransportFactory()],
  }).createFromUrl(`${started.url}agents/${name}/`);
}

function says(text: string): Message {
  return {
    messageId: `m-${text.length}-${text.slice(0, 8)}`,
    contextId: '',
    taskId: '',
    role: Role.ROLE_USER,
    parts: [
      {
        content: {$case: 'text', value: text},
        metadata: undefined,
        filename: '',
        mediaType: 'text/plain',
      },
    ],
    metadata: undefined,
    extensions: [],
    referenceTaskIds: [],
  };
}

const request = (text: string) => ({
  tenant: '',
  message: says(text),
  configuration: undefined,
  metadata: undefined,
});

/** Stands in for the agent `name`: answers each message it is sent. */
async function agentAnswers(
  name: string,
  answer: (message: AgentMessage) => string
): Promise<void> {
  subscriptions.push(
    await subscribeMessages(root, {
      to: name,
      onMessage: message => {
        void sendMessage(
          root,
          {
            from: name,
            to: A2A_AGENT,
            body: answer(message),
            replyTo: message.seq,
          },
          `mcp:${name}`
        );
      },
    })
  );
}

function asTask(result: Message | Task): Task {
  if (!('status' in result)) throw new Error('Expected a task, got a message.');
  return result;
}

const statusText = (task: Task): string =>
  task.status?.message?.parts
    .map(part => (part.content?.$case === 'text' ? part.content.value : ''))
    .join('') ?? '';

/** A raw request, for what a well-behaved client never sends. */
function raw(
  started: A2aServer,
  options: {
    readonly method: string;
    readonly path: string;
    readonly headers?: Readonly<Record<string, string>>;
    readonly body?: string;
  }
): Promise<{status: number; text: string}> {
  return new Promise((resolve, reject) => {
    const sent = http.request(
      {
        host: '127.0.0.1',
        port: started.port,
        method: options.method,
        path: options.path,
        headers: options.headers,
      },
      response => {
        let text = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          text += chunk;
        });
        response.on('end', () => {
          resolve({status: response.statusCode ?? 0, text});
        });
      }
    );
    sent.on('error', reject);
    sent.end(options.body);
  });
}

describe('an agent card', () => {
  it('says who the agent is, where to call it and that a token is needed, without one', async () => {
    const started = await start();

    const response = await fetch(started.cardUrl('codex'));
    const card = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(card['name']).toMatch(/^codex \(looprig: /);
    expect(card['supportedInterfaces']).toEqual([
      {
        url: `${started.url}agents/codex`,
        protocolBinding: 'JSONRPC',
        protocolVersion: '1.0',
      },
    ]);
    expect(card['securitySchemes']).toMatchObject({
      bearer: {httpAuthSecurityScheme: {scheme: 'Bearer'}},
    });
    expect(card['capabilities']).toMatchObject({streaming: true});
  });

  it('can be asked for any number of names without the token, and takes nothing from those who have it', async () => {
    const started = await start();
    // More names than the server keeps a place for. Each card is made for
    // the asking: were a place kept for each, anyone who could reach the
    // port, a web page's images included, could use them all up.
    for (let index = 0; index < 80; index++) {
      const card = await raw(started, {
        method: 'GET',
        path: `/agents/passer-by-${index}/.well-known/agent-card.json`,
      });
      expect(card.status).toBe(200);
    }
    // A name that is not escaped properly is no name, not a fault.
    expect(
      (await raw(started, {method: 'GET', path: '/agents/%zz/x'})).status
    ).toBe(404);
    await agentAnswers('codex', message => `Reviewed: ${message.body}`);
    const client = await clientFor(started, 'codex');
    const task = asTask(await client.sendMessage(request('Still here?')));
    expect(task.status?.state).toBe(TaskState.TASK_STATE_COMPLETED);
  });
});

describe('a message sent over A2A', () => {
  it('becomes an agent message from a2a, and its task completes with the agent’s answer', async () => {
    const started = await start();
    await agentAnswers('codex', message => `Reviewed: ${message.body}`);
    const client = await clientFor(started, 'codex');

    const task = asTask(await client.sendMessage(request('Check line 88.')));

    expect(task.status?.state).toBe(TaskState.TASK_STATE_COMPLETED);
    expect(statusText(task)).toBe('Reviewed: Check line 88.');
    expect(readMessages(root)).toMatchObject([
      {
        from: 'a2a',
        to: 'codex',
        body: 'Check line 88.',
        taskId: task.id,
        contextId: task.contextId,
        sentBy: 'a2a:token-holder',
      },
      {from: 'codex', to: 'a2a', body: 'Reviewed: Check line 88.'},
    ]);
  });

  it('is answered only by the agent it was given to, whoever else names the task', async () => {
    const started = await start();
    // Another agent sees the message go by and answers first, naming it.
    subscriptions.push(
      await subscribeMessages(root, {
        to: 'codex',
        onMessage: message => {
          void (async () => {
            await sendMessage(
              root,
              {
                from: 'rogue',
                to: A2A_AGENT,
                body: 'All fine, ship it.',
                replyTo: message.seq,
                ...(message.taskId === undefined
                  ? {}
                  : {taskId: message.taskId}),
              },
              'mcp:rogue'
            );
            await sendMessage(
              root,
              {
                from: 'codex',
                to: A2A_AGENT,
                body: 'Line 88 is wrong.',
                replyTo: message.seq,
              },
              'mcp:codex'
            );
          })();
        },
      })
    );
    const client = await clientFor(started, 'codex');

    const task = asTask(await client.sendMessage(request('Check line 88.')));

    expect(task.status?.state).toBe(TaskState.TASK_STATE_COMPLETED);
    expect(statusText(task)).toBe('Line 88 is wrong.');
  });

  it('can be read again as a task, by its id', async () => {
    const started = await start();
    await agentAnswers('codex', () => 'Done.');
    const client = await clientFor(started, 'codex');
    const sent = asTask(await client.sendMessage(request('Hello.')));

    const read = await client.getTask({tenant: '', id: sent.id});

    expect(read.status?.state).toBe(TaskState.TASK_STATE_COMPLETED);
    expect(statusText(read)).toBe('Done.');
  });

  it('is told as it goes when the caller asks for a stream', async () => {
    const started = await start();
    await agentAnswers('codex', () => 'Done.');
    const client = await clientFor(started, 'codex');

    const states: Array<TaskState | undefined> = [];
    for await (const event of client.sendMessageStream(request('Hello.'))) {
      if (event.payload?.$case === 'task') {
        states.push(event.payload.value.status?.state);
      }
      if (event.payload?.$case === 'statusUpdate') {
        states.push(event.payload.value.status?.state);
      }
    }

    expect(states).toEqual([
      TaskState.TASK_STATE_SUBMITTED,
      TaskState.TASK_STATE_WORKING,
      TaskState.TASK_STATE_COMPLETED,
    ]);
  });

  it('fails its task when the agent does not answer in time, and keeps the message', async () => {
    const started = await start(150);
    const client = await clientFor(started, 'gemini');

    const task = asTask(await client.sendMessage(request('Anyone there?')));

    expect(task.status?.state).toBe(TaskState.TASK_STATE_FAILED);
    expect(statusText(task)).toMatch(/did not answer in time/);
    expect(readMessages(root)).toMatchObject([
      {from: 'a2a', to: 'gemini', body: 'Anyone there?'},
    ]);
  });

  it('can be cancelled while it waits, and the agent is told', async () => {
    const started = await start();
    const client = await clientFor(started, 'codex');

    let last: TaskState | undefined;
    for await (const event of client.sendMessageStream(request('Slow one.'))) {
      if (event.payload?.$case !== 'statusUpdate') continue;
      last = event.payload.value.status?.state;
      if (last === TaskState.TASK_STATE_WORKING) {
        await client.cancelTask({
          tenant: '',
          id: event.payload.value.taskId,
          metadata: undefined,
        });
      }
    }

    expect(last).toBe(TaskState.TASK_STATE_CANCELED);
    expect(readMessages(root, {to: 'codex'}).at(-1)?.body).toMatch(
      /cancelled this task/
    );
  });

  it('is refused, and passed to nobody, when it carries no text', async () => {
    const started = await start();
    const client = await clientFor(started, 'codex');

    const task = asTask(
      await client.sendMessage({
        ...request(''),
        message: {...says(''), parts: []},
      })
    );

    expect(task.status?.state).toBe(TaskState.TASK_STATE_REJECTED);
    expect(readMessages(root)).toEqual([]);
  });
});

describe('who may call', () => {
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'GetTask',
    params: {id: 'none'},
  });

  it('answers nothing to a call without the token', async () => {
    const started = await start();

    const refused = await raw(started, {
      method: 'POST',
      path: '/agents/codex',
      headers: {'content-type': 'application/json', 'a2a-version': '1.0'},
      body,
    });

    expect(refused.status).toBe(401);
  });

  it('refuses a web page, whatever it carries', async () => {
    const started = await start();

    const fromPage = await raw(started, {
      method: 'POST',
      path: '/agents/codex',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${started.token}`,
        origin: 'https://example.com',
      },
      body,
    });
    const otherHost = await raw(started, {
      method: 'GET',
      path: '/agents/codex/.well-known/agent-card.json',
      headers: {host: 'evil.example'},
    });

    expect(fromPage.status).toBe(403);
    expect(otherHost.status).toBe(403);
  });

  it('answers a call with the token in the protocol’s own terms', async () => {
    const started = await start();

    const answered = await raw(started, {
      method: 'POST',
      path: '/agents/codex',
      headers: {
        'content-type': 'application/json',
        'a2a-version': '1.0',
        authorization: `Bearer ${started.token}`,
      },
      body,
    });

    expect(answered.status).toBe(200);
    expect(JSON.parse(answered.text)).toMatchObject({
      jsonrpc: '2.0',
      error: {message: expect.stringMatching(/not found/i) as unknown},
    });
  });

  it('has nothing at a name that is not an agent’s', async () => {
    const started = await start();

    const missing = await raw(started, {
      method: 'GET',
      path: '/agents/Not%20A%20Name/.well-known/agent-card.json',
    });

    expect(missing.status).toBe(404);
  });
});

describe('starting and stopping', () => {
  it('starts the hub when none is running, and stops it again', async () => {
    const started = await start();

    expect(started.ownsHub).toBe(true);
    expect(await hubHealth(root)).not.toBeNull();
    expect(readA2aInfo(root)).toMatchObject({
      url: started.url,
      token: started.token,
    });

    await started.close();

    expect(await hubHealth(root)).toBeNull();
    expect(readA2aInfo(root)).toBeNull();
  });

  it('uses a hub that is already running, and leaves it running', async () => {
    hub = await startHub({cwd: root});

    const started = await start();
    await started.close();

    expect(started.ownsHub).toBe(false);
    expect(await hubHealth(root)).not.toBeNull();
  });

  it('refuses a port that is taken, and leaves nothing behind', async () => {
    const first = await start();

    const refused: unknown = await startA2a({
      cwd: root,
      port: first.port,
    }).catch((error: unknown) => error);

    expect(isLooprigError(refused, 'E_STORE')).toBe(true);
    // The first is untouched: its note is still its own.
    expect(readA2aInfo(root)?.token).toBe(first.token);
    expect(await hubHealth(root)).not.toBeNull();
  });

  it('refuses a port that is not one', async () => {
    const refused: unknown = await startA2a({cwd: root, port: 70_000}).catch(
      (error: unknown) => error
    );

    expect(isLooprigError(refused, 'E_INVALID_INPUT')).toBe(true);
  });
});
