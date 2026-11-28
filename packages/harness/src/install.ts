/**
 * Installing and removing looprig's hooks in a harness's settings file.
 *
 * The file belongs to the user and usually holds other settings and other
 * hooks. Installing therefore merges: it adds looprig's entries where they
 * are missing and touches nothing else. Removing takes out exactly the
 * entries that call `looprig hook <harness> …` and nothing else.
 *
 * FAILURE DIRECTION: closed. A settings file that cannot be read as a JSON
 * object is left exactly as it is, with an error saying why.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  ENV,
  LooprigError,
  agentEnvMarker,
  envFlag,
  errorChain,
  stripBom,
  type HarnessId,
} from '@looprig/shared';

import {hookConfig} from './config.js';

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

export interface HooksChange {
  /** The settings file, relative to the repository root. */
  readonly file: string;
  /** Harness events whose list was changed. */
  readonly changed: readonly string[];
  /** Harness events that were already as wanted. */
  readonly unchanged: readonly string[];
}

/**
 * Hooks decide what every session in a repository may do, so an agent may
 * not install or remove them for itself. A guardrail, not a security
 * boundary.
 */
function assertHumanChangesHooks(action: string): void {
  const marker = agentEnvMarker();
  if (marker !== undefined && !envFlag(ENV.allowAgentApproval)) {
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
  perToolCall: boolean
): NonNullable<ReturnType<typeof hookConfig>> {
  const config = hookConfig(harness, command, {perToolCall});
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
  fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
}

/**
 * Adds looprig's hooks to a harness's settings file, keeping everything
 * already there. Running it twice changes nothing the second time.
 *
 * @param root The repository root.
 * @param command How the harness should invoke looprig.
 * @throws LooprigError `E_HUMAN_ONLY` inside an agent process, and
 *     `E_INVALID_INPUT` for a harness without a settings file or a settings
 *     file that cannot be merged into.
 */
export function installHooks(
  root: string,
  harness: HarnessId,
  command: string,
  options: {readonly perToolCall?: boolean} = {}
): HooksChange {
  assertHumanChangesHooks('install');
  const config = requireConfig(harness, command, options.perToolCall === true);
  const file = path.join(root, config.file);
  const settings = readSettings(file, config.file);
  const wanted = z.object({hooks: hookMapSchema}).parse(config.content).hooks;
  const hooks: Record<string, unknown[]> = {...settings.hooks};
  const changed: string[] = [];
  const unchanged: string[] = [];
  for (const [event, entries] of Object.entries(wanted)) {
    const existing = hooks[event] ?? [];
    const present = new Set(existing.flatMap(commandsOf));
    const missing = entries.filter(
      entry =>
        !commandsOf(entry).every(wantedCommand => present.has(wantedCommand))
    );
    if (missing.length === 0) {
      unchanged.push(event);
      continue;
    }
    hooks[event] = [...existing, ...missing];
    changed.push(event);
  }
  if (changed.length > 0) writeSettings(file, {...settings.all, hooks});
  return {file: config.file, changed, unchanged};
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
  // Whatever the user ran looprig as, its hook commands end this way.
  const ours = new RegExp(` hook ${harness} [a-z-]+$`);
  const hooks: Record<string, unknown[]> = {};
  const changed: string[] = [];
  const unchanged: string[] = [];
  for (const [event, entries] of Object.entries(settings.hooks)) {
    const kept = entries.filter(
      entry => !commandsOf(entry).some(hookCommand => ours.test(hookCommand))
    );
    if (kept.length === entries.length) {
      unchanged.push(event);
      hooks[event] = entries;
      continue;
    }
    changed.push(event);
    // An event left with no hooks is removed rather than kept as an empty list.
    if (kept.length > 0) hooks[event] = kept;
  }
  if (changed.length > 0) writeSettings(file, {...settings.all, hooks});
  return {file: config.file, changed, unchanged};
}
