import {PROJECTS} from './addresses.js';
import type {ClubhouseApi, TicketState} from './clubhouse_api.js';

/** How each state a ticket can be in reads to a person. */
export const TICKET_STATE_WORDS: Readonly<Record<TicketState, string>> = {
  open: 'Open',
  'in progress': 'In progress',
  done: 'Done',
};

/** What stands for the assignee of a ticket given to nobody. */
export const NOBODY = 'Nobody';

/** What is said of an assignee the ticket's project names no longer, after the assignee's address. */
export const NO_LONGER_IN_THE_PROJECT = 'no longer in the project';

/** How many lines of a description its field shows before it scrolls. */
export const DESCRIPTION_ROWS = 6;

/** The most characters a ticket's title has, as the server limits it. */
const LONGEST_TITLE = 200;

/** The most characters a ticket's description has, as the server limits it. */
const LONGEST_DESCRIPTION = 10_000;

/** The most runs a ticket has, as the server limits it. */
export const MOST_RUNS = 200;

const NOT_A_TITLE = `A title has 1 to ${LONGEST_TITLE} characters, on one line, and none that does not show.`;

/**
 * A character a reader would not see: a control or format character, half a surrogate pair, or a separator of lines
 * or of paragraphs. The server refuses the same with `isUnseen` in
 * `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Names.kt`; the two are kept alike by hand.
 */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;

export const NOT_A_DESCRIPTION = `A description has at most ${LONGEST_DESCRIPTION.toLocaleString('en')} characters, and none that does not show but a line break or a tab.`;

/**
 * What a description cannot hold: a control character that lays nothing out, which is any but a line break, the
 * carriage return and a tab, half a surrogate pair, or a carriage return before no line feed. The server refuses the
 * same with `isRefused` and `descriptionIn` in
 * `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketText.kt`; the two are kept alike by
 * hand.
 */
const REFUSED_IN_A_DESCRIPTION = /(?![\n\r\t])\p{Cc}|\p{Cs}|\r(?!\n)/u;

/** Which of the title and the description of a ticket a page refuses before anything is sent. */
export interface RefusedWords {
  readonly title: boolean;
  readonly description: boolean;
}

export const NOTHING_REFUSED: RefusedWords = {title: false, description: false};

/**
 * What a page says where it refuses a title or a description, and the id of that refusal, which describes the field:
 * one id each serves, since a page has one form with them.
 */
export const REFUSALS = {
  title: {id: 'clubhouse-title-refusal', words: NOT_A_TITLE},
  description: {
    id: 'clubhouse-description-refusal',
    words: NOT_A_DESCRIPTION,
  },
} as const;

/** How many characters `text` has as the server counts them: in code points. */
const charactersIn = (text: string): number => Array.from(text).length;

/**
 * The title the server would keep for `text`, which is `text` without the spaces around it; null where the server
 * would refuse it: it is empty, too long, or holds a character a reader would not see, a tab or a line break at an end
 * among them. A space is any space separator, as the server takes it.
 */
export function titleIn(text: string): string | null {
  const title = text.replace(/^\p{Zs}+|\p{Zs}+$/gu, '');
  return title.length === 0 ||
    charactersIn(title) > LONGEST_TITLE ||
    UNSEEN.test(title)
    ? null
    : title;
}

/** Whether the server would take `text` as a description: it is short enough and holds nothing a description cannot. */
export function isDescription(text: string): boolean {
  return (
    charactersIn(text) <= LONGEST_DESCRIPTION &&
    !REFUSED_IN_A_DESCRIPTION.test(text)
  );
}

/** Whether the caller the server last told of may change tickets: a role the server shows projects to. The server decides for each ticket. */
export function mayChangeTickets(api: ClubhouseApi): boolean {
  const role = api.caller()?.role;
  return role !== undefined && PROJECTS.seenBy.includes(role);
}
