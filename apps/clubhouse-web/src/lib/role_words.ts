import type {Role} from '../api/clubhouse_api.js';

/** How somebody who may not make a link code asks for one, as the start of a sentence. */
const ASK_FOR_A_LINK_CODE: Readonly<
  Record<Exclude<Role, 'administrator'>, string>
> = {
  member: 'Ask an administrator for a link code',
  reader: 'Ask whoever holds the administrator’s key for a link code',
};

/** How somebody in each role gets a link code to link a checkout. */
export const HOW_TO_GET_A_LINK_CODE: Readonly<Record<Role, string>> = {
  administrator: 'Make a link code with Link a checkout.',
  member: `${ASK_FOR_A_LINK_CODE.member}.`,
  reader: `${ASK_FOR_A_LINK_CODE.reader}.`,
};

/** The role whose words somebody gets while their role is not yet known. */
const ROLE_NOT_YET_KNOWN = 'member' satisfies Role;

/**
 * What somebody in a role does to link `what`, as a sentence without its full stop.
 * Somebody whose role is not yet known is told what a member is.
 */
export function howToLink(role: Role | undefined, what: string): string {
  const known = role ?? ROLE_NOT_YET_KNOWN;
  return known === 'administrator'
    ? `Link ${what} on the Repositories page`
    : `${ASK_FOR_A_LINK_CODE[known]} to link ${what}`;
}

/** What somebody who is in no project is told. */
export const IN_NO_PROJECT =
  'You are in no project yet. An administrator can add you to one.';
