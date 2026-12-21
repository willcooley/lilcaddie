import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  ENV,
  LilCaddieError,
  agentEnvMarker,
  childEnv,
  lf,
  readEnv,
  resolveProgram,
  stripBom,
  userHome,
  withoutTrailing,
} from '@lilcaddie/shared';

import {isOnPath} from './user_install.js';

const RECORD_FILE = 'path.json';
const PROFILE_FILES = [
  '.zshrc',
  '.bashrc',
  '.bash_profile',
  '.profile',
] as const;
type ProfileFile = (typeof PROFILE_FILES)[number];

const PROFILE_MARK = '# added by lilcaddie install --add-to-path';
const UNQUOTABLE_IN_A_PROFILE = /["$`\\\r\n]/;
const REGISTRY_TIMEOUT_MS = 30_000;
const REGISTRY_MAX_BUFFER_BYTES = 1_000_000;
const WINDOWS_DELIMITER = ';';

const recordSchema = z.discriminatedUnion('place', [
  z.strictObject({version: z.literal(1), place: z.literal('registry')}),
  z.strictObject({
    version: z.literal(1),
    place: z.literal('profile'),
    file: z.enum(PROFILE_FILES),
  }),
]);
type PathRecord = z.infer<typeof recordSchema>;

/** The person's own PATH on Windows, as the registry holds it: `%NAMES%` not expanded. */
export interface PathRegistry {
  read(): string;
  write(value: string): void;
}

export interface UserPathOptions {
  readonly platform?: NodeJS.Platform;
  readonly shell?: string | undefined;
}

export interface UserPathChange {
  readonly change: 'added' | 'present';
  readonly where: string;
}

const READ_SCRIPT = [
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  "$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment')",
  "[Console]::Out.Write([string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames))",
].join('; ');

// Setting and clearing a variable of its own is what tells running programs that the environment changed.
const WRITE_SCRIPT = [
  "$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)",
  '$kind = [Microsoft.Win32.RegistryValueKind]::ExpandString',
  "if ($key.GetValueNames() -contains 'Path') { $kind = $key.GetValueKind('Path') }",
  `$key.SetValue('Path', [string]$env:${ENV.pathValue}, $kind)`,
  `[Environment]::SetEnvironmentVariable('${ENV.pathChanged}', '1', 'User')`,
  `[Environment]::SetEnvironmentVariable('${ENV.pathChanged}', $null, 'User')`,
].join('; ');

function powershell(script: string, value?: string): string {
  const program = resolveProgram('powershell');
  const byHand =
    'Add the folder to your PATH yourself: Settings → "Edit environment variables for your account" → Path → New.';
  if (program === null) {
    throw new LilCaddieError('PowerShell was not found on the PATH.', {
      code: 'E_NOT_FOUND',
      hint: byHand,
    });
  }
  const result = spawnSync(
    // PowerShell by a fixed name, a script that is a constant, no shell: the value travels in the environment.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    program,
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      encoding: 'utf8',
      timeout: REGISTRY_TIMEOUT_MS,
      maxBuffer: REGISTRY_MAX_BUFFER_BYTES,
      windowsHide: true,
      env: childEnv(value === undefined ? {} : {[ENV.pathValue]: value}),
    }
  );
  const stdout: unknown = result.stdout;
  if (result.status !== 0 || typeof stdout !== 'string') {
    const stderr: unknown = result.stderr;
    throw new LilCaddieError(
      `Your PATH in the registry could not be ${value === undefined ? 'read' : 'changed'}: ${typeof stderr === 'string' && stderr.trim() !== '' ? stderr.trim().split('\n')[0] : `PowerShell ended with ${result.status ?? result.signal ?? 'no result'}`}.`,
      {code: 'E_LILCADDIE', hint: byHand, cause: result.error}
    );
  }
  return stdout;
}

const windowsRegistry: PathRegistry = {
  read: () => powershell(READ_SCRIPT),
  write: value => {
    powershell(WRITE_SCRIPT, value);
  },
};

let registry: PathRegistry = windowsRegistry;

export function setPathRegistryForTests(fake: PathRegistry | null): void {
  registry = fake ?? windowsRegistry;
}

function refuseAnAgent(action: string): void {
  const marker = agentEnvMarker();
  if (marker !== undefined) {
    throw new LilCaddieError(
      `Refusing to ${action} your PATH from inside an agent process (${marker} is set).`,
      {
        code: 'E_HUMAN_ONLY',
        hint: 'Your PATH decides what every terminal of yours runs, so a person changes it, in their own terminal. Tell the user the command to run.',
      }
    );
  }
}

/** Refuses where an agent, not a person, would be changing the PATH. */
export function assertPersonChangesPath(): void {
  refuseAnAgent('change');
}

function sameWindowsEntry(left: string, right: string): boolean {
  const normal = (entry: string): string =>
    withoutTrailing(entry.replaceAll('/', '\\'), /\\/).toLowerCase();
  return normal(left) === normal(right);
}

function windowsEntries(value: string): string[] {
  return value.split(WINDOWS_DELIMITER).filter(entry => entry.trim() !== '');
}

function profileFor(options: UserPathOptions): ProfileFile {
  const shell = path.posix.basename(options.shell ?? readEnv('SHELL') ?? 'sh');
  switch (shell) {
    case 'zsh':
      return '.zshrc';
    case 'bash':
      return (options.platform ?? process.platform) === 'darwin'
        ? '.bash_profile'
        : '.bashrc';
    case 'sh':
    case 'dash':
    case 'ksh':
      return '.profile';
    default:
      throw new LilCaddieError(
        `lilcaddie does not know which file ${shell} reads its PATH from.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Add the folder to your PATH the way that shell has you do it (fish: `fish_add_path <folder>`). Nothing was changed.',
        }
      );
  }
}

function profileLine(directory: string): string {
  return `export PATH="${directory}:$PATH" ${PROFILE_MARK}`;
}

function readRecord(userDirectory: string): PathRecord | null {
  try {
    const parsed = recordSchema.safeParse(
      JSON.parse(
        stripBom(fs.readFileSync(path.join(userDirectory, RECORD_FILE), 'utf8'))
      ) as unknown
    );
    return parsed.success ? parsed.data : null;
  } catch {
    // No readable record: install added nothing to the PATH, so there is nothing of ours to take out.
    return null;
  }
}

function writeRecord(userDirectory: string, record: PathRecord): void {
  fs.mkdirSync(userDirectory, {recursive: true});
  fs.writeFileSync(
    path.join(userDirectory, RECORD_FILE),
    lf(`${JSON.stringify(record, null, 2)}\n`)
  );
}

function usesRegistry(options: UserPathOptions): boolean {
  return (options.platform ?? process.platform) === 'win32';
}

/** Where `addToUserPath` would put the folder, in words for a person. */
export function userPathPlace(options: UserPathOptions = {}): string {
  return usesRegistry(options)
    ? 'your own PATH, in the registry'
    : `~/${profileFor(options)}`;
}

/**
 * Puts a folder on the person's own PATH for terminals opened from now on,
 * and records where, so that `removeFromUserPath` takes out only that.
 */
export function addToUserPath(
  userDirectory: string,
  directory: string,
  options: UserPathOptions = {}
): UserPathChange {
  assertPersonChangesPath();
  const where = userPathPlace(options);
  if (isOnPath(directory)) return {change: 'present', where: 'your PATH'};

  if (usesRegistry(options)) {
    const entry = directory.replaceAll('/', '\\');
    const current = registry.read();
    const entries = windowsEntries(current);
    if (entries.some(held => sameWindowsEntry(held, entry))) {
      return {change: 'present', where};
    }
    registry.write([...entries, entry].join(WINDOWS_DELIMITER));
    writeRecord(userDirectory, {version: 1, place: 'registry'});
    return {change: 'added', where};
  }

  if (UNQUOTABLE_IN_A_PROFILE.test(directory)) {
    throw new LilCaddieError(
      `The path ${directory} holds a quote, a dollar sign or a backslash, which a line in a shell profile cannot carry safely.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Add the folder to your PATH by hand. Nothing was changed.',
      }
    );
  }
  const file = profileFor(options);
  const profile = path.join(userHome(), file);
  const line = profileLine(directory);
  let held = '';
  try {
    held = fs.readFileSync(profile, 'utf8');
  } catch {
    // No such profile yet: it is created holding the one line.
  }
  if (held.split('\n').includes(line)) return {change: 'present', where};
  const separator = held === '' || held.endsWith('\n') ? '' : '\n';
  fs.writeFileSync(profile, `${held}${separator}${line}\n`);
  writeRecord(userDirectory, {version: 1, place: 'profile', file});
  return {change: 'added', where};
}

/**
 * Takes the folder off the person's PATH where `addToUserPath` put it.
 * Answers where it was taken from, or null where install added nothing.
 */
export function removeFromUserPath(
  userDirectory: string,
  directory: string
): string | null {
  const record = readRecord(userDirectory);
  if (record === null) return null;
  refuseAnAgent('take a folder off');

  let from: string | null = null;
  if (record.place === 'registry') {
    const entry = directory.replaceAll('/', '\\');
    const entries = windowsEntries(registry.read());
    const kept = entries.filter(held => !sameWindowsEntry(held, entry));
    if (kept.length < entries.length) {
      registry.write(kept.join(WINDOWS_DELIMITER));
      from = userPathPlace({platform: 'win32'});
    }
  } else {
    const profile = path.join(userHome(), record.file);
    const line = profileLine(directory);
    let held: string | null = null;
    try {
      held = fs.readFileSync(profile, 'utf8');
    } catch {
      // The profile is gone, and the line with it.
    }
    if (held?.split('\n').includes(line) === true) {
      fs.writeFileSync(
        profile,
        held
          .split('\n')
          .filter(each => each !== line)
          .join('\n')
      );
      from = `~/${record.file}`;
    }
  }
  fs.rmSync(path.join(userDirectory, RECORD_FILE), {force: true});
  return from;
}
