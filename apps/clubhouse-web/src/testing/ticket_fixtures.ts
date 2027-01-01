/** The page of the ticket T-12 as its tests open it, answer it and read it. */
import axe from 'axe-core';
import {choicesOf, choose} from './chooser.js';

import {vi} from 'vitest';

import {done, openPage, settled, type OpenPage} from './page.js';
import {
  pressableIn,
  controlsIn,
  descriptionOf,
  nameOf,
  textOf,
  textsOf,
  typeInto,
} from './page_parts.js';
import type {AnswerStatus} from './server.js';

export const TICKET = '/api/tickets/T-12';
export const ASSIGNEE = `${TICKET}/assignee`;
export const STATE = `${TICKET}/state`;
export const DELETION = `${TICKET}/deletion`;
export const RUNS = `${TICKET}/runs`;
export const ADDABLE = `${TICKET}/runs/addable`;
export const REMOVAL = `${TICKET}/runs/removal`;
export const ACTIVITY = `${TICKET}/activity`;
export const PROJECT = '/api/projects/p_1';
export const ANOTHER = '/api/tickets/T-13';
export const RUN_R_2 = '/api/checkouts/c1/runs/r_2';
export const RUN_R_1 = '/api/checkouts/c2/runs/r_1';

export const RECEIVED = '2026-03-01T11:00:00.000Z';
export const LATER = '2026-03-02T09:30:00.000Z';

export const NO_CONTENT = {status: 204, statusText: 'No Content'};
export const REFUSED = {status: 400, statusText: 'Bad Request'};
export const CONFLICT = {status: 409, statusText: 'Conflict'};
export const TOO_LARGE = {status: 413, statusText: 'Payload Too Large'};
export const SERVER_FAILED = {
  status: 500,
  statusText: 'Internal Server Error',
};
export const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';
export const NOT_ASSIGNED_MEANWHILE =
  'That choice was not sent, because another change was being made. Choose again.';
export const CHANGED_MEANWHILE =
  'Somebody changed this ticket after you opened it. Load it again, then make your change.';
export const REFUSED_NOW = 'Not now.';

export const ADMINISTRATOR = {
  way: 'company',
  caller: {role: 'administrator', name: 'Grace Hopper', account: false},
};
export const MEMBER = {
  way: 'company',
  caller: {role: 'member', name: 'Ada Lovelace', account: false},
};
export const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

/** A run of the project's repository acme/shop, as a ticket gives it. */
export const runOf = (
  id: string,
  checkout: string,
  state: string,
  mark: string,
  receivedAt: string
): object => ({
  id,
  checkout,
  repository: 'acme/shop',
  loop: 'ship',
  state,
  mark,
  receivedAt,
  checkedAt: receivedAt,
});

export const failed = runOf('r_2', 'c1', 'failed', 'verified', LATER);
export const completed = runOf('r_1', 'c2', 'completed', 'signed', RECEIVED);
export const added = runOf('r_9', 'c3', 'completed', 'verified', LATER);

/** The ticket T-12 of the project Shop, in progress, given to Ada, with two runs on it, the most recently received first. */
export const ticket = {
  key: 'T-12',
  title: 'Fix the till',
  description: 'It adds wrongly.\nSee the receipt.',
  state: 'in progress',
  assignee: 'ada@example.com',
  assigneeInProject: true,
  project: {id: 'p_1', name: 'Shop'},
  madeBy: 'grace@example.com',
  madeAt: RECEIVED,
  changedAt: LATER,
  version: 3,
  runs: [failed, completed],
};

/** The ticket under way, its latest run completed: all that is left is to accept it. */
export const ready = {...ticket, runs: [completed, failed]};

/** The ticket T-13 of the project Tools, open, given to nobody, with one run on it. */
export const another = {
  ...ticket,
  key: 'T-13',
  title: 'Count the stock',
  description: '',
  state: 'open',
  project: {id: 'p_2', name: 'Tools'},
  assignee: null,
  assigneeInProject: false,
  runs: [completed],
};

/** The ticket's project, which names two people. */
export const project = {
  id: 'p_1',
  name: 'Shop',
  repositories: ['acme/shop'],
  people: ['ada@example.com', 'grace@example.com'],
  latestRuns: [],
  attention: [],
};

/** Two runs of the project that are not on the ticket. */
export const addable = {
  runs: [added, runOf('r_8', 'c1', 'active', 'signed', RECEIVED)],
};

/** The record of a run as its own address gives it: the run as a ticket lists it, and the phases it has entered. */
export const recordOf = (run: object, phases: readonly object[]): object => ({
  ...run,
  level: 'results',
  phases,
});

let opened: OpenPage | null = null;

/** The page last opened. */
export function shown(): OpenPage {
  if (opened === null) throw new Error('No page was opened.');
  return opened;
}

/** Fails where a request of the page last opened still waits. */
export const nothingWaits = (): void => {
  shown().server.verify();
};

/** Opens the page of the ticket T-12, whose own request then waits. */
export async function visit(session: object = ADMINISTRATOR): Promise<void> {
  opened = await openPage('/tickets/T-12', {session});
}

/** Answers the request for the record of the run the page shows as the latest, which has entered no phase, where the page made one. */
export async function latestRecordGiven(): Promise<void> {
  const {server} = shown();
  await done(() => {
    for (const waits of server.requests()) {
      const url = waits.replace(/^GET /, '');
      if (!url.startsWith('/api/checkouts/')) continue;
      server.expectOne(url).flush(recordOf(failed, []));
    }
  });
}

/** Answers the one request that reads `address`. */
export const give = async (
  address: string,
  answer: object | null,
  status?: AnswerStatus
): Promise<void> =>
  shown().answer({method: 'GET', url: address}, answer, status);

/** Answers the one request that reads the ticket, and the one for the record of its latest run. */
export async function giveTicket(answer: object): Promise<void> {
  await give(TICKET, answer);
  await latestRecordGiven();
}

/** Opens the page of T-12 and answers what it asks for; `people` is null for who is shown no project. */
export async function open(
  answer: object,
  people: object | null = project,
  session: object = ADMINISTRATOR
): Promise<void> {
  await visit(session);
  await giveTicket(answer);
  if (people !== null) await give(PROJECT, people);
}

/** Opens the page as {@link open} does, and presses Edit. */
export async function openForm(
  answer: object = ticket,
  session: object = ADMINISTRATOR
): Promise<void> {
  await open(answer, project, session);
  await press('Edit');
}

/** Goes to the page of T-13 and answers what it asks for; a request of the page before may still wait. */
export async function anotherOpened(): Promise<void> {
  await shown().go('/tickets/T-13');
  await give(ANOTHER, another);
  await latestRecordGiven();
  await give('/api/projects/p_2', {...project, id: 'p_2', name: 'Tools'});
}

/** Goes to the Runs page and answers what it asks for. */
export async function runsOpened(): Promise<void> {
  await shown().go('/runs');
  await give('/api/runs', {runs: [], next: null});
}

/** What the page sent to change something at `address`, still to be answered. */
export const sentTo = (
  address: string
): ReturnType<OpenPage['server']['expectOne']> =>
  shown().server.expectOne({method: 'POST', url: address});

/** Answers the one change sent to `address` with a yes, and gives what was sent. */
export async function makeAt(address: string): Promise<unknown> {
  const asked = sentTo(address);
  await done(() => {
    asked.flush(null, NO_CONTENT);
  });
  return asked.body;
}

/** Refuses the one change sent to `address`, for `reason`. */
export async function refuseAt(
  address: string,
  reason: string = REFUSED_NOW,
  status: AnswerStatus = CONFLICT
): Promise<void> {
  const asked = sentTo(address);
  await done(() => {
    asked.flush({reason}, status);
  });
}

/** What still waits for an answer. */
export const waiting = (): string[] => shown().server.requests();

/** The page itself, without the frame around it. */
export function page(): HTMLElement {
  const found = shown().root.querySelector('main');
  if (found === null) throw new Error('No page is shown.');
  return found;
}

const DIALOG = '[role=dialog], [role=alertdialog]';

/** Every dialog that is open; one is drawn over the page, outside it. */
export const dialogs = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(DIALOG),
];

export function dialog(): HTMLElement {
  const [found] = dialogs();
  if (found === undefined) throw new Error('No dialog is open.');
  return found;
}

/** Waits until no dialog is drawn. */
export async function dialogGone(): Promise<void> {
  await vi.waitFor(async () => {
    await settled();
    if (dialogs().length > 0) throw new Error('A dialog is still open.');
  });
}

/** What each button in `within` is named to assistive technology, in order. */
export const buttons = (within: ParentNode = page()): string[] =>
  pressableIn(within).map(nameOf);

export function button(
  name: string,
  within: ParentNode = page()
): HTMLButtonElement {
  const found = pressableIn(within).find(
    candidate => nameOf(candidate) === name
  );
  if (found === undefined) throw new Error(`No button is named "${name}".`);
  return found;
}

/** Presses a button with the focus on it, as a person does. */
export const press = async (
  name: string,
  within: ParentNode = page()
): Promise<void> =>
  done(() => {
    button(name, within).focus();
    button(name, within).click();
  });

export const isDisabled = (name: string): boolean =>
  button(name).getAttribute('aria-disabled') === 'true';

/** The names of the buttons of the page that are shown as disabled. */
export const disabled = (): string[] =>
  pressableIn(page())
    .filter(
      each => each.disabled || each.getAttribute('aria-disabled') === 'true'
    )
    .map(nameOf);

/** What each label of a field or a chooser on the page says, in order. */
export const labels = (): string[] => textsOf(page(), 'label');

function labelled(name: string): HTMLElement | null {
  const label = [...page().querySelectorAll('label')].find(
    candidate => textOf(candidate) === name
  );
  if (label === undefined) throw new Error(`No field is labelled "${name}".`);
  return label.control;
}

/** The field of one line or of several whose label says `name`. */
export function field(name: string): HTMLInputElement | HTMLTextAreaElement {
  const found = labelled(name);
  if (
    found instanceof HTMLInputElement ||
    found instanceof HTMLTextAreaElement
  ) {
    return found;
  }
  throw new Error(`The label "${name}" names no field to type in.`);
}

export function chooser(name: string): HTMLButtonElement {
  const found = labelled(name);
  if (
    found instanceof HTMLButtonElement &&
    found.getAttribute('role') === 'combobox'
  ) {
    return found;
  }
  throw new Error(`The label "${name}" names no chooser.`);
}

export const choices = async (name: string): Promise<string[]> =>
  choicesOf(chooser(name));

/** What the choice now made in the chooser labelled `name` says. */
export const chosen = (name: string): string => textOf(chooser(name));

export const type = async (name: string, text: string): Promise<void> =>
  done(() => {
    typeInto(page(), name, text);
  });

/** Makes the choice that says `choice` in the chooser labelled `name`. */
export const pick = async (name: string, choice: string): Promise<void> =>
  choose(chooser(name), choice);

/** What every alert says, on the page and in a dialog over it, in order. */
export const alerts = (): string[] => textsOf(document, '[role=alert]');

/** What the page says has happened, in order: each of its status lines that says anything. */
export const statuses = (): string[] => textsOf(document, '[role=status]');

/** What describes the chooser of the overseer. */
export const overseerHint = (): string => descriptionOf(chooser('Overseen by'));

export const paragraphs = (): string[] => textsOf(page(), 'p');

export const heading = (): string => textsOf(page(), 'h1').join();

export const isHeadingFocused = (): boolean =>
  document.activeElement === page().querySelector('h1');

/** What the page gives as the fact named `name`. */
export function fact(name: string): string {
  const term = [...page().querySelectorAll('dt')].find(
    candidate => textOf(candidate) === name
  );
  const given = term?.nextElementSibling;
  if (given?.tagName !== 'DD') {
    throw new Error(`The page gives no fact named "${name}".`);
  }
  return textOf(given);
}

/** The section of the page headed or labelled `name`. */
export function section(name: string): HTMLElement {
  const found = [...page().querySelectorAll('section')].find(each => {
    const headed = each.querySelector('h2');
    return (
      each.getAttribute('aria-label') === name ||
      (headed !== null && textOf(headed) === name)
    );
  });
  if (found === undefined) throw new Error(`No section is named "${name}".`);
  return found;
}

export const STANDS = 'Where the ticket stands';

/** What the page says of where the ticket stands: its column, and why. */
export const stands = (): Array<string | undefined> => [
  textsOf(section(STANDS), '[data-slot=badge]')[0],
  textsOf(section(STANDS), 'p')[0],
];

/** Where each link to a run in the rows of the page's table of runs leads, in order. */
export const runLinks = (): Array<string | null> =>
  [...page().querySelectorAll('tbody tr a')].map(link =>
    link.getAttribute('href')
  );

/** What the button named `name` says it controls. */
export function controlledBy(name: string): HTMLElement {
  const found = document.getElementById(
    button(name).getAttribute('aria-controls') ?? ''
  );
  if (found === null) throw new Error(`"${name}" controls nothing.`);
  return found;
}

/** Opens the menu of the page and presses its Delete. */
export async function deleteAsked(): Promise<void> {
  await menuOpened();
  const [item] = menuItems();
  if (item === undefined) throw new Error('The menu holds nothing.');
  await done(() => {
    item.click();
  });
}

export const MORE = 'More for this ticket';

export const menuItems = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role=menuitem]'),
];

export async function menuOpened(): Promise<void> {
  await press(MORE);
}

/** Opens "Add a run", and answers the request it makes for the runs that can be added. */
export async function addableShown(answer: object = addable): Promise<void> {
  await press('Add a run');
  await give(ADDABLE, answer);
}

/** The rules the accessibility check finds broken in `within`; jsdom draws no colours to compare. */
export async function violations(within: HTMLElement): Promise<string[]> {
  const report = await axe.run(within, {
    rules: {'color-contrast': {enabled: false}},
  });
  return report.violations.map(violation => violation.id);
}

/** The controls of the page the keyboard cannot reach. */
export const outOfReach = (within: ParentNode = page()): HTMLElement[] =>
  controlsIn(within).filter(control => control.tabIndex !== 0);
