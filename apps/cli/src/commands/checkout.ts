import {
  CHECKOUT_CLAIM_MINUTES,
  loadProject,
  type CheckoutClaim,
} from '@looprig/core';
import {oneLine} from '@looprig/shared';

import {EXIT_OK, text, type Command} from '../command.js';

const NOT_ASKED =
  'This project does not hold a checkout to one session: any number may write here. To have looprig refuse a second writer, set {"checkout": {"oneWriter": true}} in .looprig/config.json.';

function holderLine(claim: CheckoutClaim): string {
  return `Held by session ${oneLine(claim.session)} (${oneLine(claim.harness)}), writing since ${claim.claimedAt}. Its claim runs out at ${claim.expires} unless it writes again.`;
}

export const CHECKOUT_COMMANDS: Readonly<Record<string, Command>> = {
  checkout: {
    usage: 'looprig checkout',
    summary:
      'Say which session holds this checkout, where the project lets one session at a time write (checkout.oneWriter).',
    needs: 'project',
    run: ({io, engine}) => {
      const holder = engine.checkoutHolder();
      if (!loadProject(io.cwd).oneWriter) {
        io.out(NOT_ASKED);
        if (holder !== null) io.out(holderLine(holder));
        return EXIT_OK;
      }
      io.out(
        holder === null
          ? `Nobody holds this checkout: the next session to write a file takes it, and keeps it while it goes on writing (${CHECKOUT_CLAIM_MINUTES} minutes without a write ends it).`
          : holderLine(holder)
      );
      if (holder !== null) {
        io.out(
          'Another session is refused its writes until then. If that session is over: looprig checkout release'
        );
      }
      return EXIT_OK;
    },
  },

  'checkout release': {
    usage: 'looprig checkout release [--note <text>]',
    summary:
      'Human only. End the claim a session has on this checkout, so that the next to write takes it.',
    options: {note: {type: 'string'}},
    needs: 'project',
    humanOnly: true,
    run: ({io, args, engine}) => {
      const held = engine.releaseCheckout(text(args, 'note'));
      io.out(
        held === null
          ? 'Nobody held this checkout: there was no claim to end.'
          : `Ended the claim of session ${oneLine(held.session)} (${oneLine(held.harness)}). The next session to write here takes the checkout.`
      );
      return EXIT_OK;
    },
  },
};
