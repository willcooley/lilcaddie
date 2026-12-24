import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {childEnv, errorCode, resolveProgram} from '@lilcaddie/shared';

const MAX_CONFIG_BYTES = 1024 * 1024;
const CONFIG_TIMEOUT_MS = 30_000;
/** What git may list: an included file can be larger than the one that names it. */
const MAX_LISTED_BYTES = 16 * 1024 * 1024;
const MAX_ANCESTORS = 64;

/** Has git take a folder for a repository only by a `.git`, never by the files of the folder itself. */
export const REPOSITORY_BY_DOT_GIT: readonly string[] = [
  '-c',
  'safe.bareRepository=explicit',
];

export const SAFE_GIT_OPTIONS: readonly string[] = [
  '-c',
  'core.fsmonitor=false',
  '-c',
  `core.hooksPath=${os.devNull}`,
  ...REPOSITORY_BY_DOT_GIT,
];

/**
 * The environment git is started with: nothing of its own from outside, and no fetching of an object that is missing,
 * for which it would start what the configuration names. An older git does not know the first of the two settings.
 */
export function gitEnv(): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(
      Object.entries(childEnv()).filter(([name]) => !name.startsWith('GIT_'))
    ),
    GIT_NO_LAZY_FETCH: '1',
    GIT_ALLOW_PROTOCOL: 'none',
  };
}

const FILTER_COMMANDS = ['clean', 'smudge', 'process'] as const;

const LFS_COMMANDS: ReadonlySet<string> = new Set([
  'git-lfs clean -- %f',
  'git-lfs smudge -- %f',
  'git-lfs smudge --skip -- %f',
  'git-lfs filter-process',
  'git-lfs filter-process --skip',
]);

function readSmall(file: string): string | null {
  try {
    if (fs.statSync(file).size > MAX_CONFIG_BYTES) return null;
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

export function gitDirectories(
  root: string
): {own: string; common: string} | null {
  let directory = path.resolve(root);
  for (let depth = 0; depth < MAX_ANCESTORS; depth++) {
    const dotGit = path.join(directory, '.git');
    let own: string | null = null;
    try {
      const stat = fs.statSync(dotGit);
      if (stat.isDirectory()) own = dotGit;
      else if (stat.isFile()) {
        const named = /^gitdir:\s*(.+?)\s*$/m.exec(readSmall(dotGit) ?? '');
        if (named?.[1] !== undefined) own = path.resolve(directory, named[1]);
      }
    } catch {
      // No `.git` here: look in the folder above.
    }
    if (own !== null) {
      const shared = readSmall(path.join(own, 'commondir'))?.trim();
      return {
        own,
        common:
          shared === undefined || shared === ''
            ? own
            : path.resolve(own, shared),
      };
    }
    const parent = path.dirname(directory);
    if (parent === directory) return null;
    directory = parent;
  }
  return null;
}

/** Said where git is not started because of `inPlantedRepository`. */
export const PLANTED_REPOSITORY =
  'git was not started: this folder, or one above it, is laid out as a git repository by files that lie in it, and git would obey the configuration there.';

function isFile(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    // Not there, or not to be looked at: git finds no repository by it either.
    return false;
  }
}

/**
 * Whether a folder holds what git goes by to take it for a repository, whatever the kind of each entry. Where
 * `commondir` names another folder, git looks for `refs` and `objects` there.
 */
function laidOutAsRepository(directory: string): boolean {
  const holds = (name: string): boolean => {
    try {
      fs.lstatSync(path.join(directory, name));
      return true;
    } catch (error) {
      const code = errorCode(error);
      // What cannot be looked at may be there.
      return code !== 'ENOENT' && code !== 'ENOTDIR';
    }
  };
  return (
    holds('HEAD') && (holds('commondir') || (holds('refs') && holds('objects')))
  );
}

/**
 * Whether git started in `root` would find a repository not by a `.git` but by the files of a folder itself: a bare
 * one, or one that came as ordinary files with a clone, whose `config` can name programs. git from 2.38 on refuses it
 * by `safe.bareRepository`; an older one does not know that setting.
 */
export function inPlantedRepository(root: string): boolean {
  let directory: string;
  try {
    // git starts from where the links lead.
    directory = fs.realpathSync(root);
  } catch {
    directory = path.resolve(root);
  }
  for (;;) {
    const dotGit = path.join(directory, '.git');
    // In a linked checkout or a submodule, `.git` is a file that names the repository.
    if (isFile(dotGit) || laidOutAsRepository(dotGit)) return false;
    if (laidOutAsRepository(directory)) return true;
    const parent = path.dirname(directory);
    if (parent === directory) return false;
    directory = parent;
  }
}

/** Whether a file of configuration can name a filter, itself or by another file. */
function mayNameFilter(file: string): boolean {
  if (!fs.existsSync(file)) return false;
  const text = readSmall(file);
  return text === null || /filter|include/i.test(text);
}

type Setting = readonly [key: string, value: string];

/** The settings of one scope of a repository, those of included files among them; null where git cannot say. */
function settingsOf(
  root: string,
  scope: '--local' | '--worktree'
): Setting[] | null {
  const program = resolveProgram('git', root);
  if (program === null) return null;
  const {status, stdout} = spawnSync(
    // git by a fixed name, its arguments a list, no shell.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    program,
    [...SAFE_GIT_OPTIONS, 'config', scope, '--includes', '--list', '-z'],
    {
      cwd: root,
      encoding: 'utf8',
      timeout: CONFIG_TIMEOUT_MS,
      maxBuffer: MAX_LISTED_BYTES,
      windowsHide: true,
      env: gitEnv(),
    }
  );
  if (status !== 0) return null;
  return stdout
    .split('\0')
    .filter(entry => entry !== '')
    .map(entry => {
      const end = entry.indexOf('\n');
      // One without a value stands for "true".
      return end === -1
        ? [entry, 'true']
        : [entry.slice(0, end), entry.slice(end + 1)];
    });
}

const WORKTREE_CONFIG = 'extensions.worktreeconfig';
const FILTER_KEY = /^filter\.(.+)\.([^.]+)$/s;

/** The commands of each filter that the configuration of a repository names; null where git cannot say. */
function repositoryFilters(
  root: string
): Map<string, Map<string, string>> | null {
  const drivers = new Map<string, Map<string, string>>();
  const directories = gitDirectories(root);
  if (directories === null) return drivers;
  const ofCheckout = mayNameFilter(
    path.join(directories.own, 'config.worktree')
  );
  if (!ofCheckout && !mayNameFilter(path.join(directories.common, 'config'))) {
    return drivers;
  }
  const shared = settingsOf(root, '--local');
  if (shared === null) return null;
  // git refuses to list the checkout's own configuration where it does not go by it.
  const goesByCheckout =
    ofCheckout &&
    shared.some(([key, value]) => key === WORKTREE_CONFIG && value !== 'false');
  const own = goesByCheckout ? settingsOf(root, '--worktree') : [];
  if (own === null) return null;
  for (const [key, value] of [...shared, ...own]) {
    const [, name, command] = FILTER_KEY.exec(key) ?? [];
    if (name === undefined || command === undefined) continue;
    const driver = drivers.get(name) ?? new Map<string, string>();
    drivers.set(name, driver.set(command, value));
  }
  return drivers;
}

/**
 * The options that take the filters a repository's own configuration names out of use, but those of Git LFS. Null where
 * that cannot be done, or git cannot say what they are: it is then not to be started there.
 */
export function filterOverrides(root: string): string[] | null {
  const filters = repositoryFilters(root);
  if (filters === null) return null;
  const options: string[] = [];
  for (const [name, commands] of filters) {
    const starts = FILTER_COMMANDS.flatMap(key => {
      const value = commands.get(key);
      return value === undefined || value === '' ? [] : [value];
    });
    if (starts.length === 0) continue;
    if (name === 'lfs' && starts.every(value => LFS_COMMANDS.has(value))) {
      continue;
    }
    if (/[=\r\n]/.test(name)) return null;
    for (const key of FILTER_COMMANDS) {
      options.push('-c', `filter.${name}.${key}=`);
    }
    options.push('-c', `filter.${name}.required=false`);
  }
  return options;
}
