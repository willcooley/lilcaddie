import type {Tone} from '@lilcaddie/shared/theme';
import type {ReactElement} from 'react';

import {
  FLEET_HOURS,
  FLEET_WORKING_MINUTES,
  type FleetAgentView,
  type FleetState,
  type FleetView,
} from '../api.js';
import {addressOf} from './client.js';
import {whereabouts} from './format.js';
import type {StateIconName} from './icons.js';
import {
  Empty,
  Metric,
  Metrics,
  Notice,
  Page,
  PageHeader,
  Row,
  RowList,
  Section,
  StandingMark,
} from './kit.js';
import {runTitle, whenWords} from './plain.js';
import {Badge} from './ui/index.js';
import {harnessName} from './usage_figures.js';

const STATE_WORDS: Readonly<Record<FleetState, string>> = {
  waiting: 'Waiting on you',
  working: 'Working',
  quiet: 'Quiet',
};

const STATE_TONE: Readonly<Record<FleetState, Tone>> = {
  waiting: 'caution',
  working: 'proceed',
  quiet: 'unlit',
};

const STATE_ICON: Readonly<Record<FleetState, StateIconName>> = {
  waiting: 'waiting',
  working: 'running',
  quiet: 'idle',
};

function plural(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`;
}

export function fleetSentence(agents: readonly FleetAgentView[]): string {
  if (agents.length === 0) {
    return `No session has been heard from in the last ${FLEET_HOURS} hours.`;
  }
  const count = (state: FleetState): number =>
    agents.filter(agent => agent.state === state).length;
  const waiting = count('waiting');
  const working = count('working');
  const need =
    waiting === 0
      ? 'Nothing is waiting on you'
      : `${plural(waiting, 'session is', 'sessions are')} waiting on you`;
  const work =
    working === 0
      ? 'no session is working'
      : `${plural(working, 'session is', 'sessions are')} working`;
  return `${need}, and ${work}.`;
}

function shortSession(session: string): string {
  return session.length > 12 ? `${session.slice(0, 8)}…` : session;
}

function Agent({
  agent,
  now,
}: {
  readonly agent: FleetAgentView;
  readonly now: string;
}): ReactElement {
  const {run} = agent;
  const scope = agent.here ? null : agent.checkout;
  return (
    <Row
      href={addressOf(
        scope,
        run === null ? '#/work' : `#/runs/${encodeURIComponent(run.id)}`
      )}
      title={run?.goal ?? undefined}
    >
      <span className="shrink-0 sm:w-36">
        <StandingMark
          tone={STATE_TONE[agent.state]}
          icon={STATE_ICON[agent.state]}
        >
          {STATE_WORDS[agent.state]}
        </StandingMark>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge type="pill-color" color="gray" size="sm">
            {harnessName(agent.harness)}
          </Badge>
          <span className="min-w-0 text-md font-semibold break-words text-primary">
            {run === null ? 'Not on a run' : runTitle(run.goal, run.loop)}
          </span>
          {agent.holdsCheckout && (
            <Badge type="pill-color" color="brand" size="sm">
              Holds the checkout
            </Badge>
          )}
        </span>
        <span className="text-sm break-words text-tertiary">
          {run === null
            ? 'No run was live when it was last heard from.'
            : run.live
              ? whereabouts(run)
              : (run.reason ?? 'All phases passed')}
        </span>
        <span className="text-sm break-words text-tertiary">
          {agent.application}
          {' · '}
          <code className="font-mono text-xs break-all">
            {agent.branch ?? 'no branch'}
          </code>
          {' · session '}
          <code className="font-mono text-xs" title={agent.session}>
            {shortSession(agent.session)}
          </code>
        </span>
      </span>
      <span className="flex min-w-0 flex-col gap-1 text-sm text-tertiary sm:w-48 sm:shrink-0 sm:text-right">
        <span>Last heard from {whenWords(agent.lastAt, now)}</span>
        <span className="tabular-nums">
          {agent.tokens > 0
            ? `${agent.tokens.toLocaleString()} tokens`
            : 'Tokens not counted'}
          {' · '}
          {plural(agent.prompts, 'prompt')}
        </span>
      </span>
    </Row>
  );
}

export interface FleetPageProps {
  readonly fleet: FleetView;
}

export function FleetPage({fleet}: FleetPageProps): ReactElement {
  const {agents} = fleet;
  const harnesses = new Set(agents.map(agent => agent.harness));
  const count = (state: FleetState): number =>
    agents.filter(agent => agent.state === state).length;
  return (
    <Page>
      <PageHeader title="Who is working" lead={fleetSentence(agents)} />
      {fleet.unread.length > 0 && (
        <Notice tone="caution">
          The record of {fleet.unread.join(', ')} could not be read, so its
          sessions are not shown.
        </Notice>
      )}
      {fleet.truncated && (
        <Notice tone="caution">
          There were more sessions than one page holds. The ones heard from
          longest ago are left off.
        </Notice>
      )}
      {agents.length === 0 ? (
        <Empty title="Nobody has been heard from">
          A session shows here once its harness’s hooks have recorded a prompt
          in a repository on your list. A harness with no hooks installed is not
          seen: run <code className="font-mono text-sm">lilcaddie doctor</code>{' '}
          in the repository to check.
        </Empty>
      ) : (
        <>
          <Metrics columns={4}>
            <Metric
              label="Waiting on you"
              value={count('waiting')}
              tone={count('waiting') > 0 ? 'caution' : undefined}
            />
            <Metric
              label="Working"
              value={count('working')}
              note={`Heard from in the last ${FLEET_WORKING_MINUTES} minutes`}
            />
            <Metric label="Quiet" value={count('quiet')} />
            <Metric
              label="Harnesses"
              value={harnesses.size}
              note={[...harnesses].map(harnessName).sort().join(', ')}
            />
          </Metrics>
          <Section
            flush
            title="Sessions"
            description={`Each session a harness reported in the last ${FLEET_HOURS} hours, the most recently heard from first.`}
          >
            <RowList label="Sessions">
              {agents.map(agent => (
                <Agent
                  key={`${agent.checkout}\n${agent.harness}\n${agent.session}`}
                  agent={agent}
                  now={fleet.now}
                />
              ))}
            </RowList>
          </Section>
          <p className="max-w-2xl text-sm text-tertiary">
            A session is who its harness says it is, and “working” means only
            that it was heard from lately. Which subscription a session runs on
            is not recorded: the harness is as near as this comes. Tokens are
            read for Claude Code only.
          </p>
        </>
      )}
    </Page>
  );
}
