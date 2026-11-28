/**
 * The hook configuration each harness needs in order to call looprig.
 *
 * How much to trust these: the Claude Code shape follows its documented hook
 * settings. The Codex and Gemini CLI shapes follow their vendors'
 * documentation as read on 2026-11-27 and have not been run in those
 * harnesses. OpenCode has no hook configuration file — it loads plugins,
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
 * @returns null for a harness that takes no hook configuration file.
 */
export function hookConfig(
  harness: HarnessId,
  command: string
): HookConfig | null {
  const hook = (event: string): string => `${command} hook ${harness} ${event}`;
  switch (harness) {
    case 'claude':
      return {
        file: '.claude/settings.json',
        verified: false,
        content: {
          hooks: {
            SessionStart: [entry(hook('session-start'))],
            Stop: [entry(hook('stop'))],
            PreToolUse: [entry(hook('pre-tool'), CLAUDE_WRITE_TOOLS)],
            PostToolUse: [entry(hook('post-tool'))],
            PostToolUseFailure: [entry(hook('post-tool-failure'))],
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
            Stop: [entry(hook('stop'))],
            PreToolUse: [entry(hook('pre-tool'), CODEX_WRITE_TOOLS)],
            PostToolUse: [entry(hook('post-tool'))],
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
            AfterAgent: [entry(hook('stop'))],
            BeforeTool: [entry(hook('pre-tool'), GEMINI_WRITE_TOOLS)],
            AfterTool: [entry(hook('post-tool'))],
          },
        },
      };
    case 'opencode':
      return null;
    default:
      return assertNever(harness, 'harness');
  }
}
