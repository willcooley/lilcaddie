import {z} from 'zod';

import {
  LilCaddieError,
  oneLine,
  withoutSecrets,
  type RunId,
} from '@lilcaddie/shared';

import {
  runStartPayload,
  ticketWordsSchema,
  type EngineContext,
  type TicketWords,
} from './context.js';

/** A ticket's key: `T-` and a whole number from 1 to 999,999,999, with no leading zero. */
const TICKET_KEY = /^T-[1-9][0-9]{0,8}$/;

/** What a key looks like, in words. The hint of `ticketKeyIn` and what `loop_start` says of `ticket` are made of it; the guide's row for `start`, which the page bundles for a browser, writes the same words out and a test holds them to it. */
export const TICKET_KEY_FORM =
  '`T-` and a whole number from 1 to 999999999 with no leading zero';

const MAX_SHOWN_CHARS = 40;

const startedSchema = z.object({
  ticket: z.string().regex(TICKET_KEY),
  // Words that cannot be read take nothing from the key.
  ticketWords: ticketWordsSchema.nullable().default(null).catch(null),
});

/** The text as a ticket's key; a text of any other form is refused. */
export function ticketKeyIn(text: string): string {
  if (TICKET_KEY.test(text)) return text;
  throw new LilCaddieError(
    `"${oneLine(withoutSecrets(text)).slice(0, MAX_SHOWN_CHARS)}" is not a ticket's key.`,
    {
      code: 'E_INVALID_INPUT',
      hint: `A key is ${TICKET_KEY_FORM} and nothing around it, such as T-12. Nothing was started.`,
    }
  );
}

export interface NamedTicket {
  readonly ticket: string | null;
  readonly ticketWords: TicketWords | null;
}

export const NO_TICKET: NamedTicket = {ticket: null, ticketWords: null};

/** The key of the ticket a run names and the words that were read of it, as its start recorded them. */
export function namedTicket(ctx: EngineContext, runId: RunId): NamedTicket {
  const payload = startedSchema.safeParse(runStartPayload(ctx.store.db, runId));
  return payload.success ? payload.data : NO_TICKET;
}
