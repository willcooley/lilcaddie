/**
 * How to start looprig's own programs on this machine, for the settings
 * `setup` writes into a harness's configuration.
 *
 * Nothing is published yet, so there is no `looprig` on the PATH to name.
 * The honest answer is "node, and the file this program is running from".
 * Paths are written with forward slashes: Node accepts them on every
 * platform, and they survive every shell a harness might use to run a hook
 * (cmd.exe, PowerShell and Git Bash on Windows all disagree about
 * backslashes).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {toPosix} from '@looprig/shared';

export interface SelfCommands {
  /** A shell command that runs this CLI, e.g. `node "/repo/apps/cli/dist/looprig.js"`. */
  readonly cli: string;
  /** The executable and arguments that start the MCP server. */
  readonly mcp: {readonly command: string; readonly args: readonly string[]};
  /** False when the built files were not found and names on the PATH are assumed. */
  readonly located: boolean;
}

/** The first of `candidates` that is a file, with forward slashes. */
function firstFile(candidates: readonly string[]): string | null {
  const found = candidates.find(candidate => {
    try {
      return fs.statSync(candidate).isFile();
    } catch {
      return false;
    }
  });
  return found === undefined ? null : toPosix(found);
}

/**
 * Locates the built CLI and MCP server relative to this file. When they are
 * not there — running from source, or installed some other way — it falls
 * back to the names the packages publish, `looprig` and `looprig-mcp`.
 *
 * @param directory Where this program's files are. Only tests pass it.
 */
export function selfCommands(
  directory: string = path.dirname(fileURLToPath(import.meta.url))
): SelfCommands {
  // The bundle starts several times faster, so prefer it for hooks.
  const cli = firstFile([
    path.join(directory, 'looprig.js'),
    path.join(directory, 'bin.js'),
  ]);
  const mcp = firstFile([path.join(directory, '../../mcp/dist/bin.js')]);
  return {
    cli: cli === null ? 'looprig' : `node "${cli}"`,
    mcp:
      mcp === null
        ? {command: 'looprig-mcp', args: []}
        : {command: 'node', args: [mcp]},
    located: cli !== null && mcp !== null,
  };
}
