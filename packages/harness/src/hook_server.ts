import {timingSafeEqual} from 'node:crypto';
import * as http from 'node:http';
import {z} from 'zod';

import {withCommandRunner} from '@lilcaddie/core';
import {
  HARNESS_IDS,
  HOOK_EVENTS,
  LilCaddieError,
  errorChain,
} from '@lilcaddie/shared';

import {handleHook, type HookReply} from './hooks.js';

const MAX_REQUEST_BYTES = 4 * 1024 * 1024;

const count = z.number().int().nonnegative();

export const hookRequestSchema = z.strictObject({
  harness: z.enum(HARNESS_IDS),
  event: z.enum(HOOK_EVENTS),
  payload: z.string(),
  runner: z.url().optional(),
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
  close(): Promise<void>;
}

export interface HookServerOptions {
  readonly port: number;
  readonly host: string;
  readonly token: string;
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

export async function startHookServer(
  options: HookServerOptions
): Promise<HookServer> {
  if (options.token.length < 32) {
    throw new LilCaddieError(
      'The hook server was given no secret to ask for.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'It is started by `lilcaddie` on the host, which gives it one. Do not start it by hand.',
      }
    );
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
        reply(response, 400, {error: 'the request was not JSON'});
        return;
      }
      const asked = hookRequestSchema.safeParse(json);
      if (!asked.success) {
        reply(response, 400, {error: 'the request was not a hook'});
        return;
      }
      const {harness, event, payload, runner, usage} = asked.data;
      let answer: HookReply;
      try {
        answer = await withCommandRunner(runner, () =>
          handleHook(harness, event, payload, {cwd: options.cwd, usage})
        );
      } catch (error) {
        answer = {output: null, note: `lilcaddie: ${errorChain(error)}`};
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
    throw new LilCaddieError(
      `Could not start the hook server: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Another process may hold the port. Stop the helper with `lilcaddie sandbox stop` and try again.',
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

const hookReplySchema = z.object({
  output: z.record(z.string(), z.unknown()).nullable(),
  note: z.string().optional(),
});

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
    return null;
  }
}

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
    return false;
  }
}
