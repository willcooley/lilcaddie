/** What the tests of the Board share: tickets as the server gives them, and what the Board shows of them. */
import {act} from 'react';

import {done, openPage, type OpenPage, settled} from './page.js';
import {pressableIn, nameOf, textOf, textsOf} from './page_parts.js';
import type {StandInServer} from './server.js';

export const LIST = '/api/tickets';
export const PROJECTS = '/api/projects';

export const SERVER_FAILED = {
  status: 500,
  statusText: 'Internal Server Error',
};
export const NO_CONTENT = {status: 204, statusText: 'No Content'};
export const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

/** When every ticket and run of these tests was last heard of. */
const AT = '2026-12-01T10:00:00Z';

/** What the server answers `GET /api/session` with once an administrator signed in with a company account. */
export const ADMINISTRATOR = {
  way: 'company',
  caller: {role: 'administrator', name: 'Grace Hopper', account: false},
};

/** What a server that takes keys answers `GET /api/session` with once the reader's key signed in. */
export const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

/** A run as the list of tickets gives it with the ticket it is the latest run of. */
export const runOf = (
  id: string,
  state: string,
  mark = 'verified'
): object => ({
  checkout: 'c_1',
  repository: 'acme/shop',
  id,
  loop: 'feature',
  state,
  mark,
  receivedAt: AT,
  checkedAt: AT,
});

/** A ticket of the project Shop, given to nobody, as the list of tickets gives it. */
export const listed = (
  key: string,
  title: string,
  state: string,
  latestRun: object | null = null
): object => ({
  key,
  title,
  state,
  assignee: null,
  assigneeInProject: false,
  project: {id: 'p_1', name: 'Shop'},
  changedAt: AT,
  latestRun,
});

/** A ticket nobody has started. */
export const stock = listed('T-7', 'Count the stock', 'open');
/** A ticket an agent's run is under way on. */
export const till = listed(
  'T-12',
  'Fix the till',
  'in progress',
  runOf('r_12', 'active')
);
/** A ticket whose run completed, which waits to be accepted. */
export const hinges = listed(
  'T-5',
  'Oil the hinges',
  'in progress',
  runOf('r_5', 'completed')
);
/** A ticket a person accepted, whose run's record is verified. */
export const sign = listed(
  'T-3',
  'Paint the sign',
  'done',
  runOf('r_3', 'completed')
);

/** One ticket in each column, with no further page. */
export const tickets = {tickets: [till, stock, hinges, sign], next: null};

/** A project as the list of projects gives it. */
export const projectOf = (id: string, name: string): object => ({
  id,
  name,
  repositories: [],
  people: ['ada@example.com'],
  latestRuns: [],
  attention: [],
});

/** The two projects a ticket can be made in. */
export const projects = {
  projects: [projectOf('p_1', 'Shop'), projectOf('p_2', 'Tools')],
};

/** A ticket as its own address gives it, with `runs` on it, the most recently received first. */
export const ticketOf = (
  key: string,
  title: string,
  state: string,
  runs: readonly object[]
): object => ({
  key,
  title,
  description: 'It squeaks.',
  state,
  assignee: 'ada@example.com',
  assigneeInProject: true,
  project: {id: 'p_1', name: 'Shop'},
  madeBy: 'grace@example.com',
  madeAt: AT,
  changedAt: AT,
  version: 1,
  runs,
});

/** A run's record as the server gives it, with the phases it has entered. */
export const recordOf = (phases: readonly object[]): object => ({
  id: 'r_1',
  loop: 'feature',
  state: 'active',
  mark: 'verified',
  receivedAt: AT,
  checkedAt: AT,
  level: 'results',
  goal: 'Fix the till',
  phases,
  tickets: [],
});

/** The record of a run that has entered no phase, for which a card shows no bar. */
const NO_PHASE_YET = recordOf([]);

const RECORD_ASKED = 'GET /api/checkouts/';

/** Answers with `record` every request the cards have made for the record of a run, and gives the addresses they asked, in order. */
export async function recordsAnswered(
  server: StandInServer,
  record: object = NO_PHASE_YET
): Promise<string[]> {
  const asked = server
    .requests()
    .filter(each => each.startsWith(RECORD_ASKED))
    .map(each => each.slice('GET '.length));
  await done(() => {
    for (const address of new Set(asked)) {
      for (const each of server.match(address)) each.flush(record);
    }
  });
  return asked;
}

/** The requests that change something and wait for an answer, each as its method and address. */
export const changesAsked = (server: StandInServer): string[] =>
  server.requests().filter(each => !each.startsWith('GET '));

/** How a test opens the Board, where it is not as an administrator of two projects at `/board`. */
interface Opening {
  readonly session?: object;
  /** What the server answers the request for the projects with; null where the page makes none. */
  readonly projects?: object | null;
  readonly path?: string;
  readonly address?: string;
  /** What the server answers each request for the record of a run with. */
  readonly record?: object;
}

/** Opens the Board and answers its request for the projects, leaving the one for the list of tickets to the test. */
export async function openUnlisted({
  session = ADMINISTRATOR,
  projects: choice = projects,
  path = '/board',
}: Opening = {}): Promise<OpenPage> {
  const open = await openPage(path, {session});
  if (choice !== null) await open.answer(PROJECTS, choice);
  return open;
}

/** Opens the Board and answers all it asks for: the list of tickets, the projects, and the records of its cards' runs. */
export async function openBoard(
  list: object,
  opening: Opening = {}
): Promise<OpenPage> {
  const open = await openUnlisted(opening);
  await open.answer(opening.address ?? LIST, list);
  await recordsAnswered(open.server, opening.record);
  return open;
}

/** The page itself, without the frame around it. */
export function page(): HTMLElement {
  const found = document.querySelector('main');
  if (found === null) throw new Error('No page is shown.');
  return found;
}

/** What each button of the page is named, in order. */
export const buttonsNamed = (within: ParentNode): string[] =>
  pressableIn(within).map(nameOf);

/** The one button within `within` of that name. */
export function buttonNamed(
  within: ParentNode,
  name: string
): HTMLButtonElement {
  const [found, ...others] = pressableIn(within).filter(
    each => nameOf(each) === name
  );
  if (found === undefined || others.length > 0) {
    throw new Error(`Not one button is named "${name}".`);
  }
  return found;
}

export const pressed = async (button: HTMLElement): Promise<void> =>
  done(() => {
    button.click();
  });

/** What every alert on the page says, in order. */
export const alerts = (): string[] => textsOf(page(), '[role=alert]');

/** What the page says has happened, in order: each of its status lines that says anything. */
export const statuses = (): string[] => textsOf(page(), '[role=status]');

/** The columns of the Board, in order. */
export const columns = (): HTMLElement[] => [
  ...page().querySelectorAll<HTMLElement>('[data-board-column]'),
];

/** How a column is named: by its heading. */
export function nameOfColumn(column: HTMLElement): string {
  const heading = document.getElementById(
    column.getAttribute('aria-labelledby') ?? ''
  );
  if (heading === null) throw new Error('A column has no name.');
  return textOf(heading);
}

export function column(name: string): HTMLElement {
  const found = columns().find(each => nameOfColumn(each) === name);
  if (found === undefined) throw new Error(`No column is named "${name}".`);
  return found;
}

const keysIn = (within: ParentNode): string[] =>
  [...within.querySelectorAll<HTMLElement>('[data-board-card]')].map(
    each => each.dataset['boardCard'] ?? ''
  );

/** The keys of the cards in the column named `name`, from the top. */
export const cardsIn = (name: string): string[] => keysIn(column(name));

/** Where every ticket stands: each column's name with the keys of its cards, in order. */
export const standing = (): Array<[string, string[]]> =>
  columns().map(each => [nameOfColumn(each), keysIn(each)]);

/** The card of the ticket under `key`. */
export function card(key: string): HTMLElement {
  const found = page().querySelector<HTMLElement>(`[data-board-card="${key}"]`);
  if (found === null) throw new Error(`No card shows ${key}.`);
  return found;
}

/** The button on a card that says its ticket's title and opens it at the side. */
export function titleOf(key: string): HTMLButtonElement {
  const found = card(key).querySelector<HTMLButtonElement>(
    'button[aria-haspopup=dialog]'
  );
  if (found === null) throw new Error(`The card of ${key} has no title.`);
  return found;
}

/** What each paragraph of a card says, in order. */
export const paragraphsOf = (key: string): string[] => textsOf(card(key), 'p');

/** Presses a key with the focus on `on`, as a browser tells the page of it. */
export async function keyPressed(
  key: string,
  on: Element = document.body,
  held: KeyboardEventInit = {}
): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...held,
  });
  await done(() => {
    on.dispatchEvent(event);
  });
  return event;
}

export async function focused(on: HTMLElement): Promise<void> {
  act(() => {
    on.focus();
  });
  await settled();
}

const itemsOfTheMenu = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=menuitem]'),
];

/** What each item of the open menu says, in order. A menu is shown over the page, outside it. */
export const menuItems = (): string[] => itemsOfTheMenu().map(textOf);

export const itemsSwitchedOff = (): boolean[] =>
  itemsOfTheMenu().map(item => item.getAttribute('aria-disabled') === 'true');

/** Opens the Move menu on the card of `key`. */
export const moveMenuOpened = async (key: string): Promise<void> =>
  pressed(buttonNamed(card(key), `Move ${key}`));

/** Opens the Move menu on the card of `key` and chooses the item that says `item`. */
export async function moved(key: string, item: string): Promise<void> {
  await moveMenuOpened(key);
  const found = itemsOfTheMenu().find(candidate => textOf(candidate) === item);
  if (found === undefined) throw new Error(`No menu item says "${item}".`);
  await pressed(found);
}

/** Every dialog that is open. A dialog is shown over the page, outside it. */
export const dialogs = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=dialog]'),
];

/** The one dialog that is open. */
export function dialogShown(): HTMLElement {
  const [found, ...others] = dialogs();
  if (found === undefined || others.length > 0) {
    throw new Error(`${dialogs().length} dialogs are open, not one.`);
  }
  return found;
}

/** Opens the panel of the ticket under `key` from its card. */
export async function lookedAt(key: string): Promise<HTMLElement> {
  await focused(titleOf(key));
  await pressed(titleOf(key));
  return dialogShown();
}

/** Opens the panel of T-5, whose latest run completed, and answers what it asks the server for. */
export async function hingesLookedAt(
  open: OpenPage,
  runs: readonly object[] = [runOf('r_5', 'completed')]
): Promise<HTMLElement> {
  const panel = await lookedAt('T-5');
  await open.answer(
    '/api/tickets/T-5',
    ticketOf('T-5', 'Oil the hinges', 'in progress', runs)
  );
  await recordsAnswered(
    open.server,
    recordOf([{name: 'plan', checks: [{name: 'doc-complete', passed: true}]}])
  );
  return panel;
}

/** Stands in for what a browser carries with a drag, which jsdom has none of. */
export class Carried {
  dropEffect = 'none';
  effectAllowed = 'all';
  private readonly held = new Map<string, string>();

  get types(): readonly string[] {
    return [...this.held.keys()];
  }

  setData(kind: string, data: string): void {
    this.held.set(kind, data);
  }

  getData(kind: string): string {
    return this.held.get(kind) ?? '';
  }
}

/** Tells `on` of a step of a drag that carries `carried`, and gives the event as the page left it. */
export async function dragTold(
  step: 'dragstart' | 'dragover' | 'drop' | 'dragend',
  on: HTMLElement,
  carried: Carried
): Promise<Event> {
  const event = new Event(step, {bubbles: true, cancelable: true});
  Object.defineProperty(event, 'dataTransfer', {value: carried});
  await done(() => {
    on.dispatchEvent(event);
  });
  return event;
}

/**
 * Drags the card of `key` to the column named `name` and lets go of it there, and says whether it was dropped. As in
 * a browser, a card that is not draggable is not taken up, and nothing is dropped where the page took no notice of
 * what was over it.
 */
export async function dragged(key: string, name: string): Promise<boolean> {
  const from = card(key);
  if (from.getAttribute('draggable') !== 'true') return false;
  const carried = new Carried();
  await dragTold('dragstart', from, carried);
  const over = await dragTold('dragover', column(name), carried);
  if (over.defaultPrevented) await dragTold('drop', column(name), carried);
  if (from.isConnected) await dragTold('dragend', from, carried);
  return over.defaultPrevented;
}
