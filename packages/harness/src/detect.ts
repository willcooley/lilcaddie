/**
 * Working out which harnesses a repository and a machine use, so `setup` can
 * choose sensibly when it is not told.
 *
 * Two kinds of sign, neither of which runs anything:
 *
 *   in the repository   a harness's own folder or file (`.claude/`, `GEMINI.md`)
 *   on this machine     the harness's program on the PATH
 *
 * A sign in the repository is the stronger one: it is the same for everyone
 * who clones it. A program on the PATH only says what this person has.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {HARNESS_IDS, readEnv, type HarnessId} from '@looprig/shared';

interface Signs {
  /** Paths, relative to the repository root, that only this harness creates. */
  readonly files: readonly string[];
  /** The harness's program, without an extension. */
  readonly program: string;
}

// AGENTS.md is deliberately absent: Codex and OpenCode both read it, and so
// do people, so it says nothing about which harness is in use.
const SIGNS: Readonly<Record<HarnessId, Signs>> = {
  claude: {files: ['.claude', 'CLAUDE.md', '.mcp.json'], program: 'claude'},
  codex: {files: ['.codex'], program: 'codex'},
  gemini: {files: ['.gemini', 'GEMINI.md'], program: 'gemini'},
  opencode: {
    // The last is where it keeps a person's own settings, in their home.
    files: ['.opencode', 'opencode.json', 'opencode.jsonc', '.config/opencode'],
    program: 'opencode',
  },
};

export interface DetectedHarness {
  readonly harness: HarnessId;
  /** What was found, in words a person can check. */
  readonly because: string;
}

/**
 * The file names `program` may have on a platform. Windows runs `claude.cmd`
 * when asked for `claude`, taking the extensions from PATHEXT; everywhere
 * else a program has the name it is called by.
 *
 * @param pathExt The value of PATHEXT. Only tests pass it.
 */
export function programNames(
  program: string,
  platform: NodeJS.Platform,
  pathExt: string | undefined = readEnv('PATHEXT')
): string[] {
  if (platform !== 'win32') return [program];
  const extensions = (pathExt ?? '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter(extension => extension !== '');
  // PATHEXT is usually upper case and the files usually are not. Windows
  // does not care; a case-sensitive file system under it would.
  const names = extensions.flatMap(extension => [
    `${program}${extension}`,
    `${program}${extension.toLowerCase()}`,
  ]);
  return [...new Set([program, ...names])];
}

/**
 * The full path of `program` on the PATH, or null. Runs nothing.
 *
 * @param options.searchPath The PATH to search. Only tests pass it.
 */
export function findProgram(
  program: string,
  options: {readonly searchPath?: string | undefined} = {}
): string | null {
  const directories = (options.searchPath ?? readEnv('PATH') ?? '')
    .split(path.delimiter)
    .filter(directory => directory !== '');
  for (const directory of directories) {
    for (const name of programNames(program, process.platform)) {
      const candidate = path.join(directory, name);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {
        // Not there, or not readable: either way, not this one.
      }
    }
  }
  return null;
}

/**
 * Finds the harnesses in use, repository signs first.
 *
 * @param root The repository root, or the home directory: a harness keeps
 *     its own folder there under the same name.
 * @param options.place What `root` is called in what was found. Defaults to
 *     "this repository".
 */
export function detectHarnesses(
  root: string,
  options: {
    readonly searchPath?: string | undefined;
    readonly place?: string | undefined;
  } = {}
): DetectedHarness[] {
  const place = options.place ?? 'this repository';
  return HARNESS_IDS.flatMap((harness): DetectedHarness[] => {
    const signs = SIGNS[harness];
    const file = signs.files.find(candidate =>
      fs.existsSync(path.join(root, candidate))
    );
    if (file !== undefined) {
      return [{harness, because: `${file} is in ${place}`}];
    }
    const program = findProgram(signs.program, options);
    return program === null
      ? []
      : [{harness, because: `${signs.program} is installed (${program})`}];
  });
}
