import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {PLUGIN_ENTRY, launcherDirectory} from '@lilcaddie/harness';
import {toPosix, userDirectory} from '@lilcaddie/shared';

import {type CliIo} from './command.js';

export interface SelfCommands {
  readonly cli: string;
  readonly mcp: {readonly command: string; readonly args: readonly string[]};
  readonly located: boolean;
  readonly scripts: {readonly cli: string; readonly mcp: string} | null;
}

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

export function selfCommands(
  directory: string = path.dirname(fileURLToPath(import.meta.url))
): SelfCommands {
  const cli = firstFile([
    path.join(directory, 'lilcaddie.js'),
    path.join(directory, 'bin.js'),
  ]);
  const mcp = firstFile([
    path.join(directory, '../../mcp/dist/bin.js'),
    path.join(directory, 'lilcaddie-mcp.js'),
  ]);
  return {
    cli: cli === null ? 'lilcaddie' : `node "${cli}"`,
    mcp:
      mcp === null
        ? {command: 'lilcaddie-mcp', args: []}
        : {command: 'node', args: [mcp]},
    located: cli !== null && mcp !== null,
    scripts: cli !== null && mcp !== null ? {cli, mcp} : null,
  };
}

export function startedByPlugin(
  program: string | undefined = process.argv[1]
): boolean {
  return program !== undefined && path.basename(program) === PLUGIN_ENTRY;
}

/** `selfCommands`, naming the plugin's own entry where lilcaddie was started by it, so that what a person runs next is still known to come from the plugin. */
export function selfCommandsFor(
  io: CliIo,
  directory: string = path.dirname(fileURLToPath(import.meta.url))
): SelfCommands {
  const self = selfCommands(directory);
  if (io.fromPlugin !== true || self.scripts === null) return self;
  const cli = toPosix(path.join(directory, PLUGIN_ENTRY));
  return {...self, cli: `node "${cli}"`, scripts: {...self.scripts, cli}};
}

/**
 * How to run lilcaddie from a file that outlives this version of it. Each
 * version of the plugin has a folder of its own, removed some time after an
 * update; the launcher stays where it is, and `update` points it anew.
 */
export function lastingCli(io: CliIo): string {
  return io.fromPlugin === true
    ? `"${toPosix(path.join(launcherDirectory(userDirectory()), 'lilcaddie'))}"`
    : selfCommands().cli;
}

export function selfDist(
  directory: string = path.dirname(fileURLToPath(import.meta.url))
): string | null {
  return firstFile([path.join(directory, 'lilcaddie.js')]) === null
    ? null
    : directory;
}

export function manifestVersion(file: string): string | null {
  let manifest: unknown;
  try {
    manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  return typeof manifest === 'object' &&
    manifest !== null &&
    'version' in manifest &&
    typeof manifest.version === 'string'
    ? manifest.version
    : null;
}

export function selfSandboxMcp(
  directory: string = path.dirname(fileURLToPath(import.meta.url))
): {readonly command: string; readonly args: readonly string[]} {
  const cli = firstFile([
    path.join(directory, 'lilcaddie.js'),
    path.join(directory, 'bin.js'),
  ]);
  const serve = ['sandbox', 'mcp'];
  return cli === null
    ? {command: 'lilcaddie', args: serve}
    : {command: 'node', args: [cli, ...serve]};
}

export function mcpStartFor(sandboxed: boolean): SelfCommands['mcp'] {
  return sandboxed ? selfSandboxMcp() : selfCommands().mcp;
}
