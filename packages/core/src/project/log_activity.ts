import {errorChain, firstLine, isLilCaddieError} from '@lilcaddie/shared';

import {recordActivity, type ActivityInput} from '../activity/activity.js';
import {joinLiveRun, type RunSessionInput} from '../engine/run_sessions.js';
import {openStore} from '../store/store.js';
import {findProjectRoot, resolveStoreFile} from './locate.js';

const MAX_ERROR_CHARS = 500;

export type LogOutcome =
  | {readonly recorded: true}
  | {
      readonly recorded: false;
      readonly noProject: boolean;
      readonly problem: string;
    };

/**
 * Records a call in the activity log. Where `joins` names a session, it is also noted, in the same change,
 * as having worked on the live run.
 */
export function logActivity(
  start: string,
  input: ActivityInput,
  actor: string,
  joins?: RunSessionInput
): LogOutcome {
  let storeFile: string;
  try {
    storeFile = resolveStoreFile(findProjectRoot(start));
  } catch (error) {
    return {
      recorded: false,
      noProject: isLilCaddieError(error, 'E_NOT_INITIALIZED'),
      problem: firstLine(errorChain(error), MAX_ERROR_CHARS),
    };
  }
  try {
    const store = openStore(storeFile);
    try {
      store.write(tx => {
        recordActivity(tx, input, actor);
        if (joins !== undefined) joinLiveRun(tx, joins, actor);
      });
    } finally {
      store.close();
    }
    return {recorded: true};
  } catch (error) {
    return {
      recorded: false,
      noProject: false,
      problem: firstLine(errorChain(error), MAX_ERROR_CHARS),
    };
  }
}
