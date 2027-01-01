import type {Tone} from '@lilcaddie/shared/theme';
import {CountBadge, Section, ToneBadge} from '@lilcaddie/ui';
import {Fragment, type ReactElement, type ReactNode} from 'react';

import type {Run} from '../../api/clubhouse_api.js';
import {Identifier, When} from '../../components/page_parts.js';

import {WrittenText} from './run_parts.js';

type ActsOfRun = NonNullable<Run['acts']>;
type Act = ActsOfRun['latest'][number];
type Written = Act['texts'][number];

const STANDING_WORDS = {
  waiting: {words: 'waiting for a person', tone: 'caution'},
  confirmed: {words: 'confirmed', tone: 'proceed'},
  refused: {words: 'refused', tone: 'danger'},
  revoked: {words: 'revoked', tone: 'unlit'},
} as const satisfies Readonly<
  Record<
    NonNullable<Act['standing']>,
    {readonly words: string; readonly tone: Tone}
  >
>;

/** What names the finding a waiver was for. A note or a reason has no name: it is shown as what somebody said. */
const FINDING_NAMES = {
  rule: 'Rule',
  file: 'File',
  text: 'Line',
  path: 'Path',
} as const;

const isOfFinding = (
  written: Written
): written is Written & {readonly of: keyof typeof FINDING_NAMES} =>
  written.of in FINDING_NAMES;

const inWords = (count: number): string => count.toLocaleString('en');

function WhatHappened({act}: {readonly act: Act}): ReactElement {
  switch (act.kind) {
    case 'approval':
      return act.phase === null ? (
        <>Approval</>
      ) : (
        <>
          Approval of the phase <Identifier>{act.phase}</Identifier>
        </>
      );
    case 'waiver':
      return act.check === null ? (
        <>Waiver</>
      ) : (
        <>
          Waiver for the check <Identifier>{act.check}</Identifier>
        </>
      );
    case 'break-glass':
      return (
        <>
          Break-glass: protected files could be changed{' '}
          {act.until === null ? (
            'for a time'
          ) : (
            <>
              until <When at={act.until} />
            </>
          )}
        </>
      );
    case 'change-let-through':
      return <>A change to protected files was let through</>;
  }
}

/** When something was done, by whom and in which phase, as far as the record tells. */
function Circumstances({
  at,
  by,
  phase = null,
}: Pick<Act, 'at' | 'by'> & Partial<Pick<Act, 'phase'>>): ReactNode {
  const told = [
    at === null ? null : <When at={at} />,
    by === null ? null : <>by {by}</>,
    phase === null ? null : <>in the phase {phase}</>,
  ].filter(part => part !== null);
  return told.map((part, place) => (
    <Fragment key={place}>
      {place > 0 && ', '}
      {part}
    </Fragment>
  ));
}

function CutNote({written}: {readonly written: Written}): ReactElement | null {
  if (!written.cut) return null;
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      Only the first {inWords(written.text.length)} characters are shown.
    </p>
  );
}

function Texts({act}: {readonly act: Act}): ReactElement {
  const ofFinding = act.texts.filter(isOfFinding);
  return (
    <>
      {act.texts
        .filter(written => !isOfFinding(written))
        .map(written => (
          <div key={written.of}>
            <WrittenText
              text={written.text}
              {...(act.by === null ? {} : {writer: act.by})}
            />
            <CutNote written={written} />
          </div>
        ))}
      {ofFinding.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
          {ofFinding.map(written => (
            <Fragment key={written.of}>
              <dt className="text-muted-foreground">
                {FINDING_NAMES[written.of]}
              </dt>
              <dd className="min-w-0">
                <Identifier>{written.text}</Identifier>
                <CutNote written={written} />
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
    </>
  );
}

function Paths({first, total}: NonNullable<Act['paths']>): ReactElement | null {
  if (total === 0) return null;
  const more = total - first.length;
  return (
    <div className="text-sm">
      <ul role="list" aria-label="Files" className="flex flex-col gap-0.5">
        {first.map((path, place) => (
          <li key={`${place} ${path}`} className="min-w-0">
            <Identifier>{path}</Identifier>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <p className="mt-1 text-muted-foreground">and {inWords(more)} more</p>
      )}
    </div>
  );
}

function ActOfRun({act}: {readonly act: Act}): ReactElement {
  const standing = act.standing === null ? null : STANDING_WORDS[act.standing];
  // The heading of an approval names its phase already.
  const phase = act.kind === 'approval' ? null : act.phase;
  const toldMore = [act.at, act.by, phase].some(told => told !== null);
  return (
    <li className="flex min-w-0 flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 sm:flex-nowrap">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold break-words text-foreground">
            <WhatHappened act={act} />
          </h3>
          {toldMore && (
            <p className="mt-0.5 text-sm break-words text-muted-foreground">
              <Circumstances at={act.at} by={act.by} phase={phase} />
            </p>
          )}
        </div>
        {standing !== null && (
          <ToneBadge tone={standing.tone} dot={false}>
            {standing.words}
          </ToneBadge>
        )}
      </div>
      {act.settled.length > 0 && (
        <ul
          role="list"
          aria-label="Settled"
          className="flex flex-col gap-0.5 text-sm break-words text-secondary-foreground"
        >
          {act.settled.map(settling => (
            <li key={settling.standing}>
              {STANDING_WORDS[settling.standing].words}{' '}
              <Circumstances at={settling.at} by={settling.by} />
            </li>
          ))}
        </ul>
      )}
      <Texts act={act} />
      {act.paths !== null && <Paths {...act.paths} />}
    </li>
  );
}

function Aside({children}: {readonly children: ReactNode}): ReactElement {
  return (
    <p className="max-w-prose text-sm text-muted-foreground">{children}</p>
  );
}

/**
 * What people approved and let through in a run, as its record tells it. It never leaves a reader to think that
 * nothing was let through where that is not known: a record that could not be read says so, and a waiver that stands
 * for every run is in no record.
 */
export function RunActs({
  acts,
  level,
}: Pick<Run, 'acts' | 'level'>): ReactElement {
  const title = 'Approvals and exceptions';
  if (acts === null || acts === undefined) {
    return (
      <Section title={title}>
        <Aside>
          What people approved or let through in this run is not known: the
          server gave no answer about it.
        </Aside>
      </Section>
    );
  }
  const {total, latest} = acts;
  return (
    <Section
      title={title}
      {...(total === 0 ? {} : {badge: <CountBadge value={total} />})}
    >
      <div className="flex min-w-0 flex-col gap-4">
        {total === 0 && (
          <p className="text-sm text-foreground">
            This record holds no approval of a phase, no waiver and no
            break-glass.
          </p>
        )}
        {total > latest.length && (
          <Aside>
            The record holds {inWords(total)} of these. The latest{' '}
            {inWords(latest.length)} are shown.
          </Aside>
        )}
        {latest.length > 0 && (
          <ol
            role="list"
            aria-label={title}
            className="flex min-w-0 flex-col divide-y divide-border"
          >
            {latest.map((act, place) => (
              <ActOfRun key={place} act={act} />
            ))}
          </ol>
        )}
        {level === 'results' && total > 0 && (
          <Aside>
            Notes, reasons and the files they are about are not shown, because
            this record was sent without them.
          </Aside>
        )}
        <Aside>
          Waivers a person recorded for every run are not part of a run’s
          record, so this page cannot show them.
        </Aside>
      </div>
    </Section>
  );
}
