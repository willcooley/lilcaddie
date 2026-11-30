/**
 * The command palette: type a few letters, press Enter, be at a workflow,
 * one of its runs, or a topic of the guide. Opened with Ctrl+K (⌘K on a
 * Mac) from anywhere.
 *
 * Untitled UI's command-menu pattern, on a react-aria modal, in looprig's
 * theme.
 */
import {BookOpen01, SearchLg} from '@untitledui/icons';
import {useEffect, useMemo, useRef, useState, type ReactElement} from 'react';
import {Dialog, Modal, ModalOverlay} from 'react-aria-components';

import {DOCS, plain} from '../docs/index.js';
import {fullTime} from './format.js';
import {StateIcon} from './icons.js';
import {runTitle} from './plain.js';
import type {Route} from './route.js';
import {cx} from './ui/index.js';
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
  readonly route: Route;
  readonly title: string;
  readonly note: string;
  /** How it stands, for a workflow or a run; null for a topic of the guide. */
  readonly standing: WorkflowEntry['standing'] | null;
  /** Everything the search looks at. */
  readonly text: string;
}

function destinations(entries: readonly WorkflowEntry[]): Destination[] {
  const work = entries.flatMap((entry): Destination[] => [
    {
      key: `workflow:${entry.workflow.name}`,
      route: {page: 'workflows', workflow: entry.workflow.name, run: null},
      title: entry.workflow.name,
      note: entry.workflow.description || STANDING_WORDS[entry.standing],
      standing: entry.standing,
      text: `${entry.workflow.name} ${entry.workflow.description}`,
    },
    ...entry.runs.map((run): Destination => ({
      key: `run:${run.id}`,
      route: {page: 'runs', run: run.id},
      title: runTitle(run.goal, run.loop),
      note: `${entry.workflow.name} · ${fullTime(run.startedAt)}`,
      standing: standingOf(run),
      text: `${entry.workflow.name} ${run.goal ?? ''} ${run.id} ${run.status}`,
    })),
  ]);
  const guide = DOCS.flatMap(section =>
    section.topics.map((topic): Destination => ({
      key: `doc:${topic.id}`,
      route: {page: 'docs', section: section.id, topic: topic.id},
      title: plain(topic.title),
      note: `Docs · ${section.title}`,
      standing: null,
      text: `${plain(topic.title)} ${section.title} docs guide`,
    }))
  );
  return [...work, ...guide];
}

export interface PaletteProps {
  readonly entries: readonly WorkflowEntry[];
  readonly onGo: (route: Route) => void;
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
    setActive(0);
  }, [query]);

  const go = (destination: Destination | undefined): void => {
    if (destination === undefined) return;
    onGo(destination.route);
    onClose();
  };

  return (
    <ModalOverlay
      isOpen
      isDismissable
      onOpenChange={open => {
        if (!open) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-overlay/70 px-4 pt-[12vh] backdrop-blur-[6px] entering:animate-in entering:fade-in entering:duration-150 exiting:animate-out exiting:fade-out exiting:duration-100"
    >
      <Modal className="w-full max-w-xl">
        <Dialog
          aria-label="Go to a workflow, a run or a topic of the guide"
          className="overflow-hidden rounded-xl bg-primary shadow-xl ring-1 ring-secondary outline-hidden"
        >
          <div
            onKeyDown={event => {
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
            <label className="flex items-center gap-3 border-b border-secondary px-4 py-3">
              <SearchLg
                className="size-5 shrink-0 text-fg-quaternary"
                aria-hidden
              />
              <input
                ref={input}
                autoFocus
                type="text"
                placeholder="Go to a workflow, a run or a topic of the guide"
                aria-label="Go to a workflow, a run or a topic of the guide"
                value={query}
                onChange={event => {
                  setQuery(event.target.value);
                }}
                className="w-full min-w-0 bg-transparent text-md text-primary outline-hidden placeholder:text-placeholder"
              />
              <kbd className="hidden rounded-md px-1.5 py-0.5 font-mono text-xs text-quaternary ring-1 ring-secondary ring-inset sm:inline">
                Esc
              </kbd>
            </label>
            {results.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-tertiary">
                Nothing matches “{query}”.
              </p>
            ) : (
              <ul
                className="max-h-[50vh] overflow-y-auto p-2"
                role="listbox"
                aria-label="Results"
              >
                {results.map((destination, index) => (
                  <li key={destination.key} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={index === active}
                      className={cx(
                        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left',
                        index === active && 'bg-primary_hover'
                      )}
                      onMouseEnter={() => {
                        setActive(index);
                      }}
                      onClick={() => {
                        go(destination);
                      }}
                    >
                      {destination.standing === null ? (
                        <BookOpen01
                          className="size-4 shrink-0 text-fg-quaternary"
                          aria-hidden
                        />
                      ) : (
                        <span
                          className={`tone-${STANDING_TONE[destination.standing]}`}
                        >
                          <StateIcon
                            name={STANDING_ICON[destination.standing]}
                          />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-primary">
                          {destination.title}
                        </span>
                        <span className="block truncate text-xs text-tertiary">
                          {destination.note}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="hidden gap-4 border-t border-secondary bg-secondary px-4 py-2.5 text-xs text-tertiary sm:flex">
              <span>↑ ↓ to move</span>
              <span>Enter to open</span>
            </p>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
