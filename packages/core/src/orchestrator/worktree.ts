import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

import {sha256} from '@looprig/shared';

const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BUFFER_BYTES = 256 * 1024 * 1024;
/** looprig's own state must not count as a change to the working tree. */
const EXCLUDE_STATE = ':(exclude).looprig/state';

/** Runs git in `root`; returns stdout, or null if it failed for any reason. */
function git(root: string, args: readonly string[]): string | null {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: GIT_MAX_BUFFER_BYTES,
    windowsHide: true,
  });
  // `stdout` is typed as string but is null when git could not be spawned.
  const stdout: unknown = result.stdout;
  return result.status === 0 && typeof stdout === 'string' ? stdout : null;
}

/**
 * Fingerprints the content of a git working tree: what is staged, what is
 * changed but unstaged, and every untracked, unignored file. It does not
 * depend on HEAD, so it works before the first commit, and committing without
 * changing content leaves it unchanged.
 *
 * @returns null when `root` is not a git working tree or git is unavailable.
 *     Callers must treat null as "cannot tell", never as "unchanged".
 */
export function worktreeFingerprint(root: string): string | null {
  const scope = ['--', '.', EXCLUDE_STATE];
  const staged = git(root, ['ls-files', '--stage', '-z', ...scope]);
  const unstaged = git(root, ['diff', '--no-ext-diff', '--no-color', ...scope]);
  const untracked = git(root, [
    'ls-files',
    '--others',
    '--exclude-standard',
    '-z',
    ...scope,
  ]);
  if (staged === null || unstaged === null || untracked === null) return null;
  const untrackedHashes = untracked
    .split('\0')
    .filter(file => file !== '')
    .sort()
    .map(file => {
      try {
        return `${file}:${sha256(fs.readFileSync(path.join(root, file)))}`;
      } catch {
        // Listed but unreadable (deleted mid-scan, or a directory entry):
        // its name alone still distinguishes this state from one without it.
        return `${file}:unreadable`;
      }
    });
  return sha256([staged, unstaged, ...untrackedHashes].join('\n')).slice(0, 16);
}

/**
 * Lists the files git would consider part of the working tree: tracked, plus
 * untracked and not ignored. Paths are posix and relative to `root`.
 *
 * @returns null when `root` is not a git working tree or git is unavailable.
 */
export function listWorktreeFiles(root: string): string[] | null {
  const listed = git(root, [
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '-z',
    '--',
    '.',
    EXCLUDE_STATE,
  ]);
  if (listed === null) return null;
  return [...new Set(listed.split('\0').filter(file => file !== ''))].sort();
}

/**
 * Lists the files that differ from the last commit: staged, changed but
 * unstaged, and untracked and not ignored. Paths are posix and relative to
 * `root`. Works before the first commit.
 *
 * @returns null when `root` is not a git working tree or git is unavailable.
 */
export function changedWorktreeFiles(root: string): string[] | null {
  const scope = ['--', '.', EXCLUDE_STATE];
  const unstaged = git(root, [
    'ls-files',
    '--modified',
    '--others',
    '--exclude-standard',
    '-z',
    ...scope,
  ]);
  const staged = git(root, ['diff', '--cached', '--name-only', '-z', ...scope]);
  if (unstaged === null || staged === null) return null;
  return [
    ...new Set(
      `${unstaged}\0${staged}`.split('\0').filter(file => file !== '')
    ),
  ].sort();
}
