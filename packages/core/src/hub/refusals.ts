import {LilCaddieError} from '@lilcaddie/shared';

import {describeFailure} from '../activity/activity.js';
import {logActivity} from '../project/log_activity.js';

export const MAX_REFUSALS_RECORDED = 20;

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
          new LilCaddieError(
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
