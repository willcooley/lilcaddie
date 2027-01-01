import {Empty, Notice, Part, Row, RowList, Section} from '@lilcaddie/ui';
import {ActivityIcon} from 'lucide-react';
import {useEffect, useRef, useState, type ReactElement} from 'react';

import {type ClubhouseApi, problemText} from '../../api/clubhouse_api.js';
import type {PageProps} from '../../routing/router.js';
import {
  AskingDialog,
  BusyButton,
  Identifier,
  PageFrame,
  Problem,
  Shown,
  When,
} from '../../components/page_parts.js';
import {ShowMore, useMore} from '../../components/show_more.js';
import {type Asked, useAsked} from '../../hooks/asked.js';
import {useClubhouse} from '../../hooks/clubhouse.js';
import {focusOn} from '../../hooks/heading_focus.js';
import {CHECKOUT_PARAMETER} from '../../routing/addresses.js';
import {RunRows, withMoreRuns} from '../runs/run_parts.js';

const SERVER_ADDRESS = /(https?:\/\/[%:.[\]\w-]*[\]\w])/u;

type CheckoutRuns = Awaited<ReturnType<ClubhouseApi['runs']>>;

/** How a revocation ended: with the checkout as it is now, or with why it failed. */
interface Ended {
  readonly checkout: string;
  /** The visit to the checkout's page that asked for it. */
  readonly visit: symbol;
  readonly outcome:
    | {readonly ok: true; readonly now: CheckoutRuns}
    | {readonly ok: false; readonly problem: string};
}

/** The page shown listens here for how a revocation ended, since an earlier visit to the checkout can have asked for it. */
const LISTENERS = new Set<(ended: Ended) => void>();

async function revoke(
  api: ClubhouseApi,
  checkout: string,
  visit: symbol
): Promise<void> {
  const outcome = await api.revoke(checkout).then(
    (now): Ended['outcome'] => ({ok: true, now}),
    (error: unknown): Ended['outcome'] => ({
      ok: false,
      problem: problemText(error),
    })
  );
  for (const listener of LISTENERS) listener({checkout, visit, outcome});
}

interface Revocable {
  /** The checkout's runs: as they were asked for, or as the latest revocation gave them. */
  readonly asked: Asked<CheckoutRuns>;
  /** Counts the lists a revocation put in place of the one shown. */
  readonly revokedLists: number;
  readonly revoking: boolean;
  readonly problem: string | null;
  readonly revoke: () => void;
}

/** The runs of the checkout `id`, which stays the same as long as the page is shown, and its revocation. */
function useRevocable(id: string): Revocable {
  const {api} = useClubhouse();
  const first = useAsked(id, () => api.runs(id));
  const [now, setNow] = useState<CheckoutRuns | null>(null);
  const [revokedLists, setRevokedLists] = useState(0);
  const [revoking, setRevoking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [visit] = useState(() => Symbol(id));

  useEffect(() => {
    const listener = (ended: Ended): void => {
      if (ended.checkout !== id) return;
      const isOwn = ended.visit === visit;
      if (isOwn) setRevoking(false);
      if (ended.outcome.ok) {
        setNow(ended.outcome.now);
        setRevokedLists(lists => lists + 1);
      } else if (isOwn || !revoking) {
        // This visit's own revocation, still under way, outranks the failure of an earlier one.
        setProblem(ended.outcome.problem);
      }
    };
    LISTENERS.add(listener);
    return () => {
      LISTENERS.delete(listener);
    };
  }, [id, visit, revoking]);

  return {
    asked:
      now === null
        ? first
        : {
            ...first,
            value: now,
            error: undefined,
            loading: false,
            change: changed => {
              setNow(before => (before === null ? before : changed(before)));
            },
          },
    revokedLists,
    revoking,
    problem,
    revoke: () => {
      if (revoking) return;
      setRevoking(true);
      setProblem(null);
      void revoke(api, id, visit);
    },
  };
}

/** A reason in the server's words, with each address in it set as one. */
function Reason({text}: {readonly text: string}): ReactElement {
  // The addresses stand at the odd places, with the text around them at the even ones.
  const parts = text.split(SERVER_ADDRESS);
  return (
    <span className="min-w-0 break-words">
      {parts.map((part, at) =>
        at % 2 === 1 ? <Identifier key={at}>{part}</Identifier> : part
      )}
    </span>
  );
}

function RefusedRecords({
  refusals,
}: {
  readonly refusals: CheckoutRuns['refusals'];
}): ReactElement {
  return (
    <Section
      flush
      title="Refused records"
      description="The server did not keep these records, for the reason beside each. Only the latest are listed."
    >
      <RowList label="Refused records">
        {refusals.map(({at, reason}, place) => (
          <Row key={place} className="text-sm sm:items-baseline sm:px-5">
            <span className="shrink-0 text-muted-foreground">
              <When at={at} />
            </span>
            <Reason text={reason} />
          </Row>
        ))}
      </RowList>
    </Section>
  );
}

function StopTaking({
  checkout,
  revocable,
}: {
  readonly checkout: string;
  readonly revocable: Revocable;
}): ReactElement {
  const [asking, setAsking] = useState(false);
  return (
    <Section title="Stop taking records from this checkout">
      <div className="flex max-w-prose flex-col items-start gap-4">
        <p className="text-sm">
          Revoke a checkout that is lost, retired or no longer trusted. The runs
          already received stay. Linking it again takes a new link code.
        </p>
        <BusyButton
          variant="destructive"
          size="lg"
          busy={revocable.revoking}
          onClick={() => {
            setAsking(true);
          }}
        >
          Revoke
        </BusyButton>
        {revocable.problem !== null && <Problem>{revocable.problem}</Problem>}
      </div>
      <AskingDialog
        asking={
          asking
            ? {
                title: 'Revoke checkout',
                name: checkout,
                identifier: true,
                sentences:
                  'will be revoked. The server will refuse every later record from it.',
                confirm: 'Revoke this checkout',
              }
            : null
        }
        onAnswer={confirmed => {
          if (!asking) return;
          setAsking(false);
          if (confirmed) revocable.revoke();
        }}
      />
    </Section>
  );
}

export function CheckoutPage({parts}: PageProps): ReactElement {
  const id = parts[CHECKOUT_PARAMETER] ?? '';
  const {api} = useClubhouse();
  const revocable = useRevocable(id);
  const {asked, revokedLists} = revocable;
  const more = useMore(
    `${revokedLists}/${id}`,
    () => api.runs(id, asked.value?.next ?? undefined),
    next => {
      asked.change(withMoreRuns<CheckoutRuns>(next));
    }
  );
  const revokedNote = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The button that held the focus is gone.
    if (revokedLists > 0) focusOn(revokedNote.current);
  }, [revokedLists]);

  return (
    <PageFrame
      title={
        <>
          Checkout <Identifier>{id}</Identifier>
        </>
      }
    >
      <Shown asked={asked} loading="Loading the runs…">
        {({role, checkout, refusals, runs, next}) => (
          <>
            <dl className="text-sm">
              <div className="flex flex-wrap gap-x-3">
                <dt className="text-muted-foreground">Repository</dt>
                <dd>
                  <Identifier>{checkout.repository}</Identifier>
                </dd>
              </div>
            </dl>
            {checkout.revoked && (
              <div
                ref={revokedNote}
                tabIndex={-1}
                className="rounded-xl outline-ring focus-visible:outline-2"
              >
                <Notice tone="caution">
                  <strong>This checkout is revoked.</strong> The server takes no
                  more records from it. What it received before stays below.
                </Notice>
              </div>
            )}
            {refusals.length > 0 && <RefusedRecords refusals={refusals} />}
            <Part label="Runs received from this checkout" title="Runs">
              {runs.length > 0 ? (
                <RunRows
                  runs={runs.map(run => ({...run, checkout: checkout.id}))}
                />
              ) : (
                <Section>
                  <Empty
                    icon={<ActivityIcon aria-hidden />}
                    title="No run was received from this checkout."
                  >
                    <p>
                      A run is sent when it ends, once somebody chose in the
                      checkout how much may be sent.
                    </p>
                  </Empty>
                </Section>
              )}
              <ShowMore things="runs" next={next} more={more} />
            </Part>
            {role === 'administrator' && !checkout.revoked && (
              <StopTaking checkout={checkout.id} revocable={revocable} />
            )}
          </>
        )}
      </Shown>
    </PageFrame>
  );
}
