import {isIdOf, parseId, type RunId} from '@lilcaddie/shared';

import {commandRunner} from '../loop/remote_exec.js';
import {
  COMMIT_NAME,
  GIT_MAX_BUFFER_BYTES,
  gitRefusal,
  runGit,
  type GitInput,
} from './git_copy.js';

export const CLAIM_TRAILER = 'LilCaddie-Run';
export const MAX_RUN_COMMITS = 500;
export const MAX_RANGE_COMMITS = 1000;

const RECORD_REFS = 'refs/lilcaddie/runs/';
const CLAIM_LINE = new RegExp(`^${CLAIM_TRAILER}: (\\S+)[ \\t]*$`, 'gm');

export interface ClaimedCommit {
  readonly commit: string;
  readonly runs: readonly RunId[];
}

export type RecordRead =
  | {readonly found: 'missing'}
  | {readonly found: 'too-large'}
  | {readonly found: 'record'; readonly text: string};

function git(
  root: string,
  args: readonly string[],
  given: GitInput = {}
): ReturnType<typeof runGit> {
  return runGit(root, args, [], {}, given);
}

export function recordRef(runId: RunId): string {
  return `${RECORD_REFS}${runId}`;
}

export function assertRecordsWritable(): void {
  if (commandRunner() === undefined) return;
  throw gitRefusal(
    'A run’s record is attached on the machine the repository is on, not from the sandbox.',
    'Run `lilcaddie bundle attach <run-id>` on your own machine, in the checkout the run was done in.'
  );
}

export function commitsSince(
  root: string,
  start: string,
  limit: number
): string[] {
  if (!COMMIT_NAME.test(start)) {
    throw gitRefusal(
      `"${start}" is not the name of a commit.`,
      'A run records the commit it started at; this one’s is not readable.'
    );
  }
  const listed = git(root, [
    'rev-list',
    `--max-count=${limit + 1}`,
    '--end-of-options',
    `${start}..HEAD`,
  ]);
  if (!listed.ok) {
    throw gitRefusal(
      `git could not list the commits made since ${start}: ${listed.err}`,
      'The commit the run started at must be in this repository’s history. Attach the run from the checkout it was done in.'
    );
  }
  const commits = listed.out.split('\n').filter(line => line !== '');
  if (commits.length > limit) {
    throw gitRefusal(
      `There are more than ${limit} commits since the run started, and a record names at most ${limit}.`,
      'Attach the run from the branch its own commits are on. Nothing was written.'
    );
  }
  return commits;
}

export function writeRecord(root: string, runId: string, text: string): string {
  const ref = recordRef(parseId('run', runId));
  assertRecordsWritable();
  const stored = git(root, ['hash-object', '-w', '--stdin'], {input: text});
  const object = stored.out.trim();
  if (!stored.ok || !COMMIT_NAME.test(object)) {
    throw gitRefusal(
      `git could not store the record: ${stored.err}`,
      'The record is kept as an object in this repository. Check that this is a git repository you can write to.'
    );
  }
  const pointed = git(root, ['update-ref', ref, object]);
  if (!pointed.ok) {
    throw gitRefusal(
      `git could not point ${ref} at the record: ${pointed.err}`,
      'Check that this is a git repository you can write to, then attach the run again.'
    );
  }
  return ref;
}

export function readRecord(
  root: string,
  runId: RunId,
  maxBytes: number
): RecordRead {
  const ref = recordRef(runId);
  const sized = git(root, ['cat-file', '-s', ref]);
  if (!sized.ok) return {found: 'missing'};
  if (Number(sized.out.trim()) > maxBytes) return {found: 'too-large'};
  const read = git(root, ['cat-file', 'blob', ref], {
    maxBuffer: maxBytes + GIT_MAX_BUFFER_BYTES,
  });
  return read.ok ? {found: 'record', text: read.out} : {found: 'missing'};
}

function claimsOf(message: string): RunId[] {
  return [...message.matchAll(CLAIM_LINE)]
    .map(match => match[1] ?? '')
    .filter(claimed => isIdOf('run', claimed))
    .map(claimed => parseId('run', claimed));
}

export function claimsIn(
  root: string,
  range: string,
  limit: number
): ClaimedCommit[] {
  const counted = git(root, ['rev-list', '--count', '--end-of-options', range]);
  const count = Number(counted.out.trim());
  if (!counted.ok || !Number.isInteger(count)) {
    throw gitRefusal(
      `git cannot resolve "${range}" as a range of commits here.`,
      'Give a range this repository has, such as `origin/main..HEAD`. In a CI job, fetch the base branch first. Nothing was verified.'
    );
  }
  if (count > limit) {
    throw gitRefusal(
      `"${range}" holds more than ${limit} commits, and at most ${limit} are checked at once.`,
      'Give a shorter range, such as the commits of one pull request. Nothing was verified.'
    );
  }
  const logged = git(root, [
    'log',
    '-z',
    '--format=%H%n%B',
    '--end-of-options',
    range,
  ]);
  if (!logged.ok) {
    throw gitRefusal(
      `git could not read the commits of "${range}": ${logged.err}`,
      'Nothing was verified.'
    );
  }
  return logged.out
    .split('\0')
    .filter(entry => entry.trim() !== '')
    .map(entry => {
      const end = entry.indexOf('\n');
      const commit = (end === -1 ? entry : entry.slice(0, end)).trim();
      return {commit, runs: claimsOf(end === -1 ? '' : entry.slice(end + 1))};
    });
}
