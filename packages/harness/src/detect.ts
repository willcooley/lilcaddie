import * as fs from 'node:fs';
import * as path from 'node:path';

import {HARNESS_IDS, readEnv, type HarnessId} from '@lilcaddie/shared';

interface Signs {
  readonly files: readonly string[];
  readonly program: string;
}

const SIGNS: Readonly<Record<HarnessId, Signs>> = {
  claude: {files: ['.claude', 'CLAUDE.md', '.mcp.json'], program: 'claude'},
  codex: {files: ['.codex'], program: 'codex'},
  gemini: {files: ['.gemini', 'GEMINI.md'], program: 'gemini'},
  opencode: {
    files: ['.opencode', 'opencode.json', 'opencode.jsonc', '.config/opencode'],
    program: 'opencode',
  },
  copilot: {
    files: [
      '.copilot',
      '.github/copilot-instructions.md',
      '.github/copilot',
      '.github/hooks',
    ],
    program: 'copilot',
  },
};

export interface DetectedHarness {
  readonly harness: HarnessId;
  readonly because: string;
}

export function programNames(
  program: string,
  platform: NodeJS.Platform,
  pathExt: string | undefined = readEnv('PATHEXT')
): string[] {
  if (platform !== 'win32') return [program];
  const extensions = (pathExt ?? '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter(extension => extension !== '');
  const names = extensions.flatMap(extension => [
    `${program}${extension}`,
    `${program}${extension.toLowerCase()}`,
  ]);
  return [...new Set([program, ...names])];
}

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
