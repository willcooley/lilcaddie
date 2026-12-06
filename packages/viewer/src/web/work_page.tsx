import type {ReactElement, ReactNode} from 'react';

import type {
  QueueItemView,
  QueueState,
  WorkItemView,
  WorkView,
} from '../api.js';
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
import {Badge, Button, cx, type BadgeVariant} from './ui/index.js';
import {STANDING_ICON, STANDING_TONE, standingOf} from './workflows.js';

const PARTS = ['needs', 'working', 'idle', 'empty'] as const;
type PartName = (typeof PARTS)[number];

const PART_WORDS: Readonly<Record<PartName, string>> = {
  needs: 'Waiting on you',
  working: 'Being worked on',
  idle: 'Nothing running',
  empty: 'Not using lilcaddie',
};

function partOf(item: WorkItemView): PartName {
  if (item.project === 'absent') return 'empty';
  if (item.waiting > 0) return 'needs';
  if (item.run?.live === true) return 'working';
  if (item.run !== null && standingOf(item.run) === 'stopped') return 'needs';
  return 'idle';
}

function kindWords(loop: string): string {
  const words = loop.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function changesWords(changes: number | null): string {
  if (changes === null) return 'changes not known';
  if (changes === 0) return 'no uncommitted changes';
  return `${changes} file${changes === 1 ? '' : 's'} changed, not committed`;
}

function Fact({
  name,
  children,
  wide = false,
}: {
  readonly name: string;
  readonly children: ReactNode;
  readonly wide?: boolean;
}): ReactElement {
  return (
    <div className={cx('min-w-0', wide && 'sm:col-span-2')}>
      <dt className="text-xs font-semibold text-muted-foreground">{name}</dt>
      <dd className="mt-0.5 text-sm break-words text-secondary-foreground">
        {children}
      </dd>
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
  const scope = item.here ? null : item.id;
  const opens = item.project === 'ready' && (run !== null || !item.viewing);
  return (
    <li className={cx(CARD_FRAME, 'overflow-hidden')}>
      <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-2 lg:gap-8">
        <div className="flex min-w-0 flex-col items-start gap-2">
          {run === null ? (
            <>
              <span className="text-sm font-semibold text-muted-foreground">
                {item.project === 'absent'
                  ? item.missing
                    ? 'Its folder is gone'
                    : 'No lilcaddie project here'
                  : item.project === 'unreadable'
                    ? 'Could not be read'
                    : 'Nothing has been run here yet'}
              </span>
              <span className="max-w-full font-mono text-md break-all text-muted-foreground">
                {item.branch ?? 'A checkout on no branch'}
              </span>
              {item.problem !== null && (
                <span className="max-w-full text-sm break-words text-muted-foreground">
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
                <Badge>{kindWords(run.loop)}</Badge>
              </span>
              <a
                className="max-w-full rounded-sm text-md font-semibold break-words text-foreground transition duration-100 hover:text-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                href={addressOf(scope, `#/runs/${encodeURIComponent(run.id)}`)}
                title={run.goal ?? undefined}
              >
                {runTitle(run.goal, run.loop)}
              </a>
              <span className="max-w-full text-sm break-words text-muted-foreground">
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
              <span className="font-semibold text-foreground">
                {forge.marker}{' '}
              </span>
            )}
            <code className="font-mono break-all">
              {item.branch ?? 'detached'}
            </code>
            {item.main && (
              <span className="text-muted-foreground"> · main checkout</span>
            )}
            {item.viewing && (
              <span className="text-muted-foreground"> · you are here</span>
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
                !/^https?:\/\//i.test(forge.pr.url) ? (
                `#${forge.pr.number}`
              ) : (
                <a
                  href={forge.pr.url}
                  rel="noreferrer"
                  className="rounded-sm font-semibold text-accent-strong underline decoration-transparent underline-offset-3 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
        <p className="flex flex-wrap gap-3 border-t border-border px-4 py-3 sm:px-5">
          {run !== null && (
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <a
                  href={addressOf(
                    scope,
                    `#/runs/${encodeURIComponent(run.id)}`
                  )}
                />
              }
            >
              Read this run
            </Button>
          )}
          {!item.viewing && (
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href={addressOf(scope, '#/')} />}
            >
              Open this checkout
            </Button>
          )}
        </p>
      )}
    </li>
  );
}

const QUEUE_ORDER: readonly QueueState[] = [
  'proposed',
  'ready',
  'claimed',
  'waiting',
];

const QUEUE_WORDS: Readonly<Record<QueueState, string>> = {
  proposed: 'Proposed by an agent',
  ready: 'Ready to take',
  claimed: 'Taken',
  waiting: 'Waiting on other work',
};

const QUEUE_COLOR: Readonly<Record<QueueState, BadgeVariant>> = {
  proposed: 'warning',
  ready: 'success',
  claimed: 'default',
  waiting: 'secondary',
};

function QueueAct({item}: {readonly item: QueueItemView}): ReactElement | null {
  switch (item.state) {
    case 'proposed':
      return (
        <Act
          lead="Read its goal, then accept it so it can be taken:"
          command={`lilcaddie work accept ${item.id}`}
        />
      );
    case 'ready':
      return (
        <Act
          lead="Take it, in a checkout of its own:"
          command={`lilcaddie work start ${item.id}`}
        />
      );
    case 'claimed':
    case 'waiting':
      return null;
  }
}

function QueueItem({
  item,
  now,
}: {
  readonly item: QueueItemView;
  readonly now: string;
}): ReactElement {
  return (
    <li className={cx(CARD_FRAME, 'flex min-w-0 flex-col gap-3 p-4 sm:p-5')}>
      <span className="flex max-w-full flex-wrap items-center gap-2">
        <Badge variant={QUEUE_COLOR[item.state]}>
          {QUEUE_WORDS[item.state]}
        </Badge>
        {item.loop !== null && <Badge>{kindWords(item.loop)}</Badge>}
      </span>
      <p className="max-w-3xl text-md font-medium break-words text-foreground">
        {item.goal}
      </p>
      <p className="text-sm break-words text-muted-foreground">
        {item.id} · filed {whenWords(item.createdAt, now)} by {item.addedBy}
        {item.state === 'claimed' &&
          item.claimedBy !== null &&
          ` · held by ${item.claimedBy}${item.claimExpires === null ? '' : ` until ${whenWords(item.claimExpires, now)}`}`}
        {item.state === 'waiting' && ` · waits on ${item.blockedBy.join(', ')}`}
      </p>
      <QueueAct item={item} />
    </li>
  );
}

function Queue({
  queue,
  now,
}: {
  readonly queue: readonly QueueItemView[];
  readonly now: string;
}): ReactElement | null {
  if (queue.length === 0) return null;
  const ordered = QUEUE_ORDER.flatMap(state =>
    queue.filter(item => item.state === state)
  );
  const proposed = queue.filter(item => item.state === 'proposed').length;
  return (
    <Part label="The queue" title="Waiting to be done" count={queue.length}>
      <p className="max-w-3xl text-sm text-secondary-foreground">
        Work filed for later, oldest first within each kind.
        {proposed > 0 &&
          ` ${proposed} ${proposed === 1 ? 'piece was' : 'pieces were'} filed by an agent and cannot be taken until you accept ${proposed === 1 ? 'it' : 'them'}: a goal is what the next session is told to do.`}
      </p>
      <ul className="flex min-w-0 flex-col gap-4">
        {ordered.map(item => (
          <QueueItem key={item.id} item={item} now={now} />
        ))}
      </ul>
    </Part>
  );
}

export interface WorkPageProps {
  readonly work: WorkView;
  readonly now: string;
}

export function WorkPage({work, now}: WorkPageProps): ReactElement {
  const used = work.items.filter(item => item.project !== 'absent');
  return (
    <Page>
      <PageHeader
        title={<>Work in progress in {work.application}</>}
        lead="One row for each checkout of this repository, with the branch it is on and the run going on in it. Each checkout keeps its own record, so a bug being fixed in one and a feature being built in another show up here side by side."
      />

      <Queue queue={work.queue} now={now} />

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
              <p className="max-w-3xl text-sm text-secondary-foreground">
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

      <p className="text-sm text-muted-foreground">
        {used.length} of {work.items.length} checkout
        {work.items.length === 1 ? '' : 's'} use lilcaddie.{' '}
        {work.worktrunk
          ? 'Pull requests, checks and markers come from Worktrunk.'
          : 'With Worktrunk installed, each row also shows its pull request, its checks and its marker.'}
      </p>
    </Page>
  );
}
