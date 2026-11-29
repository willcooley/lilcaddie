/**
 * Where in the viewer the reader is, kept in the address bar so that a page
 * can be linked to, reloaded, and left with Back.
 *
 *   #/inbox                         what is waiting on a person
 *   #/                              the overview
 *   #/runs  #/usage                 every run; token use
 *   #/workflows                     the workflows, none chosen
 *   #/workflows/<name>              one workflow, its current run
 *   #/workflows/<name>/<run id>     one workflow, one run
 *   #/decisions  #/prompts  #/activity   the project's records, by category
 */
import {useCallback, useEffect, useState} from 'react';

/** Every page, in the order the navigation lists them. */
export const PAGES = [
  'inbox',
  'overview',
  'runs',
  'usage',
  'workflows',
  'decisions',
  'prompts',
  'activity',
] as const;
export type Page = (typeof PAGES)[number];

export type Route =
  | {readonly page: Exclude<Page, 'workflows'>}
  | {
      readonly page: 'workflows';
      /** The workflow shown, or null to follow whichever is working. */
      readonly workflow: string | null;
      /** The run shown, or null for the workflow's current one. */
      readonly run: string | null;
    };

/** Reads a route from the part of an address after `#`. Anything else is the overview. */
export function parseRoute(hash: string): Route {
  const [first, workflow, run] = hash
    .replace(/^#\/?/, '')
    .split('/')
    .map(part => decodeURIComponent(part));
  const page = PAGES.find(known => known === first);
  if (page === undefined) return {page: 'overview'};
  if (page !== 'workflows') return {page};
  return {
    page,
    workflow: workflow === undefined || workflow === '' ? null : workflow,
    run: run === undefined || run === '' ? null : run,
  };
}

/** Writes a route as the part of an address after `#`. */
export function formatRoute(route: Route): string {
  if (route.page === 'overview') return '#/';
  if (route.page !== 'workflows') return `#/${route.page}`;
  const parts = ['workflows', route.workflow, route.run]
    .filter((part): part is string => part !== null)
    .map(part => encodeURIComponent(part));
  return `#/${parts.join('/')}`;
}

/** The current route, and a way to go to another. */
export function useRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = (): void => {
      setRoute(parseRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onChange);
    return () => {
      window.removeEventListener('hashchange', onChange);
    };
  }, []);
  const go = useCallback((next: Route): void => {
    // The address changes; the listener above does the rest.
    window.location.hash = formatRoute(next);
  }, []);
  return [route, go];
}
