/**
 * The hook configuration each harness needs in order to call looprig.
 *
 * How much to trust these: the Claude Code shape follows its documented hook
 * settings, and every hook in it ran in Claude Code 2.1.332 on Windows, in
 * two headless sessions on 2026-11-28 and 2026-11-29, so it is `verified`:
 * that says the shape has been run in the harness, not that it has been
 * used at length. The Codex and Gemini CLI shapes follow their
 * vendors' documentation as read on 2026-11-27 and have not been run in
 * those harnesses. OpenCode has no hook configuration file — it loads plugins,
 * which are code — so there is nothing to generate for it here.
 */
import {assertNever, type HarnessId} from '@looprig/shared';

export interface HookConfig {
  /** Where the harness reads it, relative to the repository root. */
  readonly file: string;
  /** Whether this shape has been run in the harness it is for. */
  readonly verified: boolean;
  /** The JSON to merge into that file. */
  readonly content: Readonly<Record<string, unknown>>;
}

/** Tools that write files, by harness, for the pre-tool matcher. */
const CLAUDE_WRITE_TOOLS = 'Edit|Write|MultiEdit|NotebookEdit';
const CODEX_WRITE_TOOLS = 'apply_patch';
const GEMINI_WRITE_TOOLS = 'write_file|replace';

/**
 * Tools that run a shell line, by harness. The pre-tool hook is called for
 * them too, so a command a gate wants observed is sent through looprig
 * instead of being run where looprig cannot see how it exited. That is one
 * more process per shell call.
 */
const CLAUDE_SHELL_TOOLS = 'Bash';
// Codex documents `Bash` as the hook name of its shell tool; the others are
// names its shell tool has gone by, kept in case a call reports one.
const CODEX_SHELL_TOOLS = 'Bash|shell|local_shell|exec_command';
const GEMINI_SHELL_TOOLS = 'run_shell_command';

/**
 * Tools that search the tree, by harness, for the pre-search matcher. Codex
 * searches through its shell tool, which is not a search tool to match on, so
 * it has none: there the code map reaches the agent through the status.
 */
const CLAUDE_SEARCH_TOOLS = 'Grep|Glob';
const GEMINI_SEARCH_TOOLS = 'search_file_content|glob';

function entry(command: string, matcher?: string): Record<string, unknown> {
  return {
    ...(matcher === undefined ? {} : {matcher}),
    hooks: [{type: 'command', command}],
  };
}

/**
 * Builds the hook configuration for one harness.
 *
 * @param command How to invoke looprig, e.g. `looprig` or
 *     `node /path/to/apps/cli/dist/bin.js`.
 * @param options.perToolCall Include the hooks that run after every tool
 *     call and record it. Each is a new process per call; leave them out
 *     where that cost matters. Defaults to true.
 * @returns null for a harness that takes no hook configuration file.
 */
export function hookConfig(
  harness: HarnessId,
  command: string,
  options: {readonly perToolCall?: boolean} = {}
): HookConfig | null {
  const hook = (event: string): string => `${command} hook ${harness} ${event}`;
  const recording = options.perToolCall !== false;
  switch (harness) {
    case 'claude':
      return {
        file: '.claude/settings.json',
        verified: true,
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
  /** Where the harness reads it, relative to the repository root. */
  readonly file: string;
  /** Whether this shape has been run in the harness it is for. */
  readonly verified: boolean;
  /** The text to merge into that file: JSON, or TOML for Codex. */
  readonly text: string;
}

/** The same entry as data, for merging into a file instead of printing. */
export interface McpEntry {
  readonly file: string;
  readonly verified: boolean;
  readonly format: 'json' | 'toml';
  /** Keys from the top of the file down to looprig's own entry. */
  readonly path: readonly string[];
  readonly value: Readonly<Record<string, unknown>>;
}

/** A TOML basic string. JSON's escaping is a subset of TOML's. */
function tomlString(value: string): string {
  return JSON.stringify(value);
}

/**
 * The MCP server entry each harness needs in order to start looprig, and
 * where in that harness's configuration it belongs.
 *
 * @param command The executable, e.g. `looprig-mcp` or `node`.
 * @param args Its arguments, e.g. the path to `apps/mcp/dist/bin.js`.
 */
export function mcpEntry(
  harness: HarnessId,
  command: string,
  args: readonly string[]
): McpEntry {
  switch (harness) {
    case 'claude':
      return {
        file: '.mcp.json',
        verified: true,
        format: 'json',
        path: ['mcpServers', 'looprig'],
        value: {command, args: [...args]},
      };
    case 'gemini':
      return {
        file: '.gemini/settings.json',
        verified: false,
        format: 'json',
        path: ['mcpServers', 'looprig'],
        value: {command, args: [...args]},
      };
    case 'codex':
      return {
        file: '.codex/config.toml',
        verified: false,
        format: 'toml',
        path: ['mcp_servers', 'looprig'],
        value: {command, args: [...args]},
      };
    case 'opencode':
      return {
        file: 'opencode.json',
        verified: false,
        format: 'json',
        path: ['mcp', 'looprig'],
        value: {type: 'local', command: [command, ...args], enabled: true},
      };
    default:
      return assertNever(harness, 'harness');
  }
}

/** The TOML table for an entry whose values are strings and lists of strings. */
export function tomlTable(entry: McpEntry): string {
  const lines = Object.entries(entry.value).map(([key, value]) => {
    const written = Array.isArray(value)
      ? `[${value.map(item => tomlString(String(item))).join(', ')}]`
      : tomlString(String(value));
    return `${key} = ${written}`;
  });
  return [`[${entry.path.join('.')}]`, ...lines].join('\n');
}

/** That entry as text to merge by hand: JSON, or TOML for Codex. */
export function mcpConfig(
  harness: HarnessId,
  command: string,
  args: readonly string[]
): McpConfig {
  const entry = mcpEntry(harness, command, args);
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
