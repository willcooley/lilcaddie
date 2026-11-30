/**
 * Keeping a repository's own configuration from having git run a program
 * while looprig only asks how the working tree stands.
 *
 * A filter driver (`[filter "x"] clean = <command>`, with `* filter=x` in
 * `.gitattributes`) is run by git whenever it compares a file with the
 * index, which `ls-files --modified` and `diff` both do. Both files can be
 * written by an agent that can write the repository, and git's own command
 * line has no switch that turns every filter off. So the drivers the
 * repository itself defines are read from its configuration here, and each
 * is given an empty command for looprig's call. Drivers defined in the
 * person's own configuration (outside the repository) are theirs, and are
 * left alone.
 *
 * FAILURE DIRECTION: CLOSED. A driver that cannot be overridden makes the
 * answer "cannot tell" (null), and the caller then asks git nothing.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

/** A configuration file larger than this is not one git config is. */
const MAX_CONFIG_BYTES = 1024 * 1024;
/** Files read for one repository, following its includes. */
const MAX_CONFIG_FILES = 20;
/** Folders looked in, upward, for the repository a directory is in. */
const MAX_ANCESTORS = 64;

const SECTION = /^\s*\[\s*([A-Za-z0-9.-]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]/;
const ASSIGNMENT = /^\s*([A-Za-z][A-Za-z0-9-]*)\s*=\s*(.*)$/;

/** The commands of a filter driver that make git start a program. */
const FILTER_COMMANDS = ['clean', 'smudge', 'process'] as const;

/**
 * Git LFS's own driver, exactly as `git lfs install` writes it. A repository
 * that carries these lines carries nothing a stranger chose: they name the
 * person's own `git-lfs`. Anything else under the same name is overridden.
 */
const LFS_COMMANDS: ReadonlySet<string> = new Set([
  'git-lfs clean -- %f',
  'git-lfs smudge -- %f',
  'git-lfs smudge --skip -- %f',
  'git-lfs filter-process',
  'git-lfs filter-process --skip',
]);

/** A file's text, or null when it is absent, unreadable or too large. */
function readSmall(file: string): string | null {
  try {
    if (fs.statSync(file).size > MAX_CONFIG_BYTES) return null;
    return fs.readFileSync(file, 'utf8');
  } catch {
    // Not there: git reads nothing from it either.
    return null;
  }
}

/**
 * The git directory of the repository `root` is in, and the directory its
 * shared configuration is in: the same one, except in a linked worktree.
 */
function gitDirectories(root: string): {own: string; common: string} | null {
  let directory = path.resolve(root);
  for (let depth = 0; depth < MAX_ANCESTORS; depth++) {
    const dotGit = path.join(directory, '.git');
    let own: string | null = null;
    try {
      const stat = fs.statSync(dotGit);
      if (stat.isDirectory()) own = dotGit;
      else if (stat.isFile()) {
        // A linked worktree or a submodule: the file says where it is.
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

/** A value as git reads it: without the quotes around it, if it has them. */
function unquoted(value: string): string {
  const trimmed = value.trim();
  return trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')
    ? trimmed.slice(1, -1).replaceAll('\\"', '"').replaceAll('\\\\', '\\')
    : trimmed;
}

/**
 * The filter drivers the repository at `root` defines in its own
 * configuration, each with the commands it gives: its `config`, a linked
 * worktree's `config.worktree`, and the files those include.
 */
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
        // `[filter "name"]`, or the old spelling `[filter.name]`.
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
      // A file this one includes is read as git would read it.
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

/**
 * The `-c` options that keep the repository's own filter drivers from
 * starting a program, for one git call in `root`.
 *
 * @returns null when a driver is defined that cannot be overridden this
 *     way (its name holds `=` or a line break): the call must not be made.
 */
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
    // Or git would refuse to go on without the command it was told to need.
    options.push('-c', `filter.${name}.required=false`);
  }
  return options;
}
