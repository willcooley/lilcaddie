import type {Caller, Way} from '../../api/clubhouse_api.js';

/** What the pages of projects say above their lists where the server takes keys, which no project limits; nothing elsewhere. */
export const whoSeesWhatByKeys = (way: Way | null): string | null =>
  way === 'keys'
    ? 'Administrators, and whoever signs in with a key, see every checkout. Anyone else with an account sees only those of the projects that name them.'
    : null;

/** Whether projects limit what the people they name see; not known to until the server has said how people sign in. */
export const projectsLimit = (way: Way | null): boolean => way !== null;

/** Whether only administrators see a checkout no project shows its people, which the reader's key shows too where the server takes keys. */
export const onlyAdministratorsSeeTheRest = (way: Way | null): boolean =>
  way === 'company';

/** Whether `caller`, as the server last told of them, may change projects. */
export const mayChangeProjects = (caller: Caller | null): boolean =>
  caller?.role === 'administrator';
