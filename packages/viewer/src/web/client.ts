/**
 * How the page talks to its server: a few reads, and a stream that says when
 * to read them again.
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import type {z} from 'zod';

import {
  API,
  CHECKOUT_PARAM,
  SCREENSHOT_PARAM,
  agentsSchema,
  applicationsSchema,
  problemSchema,
  recordsSchema,
  runDetailSchema,
  stateSchema,
  teachSchema,
  workSchema,
  type AgentsView,
  type ApplicationsView,
  type RecordsView,
  type RunDetailView,
  type StateView,
  type TeachView,
  type WorkView,
} from '../api.js';

/**
 * The checkout this page is looking at: the one named in its address
 * (`?w=<id>`), or null for the one the viewer was started in.
 */
export function checkoutScope(): string | null {
  const id = new URLSearchParams(window.location.search).get(CHECKOUT_PARAM);
  return id === null || id === '' ? null : id;
}

/** The address of a page of the viewer, in a checkout of the repository. */
export function addressOf(checkout: string | null, hash: string): string {
  const query =
    checkout === null
      ? ''
      : `?${CHECKOUT_PARAM}=${encodeURIComponent(checkout)}`;
  return `${window.location.pathname}${query}${hash}`;
}

/** A place to read from, in the checkout this page is looking at. */
function scoped(url: string): string {
  const checkout = checkoutScope();
  return checkout === null
    ? url
    : `${url}?${CHECKOUT_PARAM}=${encodeURIComponent(checkout)}`;
}

/** Where the image of one screenshot of a run is read from. */
export function screenshotAddress(runId: string, file: string): string {
  const query = new URLSearchParams({[SCREENSHOT_PARAM]: file});
  const checkout = checkoutScope();
  if (checkout !== null) query.set(CHECKOUT_PARAM, checkout);
  return `${API.screenshot}${encodeURIComponent(runId)}?${query.toString()}`;
}

/** Reads one answer and parses it; a refusal becomes an Error with its text. */
async function read<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(url, {headers: {accept: 'application/json'}});
  const body: unknown = await response.json();
  if (!response.ok) {
    const refused = problemSchema.safeParse(body);
    throw new Error(
      refused.success
        ? refused.data.error
        : `The viewer answered ${response.status}.`
    );
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    // Almost always a viewer started before an upgrade, still serving the
    // answers of the version it was started as. Said in words: the list of
    // fields that did not match is no use to the person reading the page.
    throw new Error(
      'This page and the viewer serving it are different versions. Stop `looprig view` and start it again.',
      {cause: parsed.error}
    );
  }
  return parsed.data;
}

export interface Watched {
  /** The latest state read, or null before the first answer. */
  readonly state: StateView | null;
  /** The project's records by category, or null before the first answer. */
  readonly records: RecordsView | null;
  /** The runs that teach a student model, or null before the first answer. */
  readonly teach: TeachView | null;
  /** The agents and their messages, or null before the first answer. */
  readonly agents: AgentsView | null;
  /** The applications on the person's list; null before the first answer. */
  readonly applications: ApplicationsView | null;
  /** The repository's checkouts and the work in each; null before the first answer. */
  readonly work: WorkView | null;
  /** The selected run's history, or null while none is selected or loaded. */
  readonly detail: RunDetailView | null;
  /** Why the last read failed, or null when it worked. */
  readonly problem: string | null;
  /** False once the server has stopped answering the stream. */
  readonly connected: boolean;
}

/**
 * Keeps the state, and the selected run's history, in step with the project:
 * it reads once, then again each time the server says the ledger has grown.
 *
 * A failed read keeps what was already shown, and says why beside it.
 */
export function useWatched(selectedRun: string | null): Watched {
  const [state, setState] = useState<StateView | null>(null);
  const [records, setRecords] = useState<RecordsView | null>(null);
  const [teach, setTeach] = useState<TeachView | null>(null);
  const [agents, setAgents] = useState<AgentsView | null>(null);
  const [work, setWork] = useState<WorkView | null>(null);
  const [applications, setApplications] = useState<ApplicationsView | null>(
    null
  );
  const [detail, setDetail] = useState<RunDetailView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  // The stream outlives a selection; it reads whichever run is selected now.
  const selected = useRef(selectedRun);
  selected.current = selectedRun;

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const run = selected.current;
      const [nextState, nextRecords, nextTeach, nextAgents, nextDetail] =
        await Promise.all([
          read(scoped(API.state), stateSchema),
          read(scoped(API.records), recordsSchema),
          read(scoped(API.teach), teachSchema),
          read(scoped(API.agents), agentsSchema),
          run === null
            ? Promise.resolve(null)
            : read(
                scoped(`${API.run}${encodeURIComponent(run)}`),
                runDetailSchema
              ),
        ]);
      setState(nextState);
      setRecords(nextRecords);
      setTeach(nextTeach);
      setAgents(nextAgents);
      // A slow answer for a run the reader has since left is dropped.
      if (selected.current === run) setDetail(nextDetail);
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }, []);

  // The checkouts and the applications are asked for apart from the rest:
  // they take git a moment, and no other page should wait on them.
  const refreshWide = useCallback(async (): Promise<void> => {
    try {
      const [nextWork, nextApplications] = await Promise.all([
        read(scoped(API.work), workSchema),
        read(API.applications, applicationsSchema),
      ]);
      setWork(nextWork);
      setApplications(nextApplications);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }, []);

  useEffect(() => {
    setDetail(null);
    void refresh();
  }, [refresh, selectedRun]);

  useEffect(() => {
    const stream = new EventSource(scoped(API.changes));
    const onChange = (): void => {
      void refresh();
      void refreshWide();
    };
    stream.addEventListener('change', onChange);
    stream.onopen = () => {
      setConnected(true);
      // Whatever happened while disconnected is caught up on here.
      void refresh();
      void refreshWide();
    };
    stream.onerror = () => {
      setConnected(false);
    };
    return () => {
      stream.removeEventListener('change', onChange);
      stream.close();
    };
  }, [refresh, refreshWide]);

  return {
    state,
    records,
    teach,
    agents,
    work,
    applications,
    detail,
    problem,
    connected,
  };
}
