import type {
  TicketActivity,
  TicketActivityKind,
} from '../../api/clubhouse_api.js';

type Entry = TicketActivity['activity'][number];

/** What stands for whoever did something where the record of use names nobody and no run did it. */
const SOMEBODY = 'Somebody';

/** What a run that named the ticket did by itself, where the record of use names nobody for it. */
const BY_A_RUN: Readonly<Partial<Record<TicketActivityKind, string>>> = {
  'ticket-changed':
    'A run that names this ticket started, which moved it to In progress.',
  'ticket-run-added': 'A run that names this ticket was listed on it',
};

const BY_A_PERSON: Readonly<Record<TicketActivityKind, string>> = {
  'ticket-made': 'made the ticket.',
  'ticket-changed': 'changed its words or its state.',
  'ticket-assigned': 'changed whom it is given to.',
  'ticket-run-added': 'added a run',
  'ticket-run-removed': 'removed a run',
};

/** Which run a row of the record of use is about, as the record says it after the ticket's key; none for other rows. */
function runIn(entry: Entry): string {
  const said = /^[^,]+, (run .+)$/.exec(entry.what);
  return said === null ? '.' : `: ${said[1]}.`;
}

const ABOUT_A_RUN: ReadonlySet<TicketActivityKind> = new Set([
  'ticket-run-added',
  'ticket-run-removed',
]);

/** One row of a ticket's activity in a sentence: who did what, and to which run where it was to one. */
export function activityWords(entry: Entry): string {
  const run = ABOUT_A_RUN.has(entry.kind) ? runIn(entry) : '';
  const byARun = entry.who === null ? BY_A_RUN[entry.kind] : undefined;
  if (byARun !== undefined) return `${byARun}${run}`;
  return `${entry.who ?? SOMEBODY} ${BY_A_PERSON[entry.kind]}${run}`;
}
