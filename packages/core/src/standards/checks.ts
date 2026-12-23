import * as fs from 'node:fs';
import * as path from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {z} from 'zod';

import {
  PROJECT_DIR,
  assertNever,
  canonicalJson,
  errorChain,
  isLilCaddieError,
  sha256,
  truncate,
} from '@lilcaddie/shared';

import type {ExecOptions, ExecResult} from '../loop/gates.js';
import {judgeGrep, type FileSource} from './grep.js';
import type {ControlStatus} from './record.js';
import type {
  Binding,
  CasesCheck,
  Check,
  CommandCheck,
  Control,
  Endpoint,
  FileSet,
  HttpCheck,
  HttpExpect,
  HttpStep,
} from './schema.js';

/** Where the cases for a project's adapter are written, relative to the root. */
export const CASES_DIR = `${PROJECT_DIR}/state/standards`;
/** The folder a command runs in, as a path from there. */
export const THIS_FOLDER = '.';
const NEEDS_NO_QUOTES = /^[A-Za-z0-9_.][A-Za-z0-9_./-]*$/;
const DEFAULT_COMMAND_TIMEOUT_MS = 5 * 60_000;
const DEFAULT_HTTP_TIMEOUT_MS = 10_000;
const MAX_BODY_CHARS = 200_000;
const MAX_DETAIL_CHARS = 1_500;

/** One check's verdict, with what it saw. */
export interface CheckVerdict {
  readonly status: Exclude<ControlStatus, 'not-applicable'>;
  readonly detail: string;
}

/** A control's verdict: fail if any check failed, unjudged if any could not be judged, pass only if all passed. */
export interface ControlVerdict {
  readonly control: string;
  readonly status: Exclude<ControlStatus, 'not-applicable'>;
  readonly checks: readonly CheckVerdict[];
}

/** What a check may use: the files, a program runner, and the binding a person approved, if there is one. */
export interface CheckRuntime {
  readonly root: string;
  readonly files: FileSource;
  readonly fileSets: Readonly<Record<string, FileSet>>;
  /** The approved binding, or null: without one, the checks that need it are not judged. */
  readonly binding: Binding | null;
  /** Why there is no approved binding, said in the verdict of every check that needed one. */
  readonly noBinding: string;
  exec(command: string, options?: ExecOptions): Promise<ExecResult>;
  wrote(file: string): void;
  readonly signal?: AbortSignal | undefined;
  /** Sends one request: the global fetch, unless a test gives its own. */
  readonly fetch?: typeof fetch | undefined;
}

function cut(text: string): string {
  return truncate(text, MAX_DETAIL_CHARS);
}

export function combine(
  control: string,
  checks: readonly CheckVerdict[]
): ControlVerdict {
  const status = checks.some(one => one.status === 'fail')
    ? 'fail'
    : checks.some(one => one.status === 'unjudged')
      ? 'unjudged'
      : 'pass';
  return {control, status, checks};
}

/** Runs every check of a control, in order. The cases for the adapter are sent together, by `runCases`. */
export async function judgeControl(
  control: Control,
  runtime: CheckRuntime,
  caseAnswers: ReadonlyMap<string, CaseAnswers>
): Promise<ControlVerdict> {
  const verdicts: CheckVerdict[] = [];
  for (const [index, check] of control.checks.entries()) {
    verdicts.push(
      await judgeCheck(
        check,
        runtime,
        caseAnswers.get(caseKey(control.id, index))
      )
    );
  }
  return combine(control.id, verdicts);
}

async function judgeCheck(
  check: Check,
  runtime: CheckRuntime,
  answers: CaseAnswers | undefined
): Promise<CheckVerdict> {
  switch (check.type) {
    case 'grep':
      return judgeGrep(check, runtime.files, runtime.fileSets);
    case 'cases':
      return judgeCases(check, answers);
    case 'http':
      return judgeHttp(check, runtime);
    case 'concept':
      return judgeConcept(check.concept, runtime);
    case 'command':
      return judgeCommand(check, runtime, THIS_FOLDER);
    default:
      return assertNever(check, 'check type');
  }
}

/** A concept is checked by what the approved binding says it is in this framework. */
async function judgeConcept(
  concept: string,
  runtime: CheckRuntime
): Promise<CheckVerdict> {
  const bound = runtime.binding?.concepts[concept];
  if (runtime.binding === null || bound === undefined) {
    return {
      status: 'unjudged',
      detail:
        runtime.binding === null
          ? `The concept "${concept}" is checked through a binding, and ${runtime.noBinding}`
          : `The approved binding for ${runtime.binding.framework} does not say what "${concept}" is in it. Add it to the binding with good and bad samples, and have a person approve the binding again.`,
    };
  }
  const check = bound.check;
  if (check.type === 'grep') {
    const fileSets = {...runtime.fileSets, ...runtime.binding.fileSets};
    const verdict = judgeGrep(check, runtime.files, fileSets);
    return {
      status: verdict.status,
      detail: `${concept} (${bound.means}): ${verdict.detail}`,
    };
  }
  const verdict = await judgeCommand(check, runtime, THIS_FOLDER);
  return {
    status: verdict.status,
    detail: `${concept} (${bound.means}): ${verdict.detail}`,
  };
}

/**
 * Runs a command check in the folder `cwd` of the repository, or in its root; `{{target}}` in the command is
 * `target` as named from there. Both are relative: the machine that runs the command can have the repository
 * in another place than this one.
 */
export async function judgeCommand(
  check: CommandCheck,
  runtime: Pick<CheckRuntime, 'exec' | 'signal'>,
  target: string,
  cwd?: string
): Promise<CheckVerdict> {
  const command = check.run.replaceAll('{{target}}', () =>
    quoteArgument(target)
  );
  let result: ExecResult;
  try {
    result = await runtime.exec(command, {
      cwd,
      timeoutMs: check.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS,
      signal: runtime.signal,
    });
  } catch (error) {
    if (isLilCaddieError(error, 'E_UNTRUSTED')) throw error;
    return {
      status: 'unjudged',
      detail: `\`${check.run}\` could not be run: ${errorChain(error)}`,
    };
  }
  if (result.timedOut) {
    return {
      status: 'unjudged',
      detail: `\`${check.run}\` did not finish in time.`,
    };
  }
  if (result.ran === false) {
    return {
      status: 'unjudged',
      detail: `\`${check.run}\` could not be started: ${cut(result.output)}`,
    };
  }
  return result.code === check.expectExit
    ? {status: 'pass', detail: `\`${check.run}\` exited ${result.code}.`}
    : {
        status: 'fail',
        detail: `\`${check.run}\` exited ${result.code}, not ${check.expectExit}: ${cut(result.output.trim())}`,
      };
}

/**
 * A path as one argument of a shell command: in single quotes on POSIX, where a shell expands `$` inside double
 * ones. A path that needs no quotes gets none, so that a machine with another shell reads it too.
 */
export function quoteArgument(
  value: string,
  platform: NodeJS.Platform = process.platform
): string {
  if (NEEDS_NO_QUOTES.test(value)) return value;
  return platform === 'win32'
    ? quotedForWindows(value)
    : `'${value.replace(/'/g, `'\\''`)}'`;
}

/** In double quotes as a Windows program reads them: backslashes count as escapes only where a quote follows, as the closing one does. */
function quotedForWindows(value: string): string {
  let quoted = '';
  let backslashes = '';
  for (const character of value) {
    if (character === '\\') {
      backslashes += character;
      continue;
    }
    quoted +=
      character === '"'
        ? `${backslashes}${backslashes}\\"`
        : `${backslashes}${character}`;
    backslashes = '';
  }
  return `"${quoted}${backslashes}${backslashes}"`;
}

// ---- The adapter: cases sent to the project's own code ----

export function caseKey(control: string, check: number): string {
  return `${control}#${check}`;
}

/** What the adapter answered for one check's cases, by the number of each case; or why it could not be asked. */
export type CaseAnswers =
  | {readonly ok: true; readonly answers: ReadonlyMap<number, AdapterAnswer>}
  | {
      readonly ok: false;
      readonly status: 'fail' | 'unjudged';
      readonly detail: string;
    };

const answerSchema = z.union([
  z.strictObject({
    case: z.number().int(),
    output: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({case: z.number().int(), error: z.string().max(2_000)}),
  z.strictObject({case: z.number().int(), unsupported: z.literal(true)}),
]);
export type AdapterAnswer = z.output<typeof answerSchema>;

/** A case as the adapter reads it: one JSON line. */
interface CaseLine {
  readonly case: number;
  readonly op: string;
  readonly input: Readonly<Record<string, unknown>>;
}

/** Reads an adapter's answers from its output: lines that are not answers are ignored. */
export function readAnswers(
  output: string
): ReadonlyMap<number, AdapterAnswer> {
  const answers = new Map<number, AdapterAnswer>();
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    let data: unknown;
    try {
      data = JSON.parse(trimmed) as unknown;
    } catch {
      // Not an answer: a program's other output is ignored.
      continue;
    }
    const parsed = answerSchema.safeParse(data);
    if (parsed.success && !answers.has(parsed.data.case))
      answers.set(parsed.data.case, parsed.data);
  }
  return answers;
}

/**
 * Sends every case of every cases check in one call to the binding's adapter, and gives back the answers by check.
 * The cases go in a file under `.lilcaddie/state`, named as the last argument; the adapter answers one JSON line each.
 */
export async function runCases(
  controls: readonly Control[],
  runtime: CheckRuntime
): Promise<ReadonlyMap<string, CaseAnswers>> {
  const checks: Array<{key: string; check: CasesCheck; first: number}> = [];
  const lines: CaseLine[] = [];
  for (const control of controls) {
    for (const [index, check] of control.checks.entries()) {
      if (check.type !== 'cases') continue;
      checks.push({
        key: caseKey(control.id, index),
        check,
        first: lines.length,
      });
      for (const one of check.cases) {
        lines.push({case: lines.length, op: check.operation, input: one.input});
      }
    }
  }
  const results = new Map<string, CaseAnswers>();
  if (checks.length === 0) return results;
  const everyone = (answers: CaseAnswers): ReadonlyMap<string, CaseAnswers> => {
    for (const one of checks) results.set(one.key, answers);
    return results;
  };
  const adapter = runtime.binding?.adapter;
  if (runtime.binding === null || adapter === undefined) {
    return everyone({
      ok: false,
      status: 'unjudged',
      detail:
        runtime.binding === null
          ? `These cases are sent to the project's adapter, named in a binding, and ${runtime.noBinding}`
          : `The approved binding for ${runtime.binding.framework} names no adapter. \`lilcaddie standards adapter <language>\` prints one to start from; name its command in the binding and have a person approve the binding again.`,
    });
  }
  const body = `${lines.map(line => canonicalJson(line)).join('\n')}\n`;
  const relative = `${CASES_DIR}/cases-${sha256(body).slice(0, 16)}.jsonl`;
  const absolute = path.join(runtime.root, relative);
  try {
    fs.mkdirSync(path.dirname(absolute), {recursive: true});
    fs.writeFileSync(absolute, body);
    runtime.wrote(relative);
  } catch (error) {
    return everyone({
      ok: false,
      status: 'unjudged',
      detail: `The cases could not be written to ${relative}: ${errorChain(error)}`,
    });
  }
  let result: ExecResult;
  try {
    result = await runtime.exec(
      `${adapter.command} ${quoteArgument(relative)}`,
      {
        timeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
        signal: runtime.signal,
      }
    );
  } catch (error) {
    if (isLilCaddieError(error, 'E_UNTRUSTED')) throw error;
    return everyone({
      ok: false,
      status: 'unjudged',
      detail: `The adapter \`${adapter.command}\` could not be run: ${errorChain(error)}`,
    });
  }
  if (result.timedOut || result.ran === false) {
    return everyone({
      ok: false,
      status: 'unjudged',
      detail: `The adapter \`${adapter.command}\` ${result.timedOut ? 'did not finish in time' : 'could not be started'}: ${cut(result.output)}`,
    });
  }
  const answers = readAnswers(result.output);
  if (answers.size === 0) {
    return everyone({
      ok: false,
      status: 'fail',
      detail: `The adapter \`${adapter.command}\` exited ${result.code} and answered no case. It reads the cases file named as its last argument and prints one JSON line for each: {"case": n, "output": {...}}. What it printed: ${cut(result.output.trim())}`,
    });
  }
  for (const one of checks) {
    const mine = new Map<number, AdapterAnswer>();
    for (let index = 0; index < one.check.cases.length; index++) {
      const answer = answers.get(one.first + index);
      if (answer !== undefined) mine.set(index, answer);
    }
    results.set(one.key, {ok: true, answers: mine});
  }
  return results;
}

const notPatternSchema = z.strictObject({$notPattern: z.string()});

/** Whether a value the adapter gave meets what a case expects of it. */
function meets(expected: unknown, actual: unknown): boolean {
  const notPattern = notPatternSchema.safeParse(expected);
  if (notPattern.success) {
    // null says there is none, as for a file refused and stored nowhere; a value left out says nothing.
    if (actual === null) return true;
    if (actual === undefined) return false;
    if (typeof actual !== 'string') return false;
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
    return !new RegExp(notPattern.data.$notPattern).test(actual);
  }
  return isDeepStrictEqual(expected, actual);
}

export function judgeCases(
  check: CasesCheck,
  answers: CaseAnswers | undefined
): CheckVerdict {
  if (answers === undefined) {
    return {status: 'unjudged', detail: 'The cases were not sent.'};
  }
  if (!answers.ok) return {status: answers.status, detail: answers.detail};
  const failures: string[] = [];
  const unsupported: string[] = [];
  for (const [index, one] of check.cases.entries()) {
    const label =
      one.note === undefined
        ? `case ${index + 1}`
        : `case ${index + 1} (${one.note})`;
    const answer = answers.answers.get(index);
    if (answer === undefined) {
      failures.push(`${label}: the adapter gave no answer.`);
      continue;
    }
    if ('unsupported' in answer) {
      unsupported.push(label);
      continue;
    }
    if ('error' in answer) {
      failures.push(
        `${label}: the adapter answered with an error: ${answer.error}`
      );
      continue;
    }
    for (const [key, expected] of Object.entries(one.expect)) {
      if (!meets(expected, answer.output[key])) {
        failures.push(
          `${label}: ${check.operation} ${canonicalJson(one.input)} gave ${key} = ${canonicalJson(answer.output[key] ?? null)}, and ${canonicalJson(expected)} is required.`
        );
      }
    }
  }
  if (failures.length > 0)
    return {status: 'fail', detail: cut(failures.join('\n'))};
  if (unsupported.length > 0) {
    return {
      status: 'unjudged',
      detail: `The adapter says it does not support ${check.operation}, so ${unsupported.join(', ')} could not be judged. Wire the operation to the project's own code in the adapter.`,
    };
  }
  return {
    status: 'pass',
    detail: `${check.cases.length} case(s) of ${check.operation} gave what is required.`,
  };
}

// ---- HTTP: requests to the running service ----

interface Answer {
  readonly status: number;
  readonly headers: Headers;
  readonly setCookies: readonly string[];
  readonly body: string;
}

class CookieJar {
  private readonly cookies = new Map<string, string>();
  private held = false;

  /** Keeps the cookies as they are from here on, so that an answer that clears one does not end the session in its place. */
  hold(): void {
    this.held = true;
  }

  /** Whether it has a cookie of this name, or any at all when none is named. */
  has(name: string | undefined): boolean {
    return name === undefined ? this.cookies.size > 0 : this.cookies.has(name);
  }

  take(setCookies: readonly string[]): void {
    if (this.held) return;
    for (const line of setCookies) {
      const pair = line.split(';')[0] ?? '';
      const at = pair.indexOf('=');
      if (at <= 0) continue;
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      const expired = /;\s*max-age=0\b/i.test(line) || value === '';
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  header(): string | null {
    if (this.cookies.size === 0) return null;
    return [...this.cookies]
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
  }
}

/** Where a request to an endpoint goes: its path after the base address's own, so a service under a path is reached there. */
function addressOf(baseUrl: string, endpointPath: string): URL {
  const url = new URL(endpointPath, baseUrl);
  const under = new URL(baseUrl).pathname.replace(/\/$/, '');
  url.pathname = `${under}${url.pathname}`;
  return url;
}

async function send(
  runtime: CheckRuntime,
  endpoint: Endpoint,
  overrides: {
    readonly method?: string | undefined;
    readonly path?: string | undefined;
  },
  jar: CookieJar
): Promise<Answer> {
  const service = runtime.binding?.service;
  if (service === undefined) throw new Error('no service');
  const url = addressOf(service.baseUrl, overrides.path ?? endpoint.path);
  const headers = new Headers(endpoint.headers);
  let body: string | undefined;
  if (endpoint.json !== undefined) {
    body = JSON.stringify(endpoint.json);
    if (!headers.has('content-type'))
      headers.set('content-type', 'application/json');
  } else if (endpoint.form !== undefined) {
    body = new URLSearchParams(endpoint.form).toString();
    if (!headers.has('content-type'))
      headers.set('content-type', 'application/x-www-form-urlencoded');
  } else if (endpoint.body !== undefined) {
    body = endpoint.body;
  }
  const cookie = jar.header();
  if (cookie !== null) headers.set('cookie', cookie);
  const method = overrides.method ?? endpoint.method;
  const timeout = AbortSignal.timeout(
    service.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS
  );
  const signal =
    runtime.signal === undefined
      ? timeout
      : AbortSignal.any([timeout, runtime.signal]);
  const response = await (runtime.fetch ?? fetch)(url, {
    method,
    headers,
    redirect: 'manual',
    signal,
    ...(body === undefined || method === 'GET' || method === 'HEAD'
      ? {}
      : {body}),
  });
  const setCookies = response.headers.getSetCookie();
  jar.take(setCookies);
  const text = method === 'HEAD' ? '' : await response.text();
  return {
    status: response.status,
    headers: response.headers,
    setCookies,
    body: text.slice(0, MAX_BODY_CHARS),
  };
}

function regex(pattern: string, flags: string): RegExp {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  return new RegExp(pattern, flags);
}

/** Every way an answer falls short of what a step expects; none when it meets it. */
export function shortfalls(
  answer: Answer,
  expect: HttpExpect | undefined,
  sessionCookie: string | undefined
): readonly string[] {
  if (expect === undefined) return [];
  const problems: string[] = [];
  if (expect.status !== undefined && !expect.status.includes(answer.status)) {
    problems.push(
      `answered ${answer.status}, and ${expect.status.join(' or ')} is required`
    );
  }
  for (const header of expect.headers ?? []) {
    const value = answer.headers.get(header.name);
    const match =
      value === null ? null : regex(header.pattern, header.flags).exec(value);
    if (header.absent) {
      if (match !== null)
        problems.push(
          `sent ${header.name}: ${value ?? ''}, which must not match /${header.pattern}/`
        );
      continue;
    }
    if (match === null) {
      problems.push(
        value === null
          ? `sent no ${header.name} header`
          : `sent ${header.name}: ${value}, which does not match /${header.pattern}/`
      );
      continue;
    }
    if (header.minimum !== undefined) {
      const number = Number(match[1]);
      if (!Number.isFinite(number) || number < header.minimum) {
        problems.push(
          `sent ${header.name}: ${value ?? ''}, and at least ${header.minimum} is required`
        );
      }
    }
  }
  if (expect.cookie !== undefined) {
    const cookie = answer.setCookies.find(line =>
      sessionCookie === undefined
        ? true
        : line.trim().startsWith(`${sessionCookie}=`)
    );
    if (cookie === undefined) {
      problems.push(
        sessionCookie === undefined
          ? 'set no cookie'
          : `did not set the session cookie ${sessionCookie}`
      );
    } else {
      for (const one of expect.cookie) {
        const found = regex(one.pattern, one.flags).test(cookie);
        if (found === one.absent) {
          problems.push(
            `set the cookie "${truncate(cookie, 200)}", which ${one.absent ? 'must not' : 'does not'} match /${one.pattern}/`
          );
        }
      }
    }
  }
  for (const one of expect.body ?? []) {
    const found = regex(one.pattern, one.flags).exec(answer.body);
    if ((found !== null) === one.absent) {
      problems.push(
        one.absent
          ? `answered with a body that holds "${truncate(found?.[0] ?? '', 120)}", which must not be there`
          : `answered with a body that does not match /${one.pattern}/`
      );
    }
  }
  return problems;
}

async function judgeHttp(
  check: HttpCheck,
  runtime: CheckRuntime
): Promise<CheckVerdict> {
  const binding = runtime.binding;
  if (binding === null) {
    return {
      status: 'unjudged',
      detail: `This check sends requests to the running service, named in a binding, and ${runtime.noBinding}`,
    };
  }
  if (binding.service === undefined) {
    return {
      status: 'unjudged',
      detail: `The approved binding for ${binding.framework} names no service to send requests to. Add service.baseUrl to it, and have a person approve it again.`,
    };
  }
  const needed = [
    ...(check.session === undefined ? [] : [check.session]),
    ...check.steps.map(step => step.endpoint),
  ];
  const missing = [
    ...new Set(needed.filter(name => binding.endpoints[name] === undefined)),
  ];
  if (missing.length > 0) {
    return {
      status: 'unjudged',
      detail: `The approved binding does not say how to send ${missing.join(', ')}. Add the endpoint to it, and have a person approve it again.`,
    };
  }
  const jar = new CookieJar();
  const seen: string[] = [];
  try {
    if (check.session !== undefined) {
      const endpoint = binding.endpoints[check.session];
      if (endpoint === undefined)
        throw new Error(`no endpoint ${check.session}`);
      const answer = await send(runtime, endpoint, {}, jar);
      seen.push(`${check.session} answered ${answer.status}`);
      if (answer.status >= 400) {
        return {
          status: 'unjudged',
          detail: `Logging in with ${check.session} answered ${answer.status}, so the check had no session to work with. Check the test account in the binding.`,
        };
      }
      const cookie = binding.service.sessionCookie;
      if (!jar.has(cookie)) {
        return {
          status: 'unjudged',
          detail: `Logging in with ${check.session} answered ${answer.status} and set ${cookie === undefined ? 'no cookie' : `no cookie named ${cookie}`}, so the check had no session to work with. Check the test account and service.sessionCookie in the binding.`,
        };
      }
      jar.hold();
    }
    for (const step of check.steps) {
      const verdict = await judgeStep(step, runtime, jar);
      seen.push(verdict.seen);
      if (verdict.problems.length > 0) {
        return {
          status: 'fail',
          detail: cut(
            `${step.endpoint}: ${verdict.problems.join('; ')}. Steps: ${seen.join(' → ')}`
          ),
        };
      }
    }
  } catch (error) {
    return {
      status: 'fail',
      detail: `The service at ${binding.service.baseUrl} could not be reached: ${errorChain(error)}. Start it, or correct baseUrl in the binding. A service that cannot be reached is not taken as meeting the rule.`,
    };
  }
  return {status: 'pass', detail: cut(seen.join(' → '))};
}

async function judgeStep(
  step: HttpStep,
  runtime: CheckRuntime,
  jar: CookieJar
): Promise<{readonly problems: readonly string[]; readonly seen: string}> {
  const binding = runtime.binding;
  const endpoint = binding?.endpoints[step.endpoint];
  if (binding === null || endpoint === undefined) {
    return {
      problems: [`the binding does not say how to send ${step.endpoint}`],
      seen: step.endpoint,
    };
  }
  const statuses: number[] = [];
  let last: readonly string[] = [];
  for (let attempt = 0; attempt < step.repeat; attempt++) {
    const answer = await send(
      runtime,
      endpoint,
      {method: step.method, path: step.path},
      jar
    );
    statuses.push(answer.status);
    last = shortfalls(answer, step.expect, binding.service?.sessionCookie);
    if (step.passWhen === 'any' && last.length === 0) {
      return {
        problems: [],
        seen: `${step.endpoint} ×${statuses.length}: ${statuses.join(',')}`,
      };
    }
    if (step.passWhen === 'every' && last.length > 0) break;
  }
  const seen = `${step.endpoint}${step.repeat > 1 ? ` ×${statuses.length}` : ''}: ${statuses.join(',')}`;
  if (step.passWhen === 'any' && step.repeat > 1) {
    return {
      problems: [
        `none of ${step.repeat} requests met it; the last ${last.join(', ')}`,
      ],
      seen,
    };
  }
  return {problems: last, seen};
}
