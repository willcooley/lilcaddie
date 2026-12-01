import * as os from 'node:os';
import * as path from 'node:path';

import {ENV, readEnv} from './env.js';

export function userDirectory(): string {
  return readEnv(ENV.home) ?? path.join(os.homedir(), '.lilcaddie');
}
