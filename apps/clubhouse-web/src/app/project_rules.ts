import type {ClubhouseApi, Way} from './clubhouse_api.js';

const takesKeys = (way: Way | null): boolean => way === 'keys';

/** What the pages of projects say above their lists where the server takes keys, which no project limits; nothing elsewhere. */
export const keysShowEverything = (way: Way | null): string | null =>
  takesKeys(way)
    ? 'This server takes keys, so everybody who signs in sees every checkout.'
    : null;

/** What the Help of the pages of projects adds where the server takes keys; nothing elsewhere. */
export const limitsOnceCompanySignIn = (way: Way | null): string | null =>
  takesKeys(way)
    ? 'Projects limit what people see once company sign-in is set.'
    : null;

/** Whether projects limit what people see here, as they do where company sign-in is set; not known to until the server has said how people sign in. */
export const projectsLimit = (way: Way | null): boolean => way === 'company';

/** Whether the caller the server last told of may change projects. */
export const mayChangeProjects = (api: ClubhouseApi): boolean =>
  api.caller()?.role === 'administrator';
