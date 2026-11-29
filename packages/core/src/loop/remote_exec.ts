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
import {
  MessageChannel,
  Worker,
  receiveMessageOnPort,
} from 'node:worker_threads';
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
  ran: z.boolean().optional(),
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
 * did not run (`ran: false`), and its output says why.
 *
 * FAILURE DIRECTION: closed. A command that did not run is never a result a
 * gate may count, whatever exit code the gate was hoping for.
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
    // Not a command that failed: one that was never started. A gate that
    // expects a failing exit must not take this for it.
    ran: false,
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

/** What a runner is asked when it is `git` that is to be run. */
export const gitRequestSchema = z.strictObject({
  args: z.array(z.string().max(8_000)).min(1).max(500),
});

/** What it answers: git's standard output, or null when git failed. */
const gitAnswerSchema = z.object({stdout: z.string().nullable()});

/** As long as git is given where it runs, and a little for the answer. */
const GIT_ANSWER_MS = 45_000;

/**
 * A thread that makes requests, so that this one can wait for the answer
 * without returning to the event loop: looprig asks git questions from
 * code that is not asynchronous, and cannot be made so cheaply. Written
 * out as text because the program is bundled into one file, which leaves
 * no second file to start a thread from.
 */
const ASKER = `
const {parentPort} = require('node:worker_threads');
parentPort.on('message', async ({url, body, timeoutMs, signal, port}) => {
  let answer;
  try {
    const reply = await fetch(url, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    answer = {ok: reply.ok, text: await reply.text()};
  } catch (error) {
    answer = {ok: false, text: ''};
  }
  port.postMessage(answer);
  port.close();
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});
`;

const askedSchema = z.object({ok: z.boolean(), text: z.string()});
let asker: Worker | undefined;

/** Posts `body` to `url` and waits here for the answer's text. Never throws. */
function postAndWait(
  url: string,
  body: string,
  timeoutMs: number
): string | null {
  try {
    if (asker === undefined) {
      asker = new Worker(ASKER, {eval: true});
      // It must never be what keeps the process from ending.
      asker.unref();
      asker.on('error', () => {
        asker = undefined;
      });
    }
    const signal = new Int32Array(new SharedArrayBuffer(4));
    const {port1, port2} = new MessageChannel();
    asker.postMessage({url, body, timeoutMs, signal, port: port2}, [port2]);
    // A little longer than the request is given, so that it ends first.
    Atomics.wait(signal, 0, 0, timeoutMs + 5_000);
    const received = receiveMessageOnPort(port1);
    port1.close();
    const answer = askedSchema.safeParse(received?.message);
    return answer.success && answer.data.ok ? answer.data.text : null;
  } catch {
    // No thread could be started, or it died: there is no answer.
    return null;
  }
}

/**
 * Asks a runner to run `git` in the repository, and waits for its output.
 *
 * git is asked on the host, not in the sandbox, because the answer depends
 * on the host's configuration: on Windows, git in a Linux container does
 * not know the checkout's line endings were converted, and calls every
 * such file changed.
 *
 * @returns git's standard output; null when git failed or the runner could
 *     not be asked. Callers treat null as "cannot tell".
 */
export function gitOnRunner(
  address: string,
  args: readonly string[]
): string | null {
  const text = postAndWait(
    `${address}/git`,
    JSON.stringify({args}),
    GIT_ANSWER_MS
  );
  if (text === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // Not an answer: git's output is then not known.
    return null;
  }
  const answer = gitAnswerSchema.safeParse(json);
  return answer.success ? answer.data.stdout : null;
}
