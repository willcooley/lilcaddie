export const HARNESS_IDS = [
  'claude',
  'codex',
  'gemini',
  'opencode',
  'copilot',
] as const;

export type HarnessId = (typeof HARNESS_IDS)[number];

export function isHarnessId(value: unknown): value is HarnessId {
  return (
    typeof value === 'string' &&
    (HARNESS_IDS as readonly string[]).includes(value)
  );
}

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

export const PROJECT_DIR = '.lilcaddie';
/** The file under `.lilcaddie/` that says which checkouts a project knows. */
export const ORIGINS_FILE = 'origins.json';
/** The file under `.lilcaddie/` that says what of a run's record goes to a Clubhouse server. */
export const CLUBHOUSE_FILE = 'clubhouse.json';

export const NAME_PATTERN = /^[a-z][a-z0-9-]*$/;
