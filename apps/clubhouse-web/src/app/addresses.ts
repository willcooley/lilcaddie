/** The Projects area, with the route path of its own page and whether the reader key sees it. */
export const PROJECTS = {
  name: 'Projects',
  path: 'projects',
  forReader: false,
} as const;

/** The Repositories area, with the route path of its own page and whether the reader key sees it. */
export const REPOSITORIES = {
  name: 'Repositories',
  path: 'repositories',
  forReader: true,
} as const;

/** The Runs area, with the route path of its own page and whether the reader key sees it. */
export const RUNS = {name: 'Runs', path: 'runs', forReader: true} as const;

/** The areas the navigation bar links, in its order. */
export const AREAS = [PROJECTS, REPOSITORIES, RUNS] as const;

/** One of the areas the navigation bar links. */
export type Area = (typeof AREAS)[number];

/** The name of the route parameter a project's own page reads its project by. */
export const PROJECT_PARAMETER = 'project';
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

/** The route path of a checkout's own page, with the checkout as its parameter {@link CHECKOUT_PARAMETER}. */
export const CHECKOUT_PAGE_PATH = routePathOf(
  checkoutSegments(parameter(CHECKOUT_PARAMETER))
);

/** The route path of a run's own page, with its checkout and the run as its parameters {@link CHECKOUT_PARAMETER} and {@link RUN_PARAMETER}. */
export const RUN_PAGE_PATH = routePathOf(
  runSegments(parameter(CHECKOUT_PARAMETER), parameter(RUN_PARAMETER))
);

/** The address of a project's own page. */
export const projectPageOf = (project: string): readonly string[] =>
  fromTheTop(projectSegments(project));

/** The address of a checkout's own page. */
export const checkoutPageOf = (checkout: string): readonly string[] =>
  fromTheTop(checkoutSegments(checkout));

/** The address of a run's own page. */
export const runPageOf = (checkout: string, run: string): readonly string[] =>
  fromTheTop(runSegments(checkout, run));
