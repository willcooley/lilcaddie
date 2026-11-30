/**
 * A record of the calls a local server of looprig's turned away: a hub or an
 * A2A server asked without its token, or by a web page.
 *
 * WHY: a refused call is the one sign that something on this machine is
 * trying a server it has no token for, and without a record nobody sees it.
 *
 * FAILURE DIRECTION: recording never gets in the way of refusing. What
 * cannot be written is dropped, and only so many are written per server:
 * whoever is being refused must not be able to fill the store by asking.
 */
import {LooprigError} from '@looprig/shared';

import {describeFailure} from '../activity/activity.js';
import {logActivity} from '../project/log_activity.js';

/** The most refusals one server records while it runs. */
export const MAX_REFUSALS_RECORDED = 20;

/**
 * Makes the recorder for one server.
 *
 * @param root The project the server serves.
 * @param server What refused, as the activity record names it: `hub`, `a2a`.
 * @returns Called with what was refused and why, once per refusal.
 */
export function refusalRecorder(
  root: string,
  server: string
): (what: string) => void {
  let recorded = 0;
  return what => {
    if (recorded >= MAX_REFUSALS_RECORDED) return;
    recorded += 1;
    const last = recorded === MAX_REFUSALS_RECORDED;
    logActivity(
      root,
      {
        source: 'cli',
        name: `${server}:refused`,
        ok: false,
        ...describeFailure(
          new LooprigError(
            last
              ? `${what} No more of these are recorded until the server is started again.`
              : what,
            {
              code: 'E_INVALID_INPUT',
              hint: 'Something on this machine called this server without what it asks for. If that was not you or an agent of yours, find out what did.',
            }
          )
        ),
        durationMs: 0,
      },
      server
    );
  };
}
