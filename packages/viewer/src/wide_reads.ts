import * as fs from 'node:fs';
import * as path from 'node:path';
import {Worker} from 'node:worker_threads';

import {ERROR_CODES, LilCaddieError, canonicalJson} from '@lilcaddie/shared';
import {z} from 'zod';

import {canonical} from './applications.js';
import {installed} from './installed.js';

const SCRIPT = 'wide_reads_worker.js';
/** The second is for this module run from its source, which has no compiled script beside it. */
const SCRIPT_LOCATIONS = [`./${SCRIPT}`, `../dist/${SCRIPT}`] as const;

/** Long enough for a first read of many checkouts, which asks git twice for each. */
const WIDE_READ_LIMIT_MS = 120_000;

/** The most checkouts with a record that are watched for changes. */
const MAX_WATCHED_CHECKOUTS = 50;

/** The most checkouts that are listed of each kind: with a record, and without one. */
export const MAX_LISTED_CHECKOUTS = 1_000;

const wideAskSchema = z.discriminatedUnion('view', [
  z.object({
    view: z.enum(['applications', 'usage', 'fleet', 'checkouts']),
    root: z.string().min(1),
  }),
  z.object({
    view: z.literal('work'),
    root: z.string().min(1),
    /** The id of a checkout as a page names it, or null for the one at the root. */
    checkout: z.string().min(1).nullable(),
  }),
  z.object({
    view: z.literal('checkout'),
    root: z.string().min(1),
    /** The id of a checkout as a page names it. */
    checkout: z.string().min(1),
  }),
]);
export type WideAsk = Readonly<z.infer<typeof wideAskSchema>>;

/** The answer to `checkout`: its folder. */
export const checkoutFolderSchema = z.string().min(1);

/** The answer to `checkouts`: those of every application, each once. */
export const listedCheckoutsSchema = z.object({
  recorded: z.array(z.string()).readonly(),
  unrecorded: z.array(z.string()).readonly(),
  /** The main checkout of each repository, with its `worktreesStamp` from before git was asked. */
  mains: z
    .array(z.object({folder: z.string(), stamp: z.number()}).readonly())
    .readonly(),
  /** The applications in git for which git gave no answer in time. */
  unanswered: z.array(z.string()).readonly(),
});
export type ListedCheckouts = Readonly<z.infer<typeof listedCheckoutsSchema>>;

/**
 * What is watched after a listing: of the checkouts with a record, those watched before come first, so that none
 * loses its place while it is listed. A checkout does not say which repository it is of, so while any repository
 * gave no answer, every one from before that is not listed now is kept.
 */
export function mergedListing(
  listed: ListedCheckouts,
  before: ListedCheckouts | null
): ListedCheckouts {
  const then = before ?? {recorded: [], unrecorded: [], mains: []};
  const recorded = new Set(listed.recorded.map(canonical));
  const named = new Set([...recorded, ...listed.unrecorded.map(canonical)]);
  const namedMains = new Set(listed.mains.map(({folder}) => canonical(folder)));
  const isLeftOut = (
    folder: string,
    names: ReadonlySet<string> = named
  ): boolean => listed.unanswered.length > 0 && !names.has(canonical(folder));
  const still = then.recorded.filter(
    tree => recorded.has(canonical(tree)) || isLeftOut(tree)
  );
  const placed = new Set(still.map(canonical));
  return {
    ...listed,
    recorded: [
      ...still,
      ...listed.recorded.filter(tree => !placed.has(canonical(tree))),
    ].slice(0, MAX_WATCHED_CHECKOUTS),
    unrecorded: [
      ...listed.unrecorded,
      ...then.unrecorded.filter(tree => isLeftOut(tree)),
    ].slice(0, MAX_LISTED_CHECKOUTS),
    mains: [
      ...listed.mains,
      ...then.mains.filter(({folder}) => isLeftOut(folder, namedMains)),
    ],
  };
}

/** The listing once some of those without a record got one: they are watched, in place of the last ones where there is no room. */
export function withArrivals(
  listing: ListedCheckouts,
  arrived: readonly string[]
): ListedCheckouts {
  const watched = arrived.slice(0, MAX_WATCHED_CHECKOUTS);
  const gone = new Set(arrived);
  return {
    ...listing,
    recorded: [
      ...listing.recorded.slice(0, MAX_WATCHED_CHECKOUTS - watched.length),
      ...watched,
    ],
    unrecorded: listing.unrecorded.filter(tree => !gone.has(tree)),
  };
}

/** When git last added or took away a worktree of a repository, whose own folder of them changes then; 0 where it has none. */
export function worktreesStamp(main: string): number {
  try {
    return fs.statSync(path.join(main, '.git', 'worktrees')).mtimeMs;
  } catch {
    // No such folder: git makes it with the first worktree beside the main one.
    return 0;
  }
}

/** What the thread is sent. */
export const wideRequestSchema = z.object({id: z.int(), ask: wideAskSchema});

/** What the thread answers. */
const wideReplySchema = z.discriminatedUnion('ok', [
  z.object({id: z.int(), ok: z.literal(true), view: z.unknown()}),
  z.object({
    id: z.int(),
    ok: z.literal(false),
    code: z.enum(ERROR_CODES),
    message: z.string(),
    hint: z.string().optional(),
  }),
]);
export type WideReply = Readonly<z.infer<typeof wideReplySchema>>;

export interface WideReads {
  read(ask: WideAsk): Promise<unknown>;
  close(): Promise<void>;
}

export interface WideReadsOptions {
  readonly script?: string;
  readonly limitMs?: number;
  /** Whether the time a read waits for the ones before it counts towards its limit. Left out, it does not. */
  readonly limitFrom?: 'asked' | 'begun';
}

interface Waiting {
  readonly id: number;
  readonly ask: WideAsk;
  readonly answer: Promise<unknown>;
  readonly resolve: (view: unknown) => void;
  readonly refuse: (error: LilCaddieError) => void;
  /** Undefined until its time begins to count. */
  limit: NodeJS.Timeout | undefined;
  /** Whether a thread died while it waited. The next one that does refuses it. */
  outlivedThread: boolean;
}

function waitingFor(id: number, ask: WideAsk): Waiting {
  let resolve: Waiting['resolve'] = () => undefined;
  let refuse: Waiting['refuse'] = () => undefined;
  const answer = new Promise<unknown>((resolved, rejected) => {
    resolve = resolved;
    refuse = rejected;
  });
  const read: Waiting = {
    id,
    ask,
    answer,
    resolve: view => {
      clearTimeout(read.limit);
      resolve(view);
    },
    refuse: error => {
      clearTimeout(read.limit);
      refuse(error);
    },
    limit: undefined,
    outlivedThread: false,
  };
  return read;
}

function notRead(
  message: string,
  hint: string,
  cause?: unknown
): LilCaddieError {
  return new LilCaddieError(message, {code: 'E_STORE', hint, cause});
}

/** Reads the views across checkouts in a thread of their own, one at a time, so that nothing else waits for them. */
export function startWideReads(options: WideReadsOptions = {}): WideReads {
  const {
    script = installed('The script that reads the checkouts', SCRIPT_LOCATIONS),
    limitMs = WIDE_READ_LIMIT_MS,
    limitFrom = 'begun',
  } = options;
  let thread: Worker | null = null;
  let reading: Waiting | null = null;
  let queued: readonly Waiting[] = [];
  let lastId = 0;
  let closing: Promise<void> | null = null;

  const stopReading = async (why: LilCaddieError): Promise<void> => {
    const stopped = thread;
    const begun = reading;
    thread = null;
    reading = null;
    begun?.refuse(why);
    await stopped?.terminate();
  };

  const stop = async (why: LilCaddieError): Promise<void> => {
    const refused = queued;
    queued = [];
    for (const read of refused) read.refuse(why);
    await stopReading(why);
  };

  // Every limit is as long, so of those that count from when they were asked for, the one being read ends first.
  const startLimit = (read: Waiting): void => {
    read.limit = setTimeout(() => {
      const why = notRead(
        `The checkouts were not read within ${limitMs / 1_000} seconds.`,
        'Reload the page to read them again. `lilcaddie view --forget <repository>` takes an application off the list.'
      );
      void stopReading(why);
      // Those behind it never began: the next thread reads them.
      readNext();
    }, limitMs);
    read.limit.unref();
  };

  const readNext = (): void => {
    const [next, ...rest] = queued;
    if (reading !== null || next === undefined) return;
    try {
      thread ??= start();
    } catch (error) {
      void stop(
        notRead(
          'The thread that reads the checkouts could not be started.',
          'Close programs this machine can spare, then reload the page.',
          error
        )
      );
      return;
    }
    queued = rest;
    if (limitFrom === 'begun') startLimit(next);
    reading = next;
    thread.postMessage({id: next.id, ask: next.ask});
  };

  const start = (): Worker => {
    const started = new Worker(script);
    const lost = (cause?: unknown): void => {
      if (thread !== started) return;
      const why = notRead(
        'The thread that reads the checkouts stopped before it answered.',
        'Reload the page: a new one is started for the next read.',
        cause
      );
      const refused = queued.filter(read => read.outlivedThread);
      queued = queued.filter(read => !read.outlivedThread);
      for (const read of refused) read.refuse(why);
      for (const read of queued) read.outlivedThread = true;
      void stopReading(why);
      readNext();
    };
    started.on('message', (given: unknown) => {
      if (thread !== started) return;
      const reply = wideReplySchema.safeParse(given);
      if (!reply.success || reply.data.id !== reading?.id) {
        lost(reply.error);
        return;
      }
      const read = reading;
      reading = null;
      if (reply.data.ok) {
        read.resolve(reply.data.view);
      } else {
        const {code, message, hint} = reply.data;
        read.refuse(
          new LilCaddieError(message, {
            code,
            ...(hint === undefined ? {} : {hint}),
          })
        );
      }
      readNext();
    });
    started.on('messageerror', lost);
    started.on('error', lost);
    started.on('exit', () => {
      lost();
    });
    started.unref();
    return started;
  };

  return {
    read: async ask => {
      if (closing !== null) {
        throw notRead(
          'The viewer is closed, so it reads no checkouts.',
          'Start it again with `lilcaddie view`.'
        );
      }
      // One that has not begun will see everything that has changed until now, so it answers this ask too.
      const asked = canonicalJson(ask);
      const same = queued.find(read => canonicalJson(read.ask) === asked);
      if (same !== undefined) return same.answer;
      lastId += 1;
      const read = waitingFor(lastId, ask);
      if (limitFrom === 'asked') startLimit(read);
      queued = [...queued, read];
      readNext();
      return read.answer;
    },
    close: () => {
      closing ??= stop(
        notRead(
          'The viewer closed before the checkouts were read.',
          'Start it again with `lilcaddie view`.'
        )
      );
      return closing;
    },
  };
}
