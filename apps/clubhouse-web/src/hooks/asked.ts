import {useCallback, useEffect, useRef, useState} from 'react';

import type {Asker} from '../api/clubhouse_api.js';

/** What a page has asked the server for: what came, or why it did not. */
export interface Asked<T> {
  /** What came; kept while it is asked for again. */
  readonly value: T | undefined;
  /** Why it did not come, until it is asked for again. */
  readonly error: Error | undefined;
  /** Whether an answer is on its way. */
  readonly loading: boolean;
  /** Who asked for what is shown: the page, where a {@link refresh} brought it. */
  readonly broughtBy: Asker;
  /** When what is shown came, by `performance.now()`; null where nothing is. */
  readonly cameAt: number | null;
  /** {@link cameAt} where the last {@link refresh} failed; else null. */
  readonly behindSince: number | null;
  /** Asks again, and says whether it did: not while an answer is on its way, nor where nothing is asked for. */
  readonly again: () => boolean;
  /** Asks again even while an answer is on its way, and drops that one: it can be from before a change just made. */
  readonly anew: () => void;
  /** Changes what came, without asking. An answer to a {@link refresh} on its way is from before the change, and dropped. */
  readonly change: (changed: (value: T) => T) => void;
  /**
   * Asks again for the page itself: what is shown stays until an answer takes its place, and where none comes.
   * An answer that comes while `mayShow` says no is dropped. Asks nothing while an answer is on its way, nor where
   * nothing is shown.
   */
  readonly refresh: (mayShow: () => boolean) => void;
  /** When the server was last asked, by `performance.now()`. */
  readonly askedAt: () => number;
}

interface Held<T> {
  readonly key: string | null;
  readonly value: T | undefined;
  readonly error: Error | undefined;
  readonly loading: boolean;
  readonly broughtBy: Asker;
  /** When `value` came, by `performance.now()`. */
  readonly cameAt: number | null;
  /** Whether the last asking of the page itself failed. */
  readonly behind: boolean;
}

/** What came for a key before, when, by `performance.now()`, and whether it could not be brought up to date since. */
export interface Came<T> {
  readonly value: T;
  readonly cameAt: number | null;
  readonly behind: boolean;
}

const asError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

const startOf = <T>(key: string | null, came?: Came<T>): Held<T> => ({
  key,
  value: came?.value,
  error: undefined,
  loading: key !== null && came === undefined,
  broughtBy: 'person',
  cameAt: came?.cameAt ?? null,
  behind: came?.behind ?? false,
});

/**
 * Asks for what `key` names, when the page is shown and whenever `key` is another; where it is null, for nothing.
 * An answer to an earlier asking is dropped. `ask` is told who asks: the page, for {@link Asked.refresh}, else a person.
 * Where `came` says what came for the first key before, that is shown from the start and not asked for.
 */
export function useAsked<T>(
  key: string | null,
  ask: (asker: Asker) => Promise<T>,
  came?: Came<T>
): Asked<T> {
  const [held, setHeld] = useState<Held<T>>(() => startOf(key, came));
  const latest = useRef(ask);
  const asking = useRef(0);
  const busy = useRef(false);
  /** Whether what is on its way was asked for by {@link Asked.refresh}. */
  const quiet = useRef(false);
  const lastAsked = useRef(0);
  const shows = useRef(false);
  /** What is asked for now, also for a caller that waited since before it was; null once the page is gone. */
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    latest.current = ask;
    shows.current = held.value !== undefined && held.key === key;
  });

  const load = useCallback((asked: string): void => {
    const own = ++asking.current;
    busy.current = true;
    quiet.current = false;
    lastAsked.current = performance.now();
    const settle = (
      came: Pick<Held<T>, 'value' | 'error' | 'cameAt'>
    ): void => {
      if (asking.current !== own) return;
      busy.current = false;
      setHeld({
        key: asked,
        loading: false,
        broughtBy: 'person',
        behind: false,
        ...came,
      });
    };
    latest
      .current('person')
      .then(value => {
        settle({value, error: undefined, cameAt: performance.now()});
      })
      .catch((error: unknown) => {
        settle({value: undefined, error: asError(error), cameAt: null});
      });
  }, []);

  useEffect(() => {
    setHeld(before => (before.key === key ? before : startOf(key)));
    if (key === null) return undefined;
    wanted.current = key;
    if (!shows.current) load(key);
    return () => {
      wanted.current = null;
      asking.current++;
      busy.current = false;
    };
  }, [key, load]);

  const anew = useCallback((): void => {
    if (wanted.current === null) return;
    setHeld(before => ({...before, error: undefined, loading: true}));
    load(wanted.current);
  }, [load]);

  const again = useCallback((): boolean => {
    if (wanted.current === null || busy.current) return false;
    anew();
    return true;
  }, [anew]);

  const refresh = useCallback((mayShow: () => boolean): void => {
    if (wanted.current === null || busy.current || !shows.current) return;
    const own = ++asking.current;
    busy.current = true;
    quiet.current = true;
    lastAsked.current = performance.now();
    const settle = (came: Partial<Held<T>>): void => {
      if (asking.current !== own) return;
      busy.current = false;
      quiet.current = false;
      if (mayShow()) setHeld(before => ({...before, ...came}));
    };
    latest
      .current('page')
      .then(value => {
        settle({
          value,
          broughtBy: 'page',
          cameAt: performance.now(),
          behind: false,
        });
      })
      .catch(() => {
        settle({behind: true});
      });
  }, []);

  const askedAt = useCallback((): number => lastAsked.current, []);

  const change = useCallback((changed: (value: T) => T): void => {
    if (quiet.current) {
      asking.current++;
      busy.current = false;
      quiet.current = false;
    }
    setHeld(before =>
      before.value === undefined
        ? before
        : {...before, value: changed(before.value)}
    );
  }, []);

  // Until the effect has run, what is held can be of the key before.
  const shown = held.key === key ? held : startOf<T>(key);
  return {
    value: shown.value,
    error: shown.error,
    loading: shown.loading,
    broughtBy: shown.broughtBy,
    cameAt: shown.cameAt,
    behindSince: shown.behind ? shown.cameAt : null,
    again,
    anew,
    change,
    refresh,
    askedAt,
  };
}
