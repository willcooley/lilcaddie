import {errorChain, firstLine, isLilCaddieError} from '@lilcaddie/shared';

import {recordActivity, type ActivityInput} from '../activity/activity.js';
import {
  joinLiveRun,
  keepRunLease,
  type SessionAtWork,
} from '../engine/run_sessions.js';
import {keepCheckout} from '../work/checkout.js';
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
 * Records a call in the activity log. Where `heard` names a session, in the same change it is noted as having
 * worked on the live run where its call did, and the leases it holds on the run and the checkout are kept.
 */
export function logActivity(
  start: string,
  input: ActivityInput,
  actor: string,
  heard?: SessionAtWork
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
        if (heard === undefined) return;
        if (heard.works) joinLiveRun(tx, heard, actor);
        keepRunLease(tx, heard, actor);
        keepCheckout(tx, {actor, session: heard.session});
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
