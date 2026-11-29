/**
 * The words the viewer uses, each in a sentence: opened from the bar at the
 * top of every page, so nobody has to already know what a phase or a check
 * is to read one.
 */
import {useEffect, type ReactElement} from 'react';

import {CloseIcon} from './icons.js';

/** Each term, and what it means here. In the order a newcomer meets them. */
const TERMS: ReadonlyArray<readonly [term: string, meaning: string]> = [
  [
    'Workflow',
    'A way of doing one kind of job, written down once: a short list of phases, each with the checks that decide when it is finished. The project defines them.',
  ],
  [
    'Run',
    'One time a workflow was followed, for one goal. A run starts in the first phase and ends when the last one passes, or when it is stopped.',
  ],
  [
    'Phase',
    'One step of a workflow. The agent is told what to do in it, and cannot leave it until its checks pass.',
  ],
  [
    'Check',
    'Something that has to be true before a phase is finished: a command succeeds, a file exists, a person approves. looprig decides whether it is, not the agent. The engine calls a check a gate.',
  ],
  [
    'Evidence',
    'What the agent wrote down that it saw, so that a check can ask for it: the output of a test run, for instance.',
  ],
  [
    'Decision',
    'A question the agent put to itself and the answer it chose. A small one it settles alone; one that is hard to undo waits for a person.',
  ],
  [
    'The record',
    'Everything looprig wrote down as it happened, in order, each entry sealed to the one before so that none can be changed later. The engine calls it the ledger.',
  ],
];

export interface GlossaryProps {
  readonly onClose: () => void;
}

/** The glossary, over the page. */
export function Glossary({onClose}: GlossaryProps): ReactElement {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div
      className="scrim"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="palette glossary"
        role="dialog"
        aria-modal="true"
        aria-label="What the words on this page mean"
      >
        <header className="glossary-head">
          <h2>What the words mean</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </header>
        <dl className="glossary-terms">
          {TERMS.map(([term, meaning]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>
        <p className="glossary-foot">
          This viewer only shows. To approve, reject, start or end something,
          copy the command a page gives you and run it in a terminal: those are
          a person’s decisions, and the command line is where a person makes
          them.
        </p>
      </section>
    </div>
  );
}
