import {Button, Label, Select} from '@lilcaddie/ui';
import {useEffect, useId, useRef, useState, type ReactElement} from 'react';

import {
  type Ticket,
  TICKET_STATES,
  type TicketState,
} from '../../api/clubhouse_api.js';
import {BusyButton, Problem} from '../../components/page_parts.js';

import {
  isRefused,
  NO_WORDS_REFUSED,
  refusalsOf,
  WordsFields,
} from './ticket_parts.js';
import {TICKET_STATE_WORDS, titleIn} from './ticket_words.js';

/** What an editor has typed and chosen for a ticket, and the version of the ticket it was filled from. */
export interface Draft {
  readonly version: number;
  readonly title: string;
  readonly description: string;
  readonly state: TicketState;
}

export const draftOf = ({
  version,
  title,
  description,
  state,
}: Ticket): Draft => ({version, title, description, state});

/** The form a ticket's words and state are changed in. */
export function TicketForm({
  draft,
  busy,
  locked,
  problem,
  changedMeanwhile,
  onType,
  onSave,
  onRefused,
  onLoadAgain,
  onCancel,
}: {
  readonly draft: Draft;
  /** Whether a change of the ticket is on its way, so that nothing can be saved. */
  readonly busy: boolean;
  /** Whether what is typed is being saved or is about to be replaced, so that nothing can be typed. */
  readonly locked: boolean;
  /** Why the last save was refused; null where none was. */
  readonly problem: string | null;
  /** Whether it was refused because somebody else changed the ticket since. */
  readonly changedMeanwhile: boolean;
  readonly onType: (draft: Draft) => void;
  readonly onSave: (draft: Draft) => void;
  /** Told that Save was pressed and the form itself refused what was typed. */
  readonly onRefused: () => void;
  /** Fills the form from the ticket as it now is. */
  readonly onLoadAgain: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const chooser = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState(NO_WORDS_REFUSED);
  useEffect(() => {
    titleRef.current?.focus();
  }, []);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={event => {
        event.preventDefault();
        if (busy) return;
        const refusals = refusalsOf(draft);
        setRefused(refusals);
        const title = titleIn(draft.title);
        if (title === null || isRefused(refusals)) {
          onRefused();
          return;
        }
        onSave({...draft, title});
      }}
    >
      <WordsFields
        typed={draft}
        refused={refused}
        titleRef={titleRef}
        readOnly={locked}
        onType={typed => {
          onType({...draft, ...typed});
        }}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={chooser}>State</Label>
        <Select
          id={chooser}
          name="state"
          required
          aria-disabled={locked ? true : undefined}
          className="w-full sm:w-56"
          value={draft.state}
          choices={TICKET_STATES.map(state => ({
            value: state,
            label: TICKET_STATE_WORDS[state],
          }))}
          onChoose={state => {
            if (!locked) onType({...draft, state});
          }}
        />
      </div>
      {problem !== null && <Problem>{problem}</Problem>}
      {changedMeanwhile && (
        <Button
          variant="outline"
          size="lg"
          className="self-start"
          onClick={() => {
            onLoadAgain();
            // The button that held the focus goes with what it offered.
            titleRef.current?.focus();
          }}
        >
          Load the ticket again
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        <BusyButton type="submit" size="lg" busy={busy}>
          Save
        </BusyButton>
        <BusyButton variant="ghost" size="lg" busy={locked} onClick={onCancel}>
          Cancel
        </BusyButton>
      </div>
    </form>
  );
}
