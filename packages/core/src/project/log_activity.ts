/**
 * Records a call for the project a directory belongs to.
 *
 * This is the entry point the interface layers use. It lives with project
 * loading, not with the activity record itself, because it has to find a
 * project and open its store — and it does that without loading any
 * definition, so a call is recorded even when the definitions are broken.
 *
 * FAILURE DIRECTION: recording never changes the outcome of the call it
 * records. `logActivity` does not throw; it reports what went wrong so the
 * caller can say so.
 */
import {errorChain, firstLine, isLooprigError} from '@looprig/shared';

import {recordActivity, type ActivityInput} from '../activity/activity.js';
import {openStore} from '../store/store.js';
import {findProjectRoot, resolveStoreFile} from './locate.js';

const MAX_ERROR_CHARS = 500;

/** What became of an attempt to record a call. */
export type LogOutcome =
  | {readonly recorded: true}
  | {
      readonly recorded: false;
      /** True when there is simply no project to record into. */
      readonly noProject: boolean;
      readonly problem: string;
    };

/**
 * Records one call for the project at or above `start`, opening the store on
 * its own so that a call is recorded even when the project's definitions are
 * broken — which is exactly when an error most needs recording.
 *
 * Never throws. Recording must not change the outcome of the call it records.
 */
export function logActivity(
  start: string,
  input: ActivityInput,
  actor: string
): LogOutcome {
  let storeFile: string;
  try {
    storeFile = resolveStoreFile(findProjectRoot(start));
  } catch (error) {
    return {
      recorded: false,
      noProject: isLooprigError(error, 'E_NOT_INITIALIZED'),
      problem: firstLine(errorChain(error), MAX_ERROR_CHARS),
    };
  }
  try {
    const store = openStore(storeFile);
    try {
      store.write(tx => recordActivity(tx, input, actor));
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
