import {AsyncLocalStorage} from 'node:async_hooks';
import {
  MessageChannel,
  Worker,
  receiveMessageOnPort,
} from 'node:worker_threads';
import {z} from 'zod';

import {ENV, errorChain, inSandbox, readEnv} from '@lilcaddie/shared';

import {LONGEST_TIMER_MS} from './definition.js';
import type {ExecOptions, ExecResult} from './gates.js';

export const execRequestSchema = z.strictObject({
  command: z.string().min(1).max(20_000),
  cwd: z.string().max(4_000).optional(),
  timeoutMs: z.number().int().positive().optional(),
});
export type ExecRequest = z.infer<typeof execRequestSchema>;

const execResultSchema = z.object({
  code: z.number().int(),
  timedOut: z.boolean(),
  output: z.string(),
  ran: z.boolean().optional(),
});

const ANSWER_GRACE_MS = 30_000;

const scope = new AsyncLocalStorage<string>();

export function withCommandRunner<T>(
  address: string | undefined,
  work: () => T
): T {
  return address === undefined ? work() : scope.run(address, work);
}

export function commandRunner(): string | undefined {
  if (!inSandbox()) return undefined;
  return scope.getStore() ?? readEnv(ENV.runner);
}

export async function execOnRunner(
  address: string,
  command: string,
  options: ExecOptions,
  timeoutMs: number
): Promise<ExecResult> {
  const failed = (why: string): ExecResult => ({
    code: 1,
    timedOut: false,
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
      signal: AbortSignal.timeout(
        Math.min(timeoutMs + ANSWER_GRACE_MS, LONGEST_TIMER_MS)
      ),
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

export const gitRequestSchema = z.strictObject({
  args: z.array(z.string().max(8_000)).min(1).max(500),
});

const gitAnswerSchema = z.object({stdout: z.string().nullable()});

const GIT_ANSWER_MS = 45_000;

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

function postAndWait(
  url: string,
  body: string,
  timeoutMs: number
): string | null {
  try {
    if (asker === undefined) {
      asker = new Worker(ASKER, {eval: true});
      asker.unref();
      asker.on('error', () => {
        asker = undefined;
      });
    }
    const signal = new Int32Array(new SharedArrayBuffer(4));
    const {port1, port2} = new MessageChannel();
    asker.postMessage({url, body, timeoutMs, signal, port: port2}, [port2]);
    Atomics.wait(signal, 0, 0, timeoutMs + 5_000);
    const received = receiveMessageOnPort(port1);
    port1.close();
    const answer = askedSchema.safeParse(received?.message);
    return answer.success && answer.data.ok ? answer.data.text : null;
  } catch {
    return null;
  }
}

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
    return null;
  }
  const answer = gitAnswerSchema.safeParse(json);
  return answer.success ? answer.data.stdout : null;
}
