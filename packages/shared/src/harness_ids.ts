/** Every agent harness looprig supports. Add one here first; the compiler finds the rest. */
export const HARNESS_IDS = ['claude', 'codex', 'gemini', 'opencode'] as const;

export type HarnessId = (typeof HARNESS_IDS)[number];

export function isHarnessId(value: unknown): value is HarnessId {
  return (
    typeof value === 'string' &&
    (HARNESS_IDS as readonly string[]).includes(value)
  );
}

/** Normalized lifecycle events. Each harness maps these to its own event names. */
export const HOOK_EVENTS = [
  'session-start',
  'prompt',
  'stop',
  'pre-tool',
  'pre-search',
  'post-tool',
  'post-tool-failure',
] as const;

export type HookEvent = (typeof HOOK_EVENTS)[number];

export function isHookEvent(value: unknown): value is HookEvent {
  return (
    typeof value === 'string' &&
    (HOOK_EVENTS as readonly string[]).includes(value)
  );
}

/** Lowercase-dashed names for loops, phases, gates, kinds. */
/** The directory that marks a looprig project. */
export const PROJECT_DIR = '.looprig';

export const NAME_PATTERN = /^[a-z][a-z0-9-]*$/;
