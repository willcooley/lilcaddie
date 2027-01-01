import {
  Button,
  ButtonLink,
  Dialog,
  DialogTitle,
  SheetContent,
} from '@lilcaddie/ui';
import {BotIcon, CheckIcon} from 'lucide-react';
import {useRef, useState, type ReactElement, type ReactNode} from 'react';

import {runPageOf, ticketPageOf} from './addresses.js';
import {useAsked} from './asked.js';
import {useClubhouse} from './clubhouse.js';
import type {Ticket} from './clubhouse_api.js';
import {focusOn} from './heading_focus.js';
import {Shown, When} from './page_parts.js';
import {RunPhases, RunState, WrittenText} from './run_parts.js';
import {ColumnBadge, Overseer} from './ticket_parts.js';
import {standingOf} from './ticket_standing.js';

/** The ticket a panel shows. */
export interface Looked {
  readonly key: string;
  readonly title: string;
}

/** What a person asked for in the panel, which the page behind it then does. */
export const PANEL_ASKS = ['accept', 'hand over'] as const;
export type PanelAsk = (typeof PANEL_ASKS)[number];

/** One thing known of a ticket or a run, with what it is called. */
export function Fact({
  name,
  children,
}: {
  readonly name: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{name}</dt>
      <dd className="min-w-0 text-sm break-words text-foreground">
        {children}
      </dd>
    </div>
  );
}

const PART_HEADING = 'mb-2 text-xs font-semibold text-muted-foreground';

function TicketAtAGlance({ticket}: {readonly ticket: Ticket}): ReactElement {
  // The server lists the run received last first.
  const [run, ...earlier] = ticket.runs;
  const stands = standingOf({state: ticket.state, latestRun: run ?? null});
  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <ColumnBadge column={stands.column} />
        <p className="text-sm text-secondary-foreground">{stands.says}</p>
      </div>
      <section>
        <h3 className={PART_HEADING}>Description</h3>
        {ticket.description === '' ? (
          <p className="text-sm">This ticket has no description.</p>
        ) : (
          <WrittenText
            text={ticket.description}
            writer="an editor of the ticket"
          />
        )}
      </section>
      <section>
        <h3 className={PART_HEADING}>Latest run</h3>
        {run === undefined ? (
          <p className="text-sm">No runs work on this ticket yet.</p>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <p>
              <a
                href={runPageOf(run.checkout, run.id)}
                className="font-mono break-words text-accent-strong underline-offset-4 hover:underline"
              >
                {run.id}
              </a>
              :{' '}
              <RunState
                state={run.state}
                mark={run.mark}
                receivedAt={run.receivedAt}
              />
            </p>
            <RunPhases run={run} />
            {earlier.length > 0 && (
              <p className="text-muted-foreground">
                {earlier.length} earlier{' '}
                {earlier.length === 1 ? 'run is' : 'runs are'} on the ticket’s
                page.
              </p>
            )}
          </div>
        )}
      </section>
      <dl className="grid grid-cols-2 gap-4 border-t border-border pt-5">
        <Fact name="Project">{ticket.project.name}</Fact>
        <Fact name="Overseen by">
          <Overseer ticket={ticket} />
        </Fact>
        <Fact name="Last changed">
          <When at={ticket.changedAt} />
        </Fact>
      </dl>
    </>
  );
}

function Panel({
  looked,
  mayChange,
  onAsk,
}: {
  readonly looked: Looked;
  readonly mayChange: boolean;
  readonly onAsk: (ask: PanelAsk) => void;
}): ReactElement {
  const {api} = useClubhouse();
  const held = useAsked(looked.key, () => api.ticket(looked.key));
  const title = useRef<HTMLHeadingElement>(null);
  /** Asks again with the focus on the panel's title: the button goes, and the page's heading is out of reach behind the panel. */
  const again = (): boolean => {
    const asks = held.again();
    if (asks) focusOn(title.current);
    return asks;
  };
  const ticket = held.value;
  const stands =
    ticket === undefined || !mayChange
      ? null
      : standingOf({state: ticket.state, latestRun: ticket.runs[0] ?? null});
  return (
    <>
      <header className="border-b border-border py-4 pr-14 pl-5 sm:pl-6">
        <DialogTitle ref={title} className="text-lg outline-none">
          <span className="block font-mono text-sm font-medium text-muted-foreground">
            {looked.key}{' '}
          </span>
          {looked.title}
        </DialogTitle>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-5 sm:p-6">
        <Shown asked={{...held, again}} loading="Loading the ticket…">
          {shown => <TicketAtAGlance ticket={shown} />}
        </Shown>
      </div>
      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3 sm:px-6">
        <ButtonLink variant="outline" size="lg" href={ticketPageOf(looked.key)}>
          Open the ticket
        </ButtonLink>
        {stands?.column === 'ready' && (
          <Button
            size="lg"
            onClick={() => {
              onAsk('hand over');
            }}
          >
            <BotIcon aria-hidden />
            Hand to an agent
          </Button>
        )}
        {stands?.readyToAccept === true && (
          <Button
            size="lg"
            onClick={() => {
              onAsk('accept');
            }}
          >
            <CheckIcon aria-hidden />
            Accept as done
          </Button>
        )}
      </footer>
    </>
  );
}

/**
 * One ticket, shown at the side of the page it was opened from: where it stands, what is written on it, and what
 * its latest run did. It changes nothing itself: what a person asks for here is done by the page behind it.
 */
export function TicketPanel({
  looked,
  mayChange,
  onAsk,
  onClose,
}: {
  /** The ticket to show; the panel is shut while it is null. */
  readonly looked: Looked | null;
  readonly mayChange: boolean;
  readonly onAsk: (looked: Looked, ask: PanelAsk) => void;
  readonly onClose: () => void;
}): ReactElement {
  // The ticket stays in the panel while it slides out.
  const [latest, setLatest] = useState(looked);
  if (looked !== null && looked !== latest) setLatest(looked);
  return (
    <Dialog
      open={looked !== null}
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <SheetContent>
        {latest !== null && (
          <Panel
            looked={latest}
            mayChange={mayChange}
            onAsk={ask => {
              onAsk(latest, ask);
            }}
          />
        )}
      </SheetContent>
    </Dialog>
  );
}
