import {ENV, HARNESS_IDS, readEnv} from '@lilcaddie/shared';

import {agentNameSchema} from './messages.js';

const FALLBACK_NAME = 'agent';
const MAX_NAME_CHARS = 64;

export function sessionAgentName(source: string): string {
  const chosen = agentNameSchema.safeParse(readEnv(ENV.agent));
  if (chosen.success) return chosen.data;
  const lowered = source.toLowerCase();
  const harness = HARNESS_IDS.find(id => lowered.includes(id));
  if (harness !== undefined) return harness;
  const made = lowered
    .replace(/[^a-z0-9._:-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, MAX_NAME_CHARS);
  return made === '' ? FALLBACK_NAME : made;
}
