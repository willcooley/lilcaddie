/**
 * Installing and removing looprig's hooks in a harness's settings file.
 *
 * The file belongs to the user and usually holds other settings and other
 * hooks. Installing therefore merges: it adds looprig's entries where they
 * are missing, rewrites its own where looprig is now invoked differently, and
 * touches nothing else. Removing takes out exactly the hooks that call
 * `looprig hook <harness> …` and nothing else.
 *
 * FAILURE DIRECTION: closed. A settings file that cannot be read as a JSON
 * object is left exactly as it is, with an error saying why.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LooprigError,
  agentEnvMarker,
  errorChain,
  stripBom,
  writeFileWhole,
  type HarnessId,
} from '@looprig/shared';

import {hookConfig} from './config.js';
import {type InstallScope} from './scope.js';

/** One entry of a harness's hook list, as far as looprig needs to read it. */
const hookEntrySchema = z.looseObject({
  hooks: z.array(z.looseObject({command: z.string().optional()})).optional(),
});

/** The whole file, every key kept in the order the user wrote it. */
const settingsSchema = z.record(z.string(), z.unknown());
const hookMapSchema = z.record(z.string(), z.array(z.unknown()));

interface Settings {
  /** Everything in the file, including what looprig does not understand. */
  readonly all: Readonly<Record<string, unknown>>;
  readonly hooks: Readonly<Record<string, unknown[]>>;
}

/**
 * What installing takes. Each harness keeps its hooks at the same relative
 * path in a repository and in the home directory, so the scope moves no
 * file: the caller names the base directory, and the scope says which it is.
 */
export interface HooksOptions {
  /** Add the hooks that record every tool call. */
  readonly perToolCall?: boolean | undefined;
  /** Whose settings `root` holds. Defaults to the repository's. */
  readonly scope?: InstallScope | undefined;
}

export interface HooksChange {
  /** The settings file, relative to the base it was written under. */
  readonly file: string;
  /** Harness events whose list was changed. */
  readonly changed: readonly string[];
  /** Harness events that were already as wanted. */
  readonly unchanged: readonly string[];
}

/** What {@link installHooks} did, and what the file holds afterwards. */
export interface HooksInstalled extends HooksChange {
  /** Whether this shape of settings has been run in the harness it is for. */
  readonly verified: boolean;
  /** Whether the file now holds the hooks that record every tool call. */
  readonly recordsToolCalls: boolean;
}

/**
 * How every looprig hook command for `harness` ends, whatever looprig was
 * invoked as. The capture is the part that identifies which hook it is.
 */
function oursPattern(harness: HarnessId): RegExp {
  // `harness` is one of the fixed harness ids, never free text.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  return new RegExp(`( hook ${harness} [a-z-]+)$`);
}

/**
 * Hooks decide what every session in a repository may do, so an agent may
 * not install or remove them for itself. A guardrail, not a security
 * boundary.
 */
function assertHumanChangesHooks(action: string): void {
  const marker = agentEnvMarker();
  if (marker !== undefined) {
    throw new LooprigError(
      `Refusing to ${action} hooks from inside an agent process (${marker} is set).`,
      {
        code: 'E_HUMAN_ONLY',
        hint: 'Hooks govern every session in this repository, so a human installs them, in their own terminal. Tell the user the command to run.',
      }
    );
  }
}

function requireConfig(
  harness: HarnessId,
  command: string,
  perToolCall: boolean,
  scope?: InstallScope
): NonNullable<ReturnType<typeof hookConfig>> {
  const config = hookConfig(harness, command, {perToolCall, scope});
  if (config === null) {
    throw new LooprigError(
      `${harness} has no hook settings file: it loads plugins, which are code.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'looprig does not generate a plugin yet. Its MCP tools work there without hooks.',
      }
    );
  }
  return config;
}

/** Reads a settings file as untrusted data; an absent file is empty settings. */
function readSettings(file: string, label: string): Settings {
  if (!fs.existsSync(file)) return {all: {}, hooks: {}};
  let json: unknown;
  try {
    json = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
  } catch (error) {
    throw new LooprigError(
      `${label} is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Fix the file, or merge the output of `looprig hooks config` into it by hand. Nothing was changed.',
        cause: error,
      }
    );
  }
  const parsed = settingsSchema.safeParse(json);
  const hooks = hookMapSchema.safeParse(
    parsed.success ? (parsed.data['hooks'] ?? {}) : null
  );
  if (!parsed.success || !hooks.success) {
    throw new LooprigError(
      `${label} is not a settings object with a "hooks" map of lists.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Merge the output of `looprig hooks config` into it by hand. Nothing was changed.',
      }
    );
  }
  return {all: parsed.data, hooks: hooks.data};
}

/** The commands a hook entry runs. An entry looprig cannot read runs none. */
function commandsOf(entry: unknown): string[] {
  const parsed = hookEntrySchema.safeParse(entry);
  if (!parsed.success) return [];
  return (parsed.data.hooks ?? []).flatMap(hook =>
    hook.command === undefined ? [] : [hook.command]
  );
}

function writeSettings(file: string, settings: unknown): void {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  writeFileWhole(file, `${JSON.stringify(settings, null, 2)}\n`);
}

/**
 * Adds looprig's hooks to a harness's settings file, keeping everything
 * already there. Running it twice changes nothing the second time. A looprig
 * hook already there under another invocation is rewritten to this one, not
 * joined by a second: two would run looprig twice per event.
 *
 * @param root The repository root, or the home directory for the user's
 *     own settings, which every repository on the machine then runs.
 * @param command How the harness should invoke looprig.
 * @throws LooprigError `E_HUMAN_ONLY` inside an agent process, and
 *     `E_INVALID_INPUT` for a harness without a settings file or a settings
 *     file that cannot be merged into.
 */
export function installHooks(
  root: string,
  harness: HarnessId,
  command: string,
  options: HooksOptions = {}
): HooksInstalled {
  assertHumanChangesHooks('install');
  const config = requireConfig(
    harness,
    command,
    options.perToolCall === true,
    options.scope
  );
  const file = path.join(root, config.file);
  const settings = readSettings(file, config.file);
  const wanted = z.object({hooks: hookMapSchema}).parse(config.content).hooks;
  const ours = oursPattern(harness);
  const hooks: Record<string, unknown[]> = {...settings.hooks};
  const changed: string[] = [];
  const unchanged: string[] = [];
  for (const [event, entries] of Object.entries(wanted)) {
    // Which hook → the command it should now run.
    const current = new Map<string, string>();
    for (const wantedCommand of entries.flatMap(commandsOf)) {
      const which = ours.exec(wantedCommand)?.[1];
      if (which !== undefined) current.set(which, wantedCommand);
    }
    const found = new Set<string>();
    const before = hooks[event] ?? [];
    const existing = before.map(entry => {
      const parsed = hookEntrySchema.safeParse(entry);
      if (!parsed.success || parsed.data.hooks === undefined) return entry;
      const list = parsed.data.hooks.map(hook => {
        const which =
          hook.command === undefined ? undefined : ours.exec(hook.command)?.[1];
        const now = which === undefined ? undefined : current.get(which);
        if (which === undefined || now === undefined) return hook;
        found.add(which);
        return hook.command === now ? hook : {...hook, command: now};
      });
      // The entry itself is kept, not a copy, when none of its hooks moved.
      return list.every((hook, index) => hook === parsed.data.hooks?.[index])
        ? entry
        : {...parsed.data, hooks: list};
    });
    const rewritten = existing.some((entry, index) => entry !== before[index]);
    const missing = entries.filter(entry =>
      commandsOf(entry).some(wantedCommand => {
        const which = ours.exec(wantedCommand)?.[1];
        return which !== undefined && !found.has(which);
      })
    );
    if (missing.length === 0 && !rewritten) {
      unchanged.push(event);
      continue;
    }
    hooks[event] = [...existing, ...missing];
    changed.push(event);
  }
  if (changed.length > 0) writeSettings(file, {...settings.all, hooks});
  // Recorders installed by an earlier call are still there after this one.
  const recorders = z
    .object({hooks: hookMapSchema})
    .parse(requireConfig(harness, command, true).content).hooks;
  const recordsToolCalls = Object.entries(recorders).every(
    ([event, entries]) => {
      const present = new Set((hooks[event] ?? []).flatMap(commandsOf));
      return entries.flatMap(commandsOf).every(wanted => present.has(wanted));
    }
  );
  return {
    file: config.file,
    changed,
    unchanged,
    verified: config.verified,
    recordsToolCalls,
  };
}

/**
 * Whether a harness's settings file already holds any looprig hook. False
 * for a harness with no settings file, and for one that has no file yet.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a settings file that cannot be
 *     read as one.
 */
export function hasLooprigHooks(root: string, harness: HarnessId): boolean {
  const config = hookConfig(harness, 'looprig');
  if (config === null) return false;
  const settings = readSettings(path.join(root, config.file), config.file);
  const ours = oursPattern(harness);
  return Object.values(settings.hooks).some(entries =>
    entries.flatMap(commandsOf).some(command => ours.test(command))
  );
}

/** What makes a command line more than one program and its arguments. */
const SHELL_SYNTAX = /[;&|`$<>(){}\r\n]/;

/**
 * How the hooks in a harness's settings file run looprig: what stands in
 * front of ` hook <harness> <event>` in the first looprig hook found there.
 * It is what a person chose with `--command` when installing, so it is how
 * an agent in that repository can run looprig too.
 *
 * @returns null when the file holds no looprig hook, or the harness has no
 *     settings file. Hooks installed somewhere else, such as the user's own
 *     settings, are not looked for.
 * @throws LooprigError `E_INVALID_INPUT` for a settings file that cannot be
 *     read as one.
 */
export function installedHookCommand(
  root: string,
  harness: HarnessId
): string | null {
  const config = hookConfig(harness, 'looprig');
  if (config === null) return null;
  const settings = readSettings(path.join(root, config.file), config.file);
  const ours = oursPattern(harness);
  for (const command of Object.values(settings.hooks)
    .flat()
    .flatMap(commandsOf)) {
    const match = ours.exec(command);
    const runner = match === null ? '' : command.slice(0, match.index).trim();
    // An agent is told to run this, word for word. A settings file is a
    // file in the repository: what stands in it is taken only when it is a
    // program and its arguments, and nothing a shell would read as more
    // (`curl … | sh; looprig hook …`).
    if (runner !== '' && !SHELL_SYNTAX.test(runner)) return runner;
  }
  return null;
}

/**
 * Removes looprig's hooks for one harness from its settings file, leaving
 * every other hook and setting as it was.
 *
 * @throws LooprigError as `installHooks` does.
 */
export function uninstallHooks(root: string, harness: HarnessId): HooksChange {
  assertHumanChangesHooks('remove');
  // Only the file's location is needed; any command gives the same one.
  const config = requireConfig(harness, 'looprig', true);
  const file = path.join(root, config.file);
  const settings = readSettings(file, config.file);
  const ours = oursPattern(harness);
  const hooks: Record<string, unknown[]> = {};
  const changed: string[] = [];
  const unchanged: string[] = [];
  for (const [event, entries] of Object.entries(settings.hooks)) {
    const kept: unknown[] = [];
    let removed = 0;
    for (const entry of entries) {
      const parsed = hookEntrySchema.safeParse(entry);
      const list = parsed.success ? parsed.data.hooks : undefined;
      const others = list?.filter(
        hook => hook.command === undefined || !ours.test(hook.command)
      );
      if (!parsed.success || list === undefined || others === undefined) {
        kept.push(entry);
      } else if (others.length === list.length) {
        kept.push(entry);
      } else {
        removed++;
        // An entry that also runs someone else's hook keeps that hook.
        if (others.length > 0) kept.push({...parsed.data, hooks: others});
      }
    }
    if (removed === 0) {
      unchanged.push(event);
      hooks[event] = entries;
      continue;
    }
    changed.push(event);
    // An event left with no hooks is removed rather than kept as an empty list.
    if (kept.length > 0) hooks[event] = kept;
  }
  if (changed.length > 0) {
    // With no hook left, the "hooks" key goes too: installing made it.
    const rest = Object.fromEntries(
      Object.entries(settings.all).filter(([key]) => key !== 'hooks')
    );
    writeSettings(
      file,
      Object.keys(hooks).length === 0 ? rest : {...settings.all, hooks}
    );
  }
  return {file: config.file, changed, unchanged};
}
