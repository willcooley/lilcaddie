/**
 * Work in progress, by checkout.
 *
 * A repository worked on in several places at once has one checkout (a git
 * worktree) per piece of work: a bug here, a feature there. Each keeps its
 * own looprig record. This page lists them together, sorted by what a person
 * needs to know first: what is waiting on them, what is being worked on,
 * and what is idle. An item opens the run going on in that checkout.
 *
 * Built from Untitled UI components (ui/) and the page kit (kit.tsx), in
 * looprig's theme: each checkout is a card, with the run on one side and
 * where it is on the other, stacked where the page is narrow.
 */
import type {ReactElement, ReactNode} from 'react';

import type {WorkItemView, WorkView} from '../api.js';
import {addressOf} from './client.js';
import {whereabouts} from './format.js';
import {
  Act,
  CARD_FRAME,
  Page,
  PageHeader,
  Part,
  PhaseSteps,
  Section,
  StandingMark,
} from './kit.js';
import {runTitle, statusWords, whenWords} from './plain.js';
import {Badge, Button, cx} from './ui/index.js';
import {STANDING_ICON, STANDING_TONE, standingOf} from './workflows.js';

/** Where an item belongs on the page. */
const PARTS = ['needs', 'working', 'idle', 'empty'] as const;
type PartName = (typeof PARTS)[number];

const PART_WORDS: Readonly<Record<PartName, string>> = {
  needs: 'Waiting on you',
  working: 'Being worked on',
  idle: 'Nothing running',
  empty: 'Not using looprig',
};

function partOf(item: WorkItemView): PartName {
  if (item.project === 'absent') return 'empty';
  if (item.waiting > 0) return 'needs';
  if (item.run?.live === true) return 'working';
  // A run that failed or was ended early is a person's to look at.
  if (item.run !== null && standingOf(item.run) === 'stopped') return 'needs';
  return 'idle';
}

/** A workflow's name as the kind of work it is: `bug` reads "Bug". */
function kindWords(loop: string): string {
  const words = loop.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function changesWords(changes: number | null): string {
  if (changes === null) return 'changes not known';
  if (changes === 0) return 'no uncommitted changes';
  return `${changes} file${changes === 1 ? '' : 's'} changed, not committed`;
}

/** One fact about where a checkout is: its name, then what it is. */
function Fact({
  name,
  children,
  wide = false,
}: {
  readonly name: string;
  readonly children: ReactNode;
  /** Take the whole row, for a value as long as a path. */
  readonly wide?: boolean;
}): ReactElement {
  return (
    <div className={cx('min-w-0', wide && 'sm:col-span-2')}>
      <dt className="text-xs font-semibold text-quaternary">{name}</dt>
      <dd className="mt-0.5 text-sm break-words text-secondary">{children}</dd>
    </div>
  );
}

function Item({
  item,
  now,
}: {
  readonly item: WorkItemView;
  readonly now: string;
}): ReactElement {
  const {run, forge} = item;
  const standing = standingOf(run ?? undefined);
  // The checkout the viewer was started in is addressed with no name.
  const scope = item.here ? null : item.id;
  const opens = item.project === 'ready' && (run !== null || !item.viewing);
  return (
    <li className={cx(CARD_FRAME, 'overflow-hidden')}>
      <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-2 lg:gap-8">
        <div className="flex min-w-0 flex-col items-start gap-2">
          {run === null ? (
            <>
              <span className="text-sm font-semibold text-tertiary">
                {item.project === 'absent'
                  ? item.missing
                    ? 'Its folder is gone'
                    : 'No looprig project here'
                  : item.project === 'unreadable'
                    ? 'Could not be read'
                    : 'Nothing has been run here yet'}
              </span>
              <span className="max-w-full font-mono text-md break-all text-tertiary">
                {item.branch ?? 'A checkout on no branch'}
              </span>
              {item.problem !== null && (
                <span className="max-w-full text-sm break-words text-tertiary">
                  {item.problem}
                </span>
              )}
            </>
          ) : (
            <>
              <span className="flex max-w-full flex-wrap items-center gap-2">
                <StandingMark
                  tone={STANDING_TONE[standing]}
                  icon={STANDING_ICON[standing]}
                >
                  {statusWords(run.status)}
                </StandingMark>
                <Badge type="pill-color" color="gray" size="sm">
                  {kindWords(run.loop)}
                </Badge>
              </span>
              <a
                className="max-w-full rounded-sm text-md font-semibold break-words text-primary transition duration-100 hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                href={addressOf(scope, `#/runs/${encodeURIComponent(run.id)}`)}
                title={run.goal ?? undefined}
              >
                {runTitle(run.goal, run.loop)}
              </a>
              <span className="max-w-full text-sm break-words text-tertiary">
                {run.live
                  ? whereabouts(run)
                  : (run.reason ?? 'All phases passed')}
                {item.waiting > 0 &&
                  ` · ${item.waiting} thing${item.waiting === 1 ? '' : 's'} waiting on you`}
              </span>
              <PhaseSteps run={run} className="mt-1 w-full max-w-sm" />
            </>
          )}
        </div>
        <dl className="grid min-w-0 grid-cols-1 content-start gap-x-6 gap-y-3 sm:grid-cols-2">
          <Fact name="Branch">
            {forge?.marker !== null && forge?.marker !== undefined && (
              <span className="font-semibold text-primary">
                {forge.marker}{' '}
              </span>
            )}
            <code className="font-mono break-all">
              {item.branch ?? 'detached'}
            </code>
            {item.main && (
              <span className="text-tertiary"> · main checkout</span>
            )}
            {item.viewing && (
              <span className="text-tertiary"> · you are here</span>
            )}
          </Fact>
          <Fact name="Working copy">
            {item.missing ? 'folder is gone' : changesWords(item.changes)}
            {typeof forge?.ahead === 'number' &&
              typeof forge.behind === 'number' &&
              ` · ${forge.ahead} ahead, ${forge.behind} behind the default branch`}
          </Fact>
          <Fact name="Folder" wide>
            <span className="font-mono text-xs break-all" title={item.path}>
              {item.path}
            </span>
          </Fact>
          {forge !== null && (forge.pr !== null || forge.checks !== null) && (
            <Fact name="Pull request">
              {forge.pr === null ? (
                'none'
              ) : forge.pr.url === null ||
                // A link only to a web page: the address comes from another
                // program's output, and is not followed whatever it is.
                !/^https?:\/\//i.test(forge.pr.url) ? (
                `#${forge.pr.number}`
              ) : (
                <a
                  href={forge.pr.url}
                  rel="noreferrer"
                  className="rounded-sm font-semibold text-brand-secondary underline decoration-transparent underline-offset-3 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                  #{forge.pr.number}
                </a>
              )}
              {forge.checks !== null && ` · checks ${forge.checks}`}
            </Fact>
          )}
          {run !== null && (
            <Fact name={run.live ? 'Started' : 'Ended'}>
              {whenWords(run.live ? run.startedAt : run.updatedAt, now)}
              {item.runs > 1 && ` · ${item.runs} runs here in all`}
            </Fact>
          )}
        </dl>
      </div>
      {opens && (
        <p className="flex flex-wrap gap-3 border-t border-secondary px-4 py-3 sm:px-5">
          {run !== null && (
            <Button
              color="secondary"
              size="md"
              href={addressOf(scope, `#/runs/${encodeURIComponent(run.id)}`)}
            >
              Read this run
            </Button>
          )}
          {!item.viewing && (
            <Button color="secondary" size="md" href={addressOf(scope, '#/')}>
              Open this checkout
            </Button>
          )}
        </p>
      )}
    </li>
  );
}

export interface WorkPageProps {
  readonly work: WorkView;
  /** The server's clock, for calling a day today or yesterday. */
  readonly now: string;
}

/** The work page. */
export function WorkPage({work, now}: WorkPageProps): ReactElement {
  const used = work.items.filter(item => item.project !== 'absent');
  return (
    <Page>
      <PageHeader
        title={<>Work in progress in {work.application}</>}
        lead="One row for each checkout of this repository, with the branch it is on and the run going on in it. Each checkout keeps its own record, so a bug being fixed in one and a feature being built in another show up here side by side."
      />

      {PARTS.map(part => {
        const items = work.items.filter(item => partOf(item) === part);
        if (items.length === 0) return null;
        return (
          <Part
            key={part}
            label={PART_WORDS[part]}
            title={PART_WORDS[part]}
            count={items.length}
          >
            <ul className="flex min-w-0 flex-col gap-4">
              {items.map(item => (
                <Item key={item.id} item={item} now={now} />
              ))}
            </ul>
          </Part>
        );
      })}

      {work.items.length < 2 && (
        <Part
          label="Working on several things"
          title="Working on several things at once"
        >
          <Section>
            <div className="flex min-w-0 flex-col gap-3">
              <p className="max-w-3xl text-sm text-secondary">
                {work.git
                  ? 'This repository has one checkout, so there is one row above. Give each piece of work its own checkout, and each appears here with its own run:'
                  : 'This folder is not in a git repository, so it is the only place work can happen. In a git repository, each checkout appears here with its own run:'}
              </p>
              <Act
                lead="With git:"
                command="git worktree add ../<folder> -b <branch>"
              />
              <Act
                lead="With Worktrunk:"
                command="wt switch --create <branch>"
              />
            </div>
          </Section>
        </Part>
      )}

      <p className="text-sm text-tertiary">
        {used.length} of {work.items.length} checkout
        {work.items.length === 1 ? '' : 's'} use looprig.{' '}
        {work.worktrunk
          ? 'Pull requests, checks and markers come from Worktrunk.'
          : 'With Worktrunk installed, each row also shows its pull request, its checks and its marker.'}
      </p>
    </Page>
  );
}
