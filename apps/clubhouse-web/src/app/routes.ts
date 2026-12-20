import {inject} from '@angular/core';
import {
  Router,
  type ActivatedRouteSnapshot,
  type Routes,
  type UrlTree,
} from '@angular/router';
import {
  AREAS,
  type Area,
  areaPageOf,
  CHECKOUT_PAGE_PATH,
  CHECKOUT_PARAMETER,
  PROJECT_PAGE_PATH,
  PROJECTS,
  REPOSITORIES,
  RUN_PAGE_PATH,
  RUN_PARAMETER,
  RUNS,
} from './addresses.js';
import {CheckoutPage} from './checkout_page.js';
import {ClubhouseApi, isServerProblem, type Session} from './clubhouse_api.js';
import {ProjectPage} from './project_page.js';
import {ProjectsPage} from './projects_page.js';
import {RepositoriesPage} from './repositories_page.js';
import {RunPage} from './run_page.js';
import {RunsPage} from './runs_page.js';
import {SignInPage} from './sign_in_page.js';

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

const titled = (page: string): string => `${page} – Clubhouse`;

/** The sign-in page is shown at the address that needs it, and has none of its own. */
const inPlaceOfAnotherPage = (): boolean =>
  inject(Router).currentNavigation()?.extras.skipLocationChange === true;

/**
 * Sends whoever is signed in to the page of their role: the reader key to Repositories, anyone else to Projects.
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
  const home = session.caller.role === 'reader' ? REPOSITORIES : PROJECTS;
  return router.createUrlTree(areaPageOf(home));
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
    path: 'sign-in',
    title: titled('Sign in'),
    canMatch: [inPlaceOfAnotherPage],
    component: SignInPage,
  },
  {path: '**', redirectTo: ''},
];
