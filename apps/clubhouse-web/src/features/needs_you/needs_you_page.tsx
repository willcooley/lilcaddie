import {ButtonLink, Card, CardContent, Empty} from '@lilcaddie/ui';
import {CheckIcon, CircleCheckIcon} from 'lucide-react';
import {useState, type ReactElement} from 'react';

import {
  type ListedTicket,
  problemText,
  type RunEverywhere,
} from '../../api/clubhouse_api.js';
import {
  BusyButton,
  Done,
  NotUpToDate,
  PageFrame,
  Problem,
  Shown,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse, usePlace, useStanding} from '../../hooks/clubhouse.js';
import {focusOn, pageHeading} from '../../hooks/heading_focus.js';
import {PAGE_HELD, useKeepUp} from '../../hooks/keep_up.js';
import {
  areaPageOf,
  BOARD,
  projectWantedIn,
  runPageOf,
  ticketPageOf,
} from '../../routing/addresses.js';
import {RunPhases, RunState} from '../runs/run_parts.js';
import {NeedsYou} from '../tickets/ticket_parts.js';
import {
  everyTicket,
  isReadyToAccept,
  whyItNeedsYou,
} from '../tickets/ticket_standing.js';
import {mayChangeTickets} from '../tickets/ticket_words.js';

/** A ticket that waits for a person, as the list shows it. */
interface Waiting {
  readonly ticket: ListedTicket;
  readonly run: RunEverywhere;
  readonly why: string;
}

const TO_ACCEPT =
  'Read what the run did on its page. If it is what the ticket asked for, accept it; if not, change the ticket and hand it over again.';
const TO_LOOK =
  'Open the run to see where it stopped. Approving, rejecting and starting again are done with lilcaddie in the run’s checkout.';

function asWaiting(ticket: ListedTicket): Waiting[] {
  const why = whyItNeedsYou(ticket);
  const run = ticket.latestRun;
  return why === null || run === null ? [] : [{ticket, run, why}];
}

function WaitingCard({
  waiting: {ticket, run, why},
  busy,
  onAccept,
}: {
  readonly waiting: Waiting;
  readonly busy: boolean;
  /** Accepts the ticket; left out where whoever looks may not. */
  readonly onAccept: (() => void) | undefined;
}): ReactElement {
  const readyToAccept = isReadyToAccept(ticket);
  return (
    <Card data-key={ticket.key}>
      <CardContent className="grid gap-5 md:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <div>
            <p className="text-sm text-muted-foreground">
              <span className="font-mono">{ticket.key}</span> ·{' '}
              {ticket.project.name}
            </p>
            <h2 className="mt-0.5 text-md font-semibold break-words">
              <a
                href={ticketPageOf(ticket.key)}
                className="rounded-sm underline-offset-4 outline-ring hover:underline focus-visible:outline-2"
              >
                {ticket.title}
              </a>
            </h2>
          </div>
          <NeedsYou why={why} />
          <p className="max-w-prose text-sm text-muted-foreground">
            {readyToAccept ? TO_ACCEPT : TO_LOOK}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            {onAccept !== undefined && readyToAccept && (
              <BusyButton
                variant="outline"
                size="lg"
                busy={busy}
                aria-label={`Accept as done: ${ticket.key}`}
                onClick={onAccept}
              >
                <CheckIcon aria-hidden />
                Accept as done
              </BusyButton>
            )}
            <ButtonLink
              variant="outline"
              size="lg"
              href={runPageOf(run.checkout, run.id)}
            >
              See what the run did
              <span className="sr-only"> for {ticket.key}</span>
            </ButtonLink>
          </div>
        </div>
        <div className="flex flex-col gap-3 border-border max-md:border-t max-md:pt-4 md:border-l md:pl-5">
          <p className="text-sm">
            <RunState state={run.state} receivedAt={run.receivedAt} />
          </p>
          <p className="text-sm break-words text-muted-foreground">
            {run.loop} in {run.repository}
          </p>
          <RunPhases run={run} />
        </div>
      </CardContent>
    </Card>
  );
}

export function NeedsYouPage(): ReactElement {
  const {api} = useClubhouse();
  const {caller} = useStanding();
  const project = projectWantedIn(usePlace().query);
  const list = useAsked(`needs you ${project ?? ''}`, asker =>
    everyTicket(api.askedBy(asker), project)
  );
  /** Whether a ticket is being accepted; one is asked of the server at a time. */
  const [accepting, setAccepting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  useKeepUp(list, accepting);

  const accept = async (key: string): Promise<void> => {
    if (accepting) return;
    setAccepting(true);
    setProblem(null);
    setSaid(null);
    try {
      await api.moveTicket(key, 'done');
      setSaid(`${key} was accepted as done.`);
      list.anew();
      // The button that held the focus goes with its ticket.
      focusOn(pageHeading());
    } catch (error) {
      setProblem(`${key} was not accepted. ${problemText(error)}`);
    } finally {
      setAccepting(false);
    }
  };

  return (
    <PageFrame
      title="Needs you"
      lead="Agents do the work, and stop where a person has to decide. These tickets wait for you."
      help={
        <div className="flex flex-col gap-2">
          <p>
            This page lists the tickets whose latest run waits for a person,
            failed, was aborted, could not be verified, or completed and waits
            to be accepted, with what to do about each.
          </p>
          <p>
            Accepting a ticket marks it done. Clubhouse approves no run: a run
            that waits for a person is approved or rejected with lilcaddie, in
            its checkout.
          </p>
        </div>
      }
    >
      {problem !== null && <Problem>{problem}</Problem>}
      <Done>{said}</Done>
      <NotUpToDate since={list.behindSince} />
      <PAGE_HELD value={accepting}>
        <Shown asked={list} loading="Loading what waits for you…">
          {({tickets, olderLeftOut}) => {
            const waiting = tickets.flatMap(asWaiting);
            return (
              <>
                {waiting.length === 0 ? (
                  <Card>
                    <Empty
                      title="Nothing waits for you"
                      icon={<CircleCheckIcon aria-hidden className="size-6" />}
                    >
                      Runs that stop for a person, fail or complete show here;
                      the{' '}
                      <a
                        href={areaPageOf(BOARD)}
                        className="text-accent-strong underline underline-offset-4"
                      >
                        Board
                      </a>{' '}
                      shows all the work.
                    </Empty>
                  </Card>
                ) : (
                  <ul
                    aria-label="Tickets that wait for you"
                    className="flex flex-col gap-4"
                  >
                    {waiting.map(each => (
                      <li key={each.ticket.key}>
                        <WaitingCard
                          waiting={each}
                          busy={accepting}
                          onAccept={
                            mayChangeTickets(caller)
                              ? () => {
                                  void accept(each.ticket.key);
                                }
                              : undefined
                          }
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {olderLeftOut && (
                  <p className="text-sm text-muted-foreground">
                    Only the newest {tickets.length} tickets were looked at.
                  </p>
                )}
              </>
            );
          }}
        </Shown>
      </PAGE_HELD>
    </PageFrame>
  );
}
