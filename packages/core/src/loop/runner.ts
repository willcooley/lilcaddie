/**
 * Running commands for a looprig that is somewhere else: the answering side.
 *
 * The host's looprig starts a runner before it hands work to looprig in the
 * sandbox, and stops it afterwards. While it is up, the sandbox's gates and
 * observed runs are run here, in the repository, with this machine's tools.
 *
 * It also answers looprig's questions about the working tree with this
 * machine's `git`, whose configuration is what the checkout was made with.
 *
 * WHAT IT WILL RUN: any command, as the user, in the repository. That is
 * what a gate is, and exactly what looprig does when it is not sandboxed.
 * It is why the address carries a secret, the runner listens on this
 * machine's loopback address only, and nothing but the host's own looprig
 * ever gives the address out. A harness running inside the sandbox is never
 * given one.
 *
 * FAILURE DIRECTION: closed. Anything that is not a well-formed request for
 * this runner is refused, and nothing is run.
 */
import {randomBytes, timingSafeEqual} from 'node:crypto';
import * as http from 'node:http';

import {LooprigError, errorChain, isLooprigError} from '@looprig/shared';

import {gitHere} from '../orchestrator/worktree.js';
import {execCommandHere} from './gates.js';
import {execRequestSchema, gitRequestSchema} from './remote_exec.js';

/** A request body is a command line and two settings; anything larger is not one. */
const MAX_REQUEST_BYTES = 64 * 1024;
/** The name a container reaches its host by, under Docker. */
const HOST_FROM_CONTAINER = 'host.docker.internal';
const LOOPBACK = '127.0.0.1';

export interface CommandRunner {
  /** The runner's address as the sandbox reaches it, secret included. */
  readonly address: string;
  /** The same, as this machine reaches it. Only tests use it. */
  readonly localAddress: string;
  /** Stops answering and ends open connections. Safe to call twice. */
  close(): Promise<void>;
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
 * Starts a runner for the repository at `root`.
 *
 * @throws LooprigError `E_STORE` when it cannot listen.
 */
export async function startCommandRunner(root: string): Promise<CommandRunner> {
  const secret = randomBytes(32).toString('hex');
  const wanted = `/${secret}/exec`;
  const wantedGit = `/${secret}/git`;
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
      // One answer for everything that is not one of this runner's two
      // requests, so that nothing about the address can be learned by trying.
      const url = request.url ?? '';
      const isGit = sameSecret(url, wantedGit);
      if (request.method !== 'POST' || !(isGit || sameSecret(url, wanted))) {
        reply(response, 404, {error: 'not found'});
        return;
      }
      const raw = await readBody(request);
      let json: unknown;
      try {
        json = JSON.parse(raw ?? '');
      } catch {
        // Too large, cut short, or not JSON: not a request.
        reply(response, 400, {error: 'the request was not JSON'});
        return;
      }
      if (isGit) {
        // looprig's questions about the working tree, answered by this
        // machine's git, with this machine's configuration.
        const question = gitRequestSchema.safeParse(json);
        if (!question.success) {
          reply(response, 400, {error: 'the request was not a git question'});
          return;
        }
        reply(response, 200, {stdout: gitHere(root, question.data.args)});
        return;
      }
      const asked = execRequestSchema.safeParse(json);
      if (!asked.success) {
        reply(response, 400, {error: 'the request was not a command to run'});
        return;
      }
      try {
        const {command, cwd, timeoutMs} = asked.data;
        reply(
          response,
          200,
          await execCommandHere(root, command, {cwd, timeoutMs})
        );
      } catch (error) {
        // A working directory outside the repository, or one that is not there.
        reply(response, isLooprigError(error) ? 400 : 500, {
          error: errorChain(error),
        });
      }
    })();
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, LOOPBACK, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    throw new LooprigError(
      `Could not start a command runner: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'It listens on this machine’s loopback address; check that nothing forbids that.',
        cause: error,
      }
    );
  }
  const where = server.address();
  const port = typeof where === 'object' && where !== null ? where.port : 0;
  let closed = false;
  return {
    address: `http://${HOST_FROM_CONTAINER}:${port}/${secret}`,
    localAddress: `http://${LOOPBACK}:${port}/${secret}`,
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
