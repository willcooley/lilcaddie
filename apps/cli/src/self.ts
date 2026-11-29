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
  /**
   * The built files themselves, with forward slashes: what a launcher on
   * the PATH starts. Null when they were not found.
   */
  readonly scripts: {readonly cli: string; readonly mcp: string} | null;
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
    scripts: cli !== null && mcp !== null ? {cli, mcp} : null,
  };
}

/**
 * The directory holding the bundled CLI, `looprig.js`, with the files it
 * reads beside it: what a sandbox image is given as its looprig.
 *
 * @param directory Where this program's files are. Only tests pass it.
 * @returns null when this is not the built CLI (running from source).
 */
export function selfDist(
  directory: string = path.dirname(fileURLToPath(import.meta.url))
): string | null {
  return firstFile([path.join(directory, 'looprig.js')]) === null
    ? null
    : directory;
}

/**
 * The `version` a package manifest states.
 *
 * @returns null when the file is missing, is not JSON, or states none.
 */
export function manifestVersion(file: string): string | null {
  let manifest: unknown;
  try {
    manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // Missing or unreadable: there is no version to report.
    return null;
  }
  return typeof manifest === 'object' &&
    manifest !== null &&
    'version' in manifest &&
    typeof manifest.version === 'string'
    ? manifest.version
    : null;
}

/**
 * The executable and arguments that start looprig's MCP server in the
 * sandbox: this CLI's `sandbox mcp`. A harness on this machine runs it and
 * speaks to the server in the container over standard input and output.
 *
 * @param directory Where this program's files are. Only tests pass it.
 */
export function selfSandboxMcp(
  directory: string = path.dirname(fileURLToPath(import.meta.url))
): {readonly command: string; readonly args: readonly string[]} {
  const cli = firstFile([
    path.join(directory, 'looprig.js'),
    path.join(directory, 'bin.js'),
  ]);
  const serve = ['sandbox', 'mcp'];
  return cli === null
    ? {command: 'looprig', args: serve}
    : {command: 'node', args: [cli, ...serve]};
}

/**
 * The MCP server entry a repository should have: the server in the sandbox
 * when the repository keeps its record there, and this machine's otherwise.
 */
export function mcpStartFor(sandboxed: boolean): SelfCommands['mcp'] {
  return sandboxed ? selfSandboxMcp() : selfCommands().mcp;
}
