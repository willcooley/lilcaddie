/**
 * The A2A server: each of the project's agents, reachable by an agent that
 * is not looprig's, over the Agent2Agent protocol (v1.0, JSON-RPC).
 *
 *   GET  /agents/<name>/.well-known/agent-card.json   who this is and how to call it
 *   POST /agents/<name>                               SendMessage, GetTask, CancelTask, …
 *
 * It is a door in front of the messages looprig already carries, and adds
 * nothing of its own to what a message can do. A message sent to an agent
 * here becomes an ordinary agent message from `a2a`, recorded in the ledger
 * and handed to that agent like any other; the A2A task it opened completes
 * when the agent answers it. The protocol itself is the official SDK's
 * (`@a2a-js/sdk`); this module is the agent behind it and the HTTP in front.
 *
 * What keeps it local and narrow:
 *
 * - it listens on the loopback address only, and refuses a request whose
 *   `Host` is not that address or that carries an `Origin`: no web page is a
 *   caller here;
 * - every call but reading a card must carry the token made when it started;
 * - a caller can do one thing: have text passed to an agent and read what
 *   comes back. It cannot approve, advance or change a run, and what comes
 *   back is that agent's claim, not proof of anything.
 *
 * FAILURE DIRECTION: a request never brings the server down. A message that
 * cannot be recorded fails its task and is passed to nobody. Tasks are kept
 * in memory: one that was waiting when the server stopped is gone, though
 * every message it carried is still in the ledger.
 */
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
  LooprigError,
  errorChain,
  errorCode,
  nowIso,
  sha256,
} from '@looprig/shared';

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

/** The port asked for when none is given. */
export const DEFAULT_A2A_PORT = 4748;
export {A2A_AGENT};
/** How long a task waits for the agent to answer before it fails. */
export const DEFAULT_REPLY_TIMEOUT_MS = 15 * 60 * 1000;

const HOST = '127.0.0.1';
/** The note's file name, beside the store. */
const A2A_FILE = 'a2a.json';
/** Readable and writable by the owner only. Windows ignores it. */
const OWNER_ONLY = 0o600;
/** The most bytes a request body may be (ENGINEERING.md D10). */
const MAX_REQUEST_BYTES = 256 * 1024;
/** How long a caller has to send its request line and headers (D10). */
const HEADERS_TIMEOUT_MS = 10_000;
/** How long a caller has to send a whole request, body included (D10). */
const REQUEST_TIMEOUT_MS = 30_000;
/** Agents with a handler of their own at once; more are refused. */
const MAX_AGENTS = 64;
const AGENT_VERSION = '0.1.0';
const TEXT = 'text/plain';
const BEARER = 'bearer';

/** What a running server writes down about itself. Parsed when read back. */
const a2aInfoSchema = z.strictObject({
  pid: z.number().int().positive(),
  /** The address agents are under: `<url>agents/<name>`. */
  url: z.string().min(1),
  /** The secret every call must carry. */
  token: z.string().min(1),
  startedAt: z.string().min(1),
});
export type A2aInfo = z.infer<typeof a2aInfoSchema>;

export interface A2aOptions {
  /** A directory in the project to serve. */
  readonly cwd: string;
  /** The port to listen on; 0 lets the system choose. Defaults to 4748. */
  readonly port?: number | undefined;
  /** How long a task waits for an answer. Only tests shorten it. */
  readonly replyTimeoutMs?: number | undefined;
}

export interface A2aServer {
  /** The address agents are under, ending in `/`. */
  readonly url: string;
  readonly port: number;
  /** The secret a caller sends as `Authorization: Bearer <token>`. */
  readonly token: string;
  /** Whether this started the hub itself, because none was running. */
  readonly ownsHub: boolean;
  /** Where the card of the agent called `name` is read from. */
  cardUrl(name: string): string;
  /** Stops listening and ends every waiting task. Safe to call twice. */
  close(): Promise<void>;
}

function a2aFile(root: string): string {
  return path.join(path.dirname(resolveStoreFile(root)), A2A_FILE);
}

/** The note left by the A2A server of the project at `root`, or null. */
export function readA2aInfo(root: string): A2aInfo | null {
  try {
    const parsed = a2aInfoSchema.safeParse(
      JSON.parse(fs.readFileSync(a2aFile(root), 'utf8')) as unknown
    );
    return parsed.success ? parsed.data : null;
  } catch {
    // No note, or one a server that died left half-written: none is running.
    return null;
  }
}

/** A caller that sent the token. Nothing more is known about it. */
const TOKEN_HOLDER: User = {
  isAuthenticated: true,
  userName: 'token-holder',
};

/** The text a message carries; parts that are not text are left out. */
function textOf(message: Message): string {
  return message.parts
    .map(part => (part.content?.$case === 'text' ? part.content.value : ''))
    .filter(text => text !== '')
    .join('\n');
}

/** A message from the agent's side of a task, saying `text`. */
function agentSays(
  text: string,
  taskId: string,
  contextId: string,
  metadata?: Readonly<Record<string, unknown>>
): Message {
  return {
    // The protocol's own ids are UUIDs; this one is never a looprig id.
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

/** How a wait for an answer ended. */
type Waited =
  | {readonly how: 'answered'; readonly reply: AgentMessage}
  | {readonly how: 'timeout' | 'canceled' | 'closed'};

/** A task that is waiting for its agent to answer. */
interface Waiter {
  readonly agent: string;
  readonly contextId: string;
  /** The number of the message that was passed on, once it is known. */
  sentSeq: number | null;
  readonly settle: (waited: Waited) => void;
}

/**
 * Starts the A2A server for the project at or above `options.cwd`, and the
 * hub with it if none is running: an answer reaches a waiting task through
 * the hub's stream.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` when there is no project,
 *     `E_INVALID_INPUT` for a port that is not one, and `E_STORE` when the
 *     port is taken. Nothing is left listening, and no note is left.
 */
export async function startA2a(options: A2aOptions): Promise<A2aServer> {
  // Everything that can be wrong is found before anything is acquired.
  const port = options.port ?? DEFAULT_A2A_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new LooprigError(`"${String(port)}" is not a port.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Use a whole number from 1 to 65535, or 0 to let the system choose.',
    });
  }
  const replyTimeoutMs = options.replyTimeoutMs ?? DEFAULT_REPLY_TIMEOUT_MS;
  const root = findProjectRoot(options.cwd);
  const project = path.basename(root);
  const token = newHubToken();
  const tokenDigest = Buffer.from(sha256(token), 'hex');
  const startedAt = nowIso();

  const refused = refusalRecorder(root, 'a2a');
  /** Tasks waiting for an answer, by task id. */
  const waiters = new Map<string, Waiter>();
  const settle = (taskId: string, waited: Waited): void => {
    const waiter = waiters.get(taskId);
    if (waiter === undefined) return;
    waiters.delete(taskId);
    waiter.settle(waited);
  };
  /**
   * An answer is a message to `a2a` that names the task or the message, from
   * the agent the task was given to. One from any other agent is not an
   * answer, though it names the task: the caller asked a particular agent,
   * and is told what that agent said.
   */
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
    name: `${name} (looprig: ${project})`,
    description: `The agent "${name}" working on the repository "${project}", reached through looprig. Text sent here is recorded in that project's ledger and handed to the agent's session; the task completes when the agent answers. An answer is that agent's own claim: it is not proof that anything was done.`,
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
              'The token `looprig a2a` printed when it started, also in the project’s .looprig/state/a2a.json.',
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
        tags: ['looprig', 'message'],
        examples: [],
        inputModes: [TEXT],
        outputModes: [TEXT],
        securityRequirements: [],
      },
    ],
    signatures: [],
  });

  /** The agent behind the protocol for one name: pass it on, wait, answer. */
  const executorFor = (name: string): AgentExecutor => ({
    execute: async (
      request: RequestContext,
      bus: ExecutionEventBus
    ): Promise<void> => {
      const {taskId, contextId} = request;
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
      // The protocol wants the task itself first, on every turn.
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
        // Waiting begins before the message is sent, so that an answer
        // cannot arrive in the moment between the two.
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
            // `cancelTask` has said so itself.
            break;
        }
      } catch (error) {
        status(
          TaskState.TASK_STATE_FAILED,
          `The message could not be passed on: ${errorChain(error)}`
        );
      } finally {
        bus.finished();
      }
    },
    cancelTask: async (
      taskId: string,
      bus: ExecutionEventBus
    ): Promise<void> => {
      const waiter = waiters.get(taskId);
      // Said first, and before anything is awaited: settling the wait lets
      // `execute` finish the bus, and nothing published after that is heard.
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
        // Nothing is waiting, so nothing else will finish the bus.
        bus.finished();
        return;
      }
      settle(taskId, {how: 'canceled'});
      try {
        // The agent was asked for something nobody is waiting for now.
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

  const authorized = (request: http.IncomingMessage): boolean => {
    const given = request.headers.authorization ?? '';
    const prefix = 'Bearer ';
    if (!given.startsWith(prefix)) return false;
    return timingSafeEqual(
      Buffer.from(sha256(given.slice(prefix.length)), 'hex'),
      tokenDigest
    );
  };

  const readBody = (request: http.IncomingMessage): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      request.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_REQUEST_BYTES) {
          reject(
            new LooprigError('The request is too large.', {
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

  /** One JSON-RPC call: a single answer, or a stream of them. */
  const call = async (
    door: AgentDoor,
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
        user: TOKEN_HOLDER,
        requestedVersion: header(A2A_VERSION_HEADER),
      });
      validateVersion(context.requestedVersion, door.card, 'JSONRPC');
      answer = await door.transport.handle(raw, context);
    } catch (error) {
      // A protocol error is an answer, in the protocol's own shape.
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

  /** A path segment with its escapes read; null when they are not escapes. */
  const decoded = (segment: string): string | null => {
    try {
      return decodeURIComponent(segment);
    } catch {
      // `%zz` and the like: not a name anyone has.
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
    if (named?.success !== true) {
      sendJson(response, 404, {
        error: `There is nothing at ${pathname}. An agent is at /agents/<name>, and its card at /agents/<name>/${AGENT_CARD_PATH}.`,
      });
      return;
    }
    const rest = parts.slice(2).join('/');
    if (rest === AGENT_CARD_PATH && request.method === 'GET') {
      // Read without the token: a caller learns from it that one is needed.
      // Made for the asking and kept nowhere: what is kept for an agent is
      // kept only for a caller that has shown the token, or anyone could
      // use up the room there is by asking for cards.
      sendJson(response, 200, AgentCard.toJSON(cardFor(named.data)));
      return;
    }
    if (rest === '' && request.method === 'POST') {
      if (!authorized(request)) {
        refused(
          `A call to the agent "${named.data}" came without the server's token.`
        );
        response.setHeader('www-authenticate', 'Bearer');
        sendJson(response, 401, {
          error: 'This server answers only calls that carry its token.',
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
      await call(door, request, response);
      return;
    }
    sendJson(response, 404, {
      error: `There is nothing at ${request.method ?? ''} ${pathname}.`,
    });
  };

  // From here on things are acquired; each is released if a later one fails.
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
        // Open streams would otherwise hold `close` open.
        listening.closeAllConnections();
      });
    }
    if (readA2aInfo(root)?.token === token) {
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
        // See FAILURE DIRECTION: the caller is told, the server carries on.
        if (response.headersSent) {
          response.end();
          return;
        }
        // In general terms: the caller may be on another machine, and what
        // went wrong here names paths on this one. Said in full here.
        process.stderr.write(
          `looprig a2a: a call failed: ${errorChain(error)}\n`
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
    // Removed first so the mode applies: it is only set when a file is made.
    fs.rmSync(file, {force: true});
    fs.writeFileSync(
      file,
      `${JSON.stringify({pid: process.pid, url: baseUrl, token, startedAt} satisfies A2aInfo, null, 2)}\n`,
      {mode: OWNER_ONLY}
    );
    return {
      url: baseUrl,
      port: listening,
      token,
      ownsHub: hub !== null,
      cardUrl: name => `${agentUrl(name)}/${AGENT_CARD_PATH}`,
      close,
    };
  } catch (error) {
    await close();
    throw new LooprigError(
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
