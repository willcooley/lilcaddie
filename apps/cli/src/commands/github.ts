import {spawnSync} from 'node:child_process';

import {
  COMMIT_NAME,
  PLANTED_REPOSITORY,
  ghCombinedStatusSchema,
  ghCommentSchema,
  ghCommentsPageSchema,
  ghPullRequestSchema,
  ghStatusSchema,
  ghUserSchema,
  inPlantedRepository,
  type CommitStatusState,
  type GhStatus,
} from '@lilcaddie/core';
import {
  LilCaddieError,
  agentEnvMarker,
  childEnv,
  resolveProgram,
  truncate,
  withoutSecrets,
} from '@lilcaddie/shared';

/**
 * GitHub, through the `gh` program: the pull request of the checkout's
 * branch, lilcaddie's one comment on it, and a commit's status. Every call
 * that runs `gh` refuses an agent's process first, and every answer is
 * checked before it is used.
 */

/** The hidden first line by which lilcaddie knows its own comment on a pull request. */
export const EVIDENCE_MARKER = '<!-- lilcaddie:gate-evidence -->';

/** The one name lilcaddie's commit status has, for every loop and every job. */
export const STATUS_CONTEXT = 'lilcaddie/gates';

/** The longest description GitHub keeps for a commit status. */
export const MAX_STATUS_DESCRIPTION_CHARS = 140;

const GH = 'gh';
const GH_HOME = 'https://cli.github.com';
const GH_TIMEOUT_MS = 30_000;
const GH_TIMEOUT_SECONDS = GH_TIMEOUT_MS / 1_000;
const MAX_GH_OUTPUT_BYTES = 32 * 1024 * 1024;
const MAX_GH_SAID_CHARS = 2_000;
/** The exit code `gh` gives a call that needs a sign-in it does not have. */
const GH_NOT_SIGNED_IN = 4;
const NO_PULL_REQUEST = /no pull requests found/i;
const OPEN = 'OPEN';
const COMMENTS_PER_PAGE = 100;
const MAX_COMMENT_PAGES = 10;
/** The most statuses GitHub gives in one page: the latest of each name a commit has. */
const STATUSES_PER_PAGE = 100;
const THIS_REPOSITORY = 'repos/{owner}/{repo}';
const BODY_ON_STANDARD_INPUT = ['--input', '-'] as const;

/** What one call of `gh` came to. `code` is null where the program did not exit. */
export interface GhAnswer {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

/** Runs `gh` once with these arguments, the request body on standard input where one is given. */
export type GhRun = (args: readonly string[], input?: string) => GhAnswer;

export interface OpenPullRequest {
  readonly number: number;
  readonly url: string;
  /** The newest commit of the pull request. */
  readonly headCommit: string;
}

interface PostedComment {
  readonly id: number;
  readonly url: string;
  /** Whether a comment of lilcaddie's was there and its text replaced. */
  readonly replaced: boolean;
  /** How many further comments of its own the pull request carries, which a person deletes. */
  readonly extra: number;
}

export interface CommitStatus {
  readonly state: CommitStatusState;
  readonly description: string;
}

/** The real `gh`, run in `cwd` without a shell. It is looked for when first called, not before. */
export function ghRunner(cwd: string): GhRun {
  return (args, input) => {
    assertMayAsk('run `gh`');
    const program = resolveProgram(GH, cwd);
    if (program === null) {
      throw new LilCaddieError(
        `The GitHub command line program, \`${GH}\`, was not found on the PATH.`,
        {
          code: 'E_NOT_FOUND',
          hint: `Install it from ${GH_HOME} and sign in with \`gh auth login\`. lilcaddie does not install programs. Nothing was sent.`,
        }
      );
    }
    // gh runs git, without the options lilcaddie gives it.
    if (inPlantedRepository(cwd)) {
      throw new LilCaddieError(
        `\`${GH}\` was not started. ${PLANTED_REPOSITORY}`,
        {
          code: 'E_UNTRUSTED_SOURCE',
          hint: 'Run this in a checkout with a `.git` of its own. Nothing was sent.',
        }
      );
    }
    // `gh` by name, found outside the checkout; arguments as a list, no shell.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const ran = spawnSync(program, [...args], {
      cwd,
      input,
      encoding: 'utf8',
      env: {...childEnv(), GH_PROMPT_DISABLED: '1'},
      timeout: GH_TIMEOUT_MS,
      maxBuffer: MAX_GH_OUTPUT_BYTES,
      windowsHide: true,
    });
    const timedOut =
      ran.error !== undefined && 'code' in ran.error
        ? ran.error.code === 'ETIMEDOUT'
        : false;
    if (ran.error !== undefined && !timedOut) {
      throw new LilCaddieError(`\`${GH}\` could not be run.`, {
        code: 'E_FETCH',
        hint: `Run \`gh --version\` in this folder to see what is wrong with it. An answer of more than ${MAX_GH_OUTPUT_BYTES / (1024 * 1024)} MiB is refused.`,
        cause: ran.error,
      });
    }
    return {code: ran.status, stdout: ran.stdout, stderr: ran.stderr, timedOut};
  };
}

function assertMayAsk(action: string): void {
  const marker = agentEnvMarker();
  if (marker === undefined) return;
  throw new LilCaddieError(
    `Refusing to ${action} from inside an agent process (${marker} is set).`,
    {
      code: 'E_HUMAN_ONLY',
      hint: 'GitHub is asked by a person or a CI job, each time. Say what is ready to be posted and end your turn. Nothing was sent.',
    }
  );
}

function ghFailure(doing: string, answer: GhAnswer): LilCaddieError {
  if (answer.timedOut) {
    return new LilCaddieError(
      `\`${GH}\` timed out after ${GH_TIMEOUT_SECONDS} seconds while ${doing}.`,
      {
        code: 'E_FETCH',
        hint: 'Check that GitHub can be reached from here, then run the command again. Whether the request arrived is not known.',
      }
    );
  }
  if (answer.code === GH_NOT_SIGNED_IN) {
    return new LilCaddieError(
      `\`${GH}\` is not signed in to GitHub, so ${doing} was not possible.`,
      {
        code: 'E_FETCH',
        hint: 'At a terminal, sign in with `gh auth login`. In a CI job, set GH_TOKEN for the step to a token the job is given. Nothing was sent.',
      }
    );
  }
  const said = truncate(
    withoutSecrets(answer.stderr.trim() || answer.stdout.trim()),
    MAX_GH_SAID_CHARS
  );
  return new LilCaddieError(
    `GitHub refused while ${doing} (\`${GH}\` exited with code ${answer.code ?? 'none'}): ${said === '' ? 'it printed nothing.' : said}`,
    {
      code: 'E_FETCH',
      hint: 'Read what it printed: a 403 or 404 means the signed-in account or the job’s token may not write here (a comment needs `pull-requests: write`, a status needs `statuses: write`). Put that right and run the command again.',
    }
  );
}

interface Parses<T> {
  safeParse(
    value: unknown
  ):
    | {readonly success: true; readonly data: T}
    | {readonly success: false; readonly error: unknown};
}

function unreadable(doing: string, cause?: unknown): LilCaddieError {
  return new LilCaddieError(
    `\`${GH}\` gave an answer that could not be read while ${doing}.`,
    {
      code: 'E_FETCH',
      hint: 'Run `gh --version`: an old `gh` answers differently. Whether a request that changes something arrived is not known; look at the pull request before running the command again.',
      cause,
    }
  );
}

/** Runs one call and gives its answer as the schema reads it; throws where the call failed or the answer does not parse. */
function ask<T>(
  run: GhRun,
  doing: string,
  schema: Parses<T>,
  args: readonly string[],
  input?: string
): T {
  const answer = run(args, input);
  if (answer.timedOut || answer.code !== 0) throw ghFailure(doing, answer);
  return answerOf(doing, schema, answer);
}

function answerOf<T>(doing: string, schema: Parses<T>, answer: GhAnswer): T {
  let printed: unknown;
  try {
    printed = JSON.parse(answer.stdout);
  } catch (error) {
    throw unreadable(doing, error);
  }
  const parsed = schema.safeParse(printed);
  if (!parsed.success) throw unreadable(doing, parsed.error);
  return parsed.data;
}

/** The open pull request of the checkout's branch; null where it has none, or the one it has is closed or merged. */
export function openPullRequest(run: GhRun): OpenPullRequest | null {
  assertMayAsk('look for a pull request');
  const doing = 'looking for the pull request of this branch';
  const answer = run(['pr', 'view', '--json', 'number,url,state,headRefOid']);
  if (answer.timedOut) throw ghFailure(doing, answer);
  if (answer.code !== 0) {
    // `gh pr view` exits with the same code for no pull request as for a refusal: only its words tell them apart.
    if (
      answer.code !== GH_NOT_SIGNED_IN &&
      NO_PULL_REQUEST.test(answer.stderr)
    ) {
      return null;
    }
    throw ghFailure(doing, answer);
  }
  const found = answerOf(doing, ghPullRequestSchema, answer);
  if (found.state !== OPEN) return null;
  return {number: found.number, url: found.url, headCommit: found.headRefOid};
}

function assertPullRequestNumber(number: number): void {
  if (Number.isSafeInteger(number) && number > 0) return;
  throw new LilCaddieError(`${number} is not a pull request's number.`, {
    code: 'E_INVALID_INPUT',
    hint: 'A pull request is named by a positive whole number. Nothing was sent.',
  });
}

interface OwnComment {
  readonly id: number;
  /** How many further comments of the same account begin with the marker. */
  readonly extra: number;
}

/**
 * The oldest comment on the pull request that begins with the marker and was
 * written by the signed-in account, or null where there is none. A marker
 * alone is not enough: a maintainer may edit anyone's comment, so another
 * account's would be overwritten.
 */
function ownComment(run: GhRun, number: number): OwnComment | null {
  const doing = 'reading the comments of the pull request';
  const {login} = ask(run, 'asking which account is signed in', ghUserSchema, [
    'api',
    'user',
  ]);
  const own: number[] = [];
  let page = 1;
  let full = true;
  while (full && page <= MAX_COMMENT_PAGES) {
    const comments = ask(run, doing, ghCommentsPageSchema, [
      'api',
      '--method',
      'GET',
      `${THIS_REPOSITORY}/issues/${number}/comments`,
      '-f',
      `per_page=${COMMENTS_PER_PAGE}`,
      '-f',
      `page=${page}`,
    ]);
    for (const comment of comments) {
      if (
        comment.user?.login.toLowerCase() === login.toLowerCase() &&
        comment.body.startsWith(EVIDENCE_MARKER)
      ) {
        own.push(comment.id);
      }
    }
    full = comments.length === COMMENTS_PER_PAGE;
    page++;
  }
  const [first] = own;
  if (first !== undefined) return {id: first, extra: own.length - 1};
  if (full) {
    const read = MAX_COMMENT_PAGES * COMMENTS_PER_PAGE;
    throw new LilCaddieError(
      `The pull request has ${read.toLocaleString('en-US')} comments or more, and none of the first ${read.toLocaleString('en-US')} is lilcaddie's. More may follow, so whether it already carries one is not known.`,
      {
        code: 'E_FETCH',
        hint: 'Nothing was posted, so that a second comment is not added. Print the summary with `lilcaddie pr evidence` and post it by hand.',
      }
    );
  }
  return null;
}

/**
 * Makes `body` the text of lilcaddie's one comment on the pull request:
 * replaces its own where there is one, posts a new one where there is none.
 * The text goes to `gh` as JSON on standard input, never as an argument.
 */
export function putComment(
  run: GhRun,
  number: number,
  body: string
): PostedComment {
  assertMayAsk('post a comment on a pull request');
  assertPullRequestNumber(number);
  if (!body.startsWith(EVIDENCE_MARKER)) {
    throw new LilCaddieError(
      'The comment does not begin with the line that marks it as lilcaddie’s.',
      {
        code: 'E_INVALID_INPUT',
        hint: `Begin it with ${EVIDENCE_MARKER}: without it a later post cannot find this comment, and adds another. Nothing was sent.`,
      }
    );
  }
  const own = ownComment(run, number);
  const posted = ask(
    run,
    own === null ? 'posting the comment' : 'replacing the comment',
    ghCommentSchema,
    own === null
      ? [
          'api',
          '--method',
          'POST',
          `${THIS_REPOSITORY}/issues/${number}/comments`,
          ...BODY_ON_STANDARD_INPUT,
        ]
      : [
          'api',
          '--method',
          'PATCH',
          `${THIS_REPOSITORY}/issues/comments/${own.id}`,
          ...BODY_ON_STANDARD_INPUT,
        ],
    JSON.stringify({body})
  );
  return {
    id: posted.id,
    url: posted.html_url,
    replaced: own !== null,
    extra: own?.extra ?? 0,
  };
}

function assertCommitName(commit: string): void {
  if (!COMMIT_NAME.test(commit)) {
    throw new LilCaddieError(
      `"${truncate(commit, MAX_STATUS_DESCRIPTION_CHARS)}" is not a full commit name.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A status is set on a commit named by its whole hash, as `git rev-parse HEAD` prints it. Nothing was sent.',
      }
    );
  }
}

/** What GitHub holds under one status name; its state may be one lilcaddie does not set, such as `pending`. */
export interface HeldStatus {
  readonly state: string;
  readonly description: string;
}

/** The status named `lilcaddie/gates` that GitHub holds for one commit, given by its full name; null where it holds none. */
export function heldStatus(run: GhRun, commit: string): HeldStatus | null {
  assertMayAsk('read a commit status');
  assertCommitName(commit);
  const combined = ask(
    run,
    'reading the commit status',
    ghCombinedStatusSchema,
    [
      'api',
      '--method',
      'GET',
      `${THIS_REPOSITORY}/commits/${commit}/status?per_page=${STATUSES_PER_PAGE}`,
    ]
  );
  const held = combined.statuses.find(
    status => status.context === STATUS_CONTEXT
  );
  return held === undefined
    ? null
    : {state: held.state, description: held.description ?? ''};
}

/** Sets the status named `lilcaddie/gates` on one commit, given by its full name, and gives the status GitHub then holds. */
export function putStatus(
  run: GhRun,
  commit: string,
  status: CommitStatus
): GhStatus {
  assertMayAsk('set a commit status');
  assertCommitName(commit);
  if (status.description.length > MAX_STATUS_DESCRIPTION_CHARS) {
    throw new LilCaddieError(
      `A status description of ${status.description.length} characters is longer than GitHub keeps.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Keep it to ${MAX_STATUS_DESCRIPTION_CHARS} characters. Nothing was sent.`,
      }
    );
  }
  return ask(
    run,
    'setting the commit status',
    ghStatusSchema,
    [
      'api',
      '--method',
      'POST',
      `${THIS_REPOSITORY}/statuses/${commit}`,
      ...BODY_ON_STANDARD_INPUT,
    ],
    JSON.stringify({
      state: status.state,
      context: STATUS_CONTEXT,
      description: status.description,
    })
  );
}
