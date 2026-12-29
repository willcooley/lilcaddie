import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LilCaddieError,
  agentEnvMarker,
  errorChain,
  stripBom,
  writeFileWhole,
  type HarnessId,
} from '@lilcaddie/shared';

import {hookConfig} from './config.js';
import {type InstallScope} from './scope.js';

// Two shapes: Claude Code's, Codex's and Gemini CLI's entry holds a list of
// hooks; Copilot CLI's entry is the hook, with its command on it.
const hookEntrySchema = z.looseObject({
  hooks: z.array(z.looseObject({command: z.string().optional()})).optional(),
  command: z.string().optional(),
  matcher: z.string().optional(),
});

const settingsSchema = z.record(z.string(), z.unknown());
const hookMapSchema = z.record(z.string(), z.array(z.unknown()));

interface Settings {
  readonly all: Readonly<Record<string, unknown>>;
  readonly hooks: Readonly<Record<string, unknown[]>>;
}

export interface HooksOptions {
  readonly perToolCall?: boolean | undefined;
  readonly scope?: InstallScope | undefined;
}

export interface HooksChange {
  readonly file: string;
  readonly changed: readonly string[];
  readonly unchanged: readonly string[];
}

export interface HooksInstalled extends HooksChange {
  readonly verified: boolean;
  readonly recordsToolCalls: boolean;
}

function oursPattern(harness: HarnessId): RegExp {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  return new RegExp(`( hook ${harness} [a-z-]+)$`);
}

function assertHumanChangesHooks(action: string): void {
  const marker = agentEnvMarker();
  if (marker !== undefined) {
    throw new LilCaddieError(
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
    throw new LilCaddieError(
      `${harness} has no hook settings file: it loads plugins, which are code.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'lilcaddie prints a plugin for it and installs none: `lilcaddie hooks config opencode` shows the file and where it goes. It has not been run in OpenCode, so read it first. The MCP tools work there without hooks.',
      }
    );
  }
  return config;
}

function readSettings(file: string, label: string): Settings {
  if (!fs.existsSync(file)) return {all: {}, hooks: {}};
  let json: unknown;
  try {
    json = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
  } catch (error) {
    throw new LilCaddieError(
      `${label} is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Fix the file, or merge the output of `lilcaddie hooks config` into it by hand. Nothing was changed.',
        cause: error,
      }
    );
  }
  const parsed = settingsSchema.safeParse(json);
  const hooks = hookMapSchema.safeParse(
    parsed.success ? (parsed.data['hooks'] ?? {}) : null
  );
  if (!parsed.success || !hooks.success) {
    throw new LilCaddieError(
      `${label} is not a settings object with a "hooks" map of lists.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Merge the output of `lilcaddie hooks config` into it by hand. Nothing was changed.',
      }
    );
  }
  return {all: parsed.data, hooks: hooks.data};
}

function commandsOf(entry: unknown): string[] {
  const parsed = hookEntrySchema.safeParse(entry);
  if (!parsed.success) return [];
  if (parsed.data.hooks === undefined) {
    return parsed.data.command === undefined ? [] : [parsed.data.command];
  }
  return parsed.data.hooks.flatMap(hook =>
    hook.command === undefined ? [] : [hook.command]
  );
}

type HookEntry = z.infer<typeof hookEntrySchema>;

/**
 * An entry of lilcaddie's own with the tools it should hear now. One with no
 * matcher hears every tool already and is left as it is.
 */
function withMatcher(entry: HookEntry, wanted: string | undefined): HookEntry {
  if (entry.matcher === undefined || entry.matcher === wanted) return entry;
  return {...entry, matcher: wanted};
}

function writeSettings(file: string, settings: unknown): void {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  writeFileWhole(file, `${JSON.stringify(settings, null, 2)}\n`);
}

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
    const current = new Map<string, string>();
    const matchers = new Map<string, string | undefined>();
    for (const wantedEntry of entries) {
      for (const wantedCommand of commandsOf(wantedEntry)) {
        const which = ours.exec(wantedCommand)?.[1];
        if (which === undefined) continue;
        current.set(which, wantedCommand);
        matchers.set(which, hookEntrySchema.parse(wantedEntry).matcher);
      }
    }
    const found = new Set<string>();
    const before = hooks[event] ?? [];
    const existing = before.map(entry => {
      const parsed = hookEntrySchema.safeParse(entry);
      if (!parsed.success) return entry;
      if (parsed.data.hooks === undefined) {
        const flat = parsed.data.command;
        const which = flat === undefined ? undefined : ours.exec(flat)?.[1];
        const now = which === undefined ? undefined : current.get(which);
        if (which === undefined || now === undefined) return entry;
        found.add(which);
        const heard = withMatcher(parsed.data, matchers.get(which));
        if (flat === now) return heard === parsed.data ? entry : heard;
        return {...heard, command: now};
      }
      const list = parsed.data.hooks.map(hook => {
        const which =
          hook.command === undefined ? undefined : ours.exec(hook.command)?.[1];
        const now = which === undefined ? undefined : current.get(which);
        if (which === undefined || now === undefined) return hook;
        found.add(which);
        return hook.command === now ? hook : {...hook, command: now};
      });
      const kinds = new Set(
        list.map(hook =>
          hook.command === undefined ? undefined : ours.exec(hook.command)?.[1]
        )
      );
      const [only] = [...kinds];
      // A matcher is shared by every hook of an entry, so it is lilcaddie's to set only where the entry holds nothing else.
      const heard =
        kinds.size === 1 && only !== undefined && current.has(only)
          ? withMatcher(parsed.data, matchers.get(only))
          : parsed.data;
      const sameList = list.every(
        (hook, index) => hook === parsed.data.hooks?.[index]
      );
      if (sameList) return heard === parsed.data ? entry : heard;
      return {...heard, hooks: list};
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
  if (changed.length > 0) {
    const beside = Object.fromEntries(
      Object.entries(config.content).filter(
        ([key]) => key !== 'hooks' && !Object.hasOwn(settings.all, key)
      )
    );
    writeSettings(file, {...beside, ...settings.all, hooks});
  }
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

export function hasLilCaddieHooks(root: string, harness: HarnessId): boolean {
  const config = hookConfig(harness, 'lilcaddie');
  if (config === null) return false;
  const settings = readSettings(path.join(root, config.file), config.file);
  const ours = oursPattern(harness);
  return Object.values(settings.hooks).some(entries =>
    entries.flatMap(commandsOf).some(command => ours.test(command))
  );
}

export interface OutdatedHook {
  readonly event: string;
  readonly hook: string;
  /** Whether it is not there at all, or hears fewer tools than it would if it were installed now. */
  readonly fault: 'missing' | 'hears too little';
}

interface HeardHook {
  readonly hook: string;
  /** The tools it hears, or null where it hears every one. */
  readonly tools: readonly string[] | null;
}

function toolsHeard(matcher: string | undefined): readonly string[] | null {
  return matcher === undefined || matcher === '' || matcher === '*'
    ? null
    : matcher.split('|');
}

function heardHooks(entries: readonly unknown[], ours: RegExp): HeardHook[] {
  return entries.flatMap(entry =>
    commandsOf(entry).flatMap((command): HeardHook[] => {
      const hook = ours.exec(command)?.[1]?.split(' ').at(-1);
      return hook === undefined
        ? []
        : [{hook, tools: toolsHeard(hookEntrySchema.parse(entry).matcher)}];
    })
  );
}

/**
 * The hooks of lilcaddie's that this version would install and `root`'s settings hold in part or not at all: settings
 * written by an older version stay as they were until a person installs the hooks again. The recorders of each tool
 * call are left out, since a person chooses whether to have them.
 */
export function outdatedHooks(
  root: string,
  harness: HarnessId
): OutdatedHook[] {
  const config = hookConfig(harness, 'lilcaddie', {perToolCall: false});
  if (config === null) return [];
  const settings = readSettings(path.join(root, config.file), config.file);
  const wanted = z.object({hooks: hookMapSchema}).parse(config.content).hooks;
  const ours = oursPattern(harness);
  return Object.entries(wanted).flatMap(([event, entries]) => {
    const installed = heardHooks(settings.hooks[event] ?? [], ours);
    return heardHooks(entries, ours).flatMap(
      ({hook, tools}): OutdatedHook[] => {
        const same = installed.filter(found => found.hook === hook);
        if (same.length === 0) return [{event, hook, fault: 'missing'}];
        if (same.some(found => found.tools === null)) return [];
        const heard = new Set(same.flatMap(found => found.tools ?? []));
        return tools?.every(tool => heard.has(tool)) === true
          ? []
          : [{event, hook, fault: 'hears too little'}];
      }
    );
  });
}

const SHELL_SYNTAX = /[;&|`$<>(){}\r\n]/;

export function installedHookCommand(
  root: string,
  harness: HarnessId
): string | null {
  const config = hookConfig(harness, 'lilcaddie');
  if (config === null) return null;
  const settings = readSettings(path.join(root, config.file), config.file);
  const ours = oursPattern(harness);
  for (const command of Object.values(settings.hooks)
    .flat()
    .flatMap(commandsOf)) {
    const match = ours.exec(command);
    const runner = match === null ? '' : command.slice(0, match.index).trim();
    if (runner !== '' && !SHELL_SYNTAX.test(runner)) return runner;
  }
  return null;
}

export function uninstallHooks(root: string, harness: HarnessId): HooksChange {
  assertHumanChangesHooks('remove');
  const config = requireConfig(harness, 'lilcaddie', true);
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
        const flat = parsed.success ? parsed.data.command : undefined;
        if (flat !== undefined && ours.test(flat)) removed++;
        else kept.push(entry);
      } else if (others.length === list.length) {
        kept.push(entry);
      } else {
        removed++;
        if (others.length > 0) kept.push({...parsed.data, hooks: others});
      }
    }
    if (removed === 0) {
      unchanged.push(event);
      hooks[event] = entries;
      continue;
    }
    changed.push(event);
    if (kept.length > 0) hooks[event] = kept;
  }
  if (changed.length > 0) {
    const rest = Object.fromEntries(
      Object.entries(settings.all).filter(([key]) => key !== 'hooks')
    );
    if (Object.keys(hooks).length > 0) {
      writeSettings(file, {...settings.all, hooks});
    } else if (
      config.ownFile === true &&
      Object.keys(rest).every(key => Object.hasOwn(config.content, key))
    ) {
      fs.rmSync(file, {force: true});
    } else {
      writeSettings(file, rest);
    }
  }
  return {file: config.file, changed, unchanged};
}

const OUR_STATUS_LINE = ' statusline';

const STATUS_LINE_FILE = '.claude/settings.json';

const statusLineSchema = z.looseObject({command: z.string().optional()});

export interface StatusLineChange {
  readonly file: string;
  readonly outcome: 'added' | 'unchanged' | 'other';
}

export function installStatusLine(
  root: string,
  command: string
): StatusLineChange {
  assertHumanChangesHooks('install');
  const file = path.join(root, STATUS_LINE_FILE);
  const settings = readSettings(file, STATUS_LINE_FILE);
  const wanted = `${command} statusline`;
  const found = statusLineSchema.safeParse(settings.all['statusLine']);
  const existing = found.success ? found.data.command : undefined;
  if (settings.all['statusLine'] !== undefined) {
    if (existing === wanted)
      return {file: STATUS_LINE_FILE, outcome: 'unchanged'};
    if (!existing?.endsWith(OUR_STATUS_LINE)) {
      return {file: STATUS_LINE_FILE, outcome: 'other'};
    }
  }
  writeSettings(file, {
    ...settings.all,
    statusLine: {type: 'command', command: wanted},
  });
  return {file: STATUS_LINE_FILE, outcome: 'added'};
}
