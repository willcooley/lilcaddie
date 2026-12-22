import {useCallback, useEffect, useRef, useState} from 'react';
import type {z} from 'zod';

import {
  API,
  CHECKOUT_PARAM,
  DOCUMENT_PARAM,
  PART_PARAM,
  SCREENSHOT_PARAM,
  actedSchema,
  agentsSchema,
  applicationsSchema,
  architectureSchema,
  documentTextSchema,
  fleetSchema,
  liveRunsSchema,
  problemSchema,
  recordsSchema,
  reportSchema,
  runDetailSchema,
  sandboxPlanSchema,
  sandboxSchema,
  stateSchema,
  teachSchema,
  usageSchema,
  workSchema,
  type ActRequest,
  type AgentsView,
  type ApplicationsView,
  type ArchitectureAnswer,
  type DocumentTextView,
  type FleetView,
  type LiveRunsView,
  type RecordsView,
  type ReportView,
  type ResidueView,
  type RunDetailView,
  type SandboxAsk,
  type SandboxPlanView,
  type SandboxView,
  type StateView,
  type TeachView,
  type UsageView,
  type WorkView,
} from '../api.js';

export function checkoutScope(): string | null {
  const id = new URLSearchParams(window.location.search).get(CHECKOUT_PARAM);
  return id === null || id === '' ? null : id;
}

export function addressOf(checkout: string | null, hash: string): string {
  const query =
    checkout === null
      ? ''
      : `?${CHECKOUT_PARAM}=${encodeURIComponent(checkout)}`;
  return `${window.location.pathname}${query}${hash}`;
}

function scoped(url: string): string {
  const checkout = checkoutScope();
  return checkout === null
    ? url
    : `${url}?${CHECKOUT_PARAM}=${encodeURIComponent(checkout)}`;
}

function scopedWith(url: string, param: string, value: string): string {
  const query = new URLSearchParams({[param]: value});
  const checkout = checkoutScope();
  if (checkout !== null) query.set(CHECKOUT_PARAM, checkout);
  return `${url}?${query.toString()}`;
}

export function screenshotAddress(runId: string, file: string): string {
  return scopedWith(
    `${API.screenshot}${encodeURIComponent(runId)}`,
    SCREENSHOT_PARAM,
    file
  );
}

async function answered<T>(
  response: Response,
  schema: z.ZodType<T>
): Promise<T> {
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
    throw new Error(
      'This page and the viewer serving it are different versions. Stop `lilcaddie view` and start it again.',
      {cause: parsed.error}
    );
  }
  return parsed.data;
}

async function read<T>(
  url: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal
): Promise<T> {
  return answered(
    await fetch(url, {
      headers: {accept: 'application/json'},
      ...(signal === undefined ? {} : {signal}),
    }),
    schema
  );
}

export async function readDocument(
  runId: string,
  file: string
): Promise<DocumentTextView> {
  return read(
    scopedWith(
      `${API.document}${encodeURIComponent(runId)}`,
      DOCUMENT_PARAM,
      file
    ),
    documentTextSchema
  );
}

/** One run's detail, as the run's page shows it; `signal` aborts the request. */
async function readRunDetail(
  runId: string,
  signal?: AbortSignal
): Promise<RunDetailView> {
  return read(
    scoped(`${API.run}${encodeURIComponent(runId)}`),
    runDetailSchema,
    signal
  );
}

/**
 * What a run rested on, read from its detail for the dialog that approves
 * it. Refuses with the viewer's words where it refuses, and where it has
 * not answered within `limitMs`. The request is aborted when the limit
 * passes and when `signal` aborts, as when the dialog closes.
 */
export async function readResidueForApproval(
  runId: string,
  limitMs: number,
  signal?: AbortSignal
): Promise<ResidueView> {
  // One controller of its own, not `AbortSignal.any`, which Safari before 17.4 lacks.
  const sent = new AbortController();
  const callerAborted = (): void => {
    sent.abort(signal?.reason);
  };
  if (signal?.aborted === true) callerAborted();
  else signal?.addEventListener('abort', callerAborted, {once: true});
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Refuses on its own as well: a request that ignores its abort still ends at the limit.
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          `What the run rested on did not arrive within ${limitMs / 1000} seconds. Close this and press the button again.`
        )
      );
      sent.abort();
    }, limitMs);
  });
  try {
    const detail = await Promise.race([
      readRunDetail(runId, sent.signal),
      limit,
    ]);
    return detail.residue;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', callerAborted);
  }
}

/** Asks the viewer to do what a button stands for; answers what it did. */
export async function act(request: ActRequest): Promise<string> {
  const acted = await answered(
    await posted(scoped(API.act), request),
    actedSchema
  );
  return acted.said;
}

function posted(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: {accept: 'application/json', 'content-type': 'application/json'},
    body: JSON.stringify(body),
  });
}

/** What an ask on the Sandbox page would stop or remove; nothing is removed by asking. */
export async function planSandbox(ask: SandboxAsk): Promise<SandboxPlanView> {
  return answered(await posted(API.sandboxPlan, ask), sandboxPlanSchema);
}

/** Carries out the plan the page showed; answers how it went. */
export async function actOnSandbox(
  ask: SandboxAsk,
  digest: string
): Promise<string> {
  const acted = await answered(
    await posted(API.sandboxAct, {ask, digest}),
    actedSchema
  );
  return acted.said;
}

const SANDBOX_POLL_MS = 5_000;

export interface WatchedSandbox {
  readonly view: SandboxView | null;
  readonly problem: string | null;
  readonly reread: () => void;
}

/**
 * The sandbox's containers and what they use. Read once when the page
 * opens, and again every few seconds while `watching`: memory moves without
 * anything being recorded, so no change announces it.
 */
export function useSandbox(watching: boolean): WatchedSandbox {
  const [view, setView] = useState<SandboxView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const asking = useRef(false);

  const reread = useCallback((): void => {
    if (asking.current) return;
    asking.current = true;
    read(API.sandbox, sandboxSchema)
      .then(next => {
        setView(next);
        setProblem(null);
      })
      .catch((error: unknown) => {
        setProblem(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        asking.current = false;
      });
  }, []);

  useEffect(() => {
    reread();
    if (!watching) return undefined;
    const poll = window.setInterval(reread, SANDBOX_POLL_MS);
    return () => {
      window.clearInterval(poll);
    };
  }, [reread, watching]);

  return {view, problem, reread};
}

const ARCHITECTURE_LIMIT_MS = 30_000;

function architectureProblem(error: unknown): string {
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return `The architecture did not arrive within ${ARCHITECTURE_LIMIT_MS / 1000} seconds. Reload the page to ask again.`;
  }
  return error instanceof Error ? error.message : String(error);
}

// `canonicalJson` needs `node:crypto`. Both answers come from one schema, so their keys are in one order.
function sameAnswer(
  one: ArchitectureAnswer | null,
  other: ArchitectureAnswer
): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

export interface WatchedArchitecture {
  readonly answer: ArchitectureAnswer | null;
  readonly problem: string | null;
}

interface SettledArchitecture extends WatchedArchitecture {
  readonly part: string;
  readonly ask: number;
}

/**
 * The architecture of one part, or nothing while `part` is null. It is read
 * again each time `changes` moves; an answer that says the same is kept as
 * the same object, so that the diagram is not laid out again.
 */
export function useArchitecture(
  part: string | null,
  changes: number
): WatchedArchitecture {
  const [settled, setSettled] = useState<SettledArchitecture | null>(null);
  const asks = useRef(0);

  useEffect(() => {
    if (part === null) return;
    asks.current += 1;
    const ask = asks.current;
    const settle = (
      answer: ArchitectureAnswer | null,
      problem: string | null
    ): void => {
      setSettled(before => {
        if (before !== null && before.ask > ask) return before;
        const known = before?.part === part ? before.answer : null;
        const kept =
          answer === null || sameAnswer(known, answer) ? known : answer;
        return {part, ask, answer: kept, problem};
      });
    };
    read(
      scopedWith(API.architecture, PART_PARAM, part),
      architectureSchema,
      AbortSignal.timeout(ARCHITECTURE_LIMIT_MS)
    )
      .then(answer => {
        settle(answer, null);
      })
      .catch((error: unknown) => {
        settle(null, architectureProblem(error));
      });
  }, [part, changes]);

  return settled?.part === part ? settled : {answer: null, problem: null};
}

export interface Watched {
  readonly state: StateView | null;
  readonly records: RecordsView | null;
  readonly teach: TeachView | null;
  readonly agents: AgentsView | null;
  readonly applications: ApplicationsView | null;
  readonly live: LiveRunsView | null;
  readonly work: WorkView | null;
  readonly usage: UsageView | null;
  readonly fleet: FleetView | null;
  readonly report: ReportView | null;
  readonly detail: RunDetailView | null;
  readonly problem: string | null;
  readonly connected: boolean;
  /** Moves each time what is recorded may have changed. */
  readonly changes: number;
  /** Reads everything again now, after something was done from the page. */
  readonly reread: () => void;
}

export function useWatched(selectedRun: string | null): Watched {
  const [state, setState] = useState<StateView | null>(null);
  const [records, setRecords] = useState<RecordsView | null>(null);
  const [teach, setTeach] = useState<TeachView | null>(null);
  const [agents, setAgents] = useState<AgentsView | null>(null);
  const [work, setWork] = useState<WorkView | null>(null);
  const [applications, setApplications] = useState<ApplicationsView | null>(
    null
  );
  const [live, setLive] = useState<LiveRunsView | null>(null);
  const [usage, setUsage] = useState<UsageView | null>(null);
  const [fleet, setFleet] = useState<FleetView | null>(null);
  const [report, setReport] = useState<ReportView | null>(null);
  const [detail, setDetail] = useState<RunDetailView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const [changes, setChanges] = useState(0);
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
          run === null ? Promise.resolve(null) : readRunDetail(run),
        ]);
      setState(nextState);
      setRecords(nextRecords);
      setTeach(nextTeach);
      setAgents(nextAgents);
      if (selected.current === run) setDetail(nextDetail);
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }, []);

  const refreshWide = useCallback(async (): Promise<void> => {
    setChanges(count => count + 1);
    try {
      // Asked for first and shown as soon as it answers: the heavier views below are not waited for.
      const liveShown = read(API.live, liveRunsSchema).then(setLive);
      const [nextWork, nextApplications, nextUsage, nextFleet, nextReport] =
        await Promise.all([
          read(scoped(API.work), workSchema),
          read(API.applications, applicationsSchema),
          read(API.usage, usageSchema),
          read(API.fleet, fleetSchema),
          read(scoped(API.report), reportSchema),
          liveShown,
        ]);
      setWork(nextWork);
      setReport(nextReport);
      setFleet(nextFleet);
      setUsage(nextUsage);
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

  const reread = useCallback((): void => {
    void refresh();
    void refreshWide();
  }, [refresh, refreshWide]);

  return {
    reread,
    state,
    records,
    teach,
    agents,
    work,
    applications,
    live,
    usage,
    fleet,
    report,
    detail,
    problem,
    connected,
    changes,
  };
}
