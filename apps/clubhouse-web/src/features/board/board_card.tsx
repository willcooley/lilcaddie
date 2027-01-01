import {
  Button,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  cx,
} from '@lilcaddie/ui';
import {BotIcon, CheckIcon, EllipsisIcon} from 'lucide-react';
import {type ReactElement, useEffect, useRef, useState} from 'react';

import type {ListedTicket, TicketState} from '../../api/clubhouse_api.js';
import {BusyButton} from '../../components/page_parts.js';
import {ticketPageOf} from '../../routing/addresses.js';
import {RunPhases, RunState, TrustMark} from '../runs/run_parts.js';
import {NeedsYou} from '../tickets/ticket_parts.js';
import {
  BOARD_COLUMNS,
  COLUMN_WORDS,
  columnOf,
  isReadyToAccept,
  STATE_OF_COLUMN,
  whyItNeedsYou,
} from '../tickets/ticket_standing.js';
import {overseerWordsOf} from '../tickets/ticket_words.js';

/** The kind of what is dragged, by which a column tells a card of the Board from anything else dragged over it. */
export const CARD_DRAGGED = 'application/x-clubhouse-ticket';

/** What a card of a ticket in a state can be moved to, with the words for each. */
const MOVES: ReadonlyArray<{
  readonly state: TicketState;
  readonly words: string;
}> = BOARD_COLUMNS.flatMap(column => {
  const state = STATE_OF_COLUMN[column];
  return state === null
    ? []
    : [{state, words: `Move to ${COLUMN_WORDS[column]}`}];
});

/** A ticket on the Board. Its title opens it at the side; a press anywhere else on the card does the same. */
export function BoardCard({
  ticket,
  withPhases,
  moving,
  onOpen,
  onHeld,
  changes,
}: {
  readonly ticket: ListedTicket;
  /** Whether the card reads its run's record, to show the phases. */
  readonly withPhases: boolean;
  /** Whether a ticket is being moved, during which no other is. */
  readonly moving: boolean;
  readonly onOpen: () => void;
  /** Told whether a person has the card in hand, dragging it or with its menu open. */
  readonly onHeld: (held: boolean) => void;
  /** What may be done to the ticket from its card; null where whoever looks may not change it. */
  readonly changes: {
    readonly move: (state: TicketState) => void;
    readonly handOver: () => void;
  } | null;
}): ReactElement {
  const [dragged, setDragged] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const held = dragged || menuOpen;
  useEffect(() => {
    if (!held) return undefined;
    onHeld(true);
    return () => {
      onHeld(false);
    };
  }, [held, onHeld]);
  const opener = useRef<HTMLButtonElement>(null);
  const {key, latestRun: run} = ticket;
  const column = columnOf(ticket);
  const why = whyItNeedsYou(ticket);
  return (
    <li
      data-board-card={key}
      draggable={changes !== null && !moving}
      onClick={event => {
        // A press beside the title opens the ticket too. The title's button does not cover the card for that: not
        // every browser starts a drag from within a button. What is pressed in the menu is drawn outside the card.
        const {target, currentTarget: card} = event;
        if (!(target instanceof Element) || !card.contains(target)) return;
        if (target.closest('a, button') !== null) return;
        opener.current?.focus();
        onOpen();
      }}
      onDragStart={event => {
        event.dataTransfer.setData(CARD_DRAGGED, key);
        event.dataTransfer.effectAllowed = 'move';
        setDragged(true);
      }}
      onDragEnd={() => {
        setDragged(false);
      }}
      className={cx(
        'group/card flex cursor-pointer flex-col gap-2.5 rounded-lg bg-card p-3 text-sm shadow-xs ring-1 ring-border transition-shadow hover:shadow-md hover:ring-input outline-ring has-[[data-opens-card]:focus-visible]:outline-2 has-[[data-opens-card]:focus-visible]:outline-offset-2',
        dragged && 'opacity-50'
      )}
    >
      <div className="flex min-h-7 items-center gap-2 text-xs text-muted-foreground">
        <a
          href={ticketPageOf(key)}
          draggable={false}
          className="rounded-sm font-mono underline-offset-4 outline-ring hover:text-foreground hover:underline focus-visible:outline-2"
        >
          {key}
        </a>
        <span className="min-w-0 flex-1 truncate" title={ticket.project.name}>
          {ticket.project.name}
        </span>
        {changes !== null && (
          <Menu open={menuOpen} onOpenChange={setMenuOpen}>
            <MenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move ${key}`}
                  data-moves-card
                  className="-mr-1"
                />
              }
            >
              <EllipsisIcon aria-hidden />
            </MenuTrigger>
            <MenuContent align="end">
              {MOVES.filter(move => move.state !== ticket.state).map(
                ({state, words}) => (
                  <MenuItem
                    key={state}
                    disabled={moving}
                    onClick={() => {
                      changes.move(state);
                    }}
                  >
                    {words}
                  </MenuItem>
                )
              )}
            </MenuContent>
          </Menu>
        )}
      </div>
      <button
        ref={opener}
        type="button"
        data-opens-card
        aria-haspopup="dialog"
        onClick={onOpen}
        className="cursor-pointer text-left leading-snug font-semibold break-words text-foreground outline-none hover:underline hover:underline-offset-4"
      >
        {ticket.title}
      </button>
      {why !== null && <NeedsYou why={why} />}
      {run === null ? (
        <p className="text-xs text-muted-foreground">No run yet.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="flex flex-wrap items-center gap-1.5">
            <RunState state={run.state} receivedAt={run.receivedAt} />{' '}
            <TrustMark mark={run.mark} explained={false} />
          </p>
          {withPhases && <RunPhases run={run} />}
          <p className="text-xs break-words text-muted-foreground">
            {run.loop} in {run.repository}
          </p>
        </div>
      )}
      <p className="text-xs break-all text-muted-foreground">
        Overseen by: {overseerWordsOf(ticket)}
      </p>
      {changes !== null && column === 'ready' && (
        <Button
          variant="outline"
          aria-label={`Hand to an agent: ${key}`}
          className="w-full"
          onClick={changes.handOver}
        >
          <BotIcon aria-hidden />
          Hand to an agent
        </Button>
      )}
      {changes !== null && isReadyToAccept(ticket) && (
        <BusyButton
          variant="outline"
          busy={moving}
          aria-label={`Accept as done: ${key}`}
          className="w-full"
          onClick={() => {
            changes.move('done');
          }}
        >
          <CheckIcon aria-hidden />
          Accept as done
        </BusyButton>
      )}
    </li>
  );
}
