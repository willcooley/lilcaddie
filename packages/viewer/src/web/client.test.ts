import {act, createElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {API} from '../api.js';
import {
  act as actOn,
  oneAtATime,
  readDocument,
  readInTurn,
  readResidueForApproval,
  settledWith,
  shownArchitecture,
  useArchitecture,
  useWatched,
  type Watched,
  type WatchedArchitecture,
} from './client.js';

const RUN = 'r_abc123abc123';

/** The residue a run's detail carries for its approval. */
const RESIDUE = {
  entries: [
    'What this run rested on (1):',
    `- gate: "tested" passed, basis: reported (the agent's word)`,
  ],
  readable: true,
};

/** A run's detail as the viewer serves it, with nothing in it but the run and its residue. */
const DETAIL = {
  run: {
    id: RUN,
    loop: 'checked',
    goal: null,
    status: 'active',
    live: true,
    phase: 'check',
    phaseIndex: 0,
    attempt: 1,
    iteration: 1,
    harness: null,
    reason: null,
    startedAt: '2026-01-10T12:00:00.000Z',
    updatedAt: '2026-01-10T12:00:00.000Z',
    endedAt: null,
    phases: null,
    loopChanged: false,
    tokens: null,
    questions: 0,
    questionsWaiting: 0,
  },
  visuals: {screenshots: [], reviews: []},
  documents: {folders: [], documents: [], truncated: false},
  decisions: [],
  prompts: [],
  tokens: [],
  events: [],
  activity: [],
  graph: {nodes: [], links: [], steps: [], whole: true, truncated: false},
  residue: RESIDUE,
  truncated: false,
};

const LIMIT_MS = 15_000;

/** The addresses the page asked for, in order. */
let asked: string[];

/** Stands in for the network: every request is answered by `answer`. */
function network(answer: () => Promise<Response>): void {
  vi.stubGlobal('fetch', (url: string): Promise<Response> => {
    asked.push(url);
    return answer();
  });
}

/**
 * Stands in for a network that never answers, as a browser's does: a request
 * whose signal aborts is refused. Gives the signal each request was sent with.
 */
function silentNetwork(): Array<AbortSignal | null | undefined> {
  const signals: Array<AbortSignal | null | undefined> = [];
  vi.stubGlobal(
    'fetch',
    (url: string, init?: RequestInit): Promise<Response> => {
      asked.push(url);
      signals.push(init?.signal);
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('The request was aborted.'));
        });
      });
    }
  );
  return signals;
}

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {'content-type': 'application/json'},
  });

beforeEach(() => {
  asked = [];
  // The page as opened with no checkout named in its address.
  vi.stubGlobal('window', {location: {search: '', pathname: '/'}});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('readResidueForApproval', () => {
  it('answers with the run’s residue when the viewer answers', async () => {
    // Arrange
    network(() => Promise.resolve(json(DETAIL, 200)));

    // Act
    const residue = await readResidueForApproval(RUN, LIMIT_MS);

    // Assert
    expect(residue).toEqual(RESIDUE);
    expect(asked).toEqual([`${API.run}${RUN}`]);
  });

  it('refuses, saying the residue did not arrive, when the viewer does not answer within the limit', async () => {
    // Arrange
    vi.useFakeTimers();
    network(() => new Promise<Response>(() => undefined));
    let settled = false;

    // Act
    const reading = readResidueForApproval(RUN, LIMIT_MS);
    const outcome = reading.then(
      () => {
        settled = true;
        return null;
      },
      (error: unknown) => {
        settled = true;
        return error;
      }
    );
    await vi.advanceTimersByTimeAsync(LIMIT_MS - 1);
    const settledBeforeTheLimit = settled;
    await vi.advanceTimersByTimeAsync(1);
    const error = await outcome;

    // Assert
    expect(settledBeforeTheLimit).toBe(false);
    expect(error).toBeInstanceOf(Error);
    expect(error instanceof Error ? error.message : '').toContain(
      'did not arrive'
    );
  });

  it('refuses with the viewer’s words where the viewer refuses', async () => {
    // Arrange
    network(() =>
      Promise.resolve(json({error: 'No run r_abc123abc123 is recorded.'}, 404))
    );

    // Act
    const reading = readResidueForApproval(RUN, LIMIT_MS);

    // Assert
    await expect(reading).rejects.toThrow('No run r_abc123abc123 is recorded.');
  });

  it('aborts its request when the limit passes, not before', async () => {
    // Arrange
    vi.useFakeTimers();
    const signals = silentNetwork();

    // Act
    const reading = readResidueForApproval(RUN, LIMIT_MS);
    const outcome = reading.then(
      () => null,
      (error: unknown) => error
    );
    await vi.advanceTimersByTimeAsync(LIMIT_MS - 1);
    const sent = signals[0];
    const abortedBeforeTheLimit = sent?.aborted;
    await vi.advanceTimersByTimeAsync(1);
    const error = await outcome;

    // Assert
    expect(asked).toEqual([`${API.run}${RUN}`]);
    expect(sent).toBeInstanceOf(AbortSignal);
    expect(abortedBeforeTheLimit).toBe(false);
    expect(sent?.aborted).toBe(true);
    expect(error instanceof Error ? error.message : '').toBe(
      'What the run rested on did not arrive within 15 seconds. Close this and press the button again.'
    );
  });

  it('aborts its request when the caller’s signal aborts, as when the dialog closes', async () => {
    // Arrange
    vi.useFakeTimers();
    const signals = silentNetwork();
    const dialog = new AbortController();

    // Act
    const reading = readResidueForApproval(RUN, LIMIT_MS, dialog.signal);
    const outcome = reading.then(
      () => null,
      (error: unknown) => error
    );
    await vi.advanceTimersByTimeAsync(0);
    const sent = signals[0];
    const abortedBeforeClosing = sent?.aborted;
    dialog.abort();
    await vi.advanceTimersByTimeAsync(0);
    const abortedOnClosing = sent?.aborted;
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    const error = await outcome;

    // Assert
    expect(asked).toEqual([`${API.run}${RUN}`]);
    expect(sent).toBeInstanceOf(AbortSignal);
    expect(abortedBeforeClosing).toBe(false);
    expect(abortedOnClosing).toBe(true);
    expect(error).toBeInstanceOf(Error);
  });

  it('aborts its request when the caller’s signal aborts, and when the limit passes, in a browser without `AbortSignal.any`', async () => {
    // Arrange
    vi.useFakeTimers();
    const signals = silentNetwork();
    const closed = new AbortController();
    const open = new AbortController();

    // Act
    const read = await withoutAbortSignalAny(async () => {
      const closing = readResidueForApproval(RUN, LIMIT_MS, closed.signal).then(
        () => null,
        (error: unknown) => error
      );
      const waiting = readResidueForApproval(RUN, LIMIT_MS, open.signal).then(
        () => null,
        (error: unknown) => error
      );
      await vi.advanceTimersByTimeAsync(0);
      const sentBefore = signals.map(signal => signal?.aborted);
      closed.abort();
      await vi.advanceTimersByTimeAsync(0);
      const sentOnClosing = signals.map(signal => signal?.aborted);
      await vi.advanceTimersByTimeAsync(LIMIT_MS);
      return {
        sentBefore,
        sentOnClosing,
        sentAtTheLimit: signals.map(signal => signal?.aborted),
        closingError: await closing,
        waitingError: await waiting,
      };
    });

    // Assert
    expect(asked).toEqual([`${API.run}${RUN}`, `${API.run}${RUN}`]);
    expect(signals.map(signal => signal instanceof AbortSignal)).toEqual([
      true,
      true,
    ]);
    expect(read.sentBefore).toEqual([false, false]);
    expect(read.sentOnClosing).toEqual([true, false]);
    expect(read.sentAtTheLimit).toEqual([true, true]);
    expect(read.closingError).toBeInstanceOf(Error);
    expect(
      read.waitingError instanceof Error ? read.waitingError.message : ''
    ).toBe(
      'What the run rested on did not arrive within 15 seconds. Close this and press the button again.'
    );
    expect(typeof AbortSignal.any).toBe('function');
  });
});

describe('an answer that is not one of the dashboard', () => {
  const NOT_ANSWERED =
    'The dashboard did not answer. Check that `lilcaddie view` is still running, then try again.';

  const refusalOf = (work: Promise<unknown>): Promise<unknown> =>
    work.then(
      () => null,
      (error: unknown) => error
    );

  it.each([
    ['a page', '<!doctype html><title>Sign in</title>', 200],
    ['the failure of something between', 'Bad gateway', 502],
    ['nothing at all', '', 200],
  ])(
    'says so where it is %s, and keeps why it could not be read',
    async (_what, body, status) => {
      // Arrange
      network(() => Promise.resolve(new Response(body, {status})));

      // Act
      const refused = await refusalOf(readDocument(RUN, 'plan.md'));

      // Assert
      expect(refused).toMatchObject({message: NOT_ANSWERED});
      expect(refused instanceof Error ? refused.cause : null).toBeInstanceOf(
        SyntaxError
      );
    }
  );

  it('is told the same way where there is no connection, and keeps why', async () => {
    // Arrange
    const lost = new TypeError('Failed to fetch');
    network(() => Promise.reject(lost));

    // Act
    const refused = await refusalOf(readDocument(RUN, 'plan.md'));

    // Assert
    expect(refused).toMatchObject({message: NOT_ANSWERED});
    expect(refused instanceof Error ? refused.cause : null).toBe(lost);
  });

  it('is told the same way for a button, where there is no connection', async () => {
    // Arrange
    const lost = new TypeError('Failed to fetch');
    network(() => Promise.reject(lost));

    // Act
    const refused = await refusalOf(actOn({action: 'abort', target: RUN}));

    // Assert
    expect(refused).toMatchObject({message: NOT_ANSWERED});
    expect(refused instanceof Error ? refused.cause : null).toBe(lost);
  });

  it('is not said of a request that was stopped on purpose', async () => {
    // Arrange
    const closed = new AbortController();
    const why = new DOMException('The dialog was closed.', 'AbortError');
    vi.stubGlobal(
      'fetch',
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(why);
          });
        })
    );
    const reading = refusalOf(
      readResidueForApproval(RUN, LIMIT_MS, closed.signal)
    );

    // Act
    closed.abort(why);

    // Assert
    expect(await reading).toBe(why);
  });
});

/**
 * Runs `act` as in a browser that has no `AbortSignal.any`, as Safari before
 * 17.4; puts it back afterwards, whatever `act` does.
 */
async function withoutAbortSignalAny<T>(act: () => Promise<T>): Promise<T> {
  const any = Object.getOwnPropertyDescriptor(AbortSignal, 'any');
  Reflect.deleteProperty(AbortSignal, 'any');
  try {
    return await act();
  } finally {
    if (any !== undefined) Object.defineProperty(AbortSignal, 'any', any);
  }
}

describe('the part of the architecture on the page', () => {
  const missing = (asked: string) =>
    ({state: 'missing', asked, closest: []}) as const;
  const first = settledWith(null, {
    ask: 1,
    part: 'package:api',
    answer: missing('package:api'),
    problem: null,
  });

  it('stays while another part is read, which is said to be opening', () => {
    // Arrange
    const asked = 'package:store';

    // Act
    const shown = shownArchitecture(first, asked);

    // Assert
    expect(shown).toEqual({
      answer: missing('package:api'),
      problem: null,
      opening: true,
    });
  });

  it('stays where the other part does not arrive, with the reason', () => {
    // Arrange
    const failed = settledWith(first, {
      ask: 2,
      part: 'package:store',
      answer: null,
      problem: 'It did not arrive.',
    });

    // Act
    const shown = shownArchitecture(failed, 'package:store');

    // Assert
    expect(shown).toEqual({
      answer: missing('package:api'),
      problem: 'It did not arrive.',
      opening: false,
    });
  });

  it('is not replaced by the late answer to an earlier question', () => {
    // Arrange
    const second = settledWith(first, {
      ask: 3,
      part: 'package:store',
      answer: missing('package:store'),
      problem: null,
    });

    // Act
    const after = settledWith(second, {
      ask: 2,
      part: 'package:web',
      answer: missing('package:web'),
      problem: null,
    });

    // Assert
    expect(shownArchitecture(after, 'package:store')).toEqual({
      answer: missing('package:store'),
      problem: null,
      opening: false,
    });
  });

  it('is kept as the same object where a new answer says the same', () => {
    // Arrange
    const before = shownArchitecture(first, 'package:api').answer;

    // Act
    const again = settledWith(first, {
      ask: 2,
      part: 'package:api',
      answer: missing('package:api'),
      problem: null,
    });

    // Assert
    expect(shownArchitecture(again, 'package:api').answer).toBe(before);
  });

  it('is nothing, and opening, before the first answer', () => {
    // Arrange
    const settled = null;

    // Act
    const shown = shownArchitecture(settled, 'app');

    // Assert
    expect(shown).toEqual({answer: null, problem: null, opening: true});
  });
});

describe('what the page reads again on every change', () => {
  /** Lets everything that is ready to go on do so. */
  const settle = (): Promise<void> =>
    new Promise(resolve => {
      setImmediate(resolve);
    });

  it('is read once more after the reading under way, however many changes came meanwhile', async () => {
    // Arrange
    const ends: Array<() => void> = [];
    const read = oneAtATime(
      () =>
        new Promise<void>(resolve => {
          ends.push(resolve);
        })
    );
    read();
    read();
    read();
    const during = ends.length;

    // Act
    ends[0]?.();
    await settle();

    // Assert
    expect(during).toBe(1);
    expect(ends.length).toBe(2);
    ends[1]?.();
    await settle();
    expect(ends.length).toBe(2);
  });

  it('is asked for one after the other, a refused one not keeping the next from being read', async () => {
    // Arrange
    const order: string[] = [];
    const reading =
      (name: string, fails = false) =>
      async (): Promise<void> => {
        order.push(`${name} asked`);
        await settle();
        if (fails) throw new Error(`${name} was refused.`);
        order.push(`${name} read`);
      };

    // Act
    const outcome = await readInTurn([
      reading('live'),
      reading('work', true),
      reading('usage'),
    ]).then(
      () => 'all read',
      (error: unknown) => String(error)
    );

    // Assert
    expect(order).toEqual([
      'live asked',
      'live read',
      'work asked',
      'usage asked',
      'usage read',
    ]);
    expect(outcome).toBe('Error: work was refused.');
  });
});

/** The part of a browser's page React asks for where nothing is drawn: an element that takes it, with its document. */
function placeToRender(): Element {
  const element: unknown = {
    nodeType: 1,
    nodeName: 'DIV',
    tagName: 'DIV',
    namespaceURI: 'http://www.w3.org/1999/xhtml',
    ownerDocument: {
      nodeType: 9,
      activeElement: null,
      addEventListener: () => undefined,
    },
    addEventListener: () => undefined,
  };
  return element as Element;
}

describe('what a page keeps read', () => {
  type Answer = (signal?: AbortSignal | null) => Promise<Response>;

  const NOTHING_RECORDED: Readonly<Record<string, unknown>> = {
    [API.state]: {
      acting: {enabled: false, passphrase: false, trust: null},
      project: 'shop',
      now: '2026-01-10T12:00:00.000Z',
      head: 0,
      cursor: {status: 'idle', epoch: 0, hops: 0, runId: null, reason: null},
      runs: [],
      workflows: [],
      mapProposals: 0,
      requests: [],
      waiting: [],
      recent: [],
    },
    [API.records]: {
      decisions: [],
      prompts: [],
      tokens: [],
      events: [],
      calls: [],
    },
    [API.teach]: {runs: []},
    [API.agents]: {
      listening: null,
      agents: [],
      links: [],
      tasks: [],
      messages: [],
    },
    [API.live]: {runs: [], more: 0, unread: []},
    [API.work]: {
      application: 'shop',
      git: true,
      worktrunk: false,
      items: [],
      queue: [],
    },
    [API.applications]: {file: 'list', problem: null, applications: []},
    [API.usage]: {
      until: '2026-01-10T12:00:00.000Z',
      harnesses: [],
      limits: [],
      transcripts: 0,
      records: 0,
      unread: [],
      truncated: false,
    },
    [API.fleet]: {
      now: '2026-01-10T12:00:00.000Z',
      agents: [],
      records: 0,
      unread: [],
      truncated: false,
    },
    [API.report]: {
      generatedAt: '2026-01-10T12:00:00.000Z',
      hours: 24,
      text: 'A quiet day.',
    },
  };

  const refused =
    (error: string): Answer =>
    () =>
      Promise.resolve(json({error}, 500));

  /** An answer that comes when the test gives it. */
  function held(): {
    readonly answer: Answer;
    readonly give: (body: unknown, status: number) => void;
  } {
    let arrive: (response: Response) => void = () => undefined;
    const response = new Promise<Response>(resolve => {
      arrive = resolve;
    });
    return {
      answer: async () => (await response).clone(),
      give: (body, status) => {
        arrive(json(body, status));
      },
    };
  }

  let answers: Map<string, Answer>;
  let openStream: () => void;
  /** The streams of changes the page opened, in order. */
  let streams: ReadonlyArray<{
    /** Ends it as the viewer does that refuses it: a browser does not open it again. */
    readonly refuse: () => void;
    /** Ends it as a lost connection does: the browser opens it again itself. */
    readonly lose: () => void;
    readonly open: () => void;
    /** Tells of a change, as the viewer does. */
    readonly change: () => void;
    readonly isClosed: () => boolean;
  }>;
  let root: Root;

  beforeEach(() => {
    answers = new Map();
    openStream = () => undefined;
    streams = [];
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('window', {
      location: {search: '', pathname: '/'},
      HTMLIFrameElement: vi.fn(),
    });
    vi.stubGlobal(
      'EventSource',
      class {
        static readonly CONNECTING = 0;
        static readonly OPEN = 1;
        static readonly CLOSED = 2;
        onopen: (() => void) | null = null;
        onerror: (() => void) | null = null;
        readyState = 0;
        constructor() {
          const fail = (readyState: number): void => {
            this.readyState = readyState;
            this.onerror?.();
          };
          openStream = () => {
            this.readyState = 1;
            this.onopen?.();
          };
          const heard = new Set<() => void>();
          this.addEventListener = (type, listener) => {
            if (type === 'change') heard.add(listener);
          };
          this.removeEventListener = (_type, listener) => {
            heard.delete(listener);
          };
          streams = [
            ...streams,
            {
              refuse: () => {
                fail(2);
              },
              lose: () => {
                fail(0);
              },
              open: openStream,
              change: () => {
                for (const listener of heard) listener();
              },
              isClosed: () => this.readyState === 2,
            },
          ];
        }
        addEventListener: (type: string, listener: () => void) => void;
        removeEventListener: (type: string, listener: () => void) => void;
        close(): void {
          this.readyState = 2;
        }
      }
    );
    vi.stubGlobal(
      'fetch',
      (url: string, init?: RequestInit): Promise<Response> => {
        asked.push(url);
        return (
          answers.get(url)?.(init?.signal) ??
          Promise.resolve(json(NOTHING_RECORDED[url], 200))
        );
      }
    );
    root = createRoot(placeToRender());
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
      await everythingReady();
    });
  });

  /** Lets every answer that is there be read, and what waits on it be asked for. */
  async function everythingReady(): Promise<void> {
    for (let turn = 0; turn < 100; turn++) {
      await new Promise(resolve => {
        setImmediate(resolve);
      });
    }
  }

  async function doing(work: () => void): Promise<void> {
    await act(async () => {
      work();
      await everythingReady();
    });
  }

  /** Opens a page that watches; the function it gives says what that page holds now. */
  async function openPage(): Promise<() => Watched> {
    let watched: Watched | undefined;
    const page = (): null => {
      watched = useWatched(null);
      return null;
    };
    await doing(() => {
      root.render(createElement(page));
    });
    return () => {
      if (watched === undefined) throw new Error('The page was not shown.');
      return watched;
    };
  }

  /** Opens the page of a run; the functions it gives go to another, and say what that page holds now. */
  async function openRun(run: string): Promise<{
    readonly show: (run: string) => Promise<void>;
    readonly now: () => Watched;
  }> {
    let watched: Watched | undefined;
    const page = ({shown}: {readonly shown: string}): null => {
      watched = useWatched(shown);
      return null;
    };
    const show = (shown: string): Promise<void> =>
      doing(() => {
        root.render(createElement(page, {shown}));
      });
    await show(run);
    return {
      show,
      now: () => {
        if (watched === undefined) throw new Error('The page was not shown.');
        return watched;
      },
    };
  }

  /** Opens the architecture page; the function it gives says what that page holds now. */
  async function openArchitecture(): Promise<{
    /** Shows a part, or another page of the dashboard where `part` is null. */
    readonly show: (part: string | null, changes: number) => Promise<void>;
    readonly now: () => WatchedArchitecture;
  }> {
    let watched: WatchedArchitecture | undefined;
    const page = ({
      part,
      changes,
    }: {
      readonly part: string | null;
      readonly changes: number;
    }): null => {
      watched = useArchitecture(part, changes);
      return null;
    };
    const show = (part: string | null, changes: number): Promise<void> =>
      doing(() => {
        root.render(createElement(page, {part, changes}));
      });
    await show('package:api', 0);
    return {
      show,
      now: () => {
        if (watched === undefined) throw new Error('The page was not shown.');
        return watched;
      },
    };
  }

  it('shows no failure where a person leaves a run before its detail came', async () => {
    // Arrange
    const untilLeft: Answer = signal =>
      new Promise((_, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new Error('This operation was aborted'));
        });
      });
    answers.set(`${API.run}r_first`, untilLeft);
    answers.set(`${API.run}r_second`, untilLeft);
    const page = await openRun('r_first');

    // Act
    await page.show('r_second');

    // Assert
    expect(asked).toContain(`${API.run}r_second`);
    expect(page.now().problem).toBeNull();
  });

  const missing = (part: string, closest: readonly string[] = []) => ({
    state: 'missing',
    asked: part,
    closest,
  });
  const partAt = (part: string): string =>
    `${API.architecture}?part=${encodeURIComponent(part)}`;
  const answersWith =
    (body: unknown): Answer =>
    () =>
      Promise.resolve(json(body, 200));

  it('has the open part of the architecture read again when something changed', async () => {
    // Arrange
    answers.set(partAt('package:api'), answersWith(missing('package:api')));
    const page = await openArchitecture();
    const before = page.now().answer;
    const moved = missing('package:api', ['package:api2']);
    answers.set(partAt('package:api'), answersWith(moved));

    // Act
    await page.show('package:api', 1);

    // Assert
    expect(before).toEqual(missing('package:api'));
    expect(page.now().answer).toEqual(moved);
  });

  it('has another part of the architecture read once, where it is opened with a change', async () => {
    // Arrange
    answers.set(partAt('package:api'), answersWith(missing('package:api')));
    answers.set(partAt('package:store'), answersWith(missing('package:store')));
    const page = await openArchitecture();

    // Act
    await page.show('package:store', 1);

    // Assert
    expect(asked).toEqual([partAt('package:api'), partAt('package:store')]);
    expect(page.now()).toMatchObject({
      answer: missing('package:store'),
      problem: null,
      opening: false,
    });
  });

  it('has another part of the architecture read once it is opened, the one before it staying until then', async () => {
    // Arrange
    const store = held();
    answers.set(partAt('package:api'), answersWith(missing('package:api')));
    answers.set(partAt('package:store'), store.answer);
    const page = await openArchitecture();

    // Act
    await page.show('package:store', 0);

    // Assert
    expect(asked).toEqual([partAt('package:api'), partAt('package:store')]);
    expect(page.now()).toMatchObject({
      answer: missing('package:api'),
      problem: null,
      opening: true,
    });
  });

  it('has a part of the architecture that was refused read when it is asked for again', async () => {
    // Arrange
    answers.set(partAt('package:api'), refused('It could not be read.'));
    const page = await openArchitecture();
    const before = page.now().problem;
    answers.set(partAt('package:api'), answersWith(missing('package:api')));

    // Act
    await doing(() => {
      page.now().askAgain();
    });

    // Assert
    expect(before).toBe('It could not be read.');
    expect(page.now()).toMatchObject({
      answer: missing('package:api'),
      problem: null,
      opening: false,
    });
  });

  it('says nothing of the refusal of a part of the architecture while it is asked for again', async () => {
    // Arrange
    answers.set(partAt('package:api'), refused('It could not be read.'));
    const page = await openArchitecture();
    const before = page.now().problem;
    answers.set(partAt('package:api'), held().answer);

    // Act
    await doing(() => {
      page.now().askAgain();
    });

    // Assert
    expect(before).toBe('It could not be read.');
    expect(page.now()).toMatchObject({
      answer: null,
      problem: null,
      opening: true,
    });
  });

  it.each([
    ['waits for', 29_999, null, true],
    [
      'gives up on',
      30_000,
      'The architecture did not arrive within 30 seconds.',
      false,
    ],
  ])(
    '%s a part of the architecture that does not arrive for %i ms',
    async (_does, waited, problem, opening) => {
      // Arrange
      vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
      answers.set(
        partAt('package:api'),
        () => new Promise<Response>(() => undefined)
      );
      const page = await openArchitecture();

      // Act
      await doing(() => {
        vi.advanceTimersByTime(waited);
      });

      // Assert
      expect(page.now()).toMatchObject({answer: null, problem, opening});
    }
  );

  it('says nothing of a part of the architecture that was refused while the next one is opening', async () => {
    // Arrange
    answers.set(partAt('package:api'), refused('It could not be read.'));
    answers.set(partAt('package:store'), held().answer);
    const page = await openArchitecture();
    const before = page.now().problem;

    // Act
    await page.show('package:store', 0);

    // Assert
    expect(before).toBe('It could not be read.');
    expect(page.now()).toMatchObject({problem: null, opening: true});
  });

  it('opens a part of the architecture afresh for one who comes back to it after it was refused', async () => {
    // Arrange
    answers.set(partAt('package:api'), refused('It could not be read.'));
    const page = await openArchitecture();
    const before = page.now().problem;
    answers.set(partAt('package:api'), held().answer);
    await page.show(null, 0);

    // Act
    await page.show('package:api', 0);

    // Assert
    expect(before).toBe('It could not be read.');
    expect(page.now()).toMatchObject({problem: null, opening: true});
  });

  it('shows a part of the architecture that had arrived at once to one who comes back to it', async () => {
    // Arrange
    answers.set(partAt('package:api'), answersWith(missing('package:api')));
    const page = await openArchitecture();
    answers.set(partAt('package:api'), held().answer);
    await page.show(null, 0);

    // Act
    await page.show('package:api', 0);

    // Assert
    expect(page.now()).toMatchObject({
      answer: missing('package:api'),
      problem: null,
      opening: false,
    });
  });

  it('says what to do where the dashboard no longer answers for a part of the architecture', async () => {
    // Arrange
    answers.set(partAt('package:api'), () =>
      Promise.reject(new TypeError('Failed to fetch'))
    );

    // Act
    const page = await openArchitecture();

    // Assert
    expect(page.now().problem).toBe(
      'The dashboard did not answer. Check that `lilcaddie view` is still running, then try again.'
    );
  });

  it('keeps the run that was opened, though the answer for the one that was left comes after it', async () => {
    // Arrange: the network answers for the run that was left, though nobody waits for it any more.
    const other = 'r_def456def456';
    const left = held();
    answers.set(`${API.run}${RUN}`, left.answer);
    answers.set(
      `${API.run}${other}`,
      answersWith({...DETAIL, run: {...DETAIL.run, id: other}})
    );
    const page = await openRun(RUN);
    await page.show(other);
    const before = page.now().detail?.run.id;

    // Act
    await doing(() => {
      left.give(DETAIL, 200);
    });

    // Assert
    expect(before).toBe(other);
    expect(page.now().detail?.run.id).toBe(other);
    expect(page.now().problem).toBeNull();
  });

  it('asks for the report of the last day before the views across checkouts', async () => {
    // Arrange
    await openPage();
    asked = [];

    // Act
    await doing(openStream);

    // Assert
    const across: readonly string[] = [
      API.report,
      API.live,
      API.work,
      API.applications,
      API.usage,
      API.fleet,
    ];
    expect(asked.filter(url => across.includes(url))).toEqual(across);
  });

  it('goes on saying why a view across checkouts was refused when this checkout is read after it', async () => {
    // Arrange
    const state = held();
    answers.set(API.state, state.answer);
    answers.set(API.usage, refused('The usage could not be read.'));
    const page = await openPage();
    await doing(openStream);
    const before = page().problem;

    // Act
    await doing(() => {
      state.give(NOTHING_RECORDED[API.state], 200);
    });

    // Assert
    expect(before).toBe('The usage could not be read.');
    expect(page().state?.project).toBe('shop');
    expect(page().problem).toBe('The usage could not be read.');
  });

  it('says why this checkout was not read first, and the other reason once it was', async () => {
    // Arrange
    answers.set(API.state, refused('The record could not be read.'));
    answers.set(API.usage, refused('The usage could not be read.'));
    const page = await openPage();
    await doing(openStream);
    const both = page().problem;
    answers.delete(API.state);

    // Act
    await doing(() => {
      page().reread();
    });

    // Assert
    expect(both).toBe('The record could not be read.');
    expect(page().problem).toBe('The usage could not be read.');
  });

  it('goes on saying why this checkout was not read where every view across checkouts was', async () => {
    // Arrange
    answers.set(API.state, refused('The record could not be read.'));
    const page = await openPage();

    // Act
    await doing(openStream);

    // Assert
    expect(page().fleet).toEqual(NOTHING_RECORDED[API.fleet]);
    expect(page().problem).toBe('The record could not be read.');
  });

  it('asks again on the next change for a view across checkouts that was refused, and then says nothing of it', async () => {
    // Arrange
    answers.set(API.usage, refused('The usage could not be read.'));
    const page = await openPage();
    await doing(openStream);
    const before = page().usage;
    answers.delete(API.usage);

    // Act
    await doing(() => {
      page().reread();
    });

    // Assert
    expect(before).toBeNull();
    expect(page().usage).toEqual(NOTHING_RECORDED[API.usage]);
    expect(page().problem).toBeNull();
  });

  it('says what the viewer says of a view that took it all of its 120 seconds', async () => {
    // Arrange
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
    const told =
      'The checkouts were not read within 120 seconds.\n→ Reload the page to read them again.';
    const usage = held();
    answers.set(API.usage, usage.answer);
    const page = await openPage();
    await doing(openStream);
    await doing(() => {
      vi.advanceTimersByTime(120_000);
    });

    // Act
    await doing(() => {
      usage.give({error: told}, 500);
    });

    // Assert
    expect(page().problem).toBe(told);
  });

  it.each([
    ['waits for', 149_999, null],
    ['gives up on', 150_000, 'The viewer did not answer within 150 seconds.'],
  ])(
    '%s a view the viewer does not answer for %i ms',
    async (_does, waited, problem) => {
      // Arrange
      vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
      answers.set(API.usage, () => new Promise<Response>(() => undefined));
      const page = await openPage();
      await doing(openStream);

      // Act
      await doing(() => {
        vi.advanceTimersByTime(waited);
      });

      // Assert
      expect(page().live).toEqual(NOTHING_RECORDED[API.live]);
      expect(page().problem).toBe(problem);
    }
  );

  it.each([
    ['waits for', 149_999, null],
    ['gives up on', 150_000, 'The viewer did not answer within 150 seconds.'],
  ])(
    '%s the detail of a run the viewer does not answer for %i ms',
    async (_does, waited, problem) => {
      // Arrange
      vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
      answers.set(
        `${API.run}${RUN}`,
        () => new Promise<Response>(() => undefined)
      );
      const page = await openRun(RUN);
      await doing(openStream);

      // Act
      await doing(() => {
        vi.advanceTimersByTime(waited);
      });

      // Assert
      expect(page.now().detail).toBeNull();
      expect(page.now().problem).toBe(problem);
    }
  );

  describe('of the stream of changes', () => {
    const REOPENED_AFTER_MS = 5_000;
    const ACROSS: readonly string[] = [
      API.report,
      API.live,
      API.work,
      API.applications,
      API.usage,
      API.fleet,
    ];

    beforeEach(() => {
      vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
    });

    const pass = (milliseconds: number): Promise<void> =>
      doing(() => {
        vi.advanceTimersByTime(milliseconds);
      });

    it('opens it again five seconds after it was refused, and says that it is connected once it is', async () => {
      // Arrange
      const page = await openPage();
      await doing(() => {
        streams[0]?.refuse();
      });
      const connected = [page().connected];
      await pass(REOPENED_AFTER_MS - 1);
      const early = streams.length;

      // Act
      await pass(1);

      // Assert
      expect(early).toBe(1);
      expect(streams).toHaveLength(2);
      await doing(() => {
        streams[1]?.open();
      });
      connected.push(page().connected);
      expect(connected).toEqual([false, true]);
    });

    it('opens it again each time it is refused', async () => {
      // Arrange
      await openPage();
      await doing(() => {
        streams[0]?.refuse();
      });
      await pass(REOPENED_AFTER_MS);
      await doing(() => {
        streams[1]?.refuse();
      });

      // Act
      await pass(REOPENED_AFTER_MS);

      // Assert
      expect(streams).toHaveLength(3);
    });

    it('asks once for the state where it is refused, and says why that was refused', async () => {
      // Arrange: the page was read, and since then the viewer refuses it.
      const page = await openPage();
      const before = page().problem;
      const told =
        'This viewer answers only a page opened from the address lilcaddie printed.';
      answers.set(API.state, refused(told));
      asked = [];

      // Act
      await doing(() => {
        streams[0]?.refuse();
      });

      // Assert
      expect(before).toBeNull();
      expect(asked.filter(url => url === API.state)).toEqual([API.state]);
      expect(page().problem).toBe(told);
      expect(page().connected).toBe(false);
    });

    it('asks once for the state where it is refused twice without having been open between', async () => {
      // Arrange
      await openPage();
      asked = [];
      await doing(() => {
        streams[0]?.refuse();
      });
      await pass(REOPENED_AFTER_MS);

      // Act
      await doing(() => {
        streams[1]?.refuse();
      });

      // Assert
      expect(streams).toHaveLength(2);
      expect(asked.filter(url => url === API.state)).toEqual([API.state]);
    });

    it('asks for the state once more where it is refused after it was open again', async () => {
      // Arrange
      await openPage();
      await doing(() => {
        streams[0]?.refuse();
      });
      await pass(REOPENED_AFTER_MS);
      await doing(() => {
        streams[1]?.open();
      });
      asked = [];

      // Act
      await doing(() => {
        streams[1]?.refuse();
      });

      // Assert
      expect(asked.filter(url => url === API.state)).toEqual([API.state]);
    });

    it('has the run that is open read again when it tells of a change', async () => {
      // Arrange
      const run = `${API.run}${RUN}`;
      answers.set(run, answersWith(DETAIL));
      const page = await openRun(RUN);
      await doing(openStream);
      asked = [];
      answers.set(
        run,
        answersWith({...DETAIL, run: {...DETAIL.run, iteration: 2}})
      );

      // Act
      await doing(() => {
        streams[0]?.change();
      });

      // Assert
      expect(asked.filter(url => url === run)).toEqual([run]);
      expect(page.now().detail?.run.iteration).toBe(2);
    });

    it('reads the views across checkouts once where it opens before the page stops waiting for it', async () => {
      // Arrange: the page waits 5 seconds for it to open, and then reads them without it.
      await openPage();
      await pass(4_999);
      await doing(openStream);

      // Act
      await pass(1);

      // Assert
      expect(asked.filter(url => ACROSS.includes(url))).toEqual(ACROSS);
    });

    it('is closed with the page, which then asks for nothing more', async () => {
      // Arrange
      await openPage();
      await doing(openStream);
      asked = [];
      await doing(() => {
        root.render(null);
      });

      // Act
      await doing(() => {
        streams[0]?.change();
      });

      // Assert
      expect(streams[0]?.isClosed()).toBe(true);
      expect(asked).toEqual([]);
    });

    it('has the views across checkouts not read for a page that was gone before it opened', async () => {
      // Arrange: the page waits 5 seconds for it to open, and then reads them without it.
      await openPage();
      await pass(4_999);
      await doing(() => {
        root.render(null);
      });

      // Act
      await pass(1);

      // Assert
      expect(asked.filter(url => ACROSS.includes(url))).toEqual([]);
    });

    it('leaves one that only broke off to the browser, which opens it again itself', async () => {
      // Arrange
      await openPage();
      await doing(() => {
        streams[0]?.lose();
      });
      await pass(2 * REOPENED_AFTER_MS);
      const afterLoss = streams.length;
      await doing(() => {
        streams[0]?.refuse();
      });

      // Act
      await pass(REOPENED_AFTER_MS);

      // Assert
      expect(afterLoss).toBe(1);
      expect(streams).toHaveLength(2);
    });

    it('opens none for a page that is gone', async () => {
      // Arrange
      await openPage();
      await doing(() => {
        streams[0]?.refuse();
      });
      await pass(REOPENED_AFTER_MS);
      const whileOpen = streams.length;
      await doing(() => {
        streams[1]?.refuse();
      });
      await doing(() => {
        root.render(null);
      });

      // Act
      await pass(REOPENED_AFTER_MS);

      // Assert
      expect(whileOpen).toBe(2);
      expect(streams).toHaveLength(2);
    });

    it.each([
      ['is refused each time', true],
      ['is never answered', false],
    ])(
      'reads the views across checkouts once where it %s',
      async (_what, isRefused) => {
        // Arrange
        const page = await openPage();

        // Act
        for (let turn = 0; turn < 2; turn++) {
          await doing(() => {
            if (isRefused) streams.at(-1)?.refuse();
          });
          await pass(REOPENED_AFTER_MS);
        }

        // Assert
        expect(asked.filter(url => ACROSS.includes(url))).toEqual(ACROSS);
        expect(page().usage).toEqual(NOTHING_RECORDED[API.usage]);
      }
    );
  });
});
