/**
 * Where in the viewer the reader is, kept in the address bar so that a page
 * can be linked to, reloaded, and left with Back.
 *
 *   #/inbox                         what is waiting on a person
 *   #/                              the overview
 *   #/apps                          every application on the person's list
 *   #/work                          work in progress, by checkout of the repository
 *   #/runs                          every run
 *   #/runs/<run id>                 one run, told from start to finish
 *   #/usage                         token use
 *   #/teach                         the newest run that teaches a student model
 *   #/teach/<run id>                one such run
 *   #/agents                        the agents and what they said to each other
 *   #/agents/<name>                 the messages to and from one agent
 *   #/workflows                     the workflows, none chosen
 *   #/workflows/<name>              one workflow, its current run
 *   #/workflows/<name>/<run id>     one workflow, one run
 *   #/decisions  #/prompts  #/activity   the project's records, by category
 *   #/docs                          the guide, at its first section
 *   #/docs/<section>                one section of the guide
 *   #/docs/<section>/<topic>        one topic in it
 */
import {useCallback, useEffect, useState} from 'react';

/** Every page, in the order the navigation lists them. */
export const PAGES = [
  'inbox',
  'overview',
  'apps',
  'work',
  'runs',
  'usage',
  'teach',
  'agents',
  'workflows',
  'decisions',
  'prompts',
  'activity',
  'docs',
] as const;
export type Page = (typeof PAGES)[number];

export type Route =
  | {
      readonly page: Exclude<
        Page,
        'workflows' | 'teach' | 'runs' | 'agents' | 'docs'
      >;
    }
  | {
      readonly page: 'docs';
      /** The section of the guide shown, or null for the first. */
      readonly section: string | null;
      /** The topic in it to bring into view, or null for its top. */
      readonly topic: string | null;
    }
  | {
      readonly page: 'agents';
      /** The agent whose messages are shown, or null for all of them. */
      readonly agent: string | null;
    }
  | {
      readonly page: 'runs';
      /** The run told, or null for the list of every run. */
      readonly run: string | null;
    }
  | {
      readonly page: 'teach';
      /** The run shown, or null for the newest one. */
      readonly run: string | null;
    }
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
  if (page === 'teach' || page === 'runs') {
    // The run follows the page directly: `#/teach/<run id>`, `#/runs/<run id>`.
    return {
      page,
      run: workflow === undefined || workflow === '' ? null : workflow,
    };
  }
  if (page === 'agents') {
    return {
      page,
      agent: workflow === undefined || workflow === '' ? null : workflow,
    };
  }
  if (page === 'docs') {
    return {
      page,
      section: workflow === undefined || workflow === '' ? null : workflow,
      topic: run === undefined || run === '' ? null : run,
    };
  }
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
  if (route.page === 'teach' || route.page === 'runs') {
    return route.run === null
      ? `#/${route.page}`
      : `#/${route.page}/${encodeURIComponent(route.run)}`;
  }
  if (route.page === 'agents') {
    return route.agent === null
      ? '#/agents'
      : `#/agents/${encodeURIComponent(route.agent)}`;
  }
  if (route.page === 'docs') {
    const parts = ['docs', route.section, route.topic]
      .filter((part): part is string => part !== null)
      .map(part => encodeURIComponent(part));
    return `#/${parts.join('/')}`;
  }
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
