import {type Role, ROLES, type Way, WAYS} from './clubhouse_api.js';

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

/** The Projects area: the route path of its own page, the roles that see it, and the ways of signing in where it is shown. */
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

/** The name of the route parameter a project's own page reads its project by. */
export const PROJECT_PARAMETER = 'project';
/** The name of the query parameter the Tickets page, the Board and Needs you read the one project whose tickets they show by. */
export const PROJECT_OF_TICKETS_PARAMETER = 'project';
/** The name of the route parameter a ticket's own page reads its ticket's key by. */
export const TICKET_PARAMETER = 'ticket';
/** The name of the route parameter a checkout's or a run's own page reads its checkout by. */
export const CHECKOUT_PARAMETER = 'checkout';
/** The name of the route parameter a run's own page reads its run by. */
export const RUN_PARAMETER = 'run';

const CHECKOUTS = 'checkouts';
/** Where a checkout's runs sit under its address; not the address of the Runs area. */
const RUNS_OF_A_CHECKOUT = 'runs';

const projectSegments = (project: string): readonly string[] => [
  PROJECTS.path,
  project,
];
const ticketSegments = (ticket: string): readonly string[] => [
  TICKETS.path,
  ticket,
];
const checkoutSegments = (checkout: string): readonly string[] => [
  CHECKOUTS,
  checkout,
];
const runSegments = (checkout: string, run: string): readonly string[] => [
  ...checkoutSegments(checkout),
  RUNS_OF_A_CHECKOUT,
  run,
];

const fromTheTop = (segments: readonly string[]): readonly string[] => [
  '/',
  ...segments,
];
const routePathOf = (segments: readonly string[]): string => segments.join('/');
/** A route path marks a part of the address that varies with a colon before the name it is read by. */
const parameter = (name: string): string => `:${name}`;

/** The address of an area's own page. */
export const areaPageOf = (area: Area): readonly string[] =>
  fromTheTop([area.path]);

/** The route path of a project's own page, with the project as its parameter {@link PROJECT_PARAMETER}. */
export const PROJECT_PAGE_PATH = routePathOf(
  projectSegments(parameter(PROJECT_PARAMETER))
);

/** The route path of a ticket's own page, with the ticket's key as its parameter {@link TICKET_PARAMETER}. */
export const TICKET_PAGE_PATH = routePathOf(
  ticketSegments(parameter(TICKET_PARAMETER))
);

/** The route path of a checkout's own page, with the checkout as its parameter {@link CHECKOUT_PARAMETER}. */
export const CHECKOUT_PAGE_PATH = routePathOf(
  checkoutSegments(parameter(CHECKOUT_PARAMETER))
);

/** The route path of a run's own page, with its checkout and the run as its parameters {@link CHECKOUT_PARAMETER} and {@link RUN_PARAMETER}. */
export const RUN_PAGE_PATH = routePathOf(
  runSegments(parameter(CHECKOUT_PARAMETER), parameter(RUN_PARAMETER))
);

/** The route path of the page a setup link opens, which sets a password. */
export const SET_PASSWORD_PATH = 'set-password';

/** The route path of the page that changes the password of who is signed in. */
export const CHANGE_PASSWORD_PATH = 'change-password';

/** The address of the page that changes the password of who is signed in. */
export const CHANGE_PASSWORD_PAGE = fromTheTop([CHANGE_PASSWORD_PATH]);

/** Where a setup link leads on this server: its secret follows the `#`, which a browser sends to no server. */
export const setupLinkPathOf = (secret: string): string =>
  `/${SET_PASSWORD_PATH}#${secret}`;

/** The address of a project's own page. */
export const projectPageOf = (project: string): readonly string[] =>
  fromTheTop(projectSegments(project));

/** What the address of the Tickets page, the Board or Needs you asks for where it shows the tickets of one project alone. */
export const ticketsOfProjectQuery = (
  project: string
): Readonly<Record<string, string>> => ({
  [PROJECT_OF_TICKETS_PARAMETER]: project,
});

/** The address of a ticket's own page, by the ticket's key. */
export const ticketPageOf = (ticket: string): readonly string[] =>
  fromTheTop(ticketSegments(ticket));

/** The address of a checkout's own page. */
export const checkoutPageOf = (checkout: string): readonly string[] =>
  fromTheTop(checkoutSegments(checkout));

/** The address of a run's own page. */
export const runPageOf = (checkout: string, run: string): readonly string[] =>
  fromTheTop(runSegments(checkout, run));
