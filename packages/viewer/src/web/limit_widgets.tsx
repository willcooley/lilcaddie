import {useState, type MouseEvent, type ReactElement} from 'react';

import type {UsageView} from '../api.js';
import {between, duration, fullTime} from './format.js';
import {CARD_FRAME, CommandLine, Details, Empty, Part, Section} from './kit.js';
import {cx} from './ui/index.js';
import {
  LIMIT_NAMES,
  harnessName,
  limitFigures,
  type LimitPoint,
  type UsageLimit,
} from './usage_figures.js';

const ACROSS = 300;
const DOWN = 100;

function percent(value: number): string {
  return `${Math.round(value)}%`;
}

function when(iso: string, limit: UsageLimit): string {
  return limit.hours <= 24
    ? new Date(iso).toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : fullTime(iso);
}

function steps(points: readonly LimitPoint[]): string {
  let path = '';
  let last = DOWN;
  for (const [index, point] of points.entries()) {
    const x = point.x * ACROSS;
    const y = DOWN - point.left;
    path += index === 0 ? `M${x} ${y}` : ` L${x} ${last} L${x} ${y}`;
    last = y;
  }
  return path;
}

function LimitCard({
  limit,
  until,
}: {
  readonly limit: UsageLimit;
  readonly until: string;
}): ReactElement {
  const [hover, setHover] = useState<LimitPoint | null>(null);
  const figures = limitFigures(limit, until);
  const name = `${harnessName(limit.harness)} · ${LIMIT_NAMES[limit.window]}`;
  const line = steps(figures.points);
  const nowX = figures.now * ACROSS;
  const nowY = DOWN - figures.left;
  const paceX =
    figures.runsOutAt === null
      ? ACROSS
      : (ACROSS * between(figures.startsAt, figures.runsOutAt)) /
        between(figures.startsAt, limit.resetsAt);
  const paceY = figures.runsOutAt === null ? DOWN - figures.leftAtReset : DOWN;
  const point = (event: MouseEvent<HTMLDivElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    setHover(
      x > figures.now
        ? null
        : (figures.points.findLast(candidate => candidate.x <= x) ?? null)
    );
  };
  return (
    <li className={cx(CARD_FRAME, 'flex flex-col gap-4 p-4 sm:p-5')}>
      <div>
        <h3 className="text-sm font-medium text-muted-foreground">{name}</h3>
        <p className="mt-2 text-display-xs font-semibold text-foreground tabular-nums">
          {percent(figures.left)} left
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {percent(figures.used)} used. Starts again in{' '}
          {duration(between(until, limit.resetsAt))}, at{' '}
          {when(limit.resetsAt, limit)}.
        </p>
        <p className="mt-2 text-sm text-secondary-foreground">
          {figures.used >= 100
            ? 'Nothing is left until it starts again.'
            : figures.runsOutAt !== null
              ? `At the pace so far it runs out at ${when(figures.runsOutAt, limit)}, ${duration(between(figures.runsOutAt, limit.resetsAt))} before it starts again.`
              : `At the pace so far, ${percent(figures.leftAtReset)} is left when it starts again.`}
        </p>
      </div>

      <div>
        <div
          role="img"
          aria-label={`${name}: ${percent(figures.left)} left, drawn from the start of the limit to when it starts again. The table below has each figure.`}
          className="relative h-28 border-b border-l border-border"
          onMouseMove={point}
          onMouseLeave={() => {
            setHover(null);
          }}
        >
          <svg
            viewBox={`0 0 ${ACROSS} ${DOWN}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            {}
            <line
              x1={0}
              y1={0}
              x2={ACROSS}
              y2={DOWN}
              className="stroke-rule"
              strokeDasharray="2 4"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={`${line} L${nowX} ${DOWN} L${(figures.points[0]?.x ?? 0) * ACROSS} ${DOWN} Z`}
              className="fill-accent opacity-10"
            />
            <path
              d={line}
              className="fill-none stroke-accent"
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {figures.used < 100 && (
              <line
                x1={nowX}
                y1={nowY}
                x2={paceX}
                y2={paceY}
                className="stroke-accent"
                strokeWidth={2}
                strokeDasharray="5 4"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {hover !== null && (
              <line
                x1={hover.x * ACROSS}
                y1={0}
                x2={hover.x * ACROSS}
                y2={DOWN}
                className="stroke-soft"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        </div>
        <div className="mt-1.5 flex justify-between gap-3 text-xs text-muted-foreground tabular-nums">
          <span>{when(figures.startsAt, limit)}</span>
          <span>{when(limit.resetsAt, limit)}</span>
        </div>
        <p
          className={cx(
            'mt-1 min-h-5 text-sm tabular-nums',
            hover === null ? 'text-muted-foreground' : 'text-foreground'
          )}
        >
          {hover !== null ? (
            <>
              <strong className="font-semibold">
                {percent(hover.left)} left
              </strong>{' '}
              · {when(hover.at, limit)}
            </>
          ) : (
            'Solid: what is left, since lilcaddie was first told. Dashed: where the pace so far leads. Dotted: an even pace.'
          )}
        </p>
      </div>

      <Details summary={`${name}, as a table`}>
        <table className="mt-1 w-full max-w-md text-left text-sm tabular-nums">
          <thead>
            <tr className="text-muted-foreground">
              <th scope="col" className="py-1 pr-4 font-medium">
                When
              </th>
              <th scope="col" className="py-1 pr-4 text-right font-medium">
                Used
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Left
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {figures.points.map((row, index) => (
              <tr key={`${row.at} ${index}`}>
                <th
                  scope="row"
                  className="py-1 pr-4 font-normal text-secondary-foreground"
                >
                  {fullTime(row.at)}
                </th>
                <td className="py-1 pr-4 text-right text-foreground">
                  {percent(100 - row.left)}
                </td>
                <td className="py-1 text-right text-foreground">
                  {percent(row.left)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Details>
    </li>
  );
}

export function LimitWidgets({
  usage,
}: {
  readonly usage: UsageView;
}): ReactElement {
  return (
    <Part label="Subscription" title="Subscription: used and left">
      {usage.limits.length === 0 ? (
        <Section>
          <Empty title="No harness has said how much of a subscription is left.">
            <p>
              Codex writes it in its session files, which are read here. Claude
              Code tells only its status line, as a percentage of the 5-hour and
              of the weekly limit, and only to a subscriber after a session’s
              first reply. Make lilcaddie that status line, then send a prompt:
            </p>
            <p className="mt-3">
              <CommandLine text="lilcaddie statusline install" />
            </p>
          </Empty>
        </Section>
      ) : (
        <ul
          className={cx(
            'grid grid-cols-1 gap-4',
            usage.limits.length > 1 && 'lg:grid-cols-2'
          )}
        >
          {usage.limits.map(limit => (
            <LimitCard
              key={`${limit.harness} ${limit.window}`}
              limit={limit}
              until={usage.until}
            />
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">
        Each harness’s own figures, as it last gave them
        {usage.limits[0] === undefined
          ? ''
          : `, at ${fullTime(usage.limits.reduce((latest, limit) => (limit.at > latest ? limit.at : latest), usage.limits[0].at))}`}
        . They are a share of each limit: no harness says what a limit is in
        tokens.
      </p>
    </Part>
  );
}
