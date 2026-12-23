import * as fs from 'node:fs';
import * as path from 'node:path';

import {gitHere} from '@lilcaddie/core';
import {errorChain, isInside, sha256, toPosix} from '@lilcaddie/shared';

const DOT_GIT = '.git';
/** Not looked through folder by folder, for its size: a repository in it counts where git's index leads to it. */
const INSTALLED_PACKAGES = 'node_modules';
const MAX_FOLDERS = 200_000;
const MAX_HOOKS = 200;
const GITLINK = /^160000 [0-9a-f]+ \d\t(.+)$/s;
const GITDIR_LINE = /^gitdir:\s*(.+?)\s*$/m;

/** What in a git folder can name a program git runs, or another folder to take its settings from. */
const SETTINGS: readonly string[] = [
  'config',
  'config.worktree',
  'commondir',
  'info/attributes',
];

/** The repositories inside another, each with a digest of its settings, and whether every folder was looked at. */
export interface NestedRepositories {
  readonly settings: ReadonlyMap<string, string>;
  readonly complete: boolean;
}

function entriesOf(directory: string): fs.Dirent[] {
  try {
    return fs.readdirSync(directory, {withFileTypes: true});
  } catch {
    // Gone since it was listed, or not to be read: it holds nothing that can be told of.
    return [];
  }
}

function statOf(file: string): fs.Stats | undefined {
  try {
    return fs.statSync(file);
  } catch {
    // Not there, or a link to nothing.
    return undefined;
  }
}

function digestOfFile(file: string): string | null {
  // Only an ordinary file is opened: reading a pipe left in its place would never end.
  if (statOf(file)?.isFile() !== true) return null;
  try {
    return sha256(fs.readFileSync(file));
  } catch (error) {
    return `unreadable: ${errorChain(error)}`;
  }
}

function settingsOf(gitFolder: string): string {
  const hooks = entriesOf(path.join(gitFolder, 'hooks'))
    .map(entry => `hooks/${entry.name}`)
    .sort();
  return [
    ...SETTINGS,
    ...hooks.slice(0, MAX_HOOKS),
    `${hooks.length} hook file(s)`,
  ]
    .map(name => `${name}\0${digestOfFile(path.join(gitFolder, name)) ?? ''}`)
    .join('\n');
}

/** A digest of what a `.git` decides, be it a folder or the file that names one; null where there is none. */
function digestOf(root: string, dotGit: string): string | null {
  const stat = statOf(dotGit);
  if (stat?.isDirectory() === true) return sha256(settingsOf(dotGit));
  const own = digestOfFile(dotGit);
  if (own === null) return null;
  let named: string | undefined;
  try {
    named = GITDIR_LINE.exec(fs.readFileSync(dotGit, 'utf8'))?.[1];
  } catch {
    // Its digest already says it could not be read.
    return own;
  }
  if (named === undefined) return own;
  const folder = path.resolve(path.dirname(dotGit), named);
  return isInside(root, folder) ? sha256(`${own}\n${settingsOf(folder)}`) : own;
}

function isRepositoryShaped(entries: readonly fs.Dirent[]): boolean {
  const names = new Set(entries.map(entry => entry.name));
  return names.has('HEAD') && names.has('objects') && names.has('refs');
}

/** The folders where git's index says another repository is. */
function gitlinks(root: string): string[] {
  const listed = gitHere(root, ['ls-files', '--stage', '-z']);
  if (listed === null) return [];
  return listed.split('\0').flatMap(line => {
    const at = GITLINK.exec(line)?.[1];
    return at === undefined ? [] : [at];
  });
}

/**
 * Every git repository kept inside `root`, and what git keeps in `root`'s own folder for its submodules and other
 * checkouts: git reads the settings of each, and runs what they name, when it is asked how `root` stands.
 */
export function nestedRepositories(root: string): NestedRepositories {
  const settings = new Map<string, string>();
  const add = (absolute: string, digest: string | null): void => {
    if (digest === null) return;
    settings.set(toPosix(path.relative(root, absolute)), digest);
  };

  let looked = 0;
  const waiting = [root];
  for (
    let directory = waiting.pop();
    directory !== undefined;
    directory = waiting.pop()
  ) {
    looked += 1;
    if (looked > MAX_FOLDERS) break;
    const entries = entriesOf(directory);
    if (directory !== root && isRepositoryShaped(entries)) {
      add(directory, sha256(settingsOf(directory)));
    }
    for (const entry of entries) {
      const at = path.join(directory, entry.name);
      if (entry.name.toLowerCase() === DOT_GIT) {
        if (directory !== root) add(at, digestOf(root, at));
      } else if (entry.isDirectory() && entry.name !== INSTALLED_PACKAGES) {
        waiting.push(at);
      }
    }
  }

  const own = path.join(root, DOT_GIT);
  const kept = ['modules', 'worktrees'].map(name => path.join(own, name));
  for (
    let directory = kept.pop();
    directory !== undefined && looked <= MAX_FOLDERS;
    directory = kept.pop()
  ) {
    looked += 1;
    const entries = entriesOf(directory);
    if (entries.some(entry => entry.name === 'HEAD')) {
      add(directory, sha256(settingsOf(directory)));
    }
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name !== 'objects') {
        kept.push(path.join(directory, entry.name));
      }
    }
  }

  for (const link of gitlinks(root)) {
    const at = path.join(root, link, DOT_GIT);
    if (isInside(root, at)) add(at, digestOf(root, at));
  }
  return {settings, complete: looked <= MAX_FOLDERS};
}
