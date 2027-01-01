import {z} from 'zod';

import {
  LilCaddieError,
  UNSEEN,
  characterCount,
  errorChain,
  isLilCaddieError,
  lf,
  nowIso,
  oneLine,
  withoutSecrets,
} from '@lilcaddie/shared';

import {
  stateDirectory,
  type EngineContext,
  type TicketWords,
} from '../engine/context.js';
import {ticketKeyIn} from '../engine/named_ticket.js';
import {checkoutSigner} from '../engine/origin.js';
import type {ClubhouseLinkRow} from '../store/schema.js';
import {readLink} from './deliveries.js';
import {
  SERVER_LIMIT_MS,
  postToServer,
  problemOf,
  unlikeServerReason,
  unreachedReason,
  type ServerAnswer,
} from './link.js';
import {readingMessage, sentSignature} from './messages.js';
import {quoted, readinessOf} from './send.js';

/** Where a checkout reads the words of a ticket. */
const READINGS_PATH = '/api/ticket-readings';
/** The most a ticket holds, in characters as the server counts them. */
const MAX_TITLE_CHARS = 200;
const MAX_DESCRIPTION_CHARS = 10_000;
const EVERY_UNSEEN = new RegExp(UNSEEN, 'gu');
const LINE_ENDS = /[\u2028\u2029]/gu;

/** What a run on a ticket is started with. */
export interface StartingOn {
  readonly goal?: string | undefined;
  readonly ticket?: string | undefined;
  readonly ticketWords?: TicketWords | undefined;
  /** The address of the server the words were read from; none where they were not read. */
  readonly readFrom?: string | undefined;
  /** What the person should be told: why the ticket was not read. */
  readonly warnings: readonly string[];
}

type Reading =
  | {readonly state: 'read'; readonly words: TicketWords; readonly from: string}
  | {readonly state: 'unlinked'}
  | {readonly state: 'not-read'; readonly why: string};

/** Text from a ticket with nothing in it that a reader would not see, and no secret. */
function cleaned(text: string): string {
  const lines = lf(text).replace(LINE_ENDS, '\n');
  return withoutSecrets(lines.replace(EVERY_UNSEEN, ''));
}

const wordsSchema = z.object({
  title: z
    .string()
    .refine(title => characterCount(title) <= MAX_TITLE_CHARS)
    .transform(title => oneLine(cleaned(title)))
    .refine(title => title !== ''),
  description: z
    .string()
    .refine(text => characterCount(text) <= MAX_DESCRIPTION_CHARS)
    .transform(cleaned),
});

/** The words of the ticket `key` in a server's answer, cleaned; null where the answer does not hold them. */
function wordsIn(answer: ServerAnswer, key: string): TicketWords | null {
  const said = wordsSchema.extend({key: z.literal(key)}).safeParse(answer.body);
  if (!said.success) return null;
  const {title, description} = said.data;
  return {title, description};
}

function signedReading(
  ctx: EngineContext,
  link: ClubhouseLinkRow,
  key: string
): string {
  const message = readingMessage({
    server: link.server,
    checkout: link.checkout,
    ticket: key,
    time: nowIso(),
  });
  const signature = sentSignature(
    checkoutSigner(stateDirectory(ctx)).sign(message)
  );
  return JSON.stringify({message, signature});
}

/** Asks the linked server for the words of a ticket. Where nothing may leave this checkout, nothing is sent. */
async function readTicket(ctx: EngineContext, key: string): Promise<Reading> {
  const link = readLink(ctx.store.db);
  if (link === null) return {state: 'unlinked'};
  const readiness = readinessOf(ctx, link);
  if (readiness.state !== 'ready') {
    return {state: 'not-read', why: readiness.why.join(' ')};
  }
  let body: string;
  try {
    body = signedReading(ctx, link, key);
  } catch (error) {
    if (!isLilCaddieError(error)) throw error;
    return {state: 'not-read', why: errorChain(error)};
  }
  const signal = AbortSignal.timeout(SERVER_LIMIT_MS);
  let answer: ServerAnswer;
  try {
    answer = await postToServer(link.server, READINGS_PATH, body, signal);
  } catch (error) {
    const why = unreachedReason(error, signal, SERVER_LIMIT_MS);
    return {state: 'not-read', why};
  }
  if (!answer.ok) {
    const {fromClubhouse, reason} = problemOf(answer);
    const why = fromClubhouse ? `The server said ${quoted(reason)}` : reason;
    return {state: 'not-read', why};
  }
  const words = wordsIn(answer, key);
  if (words === null) {
    const why = unlikeServerReason(answer.status, `the words of ${key}`);
    return {state: 'not-read', why};
  }
  return {state: 'read', words, from: link.server};
}

function refusedWithoutGoal(
  key: string,
  why: string,
  code: 'E_FETCH' | 'E_INVALID_INPUT'
): LilCaddieError {
  return new LilCaddieError(
    `Ticket ${key} was not read, and there is no goal to start with. ${why}`,
    {
      code,
      hint: 'Put that right, or say yourself what the run is for with a goal (`--goal` at the command line). Nothing was started.',
    }
  );
}

/**
 * What to start a run with, given the goal and the ticket's key somebody named. The ticket is read from the server
 * this checkout is linked to, and its title is the goal where none was given. A ticket that is not read leaves the
 * goal that was given, and is refused where there is none.
 */
export async function startingOn(
  ctx: EngineContext,
  asked: {
    readonly goal?: string | undefined;
    readonly ticket?: string | undefined;
  }
): Promise<StartingOn> {
  if (asked.ticket === undefined) return {goal: asked.goal, warnings: []};
  const ticket = ticketKeyIn(asked.ticket);
  const goal = asked.goal?.trim() === '' ? undefined : asked.goal;
  const reading = await readTicket(ctx, ticket);
  switch (reading.state) {
    case 'read':
      return {
        goal: goal ?? reading.words.title,
        ticket,
        ticketWords: reading.words,
        readFrom: reading.from,
        warnings: [],
      };
    case 'unlinked':
      if (goal !== undefined) return {goal, ticket, warnings: []};
      throw refusedWithoutGoal(
        ticket,
        'This checkout is not linked to a Clubhouse server.',
        'E_INVALID_INPUT'
      );
    case 'not-read':
      if (goal === undefined) {
        throw refusedWithoutGoal(ticket, reading.why, 'E_FETCH');
      }
      return {
        goal,
        ticket,
        warnings: [
          `Ticket ${ticket} was not read, so the run has its key and the goal alone. ${reading.why}`,
        ],
      };
  }
}
