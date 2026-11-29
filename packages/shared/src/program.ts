/**
 * Finding a program to start, by name, without letting a repository answer.
 *
 * Started by a bare name, a program is looked for by the operating system,
 * and on Windows the directory the child starts in is looked in before
 * `PATH`. looprig starts `git` and others in the repository it works on, so
 * a `git.exe` placed there would be run in place of the real one. A name is
 * therefore resolved here, once, to an absolute path taken from `PATH`
 * alone, and never from inside the directory to keep away from.
 *
 * FAILURE DIRECTION: CLOSED. A program that is not on `PATH` is not found
 * (null); the bare name is never handed back to be looked for again.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {readEnv} from './env.js';
import {isInside} from './glob.js';

/**
 * What `spawn` can start without a shell on Windows. A `.cmd` or `.bat` is
 * left out on purpose: it needs a shell, and looprig starts none for these.
 */
const WINDOWS_EXECUTABLE_SUFFIXES: readonly string[] = ['.exe', '.com'];

const cache = new Map<string, string | null>();

/** Whether `file` is something this user may start. */
function isProgram(file: string): boolean {
  try {
    if (!fs.statSync(file).isFile()) return false;
    // Windows has no execute bit: the suffix said it is a program.
    if (process.platform !== 'win32') fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch {
    // Absent, or not ours to run: not a program for us.
    return false;
  }
}

/** Whether `directory` is `avoid` or somewhere below it. */
function within(avoid: string | undefined, directory: string): boolean {
  if (avoid === undefined) return false;
  return (
    path.resolve(avoid) === path.resolve(directory) ||
    isInside(avoid, directory)
  );
}

/**
 * The absolute path of the program `name`, found on `PATH` and nowhere else.
 *
 * A name that already says where the program is (it holds a path separator)
 * is given back as it is: the person named a file, not something to look
 * for. Entries of `PATH` that are not absolute, or that lie inside `avoid`,
 * are skipped: they are how a working directory or a repository's own
 * `node_modules/.bin` would get to answer.
 *
 * @param avoid A directory no program may be taken from: the repository
 *     being worked on.
 * @returns null when no such program is on `PATH`.
 */
export function resolveProgram(name: string, avoid?: string): string | null {
  if (name.includes('/') || name.includes('\\')) return name;
  const searched = readEnv('PATH') ?? '';
  const key = `${name}\0${avoid ?? ''}\0${searched}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  const suffixes =
    process.platform === 'win32' && path.extname(name) === ''
      ? WINDOWS_EXECUTABLE_SUFFIXES
      : [''];
  const found =
    searched
      .split(path.delimiter)
      .filter(
        directory => path.isAbsolute(directory) && !within(avoid, directory)
      )
      .flatMap(directory =>
        suffixes.map(suffix => path.join(directory, `${name}${suffix}`))
      )
      .find(isProgram) ?? null;
  cache.set(key, found);
  return found;
}
