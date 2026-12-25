import {useCallback, useEffect, useEffectEvent, useRef, useState} from 'react';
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

const NOT_ANSWERED =
  'The dashboard did not answer. Check that `lilcaddie view` is still running, then try again.';

/** Sends a request and reads its answer, which is refused where it is not JSON. */
async function exchanged(
  url: string,
  init: RequestInit
): Promise<{readonly response: Response; readonly body: unknown}> {
  try {
    const response = await fetch(url, init);
    return {response, body: await response.json()};
  } catch (error) {
    // Stopped on purpose, so the dashboard was not at fault.
    if (init.signal?.aborted === true) throw error;
    throw new Error(NOT_ANSWERED, {cause: error});
  }
}

async function answered<T>(
  url: string,
  init: RequestInit,
  schema: z.ZodType<T>
): Promise<T> {
  const {response, body} = await exchanged(url, init);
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
    url,
    {
      headers: {accept: 'application/json'},
      ...(signal === undefined ? {} : {signal}),
    },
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
 * Refuses with `late` where `send` has not answered within `limitMs`. The
 * request is aborted when the limit passes and when `signal` aborts.
 */
async function withinLimit<T>(
  {
    limitMs,
    late,
    signal,
  }: {
    readonly limitMs: number;
    readonly late: string;
    readonly signal?: AbortSignal | undefined;
  },
  send: (signal: AbortSignal) => Promise<T>
): Promise<T> {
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
      reject(new Error(late));
      sent.abort();
    }, limitMs);
  });
  try {
    return await Promise.race([send(sent.signal), limit]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', callerAborted);
  }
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
  const detail = await withinLimit(
    {
      limitMs,
      late: `What the run rested on did not arrive within ${limitMs / 1000} seconds. Close this and press the button again.`,
      signal,
    },
    sent => readRunDetail(runId, sent)
  );
  return detail.residue;
}

/** Asks the viewer to do what a button stands for; answers what it did. */
export async function act(request: ActRequest): Promise<string> {
  const acted = await post(scoped(API.act), request, actedSchema);
  return acted.said;
}

async function post<T>(
  url: string,
  body: unknown,
  schema: z.ZodType<T>
): Promise<T> {
  return answered(
    url,
    {
      method: 'POST',
      headers: {accept: 'application/json', 'content-type': 'application/json'},
      body: JSON.stringify(body),
    },
    schema
  );
}

/** What an ask on the Sandbox page would stop or remove; nothing is removed by asking. */
export async function planSandbox(ask: SandboxAsk): Promise<SandboxPlanView> {
  return post(API.sandboxPlan, ask, sandboxPlanSchema);
}

/** Carries out the plan the page showed; answers how it went. */
export async function actOnSandbox(
  ask: SandboxAsk,
  digest: string
): Promise<string> {
  const acted = await post(API.sandboxAct, {ask, digest}, actedSchema);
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
        setProblem(messageOf(error));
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

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Runs `work`, never twice at a time: however many calls come while it runs,
 * it runs once more after them.
 */
export function oneAtATime(work: () => Promise<void>): () => void {
  let running = false;
  let calls = 0;
  const run = async (): Promise<void> => {
    running = true;
    let served: number;
    do {
      served = calls;
      try {
        await work();
      } catch {
        // `work` tells the reader what was refused; here it must only not stop the next run.
      }
    } while (calls > served);
    running = false;
  };
  return () => {
    calls += 1;
    if (!running) void run();
  };
}

/** Runs each of `reads` after the one before it, whether or not that was refused, then rejects with the first refusal. */
export async function readInTurn(
  reads: ReadonlyArray<() => Promise<void>>
): Promise<void> {
  let refused: Error | null = null;
  for (const next of reads) {
    try {
      await next();
    } catch (error) {
      refused ??= error instanceof Error ? error : new Error(String(error));
    }
  }
  if (refused !== null) throw refused;
}

/**
 * Does `work` for `key` as soon as there is one, aborting what was under way
 * for the key before. The function it gives does the work again, never twice
 * at a time.
 */
function useWorkFor(
  key: string | null,
  work: (key: string, signal: AbortSignal) => Promise<void>
): () => void {
  const current = useRef<(() => void) | null>(null);
  const latestWork = useEffectEvent(work);
  useEffect(() => {
    if (key === null) return undefined;
    const left = new AbortController();
    const start = oneAtATime(async () => {
      if (!left.signal.aborted) await latestWork(key, left.signal);
    });
    current.current = start;
    start();
    return () => {
      current.current = null;
      left.abort();
    };
  }, [key]);
  return useCallback(() => {
    current.current?.();
  }, []);
}

const ARCHITECTURE_LIMIT_MS = 30_000;

// `canonicalJson` needs `node:crypto`. Both answers come from one schema, so their keys are in one order.
function sameAnswer(
  one: ArchitectureAnswer | null,
  other: ArchitectureAnswer
): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

interface ShownArchitecture {
  /** The part that arrived last, which can be the one before the part asked for. */
  readonly answer: ArchitectureAnswer | null;
  /** Why the part asked for did not arrive. */
  readonly problem: string | null;
  /** Whether the part asked for is still to arrive. */
  readonly opening: boolean;
}

export interface WatchedArchitecture extends ShownArchitecture {
  readonly askAgain: () => void;
}

interface SettledArchitecture {
  readonly ask: number;
  /** The part last asked for that arrived or was refused; null once a refused one is left or asked for again. */
  readonly part: string | null;
  readonly answer: ArchitectureAnswer | null;
  readonly problem: string | null;
}

/**
 * What is known once an ask has arrived or was refused. An answer that says
 * the same is kept as the same object, so that the diagram is not laid out again.
 */
export function settledWith(
  before: SettledArchitecture | null,
  next: SettledArchitecture
): SettledArchitecture {
  if (before === null) return next;
  if (before.ask > next.ask) return before;
  return next.answer === null || sameAnswer(before.answer, next.answer)
    ? {...next, answer: before.answer}
    : next;
}

/** The same without the part that was refused, which is then still to arrive; one that arrived stays. */
function withoutRefusal(
  settled: SettledArchitecture | null
): SettledArchitecture | null {
  return typeof settled?.problem === 'string'
    ? {...settled, part: null, problem: null}
    : settled;
}

/** What the page shows while `part` is the one asked for. */
export function shownArchitecture(
  settled: SettledArchitecture | null,
  part: string
): ShownArchitecture {
  const opening = settled?.part !== part;
  return {
    answer: settled?.answer ?? null,
    problem: opening ? null : settled.problem,
    opening,
  };
}

const NOT_ASKED: ShownArchitecture = {
  answer: null,
  problem: null,
  opening: false,
};

/** The architecture of one part, or nothing while `part` is null. It is read again when `changes` moves. */
export function useArchitecture(
  part: string | null,
  changes: number
): WatchedArchitecture {
  const [settled, setSettled] = useState<SettledArchitecture | null>(null);
  const [visited, setVisited] = useState(part);
  if (visited !== part) {
    setVisited(part);
    setSettled(withoutRefusal);
  }
  const asks = useRef(0);
  const seen = useRef({part, changes});

  const readPart = useWorkFor(part, async (asked, signal) => {
    asks.current += 1;
    const ask = asks.current;
    const settle = (
      answer: ArchitectureAnswer | null,
      problem: string | null
    ): void => {
      if (signal.aborted) return;
      setSettled(before =>
        settledWith(before, {ask, part: asked, answer, problem})
      );
    };
    try {
      settle(
        await withinLimit(
          {
            limitMs: ARCHITECTURE_LIMIT_MS,
            late: `The architecture did not arrive within ${ARCHITECTURE_LIMIT_MS / 1000} seconds.`,
            signal,
          },
          sent =>
            read(
              scopedWith(API.architecture, PART_PARAM, asked),
              architectureSchema,
              sent
            )
        ),
        null
      );
    } catch (error) {
      settle(null, messageOf(error));
    }
  });

  useEffect(() => {
    const before = seen.current;
    seen.current = {part, changes};
    // A part that is new is read already, for whichever change it came with.
    if (before.part !== part || before.changes === changes) return;
    readPart();
  }, [part, changes, readPart]);

  const askAgain = useCallback((): void => {
    setSettled(withoutRefusal);
    readPart();
  }, [readPart]);

  return {
    ...(part === null ? NOT_ASKED : shownArchitecture(settled, part)),
    askAgain,
  };
}

/**
 * Without a limit, a view that never answers would hold up all later ones.
 * It exceeds `WIDE_READ_LIMIT_MS` of `wide_reads.ts`, so that the viewer's own
 * reason for a late view arrives first. That limit leaves out the wait for a
 * turn, which this one includes, so after a long wait the page gives up first.
 */
const WATCHED_LIMIT_MS = 150_000;
const WATCHED_LIMIT = {
  limitMs: WATCHED_LIMIT_MS,
  late: `The viewer did not answer within ${WATCHED_LIMIT_MS / 1000} seconds.`,
} as const;

async function readWatched<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  return withinLimit(WATCHED_LIMIT, sent => read(url, schema, sent));
}

/** A browser opens a stream that broke off again by itself, but never one that was refused. */
const STREAM_REOPENED_AFTER_MS = 5_000;
/** How long the views across checkouts wait for the stream, whose opening has them read. */
const STREAM_AWAITED_MS = 5_000;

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
  const [wideProblem, setWideProblem] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const [changes, setChanges] = useState(0);
  const [detailProblem, setDetailProblem] = useState<string | null>(null);

  const [refresh] = useState(() =>
    oneAtATime(async () => {
      try {
        const [nextState, nextRecords, nextTeach, nextAgents] =
          await Promise.all([
            readWatched(scoped(API.state), stateSchema),
            readWatched(scoped(API.records), recordsSchema),
            readWatched(scoped(API.teach), teachSchema),
            readWatched(scoped(API.agents), agentsSchema),
          ]);
        setState(nextState);
        setRecords(nextRecords);
        setTeach(nextTeach);
        setAgents(nextAgents);
        setProblem(null);
      } catch (error) {
        setProblem(messageOf(error));
      }
    })
  );

  const [refreshWide] = useState(() =>
    oneAtATime(async () => {
      try {
        // Asked for in turn, so that they leave the browser connections for what a person opens.
        await readInTurn([
          async () => {
            setReport(await readWatched(scoped(API.report), reportSchema));
          },
          async () => {
            setLive(await readWatched(API.live, liveRunsSchema));
          },
          async () => {
            setWork(await readWatched(scoped(API.work), workSchema));
          },
          async () => {
            setApplications(
              await readWatched(API.applications, applicationsSchema)
            );
          },
          async () => {
            setUsage(await readWatched(API.usage, usageSchema));
          },
          async () => {
            setFleet(await readWatched(API.fleet, fleetSchema));
          },
        ]);
        setWideProblem(null);
      } catch (error) {
        setWideProblem(messageOf(error));
      }
    })
  );

  useEffect(() => {
    setDetail(null);
    setDetailProblem(null);
  }, [selectedRun]);
  // Read apart from the rest, so that a run that is opened never waits for a reading under way.
  const readDetail = useWorkFor(selectedRun, async (run, signal) => {
    try {
      const next = await withinLimit({...WATCHED_LIMIT, signal}, sent =>
        readRunDetail(run, sent)
      );
      if (signal.aborted) return;
      setDetail(next);
      setDetailProblem(null);
    } catch (error) {
      if (!signal.aborted) setDetailProblem(messageOf(error));
    }
  });

  const reread = useCallback((): void => {
    setChanges(count => count + 1);
    refresh();
    refreshWide();
    readDetail();
  }, [refresh, refreshWide, readDetail]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const unopened = setTimeout(refreshWide, STREAM_AWAITED_MS);
    let reopening: ReturnType<typeof setTimeout> | undefined;
    let askedWhy = false;
    const open = (): EventSource => {
      const opened = new EventSource(scoped(API.changes));
      opened.addEventListener('change', reread);
      opened.onopen = () => {
        clearTimeout(unopened);
        askedWhy = false;
        setConnected(true);
        reread();
      };
      opened.onerror = () => {
        setConnected(false);
        if (opened.readyState !== EventSource.CLOSED) return;
        // A stream does not say why it was refused; the answer to any other request does.
        if (!askedWhy) refresh();
        askedWhy = true;
        reopening = setTimeout(() => {
          stream = open();
        }, STREAM_REOPENED_AFTER_MS);
      };
      return opened;
    };
    let stream = open();
    return () => {
      clearTimeout(unopened);
      clearTimeout(reopening);
      stream.removeEventListener('change', reread);
      stream.close();
    };
  }, [reread, refresh, refreshWide]);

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
    problem: problem ?? wideProblem ?? detailProblem,
    connected,
    changes,
  };
}
