import type {GhAnswer} from '../commands/github.js';

export type {GhAnswer};

export interface GhCall {
  readonly args: readonly string[];
  readonly input: string | undefined;
}

export interface GhComment {
  readonly id: number;
  readonly login: string;
  readonly body: string;
}

export interface GhStatus {
  readonly commit: string;
  readonly state: unknown;
  readonly context: unknown;
  readonly description: unknown;
}

type GhPullRequestState = 'OPEN' | 'CLOSED' | 'MERGED' | 'none';

interface GitHubOptions {
  readonly login?: string;
  readonly pullRequest?: GhPullRequestState;
  readonly head?: string;
  readonly comments?: readonly GhComment[];
  /** Statuses the commits already have, as earlier jobs set them. */
  readonly statuses?: readonly GhStatus[];
  /** Answers a call in place of the stand-in when it gives one: for a failure, or an answer that cannot be read. */
  readonly answer?: (call: GhCall) => GhAnswer | undefined;
}

/** A stand-in for GitHub as `gh` shows it: one pull request, number 7, of the repository acme/widgets. */
export interface FakeGitHub {
  readonly run: (args: readonly string[], input?: string) => GhAnswer;
  readonly calls: GhCall[];
  readonly comments: GhComment[];
  readonly statuses: GhStatus[];
  /** The calls that would have changed something on GitHub. */
  writes(): GhCall[];
}

export const PULL_REQUEST_NUMBER = 7;
export const PULL_REQUEST_URL = 'https://github.com/acme/widgets/pull/7';
export const PULL_REQUEST_HEAD = 'b'.repeat(40);
const NO_PULL_REQUEST = 'no pull requests found for branch "change"';

const PAGE_SIZE = 100;
const FIRST_NEW_COMMENT = 9_001;

/** The request body a call sent on standard input, as the fields of a JSON object; none where it is not one. */
function sent(call: GhCall): Readonly<Record<string, unknown>> {
  let body: unknown;
  try {
    body = JSON.parse(call.input ?? '');
  } catch {
    return {};
  }
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? Object.fromEntries(Object.entries(body))
    : {};
}

function sentText(call: GhCall): string | undefined {
  const text = sent(call)['body'];
  return typeof text === 'string' ? text : undefined;
}

function printed(value: unknown): GhAnswer {
  return {
    code: 0,
    stdout: `${JSON.stringify(value)}\n`,
    stderr: '',
    timedOut: false,
  };
}

export function failed(code: number, stderr: string): GhAnswer {
  return {code, stdout: '', stderr: `${stderr}\n`, timedOut: false};
}

function commentUrl(id: number): string {
  return `${PULL_REQUEST_URL}#issuecomment-${id}`;
}

function shown(comment: GhComment): unknown {
  return {
    id: comment.id,
    user: {login: comment.login},
    body: comment.body,
    html_url: commentUrl(comment.id),
  };
}

function methodOf(call: GhCall): string {
  const flag = call.args.findIndex(arg => arg === '--method' || arg === '-X');
  const named = flag === -1 ? undefined : call.args[flag + 1];
  return named ?? (call.input === undefined ? 'GET' : 'POST');
}

function pageOf(call: GhCall): number {
  const asked = /(?<![a-z_])page=(\d+)/.exec(call.args.join(' '));
  return asked?.[1] === undefined ? 1 : Number(asked[1]);
}

export function fakeGitHub(options: GitHubOptions = {}): FakeGitHub {
  const login = options.login ?? 'ada';
  const state = options.pullRequest ?? 'OPEN';
  const calls: GhCall[] = [];
  const comments: GhComment[] = [...(options.comments ?? [])];
  const statuses: GhStatus[] = [];
  const earlier: readonly GhStatus[] = options.statuses ?? [];
  let nextId = FIRST_NEW_COMMENT;

  function api(call: GhCall): GhAnswer {
    const endpoint =
      call.args
        .find(arg => /^\/?(?:user$|repos\/)/.test(arg))
        ?.replace(/^\//, '') ?? '';
    const method = methodOf(call);
    if (endpoint === 'user') return printed({login});
    const listed = new RegExp(
      `^repos/[^/]+/[^/]+/issues/${PULL_REQUEST_NUMBER}/comments(?:\\?.*)?$`
    );
    if (listed.test(endpoint) && method === 'GET') {
      const page = pageOf(call);
      return printed(
        comments.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(shown)
      );
    }
    if (listed.test(endpoint) && method === 'POST') {
      const body = sentText(call);
      if (body === undefined)
        return failed(1, 'gh: Validation Failed (HTTP 422)');
      const comment = {id: nextId++, login, body};
      comments.push(comment);
      return printed(shown(comment));
    }
    const edited = /^repos\/[^/]+\/[^/]+\/issues\/comments\/(\d+)$/.exec(
      endpoint
    );
    if (edited !== null && method === 'PATCH') {
      const id = Number(edited[1]);
      const at = comments.findIndex(comment => comment.id === id);
      const old = comments[at];
      if (old === undefined) return failed(1, 'gh: Not Found (HTTP 404)');
      const body = sentText(call);
      if (body === undefined)
        return failed(1, 'gh: Validation Failed (HTTP 422)');
      const comment = {...old, body};
      comments[at] = comment;
      return printed(shown(comment));
    }
    const status = /^repos\/[^/]+\/[^/]+\/statuses\/(.+)$/.exec(endpoint);
    if (status !== null && method === 'POST') {
      const body = sent(call);
      statuses.push({
        commit: status[1] ?? '',
        state: body['state'],
        context: body['context'],
        description: body['description'],
      });
      return printed({id: 1, state: body['state'], context: body['context']});
    }
    const combined =
      /^repos\/[^/]+\/[^/]+\/commits\/([^/?]+)\/status(?:\?.*)?$/.exec(
        endpoint
      );
    if (combined !== null && method === 'GET') {
      const latest = new Map<unknown, GhStatus>();
      for (const held of [...earlier, ...statuses]) {
        if (held.commit === combined[1]) latest.set(held.context, held);
      }
      return printed({
        state: 'success',
        statuses: [...latest.values()].map(held => ({
          context: held.context,
          state: held.state,
          description: held.description,
        })),
      });
    }
    return failed(1, `gh: the stand-in has no answer for ${endpoint}`);
  }

  function run(args: readonly string[], input?: string): GhAnswer {
    const call = {args: [...args], input};
    calls.push(call);
    const instead = options.answer?.(call);
    if (instead !== undefined) return instead;
    if (args[0] === 'pr' && args[1] === 'view') {
      if (state === 'none') return failed(1, NO_PULL_REQUEST);
      return printed({
        number: PULL_REQUEST_NUMBER,
        url: PULL_REQUEST_URL,
        state,
        headRefOid: options.head ?? PULL_REQUEST_HEAD,
      });
    }
    if (args[0] === 'api') return api(call);
    return failed(1, `gh: the stand-in has no answer for ${args.join(' ')}`);
  }

  return {
    run,
    calls,
    comments,
    statuses,
    writes: () =>
      calls.filter(
        call => call.input !== undefined || methodOf(call) !== 'GET'
      ),
  };
}

/** Whether a call asked for the body to be read from standard input, and carried no part of it as an argument. */
export function sentOnStandardInput(call: GhCall, text: string): boolean {
  const flag = call.args.indexOf('--input');
  return (
    flag !== -1 &&
    call.args[flag + 1] === '-' &&
    !call.args.some(arg => arg.includes(text))
  );
}
