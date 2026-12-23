import {useCallback, useEffect, useRef, useState} from 'react';

/** What a page has asked the server for: what came, or why it did not. */
export interface Asked<T> {
  /** What came; kept while it is asked for again. */
  readonly value: T | undefined;
  /** Why it did not come, until it is asked for again. */
  readonly error: Error | undefined;
  /** Whether an answer is on its way. */
  readonly loading: boolean;
  /** Asks again, and says whether it did: not while an answer is on its way, nor where nothing is asked for. */
  readonly again: () => boolean;
  /** Asks again even while an answer is on its way, and drops that one: it can be from before a change just made. */
  readonly anew: () => void;
  /** Changes what came, without asking. */
  readonly change: (changed: (value: T) => T) => void;
}

interface Held<T> {
  readonly key: string | null;
  readonly value: T | undefined;
  readonly error: Error | undefined;
  readonly loading: boolean;
}

const asError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

const startOf = <T>(key: string | null): Held<T> => ({
  key,
  value: undefined,
  error: undefined,
  loading: key !== null,
});

/**
 * Asks for what `key` names, when the page is shown and whenever `key` is another; where it is null, for nothing.
 * An answer to an earlier asking is dropped.
 */
export function useAsked<T>(
  key: string | null,
  ask: () => Promise<T>
): Asked<T> {
  const [held, setHeld] = useState<Held<T>>(() => startOf(key));
  const latest = useRef(ask);
  const asking = useRef(0);
  const busy = useRef(false);
  /** What is asked for now, also for a caller that waited since before it was; null once the page is gone. */
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    latest.current = ask;
  });

  const load = useCallback((asked: string): void => {
    const own = ++asking.current;
    busy.current = true;
    const settle = (came: Pick<Held<T>, 'value' | 'error'>): void => {
      if (asking.current !== own) return;
      busy.current = false;
      setHeld({key: asked, loading: false, ...came});
    };
    latest
      .current()
      .then(value => {
        settle({value, error: undefined});
      })
      .catch((error: unknown) => {
        settle({value: undefined, error: asError(error)});
      });
  }, []);

  useEffect(() => {
    setHeld(before => (before.key === key ? before : startOf(key)));
    if (key === null) return undefined;
    wanted.current = key;
    load(key);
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

  const change = useCallback((changed: (value: T) => T): void => {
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
    again,
    anew,
    change,
  };
}
