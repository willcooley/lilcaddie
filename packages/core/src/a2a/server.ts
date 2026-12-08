import {randomUUID, timingSafeEqual} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import type {AddressInfo} from 'node:net';
import * as path from 'node:path';
import {z} from 'zod';

import {
  A2A_VERSION_HEADER,
  AGENT_CARD_PATH,
  AgentCard,
  Extensions,
  HTTP_EXTENSION_HEADER,
  Role,
  SSE_HEADERS,
  TaskState,
  formatSSEErrorEvent,
  formatSSEEvent,
  type Message,
  type Task,
} from '@a2a-js/sdk';
import {
  AgentEvent,
  DefaultRequestHandler,
  InMemoryTaskStore,
  JsonRpcTransportHandler,
  ServerCallContext,
  validateVersion,
  type AgentExecutor,
  type ExecutionEventBus,
  type RequestContext,
  type User,
} from '@a2a-js/sdk/server';
import {
  LilCaddieError,
  errorChain,
  errorCode,
  nowIso,
  sha256,
} from '@lilcaddie/shared';

import {
  A2A_AGENT,
  MAX_MESSAGE_CHARS,
  agentNameSchema,
  type AgentMessage,
} from '../agent/messages.js';
import {
  hubHealth,
  sendMessage,
  subscribeMessages,
  type Subscription,
} from '../hub/client.js';
import {newHubToken} from '../hub/endpoint.js';
import {refusalRecorder} from '../hub/refusals.js';
import {startHub, type Hub} from '../hub/server.js';
import {findProjectRoot, resolveStoreFile} from '../project/locate.js';

export const DEFAULT_A2A_PORT = 4748;
export {A2A_AGENT};
export const DEFAULT_REPLY_TIMEOUT_MS = 15 * 60 * 1000;

const HOST = '127.0.0.1';
const A2A_FILE = 'a2a.json';
const OWNER_ONLY = 0o600;
const MAX_REQUEST_BYTES = 256 * 1024;
const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_AGENTS = 64;
const MAX_WAITING_TASKS = 64;
const MAX_TASKS = 2_000;
const MAX_CALLERS = 32;
const RESERVED_NAMES: ReadonlySet<string> = new Set(['human', A2A_AGENT]);
const AGENT_VERSION = '0.1.0';
const TEXT = 'text/plain';
const BEARER = 'bearer';

const a2aInfoSchema = z.strictObject({
  pid: z.number().int().positive(),
  url: z.string().min(1),
  instance: z.string().min(1),
  callers: z.record(z.string(), z.string().min(1)),
  startedAt: z.string().min(1),
});
export type A2aInfo = z.infer<typeof a2aInfoSchema>;

export interface A2aOptions {
  readonly cwd: string;
  readonly port?: number | undefined;
  readonly replyTimeoutMs?: number | undefined;
  readonly maxWaiting?: number | undefined;
  readonly maxTasks?: number | undefined;
  readonly callers: readonly string[];
}

export interface A2aServer {
  readonly url: string;
  readonly port: number;
  readonly callers: ReadonlyMap<string, string>;
  readonly ownsHub: boolean;
  cardUrl(name: string): string;
  close(): Promise<void>;
}

function a2aFile(root: string): string {
  return path.join(path.dirname(resolveStoreFile(root)), A2A_FILE);
}

export function readA2aInfo(root: string): A2aInfo | null {
  try {
    const parsed = a2aInfoSchema.safeParse(
      JSON.parse(fs.readFileSync(a2aFile(root), 'utf8')) as unknown
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function callerUser(name: string): User {
  return {isAuthenticated: true, userName: name};
}

function textOf(message: Message): string {
  return message.parts
    .map(part => (part.content?.$case === 'text' ? part.content.value : ''))
    .filter(text => text !== '')
    .join('\n');
}

function agentSays(
  text: string,
  taskId: string,
  contextId: string,
  metadata?: Readonly<Record<string, unknown>>
): Message {
  return {
    messageId: randomUUID(),
    contextId,
    taskId,
    role: Role.ROLE_AGENT,
    parts: [
      {
        content: {$case: 'text', value: text},
        metadata: undefined,
        filename: '',
        mediaType: TEXT,
      },
    ],
    metadata: metadata === undefined ? undefined : {...metadata},
    extensions: [],
    referenceTaskIds: [],
  };
}

type Waited =
  | {readonly how: 'answered'; readonly reply: AgentMessage}
  | {readonly how: 'timeout' | 'canceled' | 'closed'};

interface Waiter {
  readonly agent: string;
  readonly contextId: string;
  sentSeq: number | null;
  readonly settle: (waited: Waited) => void;
}

export async function startA2a(options: A2aOptions): Promise<A2aServer> {
  const port = options.port ?? DEFAULT_A2A_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new LilCaddieError(`"${String(port)}" is not a port.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Use a whole number from 1 to 65535, or 0 to let the system choose.',
    });
  }
  const replyTimeoutMs = options.replyTimeoutMs ?? DEFAULT_REPLY_TIMEOUT_MS;
  const maxWaiting = options.maxWaiting ?? MAX_WAITING_TASKS;
  const maxTasks = options.maxTasks ?? MAX_TASKS;
  let taken = 0;
  const root = findProjectRoot(options.cwd);
  const project = path.basename(root);
  const callerNames = [...new Set(options.callers)];
  if (callerNames.length === 0) {
    throw new LilCaddieError('No caller was named, so nobody could call.', {
      code: 'E_INVALID_INPUT',
      hint: 'Name each agent that will call, such as --caller reviewer. Each gets a token of its own; there is no token that is everyone’s.',
    });
  }
  if (callerNames.length > MAX_CALLERS) {
    throw new LilCaddieError(
      `${callerNames.length} callers were named, and the server keeps a token for at most ${MAX_CALLERS}.`,
      {code: 'E_INVALID_INPUT', hint: 'Name fewer callers.'}
    );
  }
  for (const caller of callerNames) {
    if (!agentNameSchema.safeParse(caller).success) {
      throw new LilCaddieError(`"${caller}" is not a name a caller can have.`, {
        code: 'E_INVALID_INPUT',
        hint: 'Use lowercase letters, digits and . _ : - , such as "reviewer".',
      });
    }
  }
  const instance = newHubToken();
  const callerTokens = new Map(
    callerNames.map(caller => [caller, newHubToken()] as const)
  );
  const holders: ReadonlyArray<{readonly digest: Buffer; readonly user: User}> =
    [...callerTokens].map(([caller, secret]) => ({
      digest: Buffer.from(sha256(secret), 'hex'),
      user: callerUser(`caller:${caller}`),
    }));
  const startedAt = nowIso();

  const refused = refusalRecorder(root, 'a2a');
  const waiters = new Map<string, Waiter>();
  /**
   * Tasks whose execution has not finished, each with a promise of its end. A
   * follow-up to one shares its event bus, which the SDK finishes when any
   * execution returns, so it must neither take its waiter nor return first.
   */
  const running = new Map<string, Promise<void>>();
  const settle = (taskId: string, waited: Waited): void => {
    const waiter = waiters.get(taskId);
    if (waiter === undefined) return;
    waiters.delete(taskId);
    waiter.settle(waited);
  };
  const onReply = (reply: AgentMessage): void => {
    for (const [taskId, waiter] of waiters) {
      if (
        reply.from === waiter.agent &&
        (reply.taskId === taskId ||
          (waiter.sentSeq !== null && reply.replyTo === waiter.sentSeq))
      ) {
        settle(taskId, {how: 'answered', reply});
        return;
      }
    }
  };

  let baseUrl = '';
  const agentUrl = (name: string): string =>
    `${baseUrl}agents/${encodeURIComponent(name)}`;

  const cardFor = (name: string): AgentCard => ({
    name: `${name} (lilcaddie: ${project})`,
    description: `The agent "${name}" working on the repository "${project}", reached through lilcaddie. Text sent here is recorded in that project's ledger and handed to the agent's session; the task completes when the agent answers. An answer is that agent's own claim: it is not proof that anything was done.`,
    supportedInterfaces: [
      {
        url: agentUrl(name),
        protocolBinding: 'JSONRPC',
        tenant: '',
        protocolVersion: '1.0',
      },
    ],
    provider: undefined,
    version: AGENT_VERSION,
    capabilities: {streaming: true, pushNotifications: false, extensions: []},
    securitySchemes: {
      [BEARER]: {
        scheme: {
          $case: 'httpAuthSecurityScheme',
          value: {
            description:
              'The caller’s own token, from "callers" in the project’s .lilcaddie/state/a2a.json: `lilcaddie a2a --caller <name>` makes one for each caller it is started with.',
            scheme: 'Bearer',
            bearerFormat: '',
          },
        },
      },
    },
    securityRequirements: [{schemes: {[BEARER]: {list: []}}}],
    defaultInputModes: [TEXT],
    defaultOutputModes: [TEXT],
    skills: [
      {
        id: 'message',
        name: `Message ${name}`,
        description: `Passes text to ${name} and returns its answer. The agent may be busy or not running: the task waits, and fails if no answer comes in time.`,
        tags: ['lilcaddie', 'message'],
        examples: [],
        inputModes: [TEXT],
        outputModes: [TEXT],
        securityRequirements: [],
      },
    ],
    signatures: [],
  });

  const executorFor = (name: string): AgentExecutor => ({
    execute: async (
      request: RequestContext,
      bus: ExecutionEventBus
    ): Promise<void> => {
      const {taskId, contextId} = request;
      const going = running.get(taskId);
      if (going !== undefined) {
        bus.publish(
          AgentEvent.statusUpdate({
            taskId,
            contextId,
            status: {
              state: TaskState.TASK_STATE_WORKING,
              message: agentSays(
                `This task still waits for ${name}’s answer to what it sent before, so this message was not passed on. Send it once the task has ended, or cancel the task first.`,
                taskId,
                contextId
              ),
              timestamp: nowIso(),
            },
            metadata: undefined,
          })
        );
        await going;
        return;
      }
      if (request.task === undefined) {
        const full =
          taken >= maxTasks
            ? `This server has taken ${maxTasks} tasks, which is as many as it keeps. Start it again to send more.`
            : waiters.size >= maxWaiting
              ? `${maxWaiting} tasks are waiting for an answer already. Send this again when one has ended.`
              : null;
        if (full !== null) {
          bus.publish(AgentEvent.message(agentSays(full, '', contextId)));
          bus.finished();
          return;
        }
        taken += 1;
      }
      const status = (
        state: TaskState,
        text: string,
        metadata?: object
      ): void => {
        bus.publish(
          AgentEvent.statusUpdate({
            taskId,
            contextId,
            status: {
              state,
              message: agentSays(text, taskId, contextId, {...metadata}),
              timestamp: nowIso(),
            },
            metadata: undefined,
          })
        );
      };
      const task: Task = request.task ?? {
        id: taskId,
        contextId,
        status: {
          state: TaskState.TASK_STATE_SUBMITTED,
          message: undefined,
          timestamp: nowIso(),
        },
        artifacts: [],
        history: [request.userMessage],
        metadata: undefined,
      };
      let ended = (): void => undefined;
      running.set(
        taskId,
        new Promise<void>(resolve => {
          ended = resolve;
        })
      );
      bus.publish(AgentEvent.task(task));
      try {
        const body = textOf(request.userMessage);
        if (body === '' || body.length > MAX_MESSAGE_CHARS) {
          status(
            TaskState.TASK_STATE_REJECTED,
            body === ''
              ? 'Only text can be passed on, and this message has none.'
              : `A message may be at most ${MAX_MESSAGE_CHARS} characters; this one is ${body.length}.`
          );
          return;
        }
        const waited = new Promise<Waited>(resolve => {
          waiters.set(taskId, {
            agent: name,
            contextId,
            sentSeq: null,
            settle: resolve,
          });
        });
        const timer = setTimeout(() => {
          settle(taskId, {how: 'timeout'});
        }, replyTimeoutMs);
        let outcome: Waited;
        try {
          const sent = await sendMessage(
            root,
            {from: A2A_AGENT, to: name, body, taskId, contextId},
            `a2a:${request.context.user?.userName ?? 'unknown'}`
          );
          const waiter = waiters.get(taskId);
          if (waiter !== undefined) waiter.sentSeq = sent.message.seq;
          status(
            TaskState.TASK_STATE_WORKING,
            `Passed to ${name} as message #${sent.message.seq}. Waiting for its answer.`,
            {seq: sent.message.seq}
          );
          outcome = await waited;
        } finally {
          clearTimeout(timer);
          waiters.delete(taskId);
        }
        switch (outcome.how) {
          case 'answered':
            status(TaskState.TASK_STATE_COMPLETED, outcome.reply.body, {
              from: outcome.reply.from,
              seq: outcome.reply.seq,
              sentBy: outcome.reply.sentBy,
            });
            break;
          case 'timeout':
            status(
              TaskState.TASK_STATE_FAILED,
              `${name} did not answer in time. The message is recorded; a session of that agent is handed it when one next runs.`
            );
            break;
          case 'closed':
            status(
              TaskState.TASK_STATE_FAILED,
              'The server stopped before an answer came. The message is recorded.'
            );
            break;
          case 'canceled':
            break;
        }
      } catch (error) {
        status(
          TaskState.TASK_STATE_FAILED,
          `The message could not be passed on: ${errorChain(error)}`
        );
      } finally {
        running.delete(taskId);
        bus.finished();
        ended();
      }
    },
    cancelTask: async (
      taskId: string,
      bus: ExecutionEventBus
    ): Promise<void> => {
      const waiter = waiters.get(taskId);
      bus.publish(
        AgentEvent.statusUpdate({
          taskId,
          contextId: waiter?.contextId ?? '',
          status: {
            state: TaskState.TASK_STATE_CANCELED,
            message: undefined,
            timestamp: nowIso(),
          },
          metadata: undefined,
        })
      );
      if (waiter === undefined) {
        bus.finished();
        return;
      }
      settle(taskId, {how: 'canceled'});
      try {
        await sendMessage(
          root,
          {
            from: A2A_AGENT,
            to: waiter.agent,
            body: 'The sender cancelled this task. No answer is needed.',
            taskId,
          },
          'a2a:cancel'
        );
      } catch {
        // The task is cancelled whether or not the agent can be told.
      }
    },
  });

  interface AgentDoor {
    readonly card: AgentCard;
    readonly transport: JsonRpcTransportHandler;
  }
  const doors = new Map<string, AgentDoor>();
  const doorFor = (name: string): AgentDoor | null => {
    const known = doors.get(name);
    if (known !== undefined) return known;
    if (doors.size >= MAX_AGENTS) return null;
    const card = cardFor(name);
    const door: AgentDoor = {
      card,
      transport: new JsonRpcTransportHandler(
        new DefaultRequestHandler(
          card,
          new InMemoryTaskStore(),
          executorFor(name)
        )
      ),
    };
    doors.set(name, door);
    return door;
  };

  let allowedHosts: ReadonlySet<string> = new Set();

  const sendJson = (
    response: http.ServerResponse,
    status: number,
    body: unknown
  ): void => {
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(JSON.stringify(body));
  };

  const callerOf = (request: http.IncomingMessage): User | null => {
    const given = request.headers.authorization ?? '';
    const prefix = 'Bearer ';
    if (!given.startsWith(prefix)) return null;
    const digest = Buffer.from(sha256(given.slice(prefix.length)), 'hex');
    let found: User | null = null;
    for (const holder of holders) {
      if (timingSafeEqual(digest, holder.digest)) found = holder.user;
    }
    return found;
  };

  const readBody = (request: http.IncomingMessage): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      request.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_REQUEST_BYTES) {
          reject(
            new LilCaddieError('The request is too large.', {
              code: 'E_INVALID_INPUT',
              hint: 'Send less text in one message.',
            })
          );
          request.destroy();
          return;
        }
        chunks.push(chunk);
      });
      request.on('end', () => {
        resolve(Buffer.concat(chunks).toString('utf8'));
      });
      request.on('error', reject);
    });

  const call = async (
    door: AgentDoor,
    user: User,
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): Promise<void> => {
    const raw = await readBody(request);
    const failed = (error: unknown): object => ({
      jsonrpc: '2.0',
      id: null,
      error: JsonRpcTransportHandler.mapToJSONRPCError(error),
    });
    let answer: Awaited<ReturnType<JsonRpcTransportHandler['handle']>>;
    try {
      const header = (name: string): string | undefined => {
        const value = request.headers[name.toLowerCase()];
        return typeof value === 'string' && value !== '' ? value : undefined;
      };
      const context = new ServerCallContext({
        requestedExtensions: Extensions.parseServiceParameter(
          header(HTTP_EXTENSION_HEADER)
        ),
        user,
        requestedVersion: header(A2A_VERSION_HEADER),
      });
      validateVersion(context.requestedVersion, door.card, 'JSONRPC');
      answer = await door.transport.handle(raw, context);
    } catch (error) {
      sendJson(response, 200, failed(error));
      return;
    }
    if (!(Symbol.asyncIterator in answer)) {
      sendJson(response, 200, answer);
      return;
    }
    response.writeHead(200, SSE_HEADERS);
    try {
      for await (const event of answer) response.write(formatSSEEvent(event));
    } catch (error) {
      if (!response.writableEnded) {
        response.write(formatSSEErrorEvent(failed(error)));
      }
    } finally {
      if (!response.writableEnded) response.end();
    }
  };

  const decoded = (segment: string): string | null => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return null;
    }
  };

  const answer = async (
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): Promise<void> => {
    if (
      !allowedHosts.has(request.headers.host ?? '') ||
      request.headers.origin !== undefined
    ) {
      refused(
        'A call came from a web page, or for an address this server does not answer at.'
      );
      sendJson(response, 403, {
        error:
          'This server answers agents on this machine, at the address it printed, and no web page.',
      });
      return;
    }
    const {pathname} = new URL(request.url ?? '/', `http://${HOST}`);
    const parts = pathname.split('/').filter(part => part !== '');
    const named =
      parts[0] === 'agents' && parts[1] !== undefined
        ? agentNameSchema.safeParse(decoded(parts[1]))
        : null;
    if (named?.success !== true || RESERVED_NAMES.has(named.data)) {
      sendJson(response, 404, {
        error: `There is nothing at ${pathname}. An agent is at /agents/<name>, and its card at /agents/<name>/${AGENT_CARD_PATH}.`,
      });
      return;
    }
    const rest = parts.slice(2).join('/');
    if (rest === AGENT_CARD_PATH && request.method === 'GET') {
      sendJson(response, 200, AgentCard.toJSON(cardFor(named.data)));
      return;
    }
    if (rest === '' && request.method === 'POST') {
      const user = callerOf(request);
      if (user === null) {
        refused(
          `A call to the agent "${named.data}" came without a caller's token.`
        );
        response.setHeader('www-authenticate', 'Bearer');
        sendJson(response, 401, {
          error: 'This server answers only calls that carry a caller’s token.',
        });
        return;
      }
      const door = doorFor(named.data);
      if (door === null) {
        sendJson(response, 503, {
          error: 'Too many agents have been addressed. Start the server again.',
        });
        return;
      }
      await call(door, user, request, response);
      return;
    }
    sendJson(response, 404, {
      error: `There is nothing at ${request.method ?? ''} ${pathname}.`,
    });
  };

  let hub: Hub | null = null;
  let subscription: Subscription | null = null;
  let server: http.Server | null = null;
  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    for (const taskId of [...waiters.keys()]) settle(taskId, {how: 'closed'});
    subscription?.close();
    const listening = server;
    if (listening !== null) {
      await new Promise<void>(resolve => {
        listening.close(() => {
          resolve();
        });
        listening.closeAllConnections();
      });
    }
    if (readA2aInfo(root)?.instance === instance) {
      fs.rmSync(a2aFile(root), {force: true});
    }
    await hub?.close();
  };

  try {
    if ((await hubHealth(root)) === null) hub = await startHub({cwd: root});
    subscription = await subscribeMessages(root, {
      to: A2A_AGENT,
      onMessage: onReply,
    });
    const created = http.createServer((request, response) => {
      void answer(request, response).catch((error: unknown) => {
        if (response.headersSent) {
          response.end();
          return;
        }
        process.stderr.write(
          `lilcaddie a2a: a call failed: ${errorChain(error)}\n`
        );
        sendJson(response, 500, {
          error:
            'The server could not answer that. Its own output says why, on the machine it runs on.',
        });
      });
    });
    created.headersTimeout = HEADERS_TIMEOUT_MS;
    created.requestTimeout = REQUEST_TIMEOUT_MS;
    await new Promise<void>((resolve, reject) => {
      created.once('error', reject);
      created.listen(port, HOST, () => {
        created.off('error', reject);
        resolve();
      });
    });
    server = created;
    const listening = (created.address() as AddressInfo).port;
    allowedHosts = new Set([`${HOST}:${listening}`, `localhost:${listening}`]);
    baseUrl = `http://${HOST}:${listening}/`;
    const file = a2aFile(root);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.rmSync(file, {force: true});
    fs.writeFileSync(
      file,
      `${JSON.stringify({pid: process.pid, url: baseUrl, instance, callers: Object.fromEntries(callerTokens), startedAt} satisfies A2aInfo, null, 2)}\n`,
      {mode: OWNER_ONLY}
    );
    return {
      url: baseUrl,
      port: listening,
      callers: callerTokens,
      ownsHub: hub !== null,
      cardUrl: name => `${agentUrl(name)}/${AGENT_CARD_PATH}`,
      close,
    };
  } catch (error) {
    await close();
    throw new LilCaddieError(
      errorCode(error) === 'EADDRINUSE'
        ? `Port ${port} is already in use.`
        : `The A2A server could not start: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Another A2A server may be running there. Use that one, or pass --port with another number (0 picks a free one).',
        cause: error,
      }
    );
  }
}
