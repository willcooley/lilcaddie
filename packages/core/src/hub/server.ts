import {timingSafeEqual} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import {z} from 'zod';

import {
  LilCaddieError,
  errorChain,
  isLilCaddieError,
  nowIso,
  sha256,
} from '@lilcaddie/shared';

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

const UNNAMED_CALLER = 'hub:unnamed';
const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;
const KEEPALIVE_MS = 20_000;
const MAX_SUBSCRIBERS = 64;
const MAX_PENDING_BYTES = 4 * 1024 * 1024;
const MAX_REPLAY_PAGES = 100;
const PROBE_TIMEOUT_MS = 1_000;
const OWNER_ONLY = 0o600;

export interface HubOptions {
  readonly cwd: string;
}

export interface Hub {
  readonly root: string;
  readonly endpoint: string;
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

function readBody(request: http.IncomingMessage): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_REQUEST_BYTES) {
        reject(
          new LilCaddieError('The request is too large to be a message.', {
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
    throw new LilCaddieError('The request body is not JSON.', {
      code: 'E_INVALID_INPUT',
      hint: 'Send one JSON object: {"from": "...", "to": "...", "body": "..."}.',
      cause: error,
    });
  }
}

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
      settle(false);
    });
  });
}

function frame(message: AgentMessage): string {
  return `id: ${message.seq}\nevent: ${MESSAGE_STREAM_EVENT}\ndata: ${JSON.stringify(message)}\n\n`;
}

export async function startHub(options: HubOptions): Promise<Hub> {
  const root = findProjectRoot(options.cwd);
  const endpoint = hubEndpoint(root);
  if (await isListening(endpoint)) {
    throw new LilCaddieError('A hub is already running for this project.', {
      code: 'E_CONCURRENT',
      hint: 'Use that one: `lilcaddie hub status` shows it. Stop it with Ctrl+C in the terminal it was started in before starting another.',
    });
  }
  const token = newHubToken();
  const tokenDigest = Buffer.from(sha256(token), 'hex');
  const startedAt = nowIso();
  const bus = new Bus();
  const streams = new Map<http.ServerResponse, () => void>();
  const refused = refusalRecorder(root, 'hub');

  const authorized = (request: http.IncomingMessage): boolean => {
    const given = request.headers.authorization ?? '';
    const prefix = 'Bearer ';
    if (!given.startsWith(prefix)) return false;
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

    const stream = {open: true};
    const deliver = (message: AgentMessage): void => {
      if (response.writableEnded) return;
      response.write(frame(message));
      if (response.writableLength > MAX_PENDING_BYTES) {
        stream.open = false;
        response.end();
      }
    };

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
      const caller = request.headers[ACTOR_HEADER];
      const message = postMessage(
        root,
        parsed.data,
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
      if (response.headersSent) {
        response.end();
        return;
      }
      refuse(
        response,
        isLilCaddieError(error, 'E_INVALID_INPUT') ? 400 : 500,
        errorChain(error)
      );
    });
  });
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;

  claimSocketDirectory();
  try {
    if (process.platform !== 'win32') {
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
    throw new LilCaddieError(`The hub could not start: ${errorChain(error)}`, {
      code: 'E_STORE',
      hint: 'Another hub may have started at the same moment: check with `lilcaddie hub status`, then try again.',
      cause: error,
    });
  }

  const keepalive = setInterval(() => {
    for (const stream of streams.keys()) stream.write(': still here\n\n');
  }, KEEPALIVE_MS);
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
      server.closeAllConnections();
    });
    removeHubInfo(root, token);
  };

  try {
    if (process.platform !== 'win32') fs.chmodSync(endpoint, OWNER_ONLY);
    writeHubInfo(root, {pid: process.pid, endpoint, token, startedAt});
  } catch (error) {
    await close();
    throw new LilCaddieError(
      `The hub could not write down where it is: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Check that the project’s `.lilcaddie/state` directory can be written to.',
        cause: error,
      }
    );
  }

  return {root, endpoint, close};
}
