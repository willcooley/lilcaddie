import * as fs from 'node:fs';
import * as path from 'node:path';

const MAX_CONFIG_BYTES = 1024 * 1024;
const MAX_CONFIG_FILES = 20;
const MAX_ANCESTORS = 64;

const SECTION = /^\s*\[\s*([A-Za-z0-9.-]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]/;
const ASSIGNMENT = /^\s*([A-Za-z][A-Za-z0-9-]*)\s*=\s*(.*)$/;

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

function unquoted(value: string): string {
  const trimmed = value.trim();
  return trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')
    ? trimmed.slice(1, -1).replaceAll('\\"', '"').replaceAll('\\\\', '\\')
    : trimmed;
}

function repositoryFilters(root: string): Map<string, Map<string, string>> {
  const drivers = new Map<string, Map<string, string>>();
  const directories = gitDirectories(root);
  if (directories === null) return drivers;
  const queue = [
    path.join(directories.common, 'config'),
    path.join(directories.own, 'config.worktree'),
  ];
  const seen = new Set<string>();
  while (queue.length > 0 && seen.size < MAX_CONFIG_FILES) {
    const file = queue.shift();
    if (file === undefined || seen.has(file)) continue;
    seen.add(file);
    const text = readSmall(file);
    if (text === null) continue;
    let section = '';
    let driver: Map<string, string> | null = null;
    for (const line of text.split(/\r?\n/)) {
      const header = SECTION.exec(line);
      if (header?.[1] !== undefined) {
        section = header[1].toLowerCase();
        const name =
          section === 'filter' && header[2] !== undefined
            ? header[2].replaceAll('\\"', '"').replaceAll('\\\\', '\\')
            : section.startsWith('filter.')
              ? section.slice('filter.'.length)
              : null;
        driver = name === null ? null : (drivers.get(name) ?? new Map());
        if (name !== null && driver !== null) drivers.set(name, driver);
        continue;
      }
      const assigned = ASSIGNMENT.exec(line);
      if (assigned?.[1] === undefined || assigned[2] === undefined) continue;
      const key = assigned[1].toLowerCase();
      const value = unquoted(assigned[2]);
      if (driver !== null) driver.set(key, value);
      if (
        key === 'path' &&
        (section === 'include' || section === 'includeif')
      ) {
        queue.push(path.resolve(path.dirname(file), value));
      }
    }
  }
  return drivers;
}

export function filterOverrides(root: string): string[] | null {
  const options: string[] = [];
  for (const [name, commands] of repositoryFilters(root)) {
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
