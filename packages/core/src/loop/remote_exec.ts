import {AsyncLocalStorage} from 'node:async_hooks';
import {
  MessageChannel,
  Worker,
  receiveMessageOnPort,
} from 'node:worker_threads';
import {z} from 'zod';

import {
  ENV,
  LilCaddieError,
  errorChain,
  inSandbox,
  readEnv,
} from '@lilcaddie/shared';

import {LONGEST_TIMER_MS} from './definition.js';
import type {ExecOptions, ExecResult} from './gates.js';

const digestSchema = z.string().regex(/^[0-9a-f]{64}$/);

export const execRequestSchema = z
  .strictObject({
    command: z.string().min(1).max(20_000),
    cwd: z.string().max(4_000).optional(),
    timeoutMs: z.number().int().positive().optional(),
    projectCommand: z.boolean().optional(),
    packCommand: z.boolean().optional(),
    definitions: digestSchema.optional(),
  })
  .refine(
    asked => !(asked.projectCommand === true && asked.packCommand === true),
    {
      error: 'A command is of the project or of a rule pack, not of both.',
    }
  );
export type ExecRequest = z.infer<typeof execRequestSchema>;

const execResultSchema = z.object({
  code: z.number().int(),
  timedOut: z.boolean(),
  output: z.string(),
  ran: z.boolean().optional(),
  cut: z.boolean().optional(),
});

const refusalSchema = z.object({
  error: z.string().min(1),
  hint: z.string().min(1).optional(),
});

const ANSWER_GRACE_MS = 30_000;
const OK = 200;
const BAD_REQUEST = 400;
/** The status the runner refuses with where a person has not agreed to what it is asked to run. */
export const REFUSED_STATUS = 403;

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

const definitionsInUse = new AsyncLocalStorage<string>();

/** Has every loop's command that `work` sends to a runner name `definitions`, the digest of what was loaded, where it names none itself. */
export function withDefinitions<T>(definitions: string, work: () => T): T {
  return definitionsInUse.run(definitions, work);
}

/**
 * Runs a command on the machine the runner is on. A refusal for want of a
 * person's agreement is thrown, so that nothing can take it for the result
 * of the command; anything else that stops it is a command that did not run.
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
    ran: false,
    output: `[could not run on the host: ${why}]`,
  });
  const {cwd, projectCommand, packCommand} = options;
  const definitions =
    options.definitions ??
    (projectCommand === true ? undefined : definitionsInUse.getStore());
  const request: ExecRequest = {
    command,
    ...(cwd === undefined ? {} : {cwd}),
    timeoutMs,
    ...(projectCommand === undefined ? {} : {projectCommand}),
    ...(packCommand === undefined ? {} : {packCommand}),
    ...(definitions === undefined ? {} : {definitions}),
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
    const said = refusalSchema.safeParse(body);
    if (answer.status === REFUSED_STATUS) {
      throw new LilCaddieError(
        said.success
          ? said.data.error
          : 'Nothing was run. The machine that runs the commands refused this one, and did not say why.',
        {code: 'E_UNTRUSTED', hint: said.data?.hint}
      );
    }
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

/** How long the runner may take over what it answers itself, running no command. */
const RUNNER_ANSWER_MS = 45_000;

/** What a sandbox asks: may it use the definitions it loaded, or run the project's own commands. An older one asks the second with an empty object. */
export const agreementRequestSchema = z.union([
  z.strictObject({
    about: z.literal('definitions'),
    definitions: digestSchema,
  }),
  z.strictObject({about: z.literal('commands')}),
  z.strictObject({}),
]);
type AgreementRequest = z.infer<typeof agreementRequestSchema>;

const agreementAnswerSchema = z.object({
  problem: z.string().min(1).nullable(),
});

const AGREEMENT_UNKNOWN =
  'The machine that runs the commands could not be asked whether a person has agreed to run them there.';
const OTHER_VERSION =
  'The lilcaddie on this machine and the one in the sandbox may be of different versions.';

const COMMANDS_ASKED: AgreementRequest = {about: 'commands'};

function problemIn({status, text}: RunnerReply): string | null {
  if (status === BAD_REQUEST) return `${AGREEMENT_UNKNOWN} ${OTHER_VERSION}`;
  if (status !== OK) return AGREEMENT_UNKNOWN;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // What cannot be read is no agreement.
    return AGREEMENT_UNKNOWN;
  }
  const said = agreementAnswerSchema.safeParse(json);
  return said.success ? said.data.problem : AGREEMENT_UNKNOWN;
}

/**
 * Why the definitions with this digest may not be used here, by the word of
 * the machine the runner is on, or null where they may. An answer that did not
 * come, or cannot be read, is a problem too. It waits without giving way.
 */
export function definitionsAgreedOnRunner(
  address: string,
  definitions: string
): string | null {
  const asked: AgreementRequest = {about: 'definitions', definitions};
  const answer = postAndWait(
    `${address}/agreement`,
    JSON.stringify(asked),
    RUNNER_ANSWER_MS
  );
  return answer === null ? AGREEMENT_UNKNOWN : problemIn(answer);
}

/** Why the project's own commands may not be run where the runner is, or null where they may. An answer that did not come, or cannot be read, is a problem too. */
export async function agreementOnRunner(
  address: string
): Promise<string | null> {
  try {
    const answer = await fetch(`${address}/agreement`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(COMMANDS_ASKED),
      signal: AbortSignal.timeout(RUNNER_ANSWER_MS),
    });
    return problemIn({status: answer.status, text: await answer.text()});
  } catch {
    // Its cause is not told: it can hold the runner's address, which is secret.
    return AGREEMENT_UNKNOWN;
  }
}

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
    answer = {status: reply.status, text: await reply.text()};
  } catch (error) {
    answer = null;
  }
  port.postMessage(answer);
  port.close();
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});
`;

const runnerReplySchema = z.object({
  status: z.number().int(),
  text: z.string(),
});
type RunnerReply = Readonly<z.infer<typeof runnerReplySchema>>;
let asker: Worker | undefined;

function postAndWait(
  url: string,
  body: string,
  timeoutMs: number
): RunnerReply | null {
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
    const answer = runnerReplySchema.safeParse(received?.message);
    return answer.success ? answer.data : null;
  } catch {
    return null;
  }
}

export function gitOnRunner(
  address: string,
  args: readonly string[]
): string | null {
  const reply = postAndWait(
    `${address}/git`,
    JSON.stringify({args}),
    RUNNER_ANSWER_MS
  );
  if (reply?.status !== OK) return null;
  let json: unknown;
  try {
    json = JSON.parse(reply.text);
  } catch {
    return null;
  }
  const answer = gitAnswerSchema.safeParse(json);
  return answer.success ? answer.data.stdout : null;
}
