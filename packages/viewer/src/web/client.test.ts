import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {API} from '../api.js';
import {readResidueForApproval} from './client.js';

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
