/**
 * How the page talks to its server: a few reads, and a stream that says when
 * to read them again.
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import type {z} from 'zod';

import {
  API,
  agentsSchema,
  problemSchema,
  recordsSchema,
  runDetailSchema,
  stateSchema,
  teachSchema,
  type AgentsView,
  type RecordsView,
  type RunDetailView,
  type StateView,
  type TeachView,
} from '../api.js';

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
  return schema.parse(body);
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
          read(API.state, stateSchema),
          read(API.records, recordsSchema),
          read(API.teach, teachSchema),
          read(API.agents, agentsSchema),
          run === null
            ? Promise.resolve(null)
            : read(`${API.run}${encodeURIComponent(run)}`, runDetailSchema),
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

  useEffect(() => {
    setDetail(null);
    void refresh();
  }, [refresh, selectedRun]);

  useEffect(() => {
    const stream = new EventSource(API.changes);
    const onChange = (): void => {
      void refresh();
    };
    stream.addEventListener('change', onChange);
    stream.onopen = () => {
      setConnected(true);
      // Whatever happened while disconnected is caught up on here.
      void refresh();
    };
    stream.onerror = () => {
      setConnected(false);
    };
    return () => {
      stream.removeEventListener('change', onChange);
      stream.close();
    };
  }, [refresh]);

  return {state, records, teach, agents, detail, problem, connected};
}
