import type {
  ClubhouseApi,
  ListedTicket,
  RunEverywhere,
  TicketState,
} from './clubhouse_api.js';

/** The columns of the Board, in the order work moves through them. */
export const BOARD_COLUMNS = ['ready', 'working', 'needs you', 'done'] as const;

export type BoardColumn = (typeof BOARD_COLUMNS)[number];

/** How each column is named to a person. */
export const COLUMN_WORDS: Readonly<Record<BoardColumn, string>> = {
  ready: 'Ready',
  working: 'Agent working',
  'needs you': 'Needs you',
  done: 'Done',
};

/** What each column holds, in one sentence under its name. */
export const COLUMN_SAYS: Readonly<Record<BoardColumn, string>> = {
  ready: 'Written down, and no agent has started on it.',
  working: 'An agent’s run is under way.',
  'needs you': 'The work stopped for a person to look.',
  done: 'A person accepted the work.',
};

/** What a column says where it holds no ticket. */
export const COLUMN_EMPTY: Readonly<Record<BoardColumn, string>> = {
  ready: 'Nothing is waiting to be started.',
  working: 'No agent is at work. Hand a ticket from Ready to an agent.',
  'needs you': 'Nothing waits for you.',
  done: 'Nothing has been accepted yet.',
};

/**
 * The state a ticket is given when it is put in a column. None for Needs you: a ticket comes there by what its
 * latest run says, and is put there by nobody.
 */
export const STATE_OF_COLUMN: Readonly<
  Record<BoardColumn, TicketState | null>
> = {
  ready: 'open',
  working: 'in progress',
  'needs you': null,
  done: 'done',
};

/** What says where a ticket stands: its state and its latest run. */
export type Standing = Pick<ListedTicket, 'state' | 'latestRun'>;

/** Why a ticket whose work is under way waits for a person, by what its latest run says; null where it does not. */
export function whyItNeedsYou(ticket: Standing): string | null {
  const run = ticket.latestRun;
  if (ticket.state !== 'in progress' || run === null) return null;
  if (run.mark === 'not verified') {
    return 'The record of its latest run could not be verified.';
  }
  switch (run.state) {
    case 'escalated':
      return 'Its run is waiting for a person.';
    case 'failed':
      return 'Its run failed.';
    case 'aborted':
      return 'Its run was aborted.';
    case 'completed':
      return 'Its run completed. Look at what it did, then accept it as done or send it back.';
    case 'active':
    case 'paused':
      return null;
  }
}

/** Whether a ticket's latest run ended well, so that all that is left is for a person to accept it. */
export function isReadyToAccept(ticket: Standing): boolean {
  return (
    ticket.state === 'in progress' &&
    ticket.latestRun?.state === 'completed' &&
    ticket.latestRun.mark !== 'not verified'
  );
}

/** How long after its latest record an active run is said not to be heard from. */
const QUIET_AFTER_MS = 4 * 60 * 60_000;

/** Whether a run said to be active has sent no record for more than 4 hours by `now`, the time at the server: its agent may have stopped. Never where the time is not known. */
export function isNotHeardFrom(
  {state, receivedAt}: Pick<RunEverywhere, 'state' | 'receivedAt'>,
  now: string | null
): boolean {
  return (
    state === 'active' &&
    now !== null &&
    Date.parse(now) - Date.parse(receivedAt) > QUIET_AFTER_MS
  );
}

/** What is said of a ticket marked as under way that no run names. */
const UNDER_WAY_WITHOUT_A_RUN =
  'It is marked as under way, and no run names it yet.';

/** Where a ticket stands, as a page says it of one ticket. */
export interface Stands {
  readonly column: BoardColumn;
  readonly name: string;
  readonly says: string;
  readonly readyToAccept: boolean;
}

/** Where a ticket stands as the Board would place it, with one sentence of why. */
export function standingOf(ticket: Standing): Stands {
  const column = columnOf(ticket);
  const says =
    column === 'working' && ticket.latestRun === null
      ? UNDER_WAY_WITHOUT_A_RUN
      : (whyItNeedsYou(ticket) ?? COLUMN_SAYS[column]);
  return {
    column,
    name: COLUMN_WORDS[column],
    says,
    readyToAccept: isReadyToAccept(ticket),
  };
}

/** The column a ticket stands in: by its state, and among those under way by whether its latest run asks for a person. */
export function columnOf(ticket: Standing): BoardColumn {
  switch (ticket.state) {
    case 'open':
      return 'ready';
    case 'done':
      return 'done';
    case 'in progress':
      return whyItNeedsYou(ticket) === null ? 'working' : 'needs you';
  }
}

/** How many pages of tickets the Board and Needs you read at most: the newest 500. */
const MOST_PAGES = 5;

/** The tickets two pages lay out whole, and whether the server holds older ones that were not read. */
export interface EveryTicket {
  readonly tickets: readonly ListedTicket[];
  readonly olderLeftOut: boolean;
}

/** Reads the tickets of one project, or of every project the caller is shown, page after page up to {@link MOST_PAGES}. */
export async function everyTicket(
  api: ClubhouseApi,
  project: string | undefined
): Promise<EveryTicket> {
  const tickets: ListedTicket[] = [];
  let after: string | undefined = undefined;
  for (let page = 0; page < MOST_PAGES; page++) {
    const read = await api.tickets(project, after);
    tickets.push(...read.tickets);
    if (read.next === null) return {tickets, olderLeftOut: false};
    after = read.next;
  }
  return {tickets, olderLeftOut: true};
}

/** What to type in a checkout to have an agent work on a ticket: the run it starts names the ticket by its key, and lilcaddie reads there what the ticket asks for. */
export function commandToStartOn(key: string): string {
  return `lilcaddie start feature --ticket ${key}`;
}
