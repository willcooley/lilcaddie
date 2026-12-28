import {useEffect, useState} from 'react';

export const PAGES = [
  'inbox',
  'overview',
  'apps',
  'work',
  'architecture',
  'fleet',
  'sandbox',
  'runs',
  'usage',
  'report',
  'teach',
  'agents',
  'workflows',
  'decisions',
  'prompts',
  'activity',
  'docs',
] as const;
export type Page = (typeof PAGES)[number];

/** The part that is the whole application. */
export const APPLICATION_PART = 'app';

export type Route =
  | {
      readonly page: Exclude<
        Page,
        'workflows' | 'teach' | 'runs' | 'agents' | 'docs' | 'architecture'
      >;
    }
  | {
      readonly page: 'docs';
      readonly section: string | null;
      readonly topic: string | null;
    }
  | {
      readonly page: 'architecture';
      readonly part: string;
    }
  | {
      readonly page: 'agents';
      readonly agent: string | null;
    }
  | {
      readonly page: 'runs';
      readonly run: string | null;
    }
  | {
      readonly page: 'teach';
      readonly run: string | null;
    }
  | {
      readonly page: 'workflows';
      readonly workflow: string | null;
      readonly run: string | null;
    };

/** The parts of an address as they were before they were encoded, or none where one is malformed. */
function decodedParts(hash: string): readonly string[] {
  try {
    return hash
      .replace(/^#\/?/, '')
      .split('/')
      .map(part => decodeURIComponent(part));
  } catch (error) {
    if (error instanceof URIError) return [];
    throw error;
  }
}

/** The route an address names; the overview where it names none or is malformed. */
export function parseRoute(hash: string): Route {
  const [first, workflow, run] = decodedParts(hash);
  const page = PAGES.find(known => known === first);
  if (page === undefined) return {page: 'overview'};
  if (page === 'teach' || page === 'runs') {
    return {
      page,
      run: workflow === undefined || workflow === '' ? null : workflow,
    };
  }
  if (page === 'architecture') {
    return {
      page,
      part:
        workflow === undefined || workflow === '' ? APPLICATION_PART : workflow,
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

export function formatRoute(route: Route): string {
  if (route.page === 'overview') return '#/';
  if (route.page === 'teach' || route.page === 'runs') {
    return route.run === null
      ? `#/${route.page}`
      : `#/${route.page}/${encodeURIComponent(route.run)}`;
  }
  if (route.page === 'architecture') {
    return route.part === APPLICATION_PART
      ? '#/architecture'
      : `#/architecture/${encodeURIComponent(route.part)}`;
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

export function goTo(route: Route): void {
  window.location.hash = formatRoute(route);
}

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
  return [route, goTo];
}

export const APPLICATION_MAP: Route = {
  page: 'architecture',
  part: APPLICATION_PART,
};
