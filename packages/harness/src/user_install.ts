/**
 * What looprig keeps in the home directory so that it serves every
 * repository on the machine, and not one:
 *
 *   ~/.looprig/commands/, skills/   the commands and the skill that are about
 *                                   looprig itself, copied from what it ships;
 *                                   `sync` writes them out for each harness
 *   ~/.looprig/shared.lock.json     the hash of each file copied, so a file a
 *                                   person changed is told from an old copy
 *   ~/.looprig/bin/                 launchers named `looprig` and
 *                                   `looprig-mcp`, for the PATH
 *
 * A flow's own skills are not here. They hold values that belong to one
 * repository, such as the command that runs its tests, so they are installed
 * into that repository's `.looprig/` and nowhere else.
 *
 * FAILURE DIRECTION: closed, and all or nothing. Every problem is found
 * before the first file is written. A file that was changed since looprig
 * wrote it, or that looprig never wrote, is not replaced or removed unless
 * forced.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LooprigError,
  isDirectory,
  isInside,
  lf,
  readEnv,
  sha256,
  stripBom,
  toPosix,
  walkFiles,
} from '@looprig/shared';

import {builtInFlowsDir} from './flows.js';
import {COMMANDS_DIR, SKILLS_DIR} from './sync.js';

/** The folder of the shipped flows whose files are about looprig itself. */
const SHARED_FLOW_DIR = 'shared';
const SHARED_LOCK = 'shared.lock.json';
const BIN_DIR = 'bin';

const lockSchema = z.strictObject({
  version: z.literal(1),
  /** Path relative to `~/.looprig`, forward slashes → hash of what was copied. */
  files: z.record(z.string(), z.string()),
});

export interface SharedInstall {
  /** Files written, relative to the home directory. */
  readonly written: readonly string[];
  /** Files that were already as this looprig ships them. */
  readonly unchanged: readonly string[];
  /**
   * Files an earlier looprig copied that this one does not ship, removed
   * because nobody had changed them.
   */
  readonly retired: readonly string[];
}

function contentHash(content: string): string {
  return sha256(lf(content));
}

/**
 * What an earlier install copied. A lock that is missing or cannot be read
 * as one records nothing: every file that differs is then someone else's,
 * which is the safe way to be wrong.
 */
function readLock(directory: string): Record<string, string> {
  let json: unknown;
  try {
    json = JSON.parse(
      stripBom(fs.readFileSync(path.join(directory, SHARED_LOCK), 'utf8'))
    );
  } catch {
    // Not there, or not JSON: nothing is known to be looprig's.
    return {};
  }
  const parsed = lockSchema.safeParse(json);
  if (!parsed.success) return {};
  // Paths are followed when removing; one that leaves the folder is dropped.
  return Object.fromEntries(
    Object.entries(parsed.data.files).filter(
      ([relative]) =>
        !path.isAbsolute(relative) &&
        !relative.includes('\\') &&
        isInside(directory, path.join(directory, relative))
    )
  );
}

function writeLock(
  directory: string,
  files: ReadonlyMap<string, string>
): void {
  const sorted = Object.fromEntries(
    [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  );
  fs.writeFileSync(
    path.join(directory, SHARED_LOCK),
    `${JSON.stringify({version: 1, files: sorted}, null, 2)}\n`
  );
}

/** The shipped files: path relative to `~/.looprig` → content. */
function shippedFiles(): Map<string, string> {
  const files = new Map<string, string>();
  const flows = builtInFlowsDir();
  if (flows === null) return files;
  for (const folder of [COMMANDS_DIR, SKILLS_DIR]) {
    const source = path.join(flows, SHARED_FLOW_DIR, folder);
    if (!isDirectory(source)) continue;
    for (const relative of walkFiles(source)) {
      files.set(
        `${folder}/${toPosix(relative)}`,
        lf(fs.readFileSync(path.join(source, relative), 'utf8'))
      );
    }
  }
  return files;
}

/** How the person's looprig directory is written for them to read. */
const SHOWN_DIR = '.looprig';

/**
 * Whether looprig has been installed for the person.
 *
 * @param directory The person's looprig directory (`userDirectory()`).
 */
export function userInstallPresent(directory: string): boolean {
  return fs.existsSync(path.join(directory, SHARED_LOCK));
}

/**
 * Copies the commands and the skill that are about looprig itself into
 * `~/.looprig`, from where `syncHarnesses` writes them out for each harness.
 * A copy an earlier looprig made is brought up to date; a file a person
 * changed is not.
 *
 * @param directory The person's looprig directory (`userDirectory()`).
 * @param options.force Replace files that were changed, or that looprig did
 *     not write.
 * @throws LooprigError `E_SYNC_CONFLICT` when files there would be replaced.
 *     Nothing is written then.
 */
export function installSharedFiles(
  directory: string,
  options: {readonly force?: boolean} = {}
): SharedInstall {
  const shown = (relative: string): string => `${SHOWN_DIR}/${relative}`;
  const shipped = shippedFiles();
  const lock = readLock(directory);
  const written: string[] = [];
  const unchanged: string[] = [];
  const conflicts: string[] = [];
  for (const [relative, content] of shipped) {
    const file = path.join(directory, relative);
    if (!fs.existsSync(file)) {
      written.push(relative);
      continue;
    }
    const onDisk = contentHash(fs.readFileSync(file, 'utf8'));
    if (onDisk === contentHash(content)) unchanged.push(relative);
    else if (lock[relative] === onDisk || options.force === true) {
      written.push(relative);
    } else conflicts.push(relative);
  }
  if (conflicts.length > 0) {
    throw new LooprigError(
      `Installing would replace ${conflicts.length} file(s) in your home directory that differ from looprig's:\n${conflicts
        .map(relative => `  ~/${shown(relative)}`)
        .join('\n')}`,
      {
        code: 'E_SYNC_CONFLICT',
        hint: "They may hold your own changes. Keep them and do nothing, or pass --force to replace them with this looprig's versions. Nothing was written.",
      }
    );
  }
  for (const relative of written) {
    const file = path.join(directory, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, shipped.get(relative) ?? '');
  }
  // A file an earlier looprig shipped and this one does not, such as one
  // under a name it has since changed, is removed if nobody changed it. A
  // changed one is a person's now: it stays, and stays recorded, so that
  // removing looprig later still knows it was looprig's.
  const recorded = new Map(Object.entries(lock));
  const retired: string[] = [];
  for (const [relative, hash] of Object.entries(lock)) {
    if (shipped.has(relative)) continue;
    const file = path.join(directory, relative);
    let onDisk: string | null;
    try {
      onDisk = fs.readFileSync(file, 'utf8');
    } catch {
      onDisk = null;
    }
    if (onDisk !== null && contentHash(onDisk) !== hash) continue;
    fs.rmSync(file, {force: true});
    removeEmptyParents(directory, file);
    recorded.delete(relative);
    if (onDisk !== null) retired.push(relative);
  }
  if (shipped.size > 0 || recorded.size > 0) {
    fs.mkdirSync(directory, {recursive: true});
    for (const [relative, content] of shipped) {
      recorded.set(relative, contentHash(content));
    }
    writeLock(directory, recorded);
  }
  return {
    written: written.map(shown),
    unchanged: unchanged.map(shown),
    retired: retired.map(shown),
  };
}

/**
 * Removes what {@link installSharedFiles} copied, and its record of it. A
 * file changed since it was copied is a person's now, and is left.
 *
 * @returns The files removed and the files left, relative to the home
 *     directory.
 */
export function removeSharedFiles(directory: string): {
  readonly removed: readonly string[];
  readonly kept: readonly string[];
} {
  const removed: string[] = [];
  const kept: string[] = [];
  for (const [relative, hash] of Object.entries(readLock(directory))) {
    const file = path.join(directory, relative);
    let onDisk: string;
    try {
      onDisk = fs.readFileSync(file, 'utf8');
    } catch {
      // Already gone.
      continue;
    }
    if (contentHash(onDisk) !== hash) {
      kept.push(`${SHOWN_DIR}/${relative}`);
      continue;
    }
    fs.rmSync(file, {force: true});
    removed.push(`${SHOWN_DIR}/${relative}`);
    removeEmptyParents(directory, file);
  }
  fs.rmSync(path.join(directory, SHARED_LOCK), {force: true});
  return {removed, kept};
}

/** Removes the folders below `directory` that `file`'s removal left empty. */
function removeEmptyParents(directory: string, file: string): void {
  let folder = path.dirname(file);
  while (isInside(directory, folder) && folder !== directory) {
    try {
      fs.rmdirSync(folder);
    } catch {
      // Still holds something.
      return;
    }
    folder = path.dirname(folder);
  }
}

/** One of looprig's programs, and the built file that is it. */
export interface LauncherProgram {
  /** The name to type, e.g. `looprig`. */
  readonly name: string;
  /** The JavaScript file Node runs, as an absolute path. */
  readonly script: string;
}

export interface Launchers {
  /** The folder they are in, to be on the PATH. */
  readonly directory: string;
  /** Launcher files written or rewritten by this call. */
  readonly written: readonly string[];
  /** Whether that folder is on this process's PATH. */
  readonly onPath: boolean;
}

/** Characters a path may not hold if it is to be quoted in both launchers. */
const UNQUOTABLE = /['"%\r\n]/;

/** The launcher files for one program on this platform: name → content. */
function launcherFiles(program: LauncherProgram): Map<string, string> {
  const script = toPosix(program.script);
  const files = new Map<string, string>([
    // Read by every POSIX shell, and by Git Bash on Windows.
    [program.name, `#!/bin/sh\nexec node '${script}' "$@"\n`],
  ]);
  if (process.platform === 'win32') {
    // What cmd.exe and PowerShell run when asked for the bare name.
    files.set(`${program.name}.cmd`, `@echo off\r\nnode "${script}" %*\r\n`);
  }
  return files;
}

/** Whether `directory` is one of the folders on the PATH. */
export function isOnPath(
  directory: string,
  searchPath: string | undefined = readEnv('PATH')
): boolean {
  const normal = (entry: string): string => {
    const resolved = path.resolve(entry);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  return (searchPath ?? '')
    .split(path.delimiter)
    .filter(entry => entry !== '')
    .some(entry => normal(entry) === normal(directory));
}

/**
 * Writes a launcher for each program into `~/.looprig/bin`, so that with
 * that folder on the PATH the program runs by name from anywhere. A launcher
 * starts Node on the built file it was given: it names a place on this
 * machine, and is rewritten when that place changes.
 *
 * @param userDirectory The person's looprig directory.
 * @throws LooprigError `E_INVALID_INPUT` for a script path that cannot be
 *     quoted safely in a launcher. Nothing is written then.
 */
export function writeLaunchers(
  userDirectory: string,
  programs: readonly LauncherProgram[]
): Launchers {
  const directory = path.join(userDirectory, BIN_DIR);
  const wanted = new Map<string, string>();
  for (const program of programs) {
    if (UNQUOTABLE.test(program.script)) {
      throw new LooprigError(
        `The path ${program.script} holds a quote or a percent sign, which a launcher cannot carry safely.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Move looprig to a folder whose path has neither, and install again. Nothing was written.',
        }
      );
    }
    for (const [name, content] of launcherFiles(program)) {
      wanted.set(name, content);
    }
  }
  const written: string[] = [];
  for (const [name, content] of wanted) {
    const file = path.join(directory, name);
    let onDisk: string | null;
    try {
      onDisk = fs.readFileSync(file, 'utf8');
    } catch {
      onDisk = null;
    }
    if (onDisk === content) continue;
    fs.mkdirSync(directory, {recursive: true});
    fs.writeFileSync(file, content, {mode: 0o755});
    // The mode above applies only to a file that did not exist.
    fs.chmodSync(file, 0o755);
    written.push(name);
  }
  return {directory, written, onPath: isOnPath(directory)};
}

/**
 * Removes the launchers for `names`, in both their forms, and the folder if
 * that leaves it empty.
 *
 * @returns The launcher files removed.
 */
export function removeLaunchers(
  userDirectory: string,
  names: readonly string[]
): string[] {
  const directory = path.join(userDirectory, BIN_DIR);
  const removed: string[] = [];
  for (const name of names.flatMap(each => [each, `${each}.cmd`])) {
    const file = path.join(directory, name);
    if (!fs.existsSync(file)) continue;
    fs.rmSync(file, {force: true});
    removed.push(name);
  }
  try {
    fs.rmdirSync(directory);
  } catch {
    // Not there, or it holds something that is not looprig's.
  }
  return removed;
}
