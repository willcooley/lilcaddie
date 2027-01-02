import {type Role, ROLES, type Way, WAYS} from '../api/clubhouse_api.js';

const ADMINISTRATORS: readonly Role[] = ['administrator'];
const ALL_BUT_THE_READER: readonly Role[] = ['administrator', 'member'];
const EVERY_ROLE: readonly Role[] = ROLES;

const KEYS_ALONE: readonly Way[] = ['keys'];
const EVERY_WAY: readonly Way[] = WAYS;

/** The Needs you area, described as {@link PROJECTS} is: the tickets whose work waits for a person. */
export const NEEDS_YOU = {
  name: 'Needs you',
  path: 'needs-you',
  seenBy: EVERY_ROLE,
  ways: EVERY_WAY,
} as const;

/** The Board area, described as {@link PROJECTS} is: the tickets by where the work on each stands. */
export const BOARD = {
  name: 'Board',
  path: 'board',
  seenBy: EVERY_ROLE,
  ways: EVERY_WAY,
} as const;

/** The Projects area: the first part of its own page’s address, the roles that see it, and the ways of signing in where it is shown. */
export const PROJECTS = {
  name: 'Projects',
  path: 'projects',
  seenBy: ALL_BUT_THE_READER,
  ways: EVERY_WAY,
} as const;

/** The Tickets area, described as {@link PROJECTS} is. */
export const TICKETS = {
  name: 'Tickets',
  path: 'tickets',
  seenBy: EVERY_ROLE,
  ways: EVERY_WAY,
} as const;

/** The Repositories area, described as {@link PROJECTS} is. */
export const REPOSITORIES = {
  name: 'Repositories',
  path: 'repositories',
  seenBy: EVERY_ROLE,
  ways: EVERY_WAY,
} as const;

/** The Runs area, described as {@link PROJECTS} is. */
export const RUNS = {
  name: 'Runs',
  path: 'runs',
  seenBy: EVERY_ROLE,
  ways: EVERY_WAY,
} as const;

/** The People area, described as {@link PROJECTS} is; a server with company sign-in has no accounts to show in it. */
export const PEOPLE = {
  name: 'People',
  path: 'people',
  seenBy: ADMINISTRATORS,
  ways: KEYS_ALONE,
} as const;

/** The areas the navigation bar links, in its order. */
export const AREAS = [
  NEEDS_YOU,
  BOARD,
  PROJECTS,
  TICKETS,
  REPOSITORIES,
  RUNS,
  PEOPLE,
] as const;

/** One of the areas the navigation bar links. */
export type Area = (typeof AREAS)[number];

/**
 * The areas a role sees where people sign in this way, in the navigation bar's order.
 * While the server has not named the role or the way, only the areas shown whichever it is.
 */
export function areasSeenBy(
  role: Role | null,
  way: Way | null
): readonly Area[] {
  const roles = role === null ? ROLES : [role];
  const ways = way === null ? WAYS : [way];
  return AREAS.filter(
    area =>
      roles.every(each => area.seenBy.includes(each)) &&
      ways.every(each => area.ways.includes(each))
  );
}

/** The name of the address's part a project's own page reads its project by. */
export const PROJECT_PARAMETER = 'project';
/** The name of the query parameter the Tickets page, the Board and Needs you read the one project whose tickets they show by. */
export const PROJECT_OF_TICKETS_PARAMETER = 'project';
/** The name of the address's part a ticket's own page reads its ticket's key by. */
export const TICKET_PARAMETER = 'ticket';
/** The name of the address's part a checkout's or a run's own page reads its checkout by. */
export const CHECKOUT_PARAMETER = 'checkout';
/** The name of the address's part a run's own page reads its run by. */
export const RUN_PARAMETER = 'run';

const CHECKOUTS = 'checkouts';
/** Where a checkout's runs sit under its address; not the address of the Runs area. */
const RUNS_OF_A_CHECKOUT = 'runs';

/** Where the page of a document sits under its run's address. */
const DOCUMENTS_OF_A_RUN = 'documents';
/** The name of the query parameter the page of a document reads its file by: a file's name holds slashes of its own. */
const FILE_PARAMETER = 'file';

const inSegments = (...segments: readonly string[]): string =>
  `/${segments.map(segment => encodeURIComponent(segment)).join('/')}`;
/** A pattern marks a part of the address that varies with a colon before the name it is read by. */
const patternOf = (...segments: readonly string[]): string =>
  `/${segments.join('/')}`;
const parameter = (name: string): string => `:${name}`;

/** The address of an area's own page. */
export const areaPageOf = (area: Area): string => inSegments(area.path);

/** The pattern of a project's own page, with the project as its parameter {@link PROJECT_PARAMETER}. */
export const PROJECT_PAGE_PATH = patternOf(
  PROJECTS.path,
  parameter(PROJECT_PARAMETER)
);

/** The pattern of a ticket's own page, with the ticket's key as its parameter {@link TICKET_PARAMETER}. */
export const TICKET_PAGE_PATH = patternOf(
  TICKETS.path,
  parameter(TICKET_PARAMETER)
);

/** The pattern of a checkout's own page, with the checkout as its parameter {@link CHECKOUT_PARAMETER}. */
export const CHECKOUT_PAGE_PATH = patternOf(
  CHECKOUTS,
  parameter(CHECKOUT_PARAMETER)
);

/** The pattern of a run's own page, with its checkout and the run as its parameters {@link CHECKOUT_PARAMETER} and {@link RUN_PARAMETER}. */
export const RUN_PAGE_PATH = patternOf(
  CHECKOUTS,
  parameter(CHECKOUT_PARAMETER),
  RUNS_OF_A_CHECKOUT,
  parameter(RUN_PARAMETER)
);

/** The pattern of the page of one document of a run, with the parameters of {@link RUN_PAGE_PATH}. */
export const DOCUMENT_PAGE_PATH = `${RUN_PAGE_PATH}/${DOCUMENTS_OF_A_RUN}`;

/** The address of the page a setup link opens, which sets a password. */
export const SET_PASSWORD_PAGE = '/set-password';

/** The address of the page that changes the password of who is signed in. */
export const CHANGE_PASSWORD_PAGE = '/change-password';

/** Where a setup link leads on this server: its secret follows the `#`, which a browser sends to no server. */
export const setupLinkPathOf = (secret: string): string =>
  `${SET_PASSWORD_PAGE}#${secret}`;

/** The address of a project's own page. */
export const projectPageOf = (project: string): string =>
  inSegments(PROJECTS.path, project);

/** The address of the Tickets page, the Board or Needs you, for the tickets of one project alone where one is given. */
export function ticketsOfProjectPageOf(
  area: Area,
  project: string | undefined
): string {
  if (project === undefined) return areaPageOf(area);
  const query = new URLSearchParams({[PROJECT_OF_TICKETS_PARAMETER]: project});
  return `${areaPageOf(area)}?${query.toString()}`;
}

/** The one project an address asks for the tickets of; none where it names none. */
export function projectWantedIn(query: URLSearchParams): string | undefined {
  const named = query.get(PROJECT_OF_TICKETS_PARAMETER);
  return named === null || named === '' ? undefined : named;
}

/** Which tickets the Tickets page is asked for in its address. */
export interface TicketsWanted {
  readonly project: string | undefined;
  readonly state: string | undefined;
  readonly q: string | undefined;
}

/** What the parameters are called that hold the state and the text the Tickets page is asked for. */
export const STATE_OF_TICKETS_PARAMETER = 'state';
export const TEXT_OF_TICKETS_PARAMETER = 'q';

/** The address of the Tickets page for the tickets wanted, naming only what is asked for. */
export function ticketsWantedPageOf({
  project,
  state,
  q,
}: TicketsWanted): string {
  const query = new URLSearchParams();
  if (project !== undefined) query.set(PROJECT_OF_TICKETS_PARAMETER, project);
  if (state !== undefined) query.set(STATE_OF_TICKETS_PARAMETER, state);
  if (q !== undefined) query.set(TEXT_OF_TICKETS_PARAMETER, q);
  const page = areaPageOf(TICKETS);
  return query.size === 0 ? page : `${page}?${query.toString()}`;
}

/** The address of a ticket's own page, by the ticket's key. */
export const ticketPageOf = (ticket: string): string =>
  inSegments(TICKETS.path, ticket);

/** The address of a checkout's own page. */
export const checkoutPageOf = (checkout: string): string =>
  inSegments(CHECKOUTS, checkout);

/** The address of a run's own page. */
export const runPageOf = (checkout: string, run: string): string =>
  inSegments(CHECKOUTS, checkout, RUNS_OF_A_CHECKOUT, run);

/** The address of the page of one document of a run. */
export function documentPageOf(
  checkout: string,
  run: string,
  file: string
): string {
  const query = new URLSearchParams({[FILE_PARAMETER]: file});
  return `${runPageOf(checkout, run)}/${DOCUMENTS_OF_A_RUN}?${query.toString()}`;
}

/** The file whose text an address asks for; none where it names none. */
export function documentWantedIn(query: URLSearchParams): string | undefined {
  const named = query.get(FILE_PARAMETER);
  return named === null || named === '' ? undefined : named;
}
