/**
 * The hub: one process per project that every agent's messages go through.
 *
 * A message sent to it is recorded in the ledger and then handed, before the
 * sender is answered, to every open stream subscribed to the name it is for.
 * Nothing waits here to be collected: the ledger is the only copy, and a
 * stream that was closed asks for what it missed by message number.
 *
 * It is the one part of looprig that keeps running. It still never holds the
 * store between requests: like the viewer and the MCP server, it opens the
 * store for one thing and closes it again.
 *
 * What keeps it local and narrow:
 *
 * - it listens on a named pipe or Unix socket, never a TCP port, so no web
 *   page can reach it (`endpoint.ts`);
 * - every request must carry the token made when it started;
 * - it does two things, record-and-publish a message and stream messages. It
 *   cannot approve, advance or change a run, and a message is only text.
 *
 * FAILURE DIRECTION: a request never brings the hub down. A message that
 * cannot be recorded is refused and delivered to nobody: nothing is ever
 * delivered that the ledger does not hold. A stream that cannot keep up is
 * closed, not buffered without bound; it resumes from the last number it saw.
 */
import {timingSafeEqual} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import {z} from 'zod';

import {
  LooprigError,
  errorChain,
  isLooprigError,
  nowIso,
  sha256,
} from '@looprig/shared';

import {
  MAX_MESSAGE_PAGE,
  agentNameSchema,
  messageInputSchema,
  type AgentMessage,
} from '../agent/messages.js';
import {findProjectRoot} from '../project/locate.js';
import {postMessage, readMessages} from '../project/message_log.js';
import {ALL_TOPICS, Bus} from './bus.js';
import {
  claimSocketDirectory,
  hubEndpoint,
  newHubToken,
  removeHubInfo,
  writeHubInfo,
} from './endpoint.js';
import {refusalRecorder} from './refusals.js';
import {
  ACTOR_HEADER,
  ACTOR_PATTERN,
  HUB_PATHS,
  MAX_REQUEST_BYTES,
  MESSAGE_STREAM_EVENT,
  type HubHealth,
  type HubProblem,
  type Published,
} from './wire.js';

/** The actor recorded for a message whose sender did not name itself. */
const UNNAMED_CALLER = 'hub:unnamed';
/** How long a caller has to send its request line and headers (D10). */
const HEADERS_TIMEOUT_MS = 10_000;
/** How long a caller has to send a whole request, body included (D10). */
const REQUEST_TIMEOUT_MS = 30_000;
/** A comment line this often keeps an idle stream from being closed. */
const KEEPALIVE_MS = 20_000;
/** Streams open at once; more are refused (ENGINEERING.md D10). */
const MAX_SUBSCRIBERS = 64;
/** Unsent bytes a stream may hold before it is closed as too slow. */
const MAX_PENDING_BYTES = 4 * 1024 * 1024;
/** Pages of missed messages one stream is sent before it must ask again. */
const MAX_REPLAY_PAGES = 100;
/** How long to wait when checking whether something already listens. */
const PROBE_TIMEOUT_MS = 1_000;
/** Readable and writable by the owner only. */
const OWNER_ONLY = 0o600;

export interface HubOptions {
  /** A directory in the project the hub is for. */
  readonly cwd: string;
}

export interface Hub {
  /** The project it serves. */
  readonly root: string;
  /** The named pipe or socket it listens on. */
  readonly endpoint: string;
  /** Stops listening and ends every stream. Safe to call twice. */
  close(): Promise<void>;
}

function sendJson(
  response: http.ServerResponse,
  status: number,
  body: unknown
): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

function refuse(
  response: http.ServerResponse,
  status: number,
  error: string
): void {
  sendJson(response, status, {error} satisfies HubProblem);
}

/** Reads a request's body, refusing one that is too large. */
function readBody(request: http.IncomingMessage): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_REQUEST_BYTES) {
        reject(
          new LooprigError('The request is too large to be a message.', {
            code: 'E_INVALID_INPUT',
            hint: 'Send less text, or put it in a file and send the path.',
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
}

function parseBody(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new LooprigError('The request body is not JSON.', {
      code: 'E_INVALID_INPUT',
      hint: 'Send one JSON object: {"from": "...", "to": "...", "body": "..."}.',
      cause: error,
    });
  }
}

/** Whether anything accepts a connection at `endpoint` right now. */
function isListening(endpoint: string): Promise<boolean> {
  return new Promise<boolean>(resolve => {
    const socket = net.connect(endpoint);
    const settle = (answer: boolean): void => {
      socket.destroy();
      resolve(answer);
    };
    socket.setTimeout(PROBE_TIMEOUT_MS, () => {
      settle(false);
    });
    socket.once('connect', () => {
      settle(true);
    });
    socket.once('error', () => {
      // Nothing there, or a socket file nobody is behind.
      settle(false);
    });
  });
}

/** One message as a stream event; its number is the event's id. */
function frame(message: AgentMessage): string {
  return `id: ${message.seq}\nevent: ${MESSAGE_STREAM_EVENT}\ndata: ${JSON.stringify(message)}\n\n`;
}

/**
 * Starts the hub for the project at or above `options.cwd`.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` when there is no project,
 *     `E_CONCURRENT` when a hub is already running for it, and `E_STORE`
 *     when it cannot listen. Nothing is left listening, and no note is left.
 */
export async function startHub(options: HubOptions): Promise<Hub> {
  // Everything that can be wrong is found before anything is acquired.
  const root = findProjectRoot(options.cwd);
  const endpoint = hubEndpoint(root);
  if (await isListening(endpoint)) {
    throw new LooprigError('A hub is already running for this project.', {
      code: 'E_CONCURRENT',
      hint: 'Use that one: `looprig hub status` shows it. Stop it with Ctrl+C in the terminal it was started in before starting another.',
    });
  }
  const token = newHubToken();
  const tokenDigest = Buffer.from(sha256(token), 'hex');
  const startedAt = nowIso();
  const bus = new Bus();
  /** Open streams, each with the way to stop its subscription. */
  const streams = new Map<http.ServerResponse, () => void>();
  const refused = refusalRecorder(root, 'hub');

  const authorized = (request: http.IncomingMessage): boolean => {
    const given = request.headers.authorization ?? '';
    const prefix = 'Bearer ';
    if (!given.startsWith(prefix)) return false;
    // Digests are compared, so the comparison takes the same time whatever
    // was sent and however long it was.
    return timingSafeEqual(
      Buffer.from(sha256(given.slice(prefix.length)), 'hex'),
      tokenDigest
    );
  };

  const openStream = (
    url: URL,
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): void => {
    const to = url.searchParams.get('to') ?? ALL_TOPICS;
    if (to !== ALL_TOPICS && !agentNameSchema.safeParse(to).success) {
      refuse(response, 400, `"${to}" is not an agent name, nor "*".`);
      return;
    }
    const lastEventId = request.headers['last-event-id'];
    const afterRaw =
      url.searchParams.get('after') ??
      (typeof lastEventId === 'string' ? lastEventId : null);
    if (afterRaw !== null && !/^\d{1,15}$/.test(afterRaw)) {
      refuse(response, 400, `"${afterRaw}" is not a message number.`);
      return;
    }
    if (streams.size >= MAX_SUBSCRIBERS) {
      refuse(response, 503, 'Too many are listening. Close one and try again.');
      return;
    }
    response.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      connection: 'keep-alive',
    });
    response.write(': listening\n\n');

    // An object, so the compiler sees that `deliver` can change it.
    const stream = {open: true};
    const deliver = (message: AgentMessage): void => {
      // Already closed as too slow: nothing more may be written to it.
      if (response.writableEnded) return;
      response.write(frame(message));
      // See FAILURE DIRECTION: closed, and it resumes from its last number.
      if (response.writableLength > MAX_PENDING_BYTES) {
        stream.open = false;
        response.end();
      }
    };

    // What was missed is read and written before the subscription is made,
    // all in this one turn of the event loop: no message can be recorded in
    // between, so none is skipped and none is sent twice.
    if (afterRaw !== null) {
      let after = Number(afterRaw);
      for (let page = 0; stream.open; page++) {
        if (page >= MAX_REPLAY_PAGES) {
          stream.open = false;
          response.end();
          break;
        }
        const missed = readMessages(root, {
          after,
          to: to === ALL_TOPICS ? undefined : to,
          limit: MAX_MESSAGE_PAGE,
        });
        for (const message of missed) deliver(message);
        if (missed.length < MAX_MESSAGE_PAGE) break;
        after = missed.at(-1)?.seq ?? after;
      }
    }
    if (!stream.open) return;

    const unsubscribe = bus.subscribe(to, deliver);
    streams.set(response, unsubscribe);
    response.on('close', () => {
      unsubscribe();
      streams.delete(response);
    });
  };

  const answer = async (
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): Promise<void> => {
    if (!authorized(request)) {
      refused(
        `A call to ${request.method ?? ''} ${(request.url ?? '/').split('?')[0] ?? '/'} came without the hub's token.`
      );
      refuse(
        response,
        401,
        'This hub answers only requests that carry its token.'
      );
      return;
    }
    const url = new URL(request.url ?? '/', 'http://hub');

    if (url.pathname === HUB_PATHS.health && request.method === 'GET') {
      sendJson(response, 200, {
        pid: process.pid,
        startedAt,
        subscribers: streams.size,
      } satisfies HubHealth);
      return;
    }

    if (url.pathname === HUB_PATHS.messages && request.method === 'POST') {
      const parsed = messageInputSchema.safeParse(
        parseBody(await readBody(request))
      );
      if (!parsed.success) {
        refuse(
          response,
          400,
          `That is not a message: ${z.prettifyError(parsed.error)}`
        );
        return;
      }
      // Recorded first. If this throws, nobody is told of a message that
      // the ledger does not hold.
      const caller = request.headers[ACTOR_HEADER];
      const message = postMessage(
        root,
        parsed.data,
        // A caller that does not say who it is, or says it oddly, is
        // recorded as just that: someone holding the token.
        typeof caller === 'string' && ACTOR_PATTERN.test(caller)
          ? caller
          : UNNAMED_CALLER
      );
      const delivered = bus.publish(message);
      sendJson(response, 201, {message, delivered} satisfies Published);
      return;
    }

    if (url.pathname === HUB_PATHS.stream && request.method === 'GET') {
      openStream(url, request, response);
      return;
    }

    refuse(
      response,
      404,
      `There is nothing at ${request.method ?? ''} ${url.pathname}.`
    );
  };

  const server = http.createServer((request, response) => {
    void answer(request, response).catch((error: unknown) => {
      // See FAILURE DIRECTION: the caller is told, and the hub carries on.
      if (response.headersSent) {
        response.end();
        return;
      }
      refuse(
        response,
        isLooprigError(error, 'E_INVALID_INPUT') ? 400 : 500,
        errorChain(error)
      );
    });
  });
  // A caller that opens a connection and sends nothing, or sends a request
  // a byte at a time, is dropped. Neither applies to a stream once open.
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;

  claimSocketDirectory();
  try {
    if (process.platform !== 'win32') {
      // Nothing answered there, so a file at that path is a dead hub's.
      fs.rmSync(endpoint, {force: true});
    }
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(endpoint, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    throw new LooprigError(`The hub could not start: ${errorChain(error)}`, {
      code: 'E_STORE',
      hint: 'Another hub may have started at the same moment: check with `looprig hub status`, then try again.',
      cause: error,
    });
  }

  const keepalive = setInterval(() => {
    for (const stream of streams.keys()) stream.write(': still here\n\n');
  }, KEEPALIVE_MS);
  // It should not keep the process alive once the server has closed.
  keepalive.unref();

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    clearInterval(keepalive);
    for (const [stream, unsubscribe] of streams) {
      unsubscribe();
      stream.end();
    }
    streams.clear();
    await new Promise<void>(resolve => {
      server.close(() => {
        resolve();
      });
      // Open streams and idle connections would otherwise hold `close` open.
      server.closeAllConnections();
    });
    removeHubInfo(root, token);
  };

  try {
    if (process.platform !== 'win32') fs.chmodSync(endpoint, OWNER_ONLY);
    writeHubInfo(root, {pid: process.pid, endpoint, token, startedAt});
  } catch (error) {
    await close();
    throw new LooprigError(
      `The hub could not write down where it is: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Check that the project’s `.looprig/state` directory can be written to.',
        cause: error,
      }
    );
  }

  return {root, endpoint, close};
}
