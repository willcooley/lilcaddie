/** What the pages show of a ticket alike: its state, where it stands, and the fields its words are typed in. */
import {Badge, Label, Textarea, ToneBadge, cx} from '@lilcaddie/ui';
import {HandIcon} from 'lucide-react';
import {useId, type ReactElement} from 'react';

import type {
  ClubhouseApi,
  ListedTicket,
  Project,
  ProjectList,
  TicketState,
} from '../../api/clubhouse_api.js';
import {Field, Identifier} from '../../components/page_parts.js';
import {type Asked, useAsked} from '../../hooks/asked.js';
import {useClubhouse, useStanding} from '../../hooks/clubhouse.js';

import {type BoardColumn, COLUMN_WORDS} from './ticket_standing.js';
import {
  DESCRIPTION_ROWS,
  isDescription,
  mayChangeTickets,
  NO_LONGER_IN_THE_PROJECT,
  NOBODY,
  NOT_A_DESCRIPTION,
  NOT_A_TITLE,
  TICKET_STATE_WORDS,
  titleIn,
} from './ticket_words.js';

const STATE_VARIANTS = {
  open: 'secondary',
  'in progress': 'default',
  done: 'success',
} as const;

export function TicketStateBadge({
  state,
}: {
  readonly state: TicketState;
}): ReactElement {
  return (
    <Badge variant={STATE_VARIANTS[state]}>{TICKET_STATE_WORDS[state]}</Badge>
  );
}

export const COLUMN_TONES = {
  ready: 'unlit',
  working: 'accent',
  'needs you': 'caution',
  done: 'proceed',
} as const;

/** The column of the Board a ticket stands in, by its name. */
export function ColumnBadge({
  column,
}: {
  readonly column: BoardColumn;
}): ReactElement {
  return (
    <ToneBadge tone={COLUMN_TONES[column]} size="md">
      {COLUMN_WORDS[column]}
    </ToneBadge>
  );
}

/** Why a ticket waits for a person. */
export function NeedsYou({
  why,
  className,
}: {
  readonly why: string;
  readonly className?: string;
}): ReactElement {
  return (
    <p
      className={cx(
        'flex items-start gap-1.5 text-sm font-medium text-caution-strong',
        className
      )}
    >
      <HandIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0">{why}</span>
    </p>
  );
}

/** Whom a ticket is given to, saying so where its project names them no longer. */
export function Overseer({
  ticket,
}: {
  readonly ticket: Pick<ListedTicket, 'assignee' | 'assigneeInProject'>;
}): ReactElement {
  if (ticket.assignee === null) return <>{NOBODY}</>;
  return (
    <>
      <Identifier>{ticket.assignee}</Identifier>
      {!ticket.assigneeInProject && ` (${NO_LONGER_IN_THE_PROJECT})`}
    </>
  );
}

/** The words of a ticket as they are typed. */
export interface TypedWords {
  readonly title: string;
  readonly description: string;
}

/** Why each of the words typed is not what the server takes; null where it is. */
export interface WordsRefused {
  readonly title: string | null;
  readonly description: string | null;
}

export const NO_WORDS_REFUSED: WordsRefused = {title: null, description: null};

export const refusalsOf = (typed: TypedWords): WordsRefused => ({
  title: titleIn(typed.title) === null ? NOT_A_TITLE : null,
  description: isDescription(typed.description) ? null : NOT_A_DESCRIPTION,
});

export const isRefused = (refused: WordsRefused): boolean =>
  refused.title !== null || refused.description !== null;

/** The fields for a ticket's title and description, to put in a form. */
export function WordsFields({
  typed,
  refused,
  readOnly = false,
  titleRef,
  onType,
}: {
  readonly typed: TypedWords;
  readonly refused: WordsRefused;
  readonly readOnly?: boolean;
  readonly titleRef?: React.Ref<HTMLInputElement>;
  readonly onType: (typed: TypedWords) => void;
}): ReactElement {
  const id = useId();
  const refusalId = `${id}-refusal`;
  return (
    <>
      <Field
        label="Title"
        name="title"
        autoComplete="off"
        required
        ref={titleRef}
        readOnly={readOnly}
        value={typed.title}
        refusal={refused.title}
        onChange={event => {
          onType({...typed, title: event.target.value});
        }}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>Description</Label>
        <Textarea
          id={id}
          name="description"
          rows={DESCRIPTION_ROWS}
          readOnly={readOnly}
          value={typed.description}
          aria-invalid={refused.description === null ? undefined : true}
          aria-describedby={
            refused.description === null ? undefined : refusalId
          }
          onChange={event => {
            onType({...typed, description: event.target.value});
          }}
        />
        {refused.description !== null && (
          <p
            id={refusalId}
            role="alert"
            className="text-sm font-medium text-destructive"
          >
            {refused.description}
          </p>
        )}
      </div>
    </>
  );
}

/** The projects a ticket can be made in. */
export interface ProjectsOffered {
  readonly projects: readonly Project[];
  readonly asked: Asked<ProjectList>;
}

/** The projects a ticket can be made in, asked for only by a role the server shows projects to. */
export function useProjectsOffered(): ProjectsOffered {
  const {api}: {readonly api: ClubhouseApi} = useClubhouse();
  const {caller} = useStanding();
  const asked = useAsked(
    caller !== null && mayChangeTickets(caller) ? caller.role : null,
    () => api.projects()
  );
  return {projects: asked.value?.projects ?? [], asked};
}
