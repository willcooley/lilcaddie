/**
 * Having a command run somewhere else: the asking side.
 *
 * looprig in the sandbox keeps the record, but a gate's command belongs on
 * the person's machine, where the project's tools and dependencies are. So
 * when a runner is named, `execCommand` does not start the command itself:
 * it asks the runner to, and takes the result as if it had.
 *
 * A runner is named for the whole process (`LOOPRIG_RUNNER`) or for one
 * piece of work (`withCommandRunner`), which is what a process serving many
 * callers needs: each caller has a runner of its own.
 *
 * FAILURE DIRECTION: closed. A runner that cannot be reached, or answers
 * with something that is not a result, is a command that failed, with the
 * reason as its output. Nothing is ever run here instead.
 */
import {AsyncLocalStorage} from 'node:async_hooks';
import {z} from 'zod';

import {ENV, errorChain, readEnv} from '@looprig/shared';

import type {ExecOptions, ExecResult} from './gates.js';

/** What a runner is asked. `cwd` is relative to the repository root. */
export const execRequestSchema = z.strictObject({
  command: z.string().min(1).max(20_000),
  cwd: z.string().max(4_000).optional(),
  timeoutMs: z.number().int().positive().optional(),
});
export type ExecRequest = z.infer<typeof execRequestSchema>;

/** What a runner answers: an `ExecResult`, parsed and never trusted. */
const execResultSchema = z.object({
  code: z.number().int(),
  timedOut: z.boolean(),
  output: z.string(),
});

/** How long past a command's own time limit an answer is waited for. */
const ANSWER_GRACE_MS = 30_000;

const scope = new AsyncLocalStorage<string>();

/**
 * Does `work` with every command it has run sent to the runner at
 * `address`. With no address, `work` is done as it would be anyway.
 */
export function withCommandRunner<T>(
  address: string | undefined,
  work: () => T
): T {
  return address === undefined ? work() : scope.run(address, work);
}

/** The runner that commands are sent to now, if any. */
export function commandRunner(): string | undefined {
  return scope.getStore() ?? readEnv(ENV.runner);
}

/**
 * Asks a runner to run a command, and gives its result.
 *
 * Never throws and never rejects: a runner that fails is a command that
 * failed, and its output says why.
 *
 * @param timeoutMs The command's own time limit, which the runner enforces.
 */
export async function execOnRunner(
  address: string,
  command: string,
  options: ExecOptions,
  timeoutMs: number
): Promise<ExecResult> {
  const failed = (why: string): ExecResult => ({
    code: 1,
    timedOut: false,
    output: `[could not run on the host: ${why}]`,
  });
  const request: ExecRequest = {
    command,
    ...(options.cwd === undefined ? {} : {cwd: options.cwd}),
    timeoutMs,
  };
  let answer: Response;
  try {
    answer = await fetch(`${address}/exec`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs + ANSWER_GRACE_MS),
    });
  } catch (error) {
    return failed(errorChain(error));
  }
  let body: unknown;
  try {
    body = await answer.json();
  } catch (error) {
    return failed(`its answer was not JSON (${errorChain(error)})`);
  }
  if (!answer.ok) {
    const said = z.object({error: z.string()}).safeParse(body);
    return failed(
      said.success ? said.data.error : `it answered ${answer.status}`
    );
  }
  const result = execResultSchema.safeParse(body);
  return result.success ? result.data : failed('its answer was not a result');
}
