/**
 * The command palette: type a few letters, press Enter, be at a workflow or
 * one of its runs. Opened with Ctrl+K (⌘K on a Mac) from anywhere.
 */
import {useEffect, useMemo, useRef, useState, type ReactElement} from 'react';

import {fullTime} from './format.js';
import {runTitle} from './plain.js';
import {StateIcon, SearchIcon} from './icons.js';
import {
  STANDING_ICON,
  STANDING_TONE,
  STANDING_WORDS,
  matches,
  standingOf,
  type WorkflowEntry,
} from './workflows.js';

/** Results listed at once; typing narrows them. */
const MAX_RESULTS = 12;

/** Somewhere the palette can take the reader. */
interface Destination {
  readonly key: string;
  readonly workflow: string;
  /** The run to show there, or null for the workflow's current one. */
  readonly run: string | null;
  readonly title: string;
  readonly note: string;
  readonly standing: WorkflowEntry['standing'];
  /** Everything the search looks at. */
  readonly text: string;
}

function destinations(entries: readonly WorkflowEntry[]): Destination[] {
  return entries.flatMap(entry => [
    {
      key: entry.workflow.name,
      workflow: entry.workflow.name,
      run: null,
      title: entry.workflow.name,
      note: entry.workflow.description || STANDING_WORDS[entry.standing],
      standing: entry.standing,
      text: `${entry.workflow.name} ${entry.workflow.description}`,
    },
    ...entry.runs.map(run => ({
      key: run.id,
      workflow: entry.workflow.name,
      run: run.id,
      title: runTitle(run.goal, run.loop),
      note: `${entry.workflow.name} · ${fullTime(run.startedAt)}`,
      standing: standingOf(run),
      text: `${entry.workflow.name} ${run.goal ?? ''} ${run.id} ${run.status}`,
    })),
  ]);
}

export interface PaletteProps {
  readonly entries: readonly WorkflowEntry[];
  readonly onGo: (workflow: string, run: string | null) => void;
  readonly onClose: () => void;
}

/** The palette, as a dialog over the page. */
export function Palette({entries, onGo, onClose}: PaletteProps): ReactElement {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(
    () =>
      destinations(entries)
        .filter(destination => matches(destination.text, query))
        .slice(0, MAX_RESULTS),
    [entries, query]
  );
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    setActive(0);
  }, [query]);

  const go = (destination: Destination | undefined): void => {
    if (destination === undefined) return;
    onGo(destination.workflow, destination.run);
    onClose();
  };

  return (
    <div
      className="scrim"
      onMouseDown={event => {
        // A press on the dimmed page, not inside the palette, closes it.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Go to a workflow or a run"
        onKeyDown={event => {
          if (event.key === 'Escape') onClose();
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive(index => Math.min(index + 1, results.length - 1));
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive(index => Math.max(index - 1, 0));
          }
          if (event.key === 'Enter') go(results[active]);
        }}
      >
        <label className="palette-input">
          <SearchIcon />
          <input
            ref={input}
            type="text"
            placeholder="Go to a workflow or a run"
            aria-label="Go to a workflow or a run"
            value={query}
            onChange={event => {
              setQuery(event.target.value);
            }}
          />
          <kbd>Esc</kbd>
        </label>
        {results.length === 0 ? (
          <p className="empty">Nothing matches “{query}”.</p>
        ) : (
          <ul className="palette-list" role="listbox">
            {results.map((destination, index) => (
              <li key={destination.key} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  className={
                    index === active ? 'palette-item is-on' : 'palette-item'
                  }
                  onMouseEnter={() => {
                    setActive(index);
                  }}
                  onClick={() => {
                    go(destination);
                  }}
                >
                  <span
                    className={`tone-${STANDING_TONE[destination.standing]}`}
                  >
                    <StateIcon name={STANDING_ICON[destination.standing]} />
                  </span>
                  <span className="palette-title">{destination.title}</span>
                  <span className="palette-note">{destination.note}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="palette-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>Enter</kbd> to open
          </span>
        </p>
      </div>
    </div>
  );
}
