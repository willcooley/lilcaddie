import {randomBytes, timingSafeEqual} from 'node:crypto';
import * as http from 'node:http';

import {LilCaddieError, errorChain, isLilCaddieError} from '@lilcaddie/shared';

import {gitHere} from '../orchestrator/worktree.js';
import {
  agreementProblem,
  commandRefusal,
  sandboxDefinitionsProblem,
  type CommandOwner,
} from '../project/trust.js';
import {DEFAULT_GATE_TIMEOUT_MS, MAX_GATE_TIMEOUT_MS} from './definition.js';
import {execCommandHere} from './gates.js';
import {
  REFUSED_STATUS,
  agreementRequestSchema,
  execRequestSchema,
  gitRequestSchema,
  type ExecRequest,
} from './remote_exec.js';

const MAX_REQUEST_BYTES = 64 * 1024;
const HOST_FROM_CONTAINER = 'host.docker.internal';
const LOOPBACK = '127.0.0.1';

interface RunnerOptions {
  /** Whether each command waits for a person's agreement, asked for here just before it is run. */
  readonly requireTrust: boolean;
}

export interface CommandRunner {
  readonly address: string;
  readonly localAddress: string;
  close(): Promise<void>;
}

function ownerOf({projectCommand, packCommand}: ExecRequest): CommandOwner {
  if (projectCommand === true) return 'project';
  return packCommand === true ? 'pack' : 'loop';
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

export async function startCommandRunner(
  root: string,
  {requireTrust}: RunnerOptions
): Promise<CommandRunner> {
  const secret = randomBytes(32).toString('hex');
  const wanted = `/${secret}/exec`;
  const wantedGit = `/${secret}/git`;
  const wantedAgreement = `/${secret}/agreement`;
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
      const url = request.url ?? '';
      const isGit = sameSecret(url, wantedGit);
      const isAgreement = sameSecret(url, wantedAgreement);
      if (
        request.method !== 'POST' ||
        !(isGit || isAgreement || sameSecret(url, wanted))
      ) {
        reply(response, 404, {error: 'not found'});
        return;
      }
      const raw = await readBody(request);
      let json: unknown;
      try {
        json = JSON.parse(raw ?? '');
      } catch {
        reply(response, 400, {error: 'the request was not JSON'});
        return;
      }
      if (isGit) {
        const question = gitRequestSchema.safeParse(json);
        if (!question.success) {
          reply(response, 400, {error: 'the request was not a git question'});
          return;
        }
        reply(response, 200, {stdout: gitHere(root, question.data.args)});
        return;
      }
      if (isAgreement) {
        const question = agreementRequestSchema.safeParse(json);
        if (!question.success) {
          reply(response, 400, {
            error: 'the request was not a question about an agreement',
          });
          return;
        }
        const {data} = question;
        const problemNow = (): string | null =>
          'definitions' in data
            ? sandboxDefinitionsProblem(root, data.definitions)
            : agreementProblem(root);
        try {
          reply(response, 200, {problem: requireTrust ? problemNow() : null});
        } catch (error) {
          reply(response, 500, {error: errorChain(error)});
        }
        return;
      }
      const asked = execRequestSchema.safeParse(json);
      if (!asked.success) {
        reply(response, 400, {error: 'the request was not a command to run'});
        return;
      }
      const {
        command,
        cwd,
        timeoutMs = DEFAULT_GATE_TIMEOUT_MS,
        definitions,
      } = asked.data;
      if (timeoutMs > MAX_GATE_TIMEOUT_MS) {
        reply(response, 400, {
          error: `a command may run for ${MAX_GATE_TIMEOUT_MS}ms at most, and this one asked for ${timeoutMs}ms`,
        });
        return;
      }
      try {
        if (requireTrust) {
          const refusal = commandRefusal(
            ownerOf(asked.data),
            root,
            definitions
          );
          if (refusal !== null) {
            reply(response, REFUSED_STATUS, {
              error: `Nothing was run. ${refusal.problem}`,
              hint: refusal.hint,
            });
            return;
          }
        }
        reply(
          response,
          200,
          await execCommandHere(root, command, {cwd, timeoutMs})
        );
      } catch (error) {
        reply(response, isLilCaddieError(error) ? 400 : 500, {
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
    throw new LilCaddieError(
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
