import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LilCaddieError,
  isDirectory,
  isInside,
  lf,
  readEnv,
  sha256,
  stripBom,
  toPosix,
  walkFiles,
} from '@lilcaddie/shared';

import {builtInFlowsDir} from './flows.js';
import {COMMANDS_DIR, SKILLS_DIR} from './sync.js';

const SHARED_FLOW_DIR = 'shared';
const SHARED_LOCK = 'shared.lock.json';
const BIN_DIR = 'bin';

const lockSchema = z.strictObject({
  version: z.literal(1),
  files: z.record(z.string(), z.string()),
});

export interface SharedInstall {
  readonly written: readonly string[];
  readonly unchanged: readonly string[];
  readonly retired: readonly string[];
}

function contentHash(content: string): string {
  return sha256(lf(content));
}

function readLock(directory: string): Record<string, string> {
  let json: unknown;
  try {
    json = JSON.parse(
      stripBom(fs.readFileSync(path.join(directory, SHARED_LOCK), 'utf8'))
    );
  } catch {
    return {};
  }
  const parsed = lockSchema.safeParse(json);
  if (!parsed.success) return {};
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

export function shippedFiles(): Map<string, string> {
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

const SHOWN_DIR = '.lilcaddie';

export function userInstallPresent(directory: string): boolean {
  return fs.existsSync(path.join(directory, SHARED_LOCK));
}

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
    throw new LilCaddieError(
      `Installing would replace ${conflicts.length} file(s) in your home directory that differ from lilcaddie's:\n${conflicts
        .map(relative => `  ~/${shown(relative)}`)
        .join('\n')}`,
      {
        code: 'E_SYNC_CONFLICT',
        hint: "They may hold your own changes. Keep them and do nothing, or pass --force to replace them with this lilcaddie's versions. Nothing was written.",
      }
    );
  }
  for (const relative of written) {
    const file = path.join(directory, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, shipped.get(relative) ?? '');
  }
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

function removeEmptyParents(directory: string, file: string): void {
  let folder = path.dirname(file);
  while (isInside(directory, folder) && folder !== directory) {
    try {
      fs.rmdirSync(folder);
    } catch {
      return;
    }
    folder = path.dirname(folder);
  }
}

export interface LauncherProgram {
  readonly name: string;
  readonly script: string;
}

export interface Launchers {
  readonly directory: string;
  readonly written: readonly string[];
  readonly onPath: boolean;
}

const UNQUOTABLE = /['"%\r\n]/;

function launcherFiles(program: LauncherProgram): Map<string, string> {
  const script = toPosix(program.script);
  const files = new Map<string, string>([
    [program.name, `#!/bin/sh\nexec node '${script}' "$@"\n`],
  ]);
  if (process.platform === 'win32') {
    files.set(`${program.name}.cmd`, `@echo off\r\nnode "${script}" %*\r\n`);
  }
  return files;
}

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

export function launcherDirectory(userDirectory: string): string {
  return path.join(userDirectory, BIN_DIR);
}

/** The program the `lilcaddie` launcher starts, or null where there is no launcher or it was not written by lilcaddie. */
export function launcherTarget(userDirectory: string): string | null {
  try {
    const text = fs.readFileSync(
      path.join(launcherDirectory(userDirectory), 'lilcaddie'),
      'utf8'
    );
    return /^exec node '([^']+)' "\$@"$/m.exec(text)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function writeLaunchers(
  userDirectory: string,
  programs: readonly LauncherProgram[]
): Launchers {
  const directory = launcherDirectory(userDirectory);
  const wanted = new Map<string, string>();
  for (const program of programs) {
    if (UNQUOTABLE.test(program.script)) {
      throw new LilCaddieError(
        `The path ${program.script} holds a quote or a percent sign, which a launcher cannot carry safely.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Move lilcaddie to a folder whose path has neither, and install again. Nothing was written.',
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
    fs.chmodSync(file, 0o755);
    written.push(name);
  }
  return {directory, written, onPath: isOnPath(directory)};
}

export function removeLaunchers(
  userDirectory: string,
  names: readonly string[]
): string[] {
  const directory = launcherDirectory(userDirectory);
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
    // Not there, or it holds something that is not lilcaddie's.
  }
  return removed;
}
