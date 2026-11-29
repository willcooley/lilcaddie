/**
 * The agent name a harness session goes by.
 *
 * A session sends through the MCP server and is handed its messages by a
 * hook. Those are two processes that know the harness by different names
 * (the MCP client calls itself `claude-code`; the hook is told `claude`), and
 * a reply only arrives if both come to the same answer. So both ask here.
 */
import {ENV, HARNESS_IDS, readEnv} from '@looprig/shared';

import {agentNameSchema} from './messages.js';

/** The name used when nothing better can be made of what was given. */
const FALLBACK_NAME = 'agent';
/** The longest an agent name may be; see {@link agentNameSchema}. */
const MAX_NAME_CHARS = 64;

/**
 * The name the session described by `source` sends and listens as.
 *
 * In order: `LOOPRIG_AGENT` when it is set to a valid agent name; the
 * harness's own id (`claude`, `codex`, `gemini`, `opencode`) when `source`
 * names one, as an MCP client's name usually does; otherwise `source` itself,
 * lower-cased, with anything an agent name cannot hold turned into `-`.
 *
 * An invalid `LOOPRIG_AGENT` is passed over, not refused: this is read
 * inside hooks, which must never stop an agent over a setting.
 *
 * @param source A harness id, or the name an MCP client gave itself.
 */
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
