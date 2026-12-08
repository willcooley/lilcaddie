import {ENV, HARNESS_IDS, readEnv} from '@lilcaddie/shared';

import {agentNameSchema} from './messages.js';

const FALLBACK_NAME = 'agent';
const MAX_NAME_CHARS = 64;

/** The name this process's session goes by: the one the person gave it (LILCADDIE_AGENT), or its harness's. */
export function sessionAgentName(source: string): string {
  const chosen = agentNameSchema.safeParse(readEnv(ENV.agent));
  return chosen.success ? chosen.data : defaultAgentName(source);
}

/** The name a session of this harness goes by where the person gave it none. */
export function defaultAgentName(source: string): string {
  const lowered = source.toLowerCase();
  const harness = HARNESS_IDS.find(id => lowered.includes(id));
  if (harness !== undefined) return harness;
  const made = lowered
    .replace(/[^a-z0-9._:-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, MAX_NAME_CHARS);
  return made === '' ? FALLBACK_NAME : made;
}
