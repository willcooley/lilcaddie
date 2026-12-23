/** What the tests of the list of tickets, the queue and the dialogs share: who looks, what the server gives, and how to read what is shown. */
import {expect, vi} from 'vitest';

import {done, settled} from './page.js';
import {
  pressableIn,
  buttonSaying,
  nameOf,
  textOf,
  textsOf,
  typeIn,
} from './page_parts.js';

export const LIST = '/api/tickets';
export const MAKING = {method: 'POST', url: LIST};

export const SERVER_FAILED = {
  status: 500,
  statusText: 'Internal Server Error',
};
export const CONFLICT = {status: 409, statusText: 'Conflict'};
export const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

/** What the server says once an administrator signed in with a company account. */
export const ADMINISTRATOR = {
  way: 'company',
  caller: {role: 'administrator', name: 'Grace Hopper', account: false},
};
export const MEMBER = {
  way: 'company',
  caller: {role: 'member', name: 'Ada Lovelace', account: false},
};
/** What a server that takes keys says once the reader's key signed in. */
export const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

/** A ticket of the project Shop, as the list of tickets gives it. */
export const listed = (
  key: string,
  title: string,
  state: string,
  assignee: string | null = null
): object => ({
  key,
  title,
  state,
  assignee,
  assigneeInProject: assignee !== null,
  project: {id: 'p_1', name: 'Shop'},
});

const projectOf = (id: string, name: string): object => ({
  id,
  name,
  repositories: [],
  people: ['ada@example.com'],
  latestRuns: [],
  attention: [],
});

export const TOOLS_ALONE = {projects: [projectOf('p_2', 'Tools')]};
export const SHOP_AND_TOOLS = {
  projects: [projectOf('p_1', 'Shop'), projectOf('p_2', 'Tools')],
};
export const NO_PROJECTS = {projects: []};

/** What every alert within `within` says, in order. */
export const alertsIn = (within: ParentNode): string[] =>
  textsOf(within, '[role=alert]');

/** What `within` says has happened, in order. */
export const statusesIn = (within: ParentNode): string[] =>
  textsOf(within, '[role=status]');

/** What each button within `within` is named, in order. */
export const buttonsIn = (within: ParentNode): string[] =>
  pressableIn(within).map(nameOf);

/** What each link that `selector` finds says and where it leads, in order. */
export const linksIn = (
  within: ParentNode,
  selector = 'a'
): Array<[string, string | null]> =>
  [...within.querySelectorAll(selector)].map(link => [
    textOf(link),
    link.getAttribute('href'),
  ]);

/** Presses the button that shows `label`, which takes the focus as in a browser. */
export async function press(within: ParentNode, label: string): Promise<void> {
  await done(() => {
    const pressed = buttonSaying(within, label);
    pressed.focus();
    pressed.click();
  });
}

/** Every dialog that is open. A dialog is drawn beside the page, in the document's body. */
export const dialogs = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=dialog]'),
];

/** Waits until no dialog is open: one goes a frame or two after it is closed. */
export const noDialog = async (): Promise<void> =>
  vi.waitFor(async () => {
    await settled();
    expect(dialogs()).toEqual([]);
  });

/** Waits until what `wanted` finds holds the focus, which a dialog moves a frame or two after it opens or closes. */
export const focusReaches = async (
  wanted: () => Element | null
): Promise<void> =>
  vi.waitFor(async () => {
    await settled();
    expect(document.activeElement).toBe(wanted());
  });

/** The one dialog that is open. */
export function dialog(): HTMLElement {
  const [only, ...others] = dialogs();
  if (only === undefined || others.length > 0) {
    throw new Error(`${dialogs().length} dialogs are open, and not one.`);
  }
  return only;
}

export const till = listed(
  'T-12',
  'Fix the till',
  'in progress',
  'ada@example.com'
);
export const stock = listed('T-7', 'Count the stock', 'open');
/** The one of the three tickets that is of the project Tools. */
export const sign = {
  ...listed('T-3', 'Paint the sign', 'done', 'grace@example.com'),
  project: {id: 'p_2', name: 'Tools'},
};

/** Three tickets of two projects, newest key first, with no further page. */
export const THREE_TICKETS = {tickets: [till, stock, sign], next: null};

const SEARCH = 'Search by title or key';

/** The Tickets page as a reader finds it, in place of the frame around it. */
export function ticketsPageIn(root: ParentNode): HTMLElement {
  const found = root.querySelector('main');
  if (found === null) throw new Error('No page is shown.');
  return found;
}

/** The keys of the tickets the table within `within` lists, in order. */
export const keysIn = (within: ParentNode): string[] =>
  textsOf(within, 'tbody td[data-label=Ticket] .font-mono');

/** Types `text` in the search and sends it, as Enter does. */
export async function seek(within: ParentNode, text: string): Promise<void> {
  await done(() => {
    typeIn(searchField(within), text);
  });
  await done(() => {
    searchField(within).form?.requestSubmit();
  });
}

/** The field the tickets are searched by, which is named by its own label and shows none. */
export function searchField(within: ParentNode): HTMLInputElement {
  const found = within.querySelector(`input[aria-label="${SEARCH}"]`);
  if (!(found instanceof HTMLInputElement)) {
    throw new Error('Nothing takes a search.');
  }
  return found;
}
