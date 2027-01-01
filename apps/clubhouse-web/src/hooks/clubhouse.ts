import {createContext, useContext, useSyncExternalStore} from 'react';

import type {ClubhouseApi, Standing} from '../api/clubhouse_api.js';
import type {Place, Router} from '../routing/router.js';

/** What every part of the page is given: the server, and the way from page to page. */
export interface Clubhouse {
  readonly api: ClubhouseApi;
  readonly router: Router;
}

/** Give it what the whole page shares: `<CLUBHOUSE value={…}>`. */
export const CLUBHOUSE = createContext<Clubhouse | null>(null);

export function useClubhouse(): Clubhouse {
  const clubhouse = useContext(CLUBHOUSE);
  if (clubhouse === null) {
    throw new Error('Put this inside CLUBHOUSE.');
  }
  return clubhouse;
}

/** What the server has said of who is signed in, followed as it says more. */
export function useStanding(): Standing {
  const {api} = useClubhouse();
  return useSyncExternalStore(api.watch, api.stands);
}

/** Where the reader is, followed as they go. */
export function usePlace(): Place {
  const {router} = useClubhouse();
  return useSyncExternalStore(router.watch, router.at);
}
