/**
 * Answering hooks from a process that stays up.
 *
 * A harness runs a hook around every turn, and for a repository that keeps
 * its record in the sandbox each one used to start `looprig` in the
 * container: a second or so with a new container, half that with one
 * already running. Most of what was left was starting the program. So the
 * sandbox's helper container runs this server, and the host's `looprig hook`
 * asks it instead.
 *
 * It answers one thing: "handle this hook". The caller sends what the
 * harness sent, where commands are to be run (its runner), and the tokens
 * the session has used, which only the caller can read.
 *
 * FAILURE DIRECTION: closed for the request (anything that is not a hook
 * for this server is refused), open for the hook, as `handleHook` is: a hook
 * that fails is an empty reply.
 */
import {timingSafeEqual} from 'node:crypto';
import * as http from 'node:http';
import {z} from 'zod';

import {withCommandRunner} from '@looprig/core';
import {
  HARNESS_IDS,
  HOOK_EVENTS,
  LooprigError,
  errorChain,
} from '@looprig/shared';

import {handleHook, type HookReply} from './hooks.js';

/** A hook payload is a prompt and a tool call at most; more is not one. */
const MAX_REQUEST_BYTES = 4 * 1024 * 1024;

const count = z.number().int().nonnegative();

/** What the host's looprig sends for one hook. */
export const hookRequestSchema = z.strictObject({
  harness: z.enum(HARNESS_IDS),
  event: z.enum(HOOK_EVENTS),
  /** The payload as the harness wrote it, paths already the sandbox's. */
  payload: z.string(),
  /** Where the commands this hook has run are sent. */
  runner: z.url().optional(),
  /** What the session has used, read by the caller from its transcript. */
  usage: z
    .strictObject({
      input: count,
      output: count,
      cacheRead: count,
      cacheWrite: count,
      replies: count,
    })
    .nullable()
    .optional(),
});
export type HookRequest = z.infer<typeof hookRequestSchema>;

export interface HookServer {
  readonly port: number;
  /** Stops answering and ends open connections. Safe to call twice. */
  close(): Promise<void>;
}

export interface HookServerOptions {
  /** The port to listen on; 0 lets the system choose. */
  readonly port: number;
  /** The address to listen on: every one, inside a container. */
  readonly host: string;
  /** The secret a request must carry. */
  readonly token: string;
  /** The repository, as this process sees it. */
  readonly cwd: string;
}

function sameSecret(given: string, wanted: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(wanted);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readBody(request: http.IncomingMessage): Promise<string | null> {
  return new Promise(resolve => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_REQUEST_BYTES) {
        resolve(null);
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    request.on('error', () => {
      resolve(null);
    });
  });
}

/**
 * Starts the server.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a token too short to be a
 *     secret, and `E_STORE` when it cannot listen.
 */
export async function startHookServer(
  options: HookServerOptions
): Promise<HookServer> {
  if (options.token.length < 32) {
    throw new LooprigError('The hook server was given no secret to ask for.', {
      code: 'E_INVALID_INPUT',
      hint: 'It is started by `looprig` on the host, which gives it one. Do not start it by hand.',
    });
  }
  const wanted = `/${options.token}/hook`;
  const ping = `/${options.token}/ping`;
  const reply = (
    response: http.ServerResponse,
    status: number,
    body: unknown
  ): void => {
    response.writeHead(status, {'content-type': 'application/json'});
    response.end(JSON.stringify(body));
  };
  const server = http.createServer((request, response) => {
    void (async () => {
      // "Are you there, and are you the helper I remember?" Nothing is done.
      if (request.method === 'GET' && sameSecret(request.url ?? '', ping)) {
        reply(response, 200, {up: true});
        return;
      }
      if (request.method !== 'POST' || !sameSecret(request.url ?? '', wanted)) {
        reply(response, 404, {error: 'not found'});
        return;
      }
      let json: unknown;
      try {
        json = JSON.parse((await readBody(request)) ?? '');
      } catch {
        // Too large, cut short, or not JSON: not a request.
        reply(response, 400, {error: 'the request was not JSON'});
        return;
      }
      const asked = hookRequestSchema.safeParse(json);
      if (!asked.success) {
        reply(response, 400, {error: 'the request was not a hook'});
        return;
      }
      const {harness, event, payload, runner, usage} = asked.data;
      // `handleHook` never throws; the catch is for what is around it.
      let answer: HookReply;
      try {
        answer = await withCommandRunner(runner, () =>
          handleHook(harness, event, payload, {cwd: options.cwd, usage})
        );
      } catch (error) {
        answer = {output: null, note: `looprig: ${errorChain(error)}`};
      }
      reply(response, 200, answer);
    })();
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(options.port, options.host, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    throw new LooprigError(
      `Could not start the hook server: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Another process may hold the port. Stop the helper with `looprig sandbox stop` and try again.',
        cause: error,
      }
    );
  }
  const where = server.address();
  let closed = false;
  return {
    port: typeof where === 'object' && where !== null ? where.port : 0,
    close: () =>
      new Promise<void>(resolve => {
        if (closed) {
          resolve();
          return;
        }
        closed = true;
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      }),
  };
}

/** What the server answers: a hook's reply, parsed and never trusted. */
const hookReplySchema = z.object({
  output: z.record(z.string(), z.unknown()).nullable(),
  note: z.string().optional(),
});

/**
 * Asks a hook server to handle a hook.
 *
 * @param address The server's address, secret included.
 * @returns null when the server could not be asked or did not answer with
 *     a reply: the caller then handles the hook another way.
 */
export async function askHookServer(
  address: string,
  request: HookRequest,
  timeoutMs: number
): Promise<HookReply | null> {
  try {
    const answer = await fetch(`${address}/hook`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!answer.ok) return null;
    const parsed = hookReplySchema.safeParse(await answer.json());
    return parsed.success ? parsed.data : null;
  } catch {
    // Not up, not this server any more, or cut off: the caller's fallback.
    return null;
  }
}

/**
 * Whether the hook server at `address` (secret included) is up. Asking does
 * nothing there.
 */
export async function hookServerIsUp(
  address: string,
  timeoutMs: number
): Promise<boolean> {
  try {
    const answer = await fetch(`${address}/ping`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    return answer.ok;
  } catch {
    // Not up, or not reachable: the same to the caller.
    return false;
  }
}
