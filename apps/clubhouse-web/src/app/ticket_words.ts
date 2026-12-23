import {PROJECTS} from './addresses.js';
import type {Caller, ListedTicket, TicketState} from './clubhouse_api.js';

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

export const NOT_A_TITLE = `A title has 1 to ${LONGEST_TITLE} characters, on one line.`;

export const NOT_A_DESCRIPTION = `A description has at most ${LONGEST_DESCRIPTION.toLocaleString('en')} characters.`;

/** How many characters `text` has as the server counts them: in code points. */
const charactersIn = (text: string): number => Array.from(text).length;

/**
 * The title the server would keep for `text`, which is `text` without the spaces around it; null where it is empty
 * or too long. A space is any space separator, as the server takes it. The server alone refuses a character a reader
 * would not see, a tab or a line break at an end among them.
 */
export function titleIn(text: string): string | null {
  const title = text.replace(/^\p{Zs}+|\p{Zs}+$/gu, '');
  return title.length === 0 || charactersIn(title) > LONGEST_TITLE
    ? null
    : title;
}

/** Whether `text` is short enough for a description; the server alone refuses a control character in it. */
export function isDescription(text: string): boolean {
  return charactersIn(text) <= LONGEST_DESCRIPTION;
}

/** Whether `caller`, as the server last told of them, may change tickets: a role the server shows projects to. The server decides for each ticket. */
export const mayChangeTickets = (caller: Caller | null): boolean =>
  caller !== null && PROJECTS.seenBy.includes(caller.role);

/** Whom a list names as overseeing a ticket, saying so where the ticket's project names them no longer. */
export function overseerWordsOf(
  ticket: Pick<ListedTicket, 'assignee' | 'assigneeInProject'>
): string {
  if (ticket.assignee === null) return NOBODY;
  return ticket.assigneeInProject
    ? ticket.assignee
    : `${ticket.assignee} (${NO_LONGER_IN_THE_PROJECT})`;
}
