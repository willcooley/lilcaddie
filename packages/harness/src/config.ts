import {assertNever, type HarnessId} from '@lilcaddie/shared';

import {type InstallScope} from './scope.js';

export interface HookConfig {
  readonly file: string;
  readonly verified: boolean;
  readonly content: Readonly<Record<string, unknown>>;
}

const CLAUDE_WRITE_TOOLS = 'Edit|Write|MultiEdit|NotebookEdit';
const CODEX_WRITE_TOOLS = 'apply_patch';
const GEMINI_WRITE_TOOLS = 'write_file|replace';

const CLAUDE_SHELL_TOOLS = 'Bash';
const CODEX_SHELL_TOOLS = 'Bash|shell|local_shell|exec_command';
const GEMINI_SHELL_TOOLS = 'run_shell_command';

const CLAUDE_SEARCH_TOOLS = 'Grep|Glob';
const GEMINI_SEARCH_TOOLS = 'search_file_content|glob';

function entry(command: string, matcher?: string): Record<string, unknown> {
  return {
    ...(matcher === undefined ? {} : {matcher}),
    hooks: [{type: 'command', command}],
  };
}

export function hookConfig(
  harness: HarnessId,
  command: string,
  options: {
    readonly perToolCall?: boolean | undefined;
    readonly scope?: InstallScope | undefined;
  } = {}
): HookConfig | null {
  const hook = (event: string): string => `${command} hook ${harness} ${event}`;
  const recording = options.perToolCall !== false;
  switch (harness) {
    case 'claude':
      return {
        file: '.claude/settings.json',
        verified: options.scope !== 'user',
        content: {
          hooks: {
            SessionStart: [entry(hook('session-start'))],
            UserPromptSubmit: [entry(hook('prompt'))],
            Stop: [entry(hook('stop'))],
            PreToolUse: [
              entry(
                hook('pre-tool'),
                `${CLAUDE_WRITE_TOOLS}|${CLAUDE_SHELL_TOOLS}`
              ),
              entry(hook('pre-search'), CLAUDE_SEARCH_TOOLS),
            ],
            ...(recording
              ? {
                  PostToolUse: [entry(hook('post-tool'))],
                  PostToolUseFailure: [entry(hook('post-tool-failure'))],
                }
              : {}),
          },
        },
      };
    case 'codex':
      return {
        file: '.codex/hooks.json',
        verified: false,
        content: {
          hooks: {
            SessionStart: [entry(hook('session-start'))],
            UserPromptSubmit: [entry(hook('prompt'))],
            Stop: [entry(hook('stop'))],
            PreToolUse: [
              entry(
                hook('pre-tool'),
                `${CODEX_WRITE_TOOLS}|${CODEX_SHELL_TOOLS}`
              ),
            ],
            ...(recording ? {PostToolUse: [entry(hook('post-tool'))]} : {}),
          },
        },
      };
    case 'gemini':
      return {
        file: '.gemini/settings.json',
        verified: false,
        content: {
          hooks: {
            SessionStart: [entry(hook('session-start'))],
            BeforeAgent: [entry(hook('prompt'))],
            AfterAgent: [entry(hook('stop'))],
            BeforeTool: [
              entry(
                hook('pre-tool'),
                `${GEMINI_WRITE_TOOLS}|${GEMINI_SHELL_TOOLS}`
              ),
              entry(hook('pre-search'), GEMINI_SEARCH_TOOLS),
            ],
            ...(recording ? {AfterTool: [entry(hook('post-tool'))]} : {}),
          },
        },
      };
    case 'opencode':
      return null;
    default:
      return assertNever(harness, 'harness');
  }
}

export interface McpConfig {
  readonly file: string;
  readonly verified: boolean;
  readonly text: string;
}

export interface McpEntry {
  readonly file: string;
  readonly verified: boolean;
  readonly format: 'json' | 'toml';
  readonly path: readonly string[];
  readonly value: Readonly<Record<string, unknown>>;
}

function tomlString(value: string): string {
  return JSON.stringify(value);
}

export function mcpEntry(
  harness: HarnessId,
  command: string,
  args: readonly string[],
  scope: InstallScope = 'project'
): McpEntry {
  const user = scope === 'user';
  switch (harness) {
    case 'claude':
      return {
        file: user ? '.claude.json' : '.mcp.json',
        verified: !user,
        format: 'json',
        path: ['mcpServers', 'lilcaddie'],
        value: {command, args: [...args]},
      };
    case 'gemini':
      return {
        file: '.gemini/settings.json',
        verified: false,
        format: 'json',
        path: ['mcpServers', 'lilcaddie'],
        value: {command, args: [...args]},
      };
    case 'codex':
      return {
        file: '.codex/config.toml',
        verified: false,
        format: 'toml',
        path: ['mcp_servers', 'lilcaddie'],
        value: {command, args: [...args]},
      };
    case 'opencode':
      return {
        file: user ? '.config/opencode/opencode.json' : 'opencode.json',
        verified: false,
        format: 'json',
        path: ['mcp', 'lilcaddie'],
        value: {type: 'local', command: [command, ...args], enabled: true},
      };
    default:
      return assertNever(harness, 'harness');
  }
}

export function tomlTable(entry: McpEntry): string {
  const lines = Object.entries(entry.value).map(([key, value]) => {
    const written = Array.isArray(value)
      ? `[${value.map(item => tomlString(String(item))).join(', ')}]`
      : tomlString(String(value));
    return `${key} = ${written}`;
  });
  return [`[${entry.path.join('.')}]`, ...lines].join('\n');
}

export function mcpConfig(
  harness: HarnessId,
  command: string,
  args: readonly string[],
  scope: InstallScope = 'project'
): McpConfig {
  const entry = mcpEntry(harness, command, args, scope);
  const nested = entry.path.reduceRight<unknown>(
    (inner, key) => ({[key]: inner}),
    entry.value
  );
  return {
    file: entry.file,
    verified: entry.verified,
    text:
      entry.format === 'toml'
        ? tomlTable(entry)
        : JSON.stringify(nested, null, 2),
  };
}
