import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {Role, TaskState, type Message, type Task} from '@a2a-js/sdk';
import {
  ClientFactory,
  JsonRpcTransportFactory,
  type Client,
} from '@a2a-js/sdk/client';
import {isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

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
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-a2a-'));
  clearLilCaddieEnv();
  subscriptions = [];
  writeFixture(root, '.lilcaddie/loops/idle.json', {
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
  fs.rmSync(root, {recursive: true, force: true});
});

async function start(
  replyTimeoutMs?: number,
  limits: {readonly maxWaiting?: number; readonly maxTasks?: number} = {}
): Promise<A2aServer> {
  server = await startA2a({
    cwd: root,
    port: 0,
    callers: [CALLER],
    replyTimeoutMs,
    ...limits,
  });
  return server;
}

const CALLER = 'tester';

function tokenOf(started: A2aServer): string {
  return started.callers.get(CALLER) ?? '';
}

function clientFor(started: A2aServer, name: string): Promise<Client> {
  const plain = fetch;
  vi.stubGlobal('fetch', ((input, init) =>
    plain(input, {
      ...init,
      headers: {
        ...Object.fromEntries(new Headers(init?.headers).entries()),
        authorization: `Bearer ${tokenOf(started)}`,
      },
    })) satisfies typeof fetch);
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
    expect(card['name']).toMatch(/^codex \(lilcaddie: /);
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
    for (let index = 0; index < 80; index++) {
      const card = await raw(started, {
        method: 'GET',
        path: `/agents/passer-by-${index}/.well-known/agent-card.json`,
      });
      expect(card.status).toBe(200);
    }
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
        sentBy: `a2a:caller:${CALLER}`,
      },
      {from: 'codex', to: 'a2a', body: 'Reviewed: Check line 88.'},
    ]);
  });

  it('is answered only by the agent it was given to, whoever else names the task', async () => {
    const started = await start();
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

  it('is not passed on as a follow-up while its task still waits, and the task is not lost', async () => {
    const started = await start();
    const client = await clientFor(started, 'codex');

    let followUp: Promise<Message | Task> | undefined;
    let told = '';
    let last: TaskState | undefined;
    for await (const event of client.sendMessageStream(request('Slow one.'))) {
      if (event.payload?.$case !== 'statusUpdate') continue;
      const update = event.payload.value;
      last = update.status?.state;
      const text =
        update.status?.message?.parts
          .map(part =>
            part.content?.$case === 'text' ? part.content.value : ''
          )
          .join('') ?? '';
      if (last === TaskState.TASK_STATE_WORKING && followUp === undefined) {
        followUp = client.sendMessage({
          ...request('Follow-up.'),
          message: {
            ...says('Follow-up.'),
            taskId: update.taskId,
            contextId: update.contextId,
          },
        });
      } else if (text.includes('was not passed on')) {
        told = text;
        await client.cancelTask({
          tenant: '',
          id: update.taskId,
          metadata: undefined,
        });
      }
    }

    expect(told).toMatch(/still waits for codex’s answer/);
    expect(last).toBe(TaskState.TASK_STATE_CANCELED);
    expect(
      asTask(await (followUp ?? Promise.reject(new Error('none'))))
    ).toMatchObject({status: {state: TaskState.TASK_STATE_CANCELED}});
    expect(readMessages(root, {to: 'codex'}).map(sent => sent.body)).toEqual([
      'Slow one.',
      expect.stringMatching(/cancelled this task/),
    ]);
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

  it('is turned away, and passed to nobody, once the server has taken its fill', async () => {
    const started = await start(undefined, {maxTasks: 1});
    await agentAnswers('codex', message => `Reviewed: ${message.body}`);
    const client = await clientFor(started, 'codex');
    asTask(await client.sendMessage(request('First.')));

    const second = await client.sendMessage(request('Second.'));

    expect('status' in second).toBe(false);
    expect(JSON.stringify(second)).toMatch(/has taken 1 tasks/);
    expect(readMessages(root, {to: 'codex'}).map(sent => sent.body)).toEqual([
      'First.',
    ]);
  });

  it('is turned away while as many as may wait are waiting', async () => {
    const started = await start(undefined, {maxWaiting: 1});
    const client = await clientFor(started, 'codex');

    let turnedAway: Message | Task | undefined;
    for await (const event of client.sendMessageStream(request('Slow one.'))) {
      if (event.payload?.$case !== 'statusUpdate') continue;
      if (event.payload.value.status?.state !== TaskState.TASK_STATE_WORKING) {
        continue;
      }
      turnedAway = await client.sendMessage(request('One too many.'));
      await client.cancelTask({
        tenant: '',
        id: event.payload.value.taskId,
        metadata: undefined,
      });
    }

    expect(JSON.stringify(turnedAway)).toMatch(/waiting for an answer already/);
    expect(
      readMessages(root, {to: 'codex'}).map(sent => sent.body)
    ).not.toContain('One too many.');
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
        authorization: `Bearer ${tokenOf(started)}`,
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
        authorization: `Bearer ${tokenOf(started)}`,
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

  it('has nothing at the names that are a person’s and its own', async () => {
    const started = await start();

    for (const name of ['human', A2A_AGENT]) {
      const card = await raw(started, {
        method: 'GET',
        path: `/agents/${name}/.well-known/agent-card.json`,
      });
      const sent = await raw(started, {
        method: 'POST',
        path: `/agents/${name}`,
        headers: {
          'content-type': 'application/json',
          'a2a-version': '1.0',
          authorization: `Bearer ${tokenOf(started)}`,
        },
        body,
      });
      expect([name, card.status, sent.status]).toEqual([name, 404, 404]);
    }
  });
});

describe('callers with a token each', () => {
  const rpc = (
    started: A2aServer,
    token: string | undefined,
    method: string,
    params: object
  ): Promise<unknown> =>
    raw(started, {
      method: 'POST',
      path: '/agents/codex',
      headers: {
        'content-type': 'application/json',
        'a2a-version': '1.0',
        authorization: `Bearer ${token ?? ''}`,
      },
      body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params}),
    }).then(answered => JSON.parse(answered.text) as unknown);

  it('keeps one caller’s task from another: not read, not listed, not cancelled', async () => {
    server = await startA2a({cwd: root, port: 0, callers: ['alpha', 'beta']});
    const started = server;
    const alpha = started.callers.get('alpha');
    const beta = started.callers.get('beta');
    expect(new Set([alpha, beta]).size).toBe(2);

    const sent = await rpc(started, alpha, 'SendMessage', {
      message: {
        messageId: 'm-1',
        role: 'ROLE_USER',
        parts: [{text: 'Review the diff.'}],
      },
      configuration: {returnImmediately: true},
    });
    const taskId = z
      .object({result: z.object({task: z.object({id: z.string().min(1)})})})
      .parse(sent).result.task.id;

    expect(await rpc(started, alpha, 'GetTask', {id: taskId})).toMatchObject({
      result: {id: taskId},
    });
    expect(
      JSON.stringify(await rpc(started, alpha, 'ListTasks', {}))
    ).toContain(taskId);
    for (const other of [beta]) {
      expect(await rpc(started, other, 'GetTask', {id: taskId})).toMatchObject({
        error: {message: expect.stringMatching(/not found/i) as unknown},
      });
      expect(
        JSON.stringify(await rpc(started, other, 'ListTasks', {}))
      ).not.toContain(taskId);
      expect(
        await rpc(started, other, 'CancelTask', {id: taskId})
      ).toMatchObject({
        error: {message: expect.stringMatching(/not found/i) as unknown},
      });
    }
    expect(await rpc(started, alpha, 'GetTask', {id: taskId})).toMatchObject({
      result: {status: {state: 'TASK_STATE_WORKING'}},
    });
    expect(readMessages(root, {to: 'codex'}).map(m => m.sentBy)).toEqual([
      'a2a:caller:alpha',
    ]);
    expect(readA2aInfo(root)?.callers).toEqual({alpha, beta});
  });

  it('has no token that is everyone’s: it is not started without a caller, and nothing but a caller’s token is taken', async () => {
    await expect(startA2a({cwd: root, port: 0, callers: []})).rejects.toSatisfy(
      error => isLilCaddieError(error) && error.code === 'E_INVALID_INPUT'
    );
    expect(readA2aInfo(root)).toBeNull();

    server = await startA2a({cwd: root, port: 0, callers: ['alpha']});
    const note = readA2aInfo(root);
    expect(Object.keys(note ?? {}).sort()).toEqual([
      'callers',
      'instance',
      'pid',
      'startedAt',
      'url',
    ]);
    for (const token of [note?.instance, '', 'alpha']) {
      expect(await rpc(server, token, 'ListTasks', {})).toMatchObject({
        error: expect.stringMatching(/caller’s token/) as unknown,
      });
    }
    expect(
      await rpc(server, server.callers.get('alpha'), 'ListTasks', {})
    ).toMatchObject({result: {}});
  });

  it('refuses a caller name that is not one, before anything is started', async () => {
    for (const callers of [['Not A Name'], ['ok', '-x']]) {
      await expect(startA2a({cwd: root, port: 0, callers})).rejects.toSatisfy(
        error => isLilCaddieError(error) && error.code === 'E_INVALID_INPUT'
      );
    }
    expect(readA2aInfo(root)).toBeNull();
    expect(await hubHealth(root)).toBeNull();
  });
});

describe('starting and stopping', () => {
  it('starts the hub when none is running, and stops it again', async () => {
    const started = await start();

    expect(started.ownsHub).toBe(true);
    expect(await hubHealth(root)).not.toBeNull();
    expect(readA2aInfo(root)).toMatchObject({
      url: started.url,
      callers: {[CALLER]: tokenOf(started)},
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
      callers: [CALLER],
    }).catch((error: unknown) => error);

    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(readA2aInfo(root)?.callers).toEqual({[CALLER]: tokenOf(first)});
    expect(await hubHealth(root)).not.toBeNull();
  });

  it('refuses a port that is not one', async () => {
    const refused: unknown = await startA2a({
      cwd: root,
      port: 70_000,
      callers: [CALLER],
    }).catch((error: unknown) => error);

    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
  });
});
