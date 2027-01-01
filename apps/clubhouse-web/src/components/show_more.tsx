import {useEffect, useRef, useState, type ReactElement} from 'react';

import {problemText} from '../api/clubhouse_api.js';

import {BusyButton, Problem} from './page_parts.js';

/** What a page keeps of the rows it adds one page at a time. */
export interface More {
  readonly adding: boolean;
  readonly extended: boolean;
  readonly problem: string | null;
  readonly load: () => void;
}

/**
 * Loads one more page at a time and hands it to `add`. The rows are those `list` names: once another list is shown,
 * a page asked for before adds nothing, also where the reader comes back to the list it was asked for.
 */
export function useMore<T>(
  list: string,
  ask: () => Promise<T>,
  add: (more: T) => void
): More {
  const nothing = {list, adding: false, extended: false, problem: null};
  const [state, setState] = useState<
    Omit<More, 'load'> & {readonly list: string}
  >(nothing);
  if (state.list !== list) setState(nothing);
  const visit = useRef(0);
  const busy = useRef(false);
  useEffect(
    () => () => {
      visit.current++;
      busy.current = false;
    },
    [list]
  );

  const load = async (): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    const own = visit.current;
    setState({...state, adding: true, problem: null});
    try {
      const more = await ask();
      if (visit.current !== own) return;
      add(more);
      setState({...nothing, extended: true});
    } catch (error) {
      if (visit.current !== own) return;
      setState({...state, adding: false, problem: problemText(error)});
    } finally {
      if (visit.current === own) busy.current = false;
    }
  };
  return {
    ...state,
    load: () => {
      void load();
    },
  };
}

/** The button that asks for the next page, and why one failed. */
export function ShowMore({
  things,
  next,
  more,
}: {
  readonly things: string;
  readonly next: string | null;
  readonly more: More;
}): ReactElement | null {
  if (next === null && !more.extended) return null;
  return (
    <div className="flex flex-col items-start gap-3">
      <BusyButton
        variant="outline"
        size="lg"
        busy={more.adding || next === null}
        onClick={more.load}
      >
        {next === null
          ? `All ${things} are shown`
          : more.adding
            ? 'Loading…'
            : `Show more ${things}`}
      </BusyButton>
      {more.problem !== null && <Problem>{more.problem}</Problem>}
    </div>
  );
}
