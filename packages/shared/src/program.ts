import * as fs from 'node:fs';
import * as path from 'node:path';

import {readEnv} from './env.js';
import {isInside} from './glob.js';

const WINDOWS_EXECUTABLE_SUFFIXES: readonly string[] = ['.exe', '.com'];

const cache = new Map<string, string | null>();

function isProgram(file: string): boolean {
  try {
    if (!fs.statSync(file).isFile()) return false;
    if (process.platform !== 'win32') fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function within(avoid: string | undefined, directory: string): boolean {
  if (avoid === undefined) return false;
  return (
    path.resolve(avoid) === path.resolve(directory) ||
    isInside(avoid, directory)
  );
}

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
