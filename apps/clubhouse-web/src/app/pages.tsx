/** Which page each address shows. */
import type {ComponentType} from 'react';

import {
  type Area,
  areaPageOf,
  BOARD,
  CHANGE_PASSWORD_PAGE,
  CHECKOUT_PAGE_PATH,
  CHECKOUT_PARAMETER,
  NEEDS_YOU,
  PEOPLE,
  PROJECT_PAGE_PATH,
  PROJECTS,
  REPOSITORIES,
  RUN_PAGE_PATH,
  RUN_PARAMETER,
  RUNS,
  SET_PASSWORD_PAGE,
  TICKET_PAGE_PATH,
  TICKET_PARAMETER,
  TICKETS,
} from './addresses.js';
import {BoardPage} from './board_page.js';
import {ChangePasswordPage} from './change_password_page.js';
import {CheckoutPage} from './checkout_page.js';
import {HomePage} from './home_page.js';
import {NeedsYouPage} from './needs_you_page.js';
import {PeoplePage} from './people_page.js';
import {ProjectPage} from './project_page.js';
import {ProjectsPage} from './projects_page.js';
import {RepositoriesPage} from './repositories_page.js';
import {partsOf} from './router.js';
import {RunPage} from './run_page.js';
import {RunsPage} from './runs_page.js';
import {SetPasswordPage} from './set_password_page.js';
import {TicketPage} from './ticket_page.js';
import {TicketsPage} from './tickets_page.js';

/** The parts of an address that vary, by the names its pattern gives them. */
export type Parts = Readonly<Record<string, string>>;

/** What a page is given: the parts of its address that vary. */
export interface PageProps {
  readonly parts: Parts;
}

interface PageAt {
  readonly pattern: string;
  /** What the page is called, in the window's title and in the line that says where the reader is. */
  readonly name: (parts: Parts) => string;
  readonly area: Area | null;
  readonly page: ComponentType<PageProps>;
}

const pageOfArea = (area: Area, page: ComponentType<PageProps>): PageAt => ({
  pattern: areaPageOf(area),
  name: () => area.name,
  area,
  page,
});

const PAGES: readonly PageAt[] = [
  {
    pattern: '/',
    name: () => REPOSITORIES.name,
    area: REPOSITORIES,
    page: HomePage,
  },
  pageOfArea(NEEDS_YOU, NeedsYouPage),
  pageOfArea(BOARD, BoardPage),
  pageOfArea(PROJECTS, ProjectsPage),
  {
    pattern: PROJECT_PAGE_PATH,
    name: () => 'Project',
    area: PROJECTS,
    page: ProjectPage,
  },
  pageOfArea(TICKETS, TicketsPage),
  {
    pattern: TICKET_PAGE_PATH,
    name: parts => `Ticket ${parts[TICKET_PARAMETER] ?? ''}`,
    area: TICKETS,
    page: TicketPage,
  },
  pageOfArea(REPOSITORIES, RepositoriesPage),
  {
    pattern: CHECKOUT_PAGE_PATH,
    name: parts => `Checkout ${parts[CHECKOUT_PARAMETER] ?? ''}`,
    area: REPOSITORIES,
    page: CheckoutPage,
  },
  pageOfArea(RUNS, RunsPage),
  {
    pattern: RUN_PAGE_PATH,
    name: parts => `Run ${parts[RUN_PARAMETER] ?? ''}`,
    area: RUNS,
    page: RunPage,
  },
  pageOfArea(PEOPLE, PeoplePage),
  {
    pattern: SET_PASSWORD_PAGE,
    name: () => 'Set your password',
    area: null,
    page: SetPasswordPage,
  },
  {
    pattern: CHANGE_PASSWORD_PAGE,
    name: () => 'Change your password',
    area: null,
    page: ChangePasswordPage,
  },
];

/** The page a path shows, with the parts of its address; null where no page is there. */
export function pageAt(
  path: string
): (Omit<PageAt, 'name'> & {name: string; parts: Parts}) | null {
  for (const page of PAGES) {
    const parts = partsOf(page.pattern, path);
    if (parts !== null) return {...page, name: page.name(parts), parts};
  }
  return null;
}
