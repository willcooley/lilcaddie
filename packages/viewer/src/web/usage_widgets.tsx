import {useState, type ReactElement} from 'react';

import type {UsageView} from '../api.js';
import {fullTime} from './format.js';
import {CARD_FRAME, Details, Empty, Filters, Part, Section} from './kit.js';
import {shortTokens, tokens} from './timeline.js';
import {cx} from './ui/index.js';
import {
  SPAN_NAMES,
  USAGE_SPANS,
  harnessName,
  usageFigures,
  type UsageBar,
  type UsageSpan,
} from './usage_figures.js';

function minuteTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function barWords(bar: UsageBar, span: UsageSpan): string {
  return span === 'day'
    ? `${minuteTime(bar.from)} to ${minuteTime(bar.to)}`
    : `${fullTime(bar.from)} to ${fullTime(bar.to)}`;
}

function HarnessUsage({
  harness,
  hours,
  until,
  span,
  most,
  beside,
}: {
  readonly harness: string;
  readonly hours: readonly number[];
  readonly until: string;
  readonly span: UsageSpan;
  readonly most: number;
  readonly beside: boolean;
}): ReactElement {
  const [hover, setHover] = useState<UsageBar | null>(null);
  const figures = usageFigures(hours, until, span);
  const name = harnessName(harness);
  const spanWords = `the last ${SPAN_NAMES[span]}`;
  return (
    <li className={cx(CARD_FRAME, 'flex flex-col gap-4 p-4 sm:p-5')}>
      <div
        className={cx(
          'flex flex-col gap-x-8 gap-y-4',
          !beside && 'md:flex-row md:items-end'
        )}
      >
        <div className={cx('min-w-0 shrink-0', !beside && 'md:w-60')}>
          <h3 className="text-sm font-medium text-muted-foreground">{name}</h3>
          <p
            className="mt-2 text-display-xs font-semibold text-foreground tabular-nums"
            title={`${tokens(figures.total)} tokens`}
          >
            {shortTokens(figures.total)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            tokens in {spanWords}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 text-sm">
            <div>
              <dt className="text-muted-foreground">Last hour</dt>
              <dd
                className="font-semibold text-foreground tabular-nums"
                title={`${tokens(figures.lastHour)} tokens`}
              >
                {shortTokens(figures.lastHour)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Hourly average</dt>
              <dd
                className="font-semibold text-foreground tabular-nums"
                title={`${tokens(figures.perHour)} tokens an hour`}
              >
                {shortTokens(figures.perHour)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="min-w-0 flex-1">
          <div
            role="img"
            aria-label={`${name}: ${tokens(figures.total)} tokens in ${spanWords}, shown as ${figures.bars.length} bars. The table below has each one.`}
            className="flex h-24 items-end gap-0.5 border-b border-border"
            onMouseLeave={() => {
              setHover(null);
            }}
          >
            {figures.bars.map(bar => (
              <span
                key={bar.from}
                className="flex h-full min-w-0 flex-1 items-end"
                onMouseEnter={() => {
                  setHover(bar);
                }}
              >
                <span
                  className={cx(
                    'block w-full rounded-t-sm bg-accent transition-opacity duration-100',
                    hover !== null && hover !== bar && 'opacity-40'
                  )}
                  style={{
                    height:
                      bar.tokens === 0
                        ? '0'
                        : `${Math.max(3, (bar.tokens / most) * 100)}%`,
                  }}
                />
              </span>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between gap-3 text-xs text-muted-foreground tabular-nums">
            <span>
              {span === 'day'
                ? minuteTime(figures.bars[0]?.from ?? until)
                : fullTime(figures.bars[0]?.from ?? until)}
            </span>
            <span>now</span>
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
                  {tokens(hover.tokens)} tokens
                </strong>{' '}
                · {barWords(hover, span)}
              </>
            ) : figures.peak === null ? (
              `Nothing counted in ${spanWords}.`
            ) : (
              `Most in one ${span === 'day' ? 'hour' : 'day'}: ${shortTokens(figures.peak.tokens)}, ${barWords(figures.peak, span)}.`
            )}
          </p>
        </div>
      </div>

      <Details summary={`${name}, ${spanWords}, as a table`}>
        <table className="mt-1 w-full max-w-md text-left text-sm tabular-nums">
          <thead>
            <tr className="text-muted-foreground">
              <th scope="col" className="py-1 pr-4 font-medium">
                {span === 'day' ? 'Hour' : 'Day'}
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Tokens
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {figures.bars.map(bar => (
              <tr key={bar.from}>
                <th
                  scope="row"
                  className="py-1 pr-4 font-normal text-secondary-foreground"
                >
                  {barWords(bar, span)}
                </th>
                <td className="py-1 text-right text-foreground">
                  {tokens(bar.tokens)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Details>
    </li>
  );
}

export function UsageWidgets({
  usage,
}: {
  readonly usage: UsageView;
}): ReactElement {
  const [span, setSpan] = useState<UsageSpan>('day');
  const sessions = usage.transcripts === 1 ? 'session file' : 'session files';
  const beside = usage.harnesses.length > 1;
  const most = Math.max(
    1,
    ...usage.harnesses.flatMap(({hours}) =>
      usageFigures(hours, usage.until, span).bars.map(bar => bar.tokens)
    )
  );
  return (
    <Part
      label="Tokens used"
      title="Tokens used"
      aside={
        usage.harnesses.length === 0 ? undefined : (
          <Filters
            label="How far back"
            choices={USAGE_SPANS.map(value => ({
              value,
              label: SPAN_NAMES[value],
            }))}
            value={span}
            onChange={chosen => {
              if (chosen !== null) setSpan(chosen);
            }}
            all={null}
          />
        )
      }
    >
      {usage.harnesses.length === 0 ? (
        <Section>
          <Empty title="No tokens counted in the last 7 days.">
            They are counted from the session files Claude Code, Codex and
            Gemini CLI keep on this machine, and none holds a reply that recent.
          </Empty>
        </Section>
      ) : (
        <ul
          className={cx('grid grid-cols-1 gap-4', beside && 'lg:grid-cols-2')}
        >
          {usage.harnesses.map(({harness, hours}) => (
            <HarnessUsage
              key={harness}
              harness={harness}
              hours={hours}
              until={usage.until}
              span={span}
              most={most}
              beside={beside}
            />
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">
        Counted from {usage.transcripts} {sessions} that Claude Code, Codex and
        Gemini CLI keep on this machine: every token of every reply, most of
        them the conversation read again from the cache. The same account used
        on another machine is not in it.
        {usage.unread.length > 0 && ` Not read: ${usage.unread.join(', ')}.`}
        {usage.truncated && ' Some older readings were left out.'}
      </p>
    </Part>
  );
}
