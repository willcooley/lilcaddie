/**
 * Where a person's own looprig files are kept: what belongs to them on this
 * machine and to no repository. A repository can be written by an agent, or
 * come from a stranger; what decides how much it is trusted is kept here,
 * out of its reach.
 */
import * as os from 'node:os';
import * as path from 'node:path';

import {ENV, readEnv} from './env.js';

/** The person's looprig directory: `LOOPRIG_HOME`, or `~/.looprig`. */
export function userDirectory(): string {
  return readEnv(ENV.home) ?? path.join(os.homedir(), '.looprig');
}
