import {inject} from '@angular/core';
import {
  RedirectCommand,
  Router,
  type ActivatedRouteSnapshot,
  type Routes,
  type UrlTree,
} from '@angular/router';
import {
  AREAS,
  type Area,
  areaPageOf,
  BOARD,
  CHANGE_PASSWORD_PATH,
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
  SET_PASSWORD_PATH,
  TICKET_PAGE_PATH,
  TICKET_PARAMETER,
  TICKETS,
} from './addresses.js';
import {BoardPage} from './board_page.js';
import {ChangePasswordPage} from './change_password_page.js';
import {CheckoutPage} from './checkout_page.js';
import {ClubhouseApi, isServerProblem, type Session} from './clubhouse_api.js';
import {NeedsYouPage} from './needs_you_page.js';
import {PeoplePage} from './people_page.js';
import {ProjectPage} from './project_page.js';
import {ProjectsPage} from './projects_page.js';
import {RepositoriesPage} from './repositories_page.js';
import {RunPage} from './run_page.js';
import {RunsPage} from './runs_page.js';
import {SetPasswordPage} from './set_password_page.js';
import {SignInPage} from './sign_in_page.js';
import {TicketPage} from './ticket_page.js';
import {TicketsPage} from './tickets_page.js';

/** The key in a route's `data` that names the area its page belongs to. */
const AREA = 'area';

const inArea = (area: Area): {[AREA]: Area['name']} => ({[AREA]: area.name});

/** The area of the page a route shows, from the deepest route matched; none for a page of no area. */
export function areaOf(route: ActivatedRouteSnapshot): Area | null {
  let deepest = route;
  while (deepest.firstChild !== null) deepest = deepest.firstChild;
  const named: unknown = deepest.data[AREA];
  return AREAS.find(area => area.name === named) ?? null;
}

const SIGN_IN_PATH = 'sign-in';

const titled = (page: string): string => `${page} – Clubhouse`;

/** The sign-in page is shown at the address that needs it, and has none of its own. */
const inPlaceOfAnotherPage = (): boolean =>
  inject(Router).currentNavigation()?.extras.skipLocationChange === true;

/**
 * Sends whoever is signed in to the page of their role: the reader key to Repositories, anyone else to the Board.
 * Where nobody is signed in, or the server does not say who is, the home address shows the Repositories page, which
 * asks for a session itself and shows the sign-in page or the server's problem in its place.
 */
async function homeOfTheRole(): Promise<true | UrlTree> {
  const api = inject(ClubhouseApi);
  const router = inject(Router);
  let session: Session;
  try {
    session = await api.session();
  } catch (error) {
    if (!isServerProblem(error)) throw error;
    // The frame asks again who is signed in and says less until it is told; this page needs only somewhere to go.
    return true;
  }
  if (session.caller === null) return true;
  const home = session.caller.role === 'reader' ? REPOSITORIES : BOARD;
  return router.createUrlTree(areaPageOf(home));
}

/**
 * Shows the sign-in page in place of a page that asks the server for nothing as it opens, where nobody is signed in.
 * Where the server does not say who is, the page is shown, and what it asks for later says what is wrong.
 */
async function somebodySignedIn(): Promise<true | RedirectCommand> {
  const api = inject(ClubhouseApi);
  const router = inject(Router);
  if (api.caller() !== null) return true;
  try {
    const session = await api.session();
    if (session.caller !== null) return true;
  } catch (error) {
    if (!isServerProblem(error)) throw error;
    return true;
  }
  return new RedirectCommand(router.createUrlTree(['/', SIGN_IN_PATH]), {
    skipLocationChange: true,
  });
}

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: titled(REPOSITORIES.name),
    data: inArea(REPOSITORIES),
    canActivate: [homeOfTheRole],
    component: RepositoriesPage,
  },
  {
    path: NEEDS_YOU.path,
    title: titled(NEEDS_YOU.name),
    data: inArea(NEEDS_YOU),
    component: NeedsYouPage,
  },
  {
    path: BOARD.path,
    title: titled(BOARD.name),
    data: inArea(BOARD),
    component: BoardPage,
  },
  {
    path: PROJECTS.path,
    title: titled(PROJECTS.name),
    data: inArea(PROJECTS),
    component: ProjectsPage,
  },
  {
    path: PROJECT_PAGE_PATH,
    title: titled('Project'),
    data: inArea(PROJECTS),
    component: ProjectPage,
  },
  {
    path: TICKETS.path,
    title: titled(TICKETS.name),
    data: inArea(TICKETS),
    component: TicketsPage,
  },
  {
    path: TICKET_PAGE_PATH,
    title: ({paramMap}: ActivatedRouteSnapshot) =>
      titled(`Ticket ${paramMap.get(TICKET_PARAMETER) ?? ''}`),
    data: inArea(TICKETS),
    component: TicketPage,
  },
  {
    path: REPOSITORIES.path,
    title: titled(REPOSITORIES.name),
    data: inArea(REPOSITORIES),
    component: RepositoriesPage,
  },
  {
    path: CHECKOUT_PAGE_PATH,
    title: ({paramMap}: ActivatedRouteSnapshot) =>
      titled(`Checkout ${paramMap.get(CHECKOUT_PARAMETER) ?? ''}`),
    data: inArea(REPOSITORIES),
    component: CheckoutPage,
  },
  {
    path: RUNS.path,
    title: titled(RUNS.name),
    data: inArea(RUNS),
    component: RunsPage,
  },
  {
    path: RUN_PAGE_PATH,
    title: ({paramMap}: ActivatedRouteSnapshot) =>
      titled(`Run ${paramMap.get(RUN_PARAMETER) ?? ''}`),
    data: inArea(RUNS),
    component: RunPage,
  },
  {
    path: PEOPLE.path,
    title: titled(PEOPLE.name),
    data: inArea(PEOPLE),
    component: PeoplePage,
  },
  {
    path: SET_PASSWORD_PATH,
    title: titled('Set your password'),
    component: SetPasswordPage,
  },
  {
    path: CHANGE_PASSWORD_PATH,
    title: titled('Change your password'),
    canActivate: [somebodySignedIn],
    component: ChangePasswordPage,
  },
  {
    path: SIGN_IN_PATH,
    title: titled('Sign in'),
    canMatch: [inPlaceOfAnotherPage],
    component: SignInPage,
  },
  {path: '**', redirectTo: ''},
];
