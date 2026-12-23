import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CopyIcon,
  SearchIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import {
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';

import type {Tone} from '@lilcaddie/shared';

import type {RunView} from '../api.js';

import {ActButton, useActing} from './acting.js';
import {actionOf} from './actions.js';
import {StateIcon, type StateIconName} from './icons.js';
import {
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  TableHead,
  cx,
  type BadgeVariant,
  type TableAlign,
} from './ui/index.js';

export const TONE_BADGE: Readonly<Record<Tone | 'accent', BadgeVariant>> = {
  proceed: 'success',
  caution: 'warning',
  danger: 'destructive',
  unlit: 'secondary',
  accent: 'default',
};

export const TONE_TEXT: Readonly<Record<Tone | 'accent', string>> = {
  proceed: 'text-proceed',
  caution: 'text-caution',
  danger: 'text-destructive',
  unlit: 'text-muted-foreground',
  accent: 'text-accent-strong',
};

const STEP_FILL: Readonly<Record<string, string>> = {
  done: 'bg-proceed',
  current: 'bg-linear-to-r from-proceed from-50% to-rule to-50%',
  waiting: 'bg-caution',
  stopped: 'bg-danger',
  ahead: 'bg-rule',
};

export function PhaseSteps({
  run,
  className,
}: {
  readonly run: RunView;
  readonly className?: string;
}): ReactElement | null {
  const phases = run.phases ?? [];
  if (phases.length === 0) return null;
  return (
    <span
      role="img"
      aria-label={`${phases.filter(phase => phase.state === 'done').length} of ${phases.length} phases passed`}
      className={cx('flex min-w-16 gap-0.5', className)}
    >
      {phases.map(phase => (
        <span
          key={phase.id}
          className={cx(
            'h-1 flex-1 rounded-full',
            STEP_FILL[phase.state] ?? 'bg-rule'
          )}
        />
      ))}
    </span>
  );
}

export function Page({
  children,
  wide = false,
  className,
}: {
  readonly children: ReactNode;
  readonly wide?: boolean;
  readonly className?: string;
}): ReactElement {
  return (
    <div tabIndex={0} className="h-full overflow-y-auto bg-background">
      <main
        className={cx(
          'mx-auto flex w-full flex-col gap-6 px-4 pt-6 pb-16 sm:px-6 lg:px-10 lg:pt-8',
          wide ? 'max-w-[1600px]' : 'max-w-[1120px]',
          className
        )}
      >
        {children}
      </main>
    </div>
  );
}

export function PageHeader({
  title,
  lead,
  eyebrow,
  actions,
  children,
}: {
  readonly title: ReactNode;
  readonly lead?: ReactNode;
  readonly eyebrow?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          {eyebrow !== undefined && (
            <div className="mb-2 text-sm font-semibold text-accent-strong">
              {eyebrow}
            </div>
          )}
          <h1 className="font-display text-xl font-semibold tracking-tight break-words text-foreground">
            {title}
          </h1>
          {lead !== undefined && (
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              {lead}
            </p>
          )}
        </div>
        {actions !== undefined && (
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {actions}
          </div>
        )}
      </div>
      {children}
    </header>
  );
}

export function Section({
  title,
  description,
  aside,
  badge,
  flush = false,
  className,
  'aria-label': ariaLabel,
  children,
}: {
  readonly title?: ReactNode;
  readonly description?: ReactNode;
  readonly aside?: ReactNode;
  readonly badge?: ReactNode;
  readonly flush?: boolean;
  readonly className?: string;
  readonly 'aria-label'?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section
      aria-label={ariaLabel}
      className={cx(
        'min-w-0 overflow-hidden rounded-lg bg-card ring-1 ring-border',
        className
      )}
    >
      {title !== undefined && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-border px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">{title}</h2>
              {badge}
            </div>
            {description !== undefined && (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          {aside !== undefined && (
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm break-words text-muted-foreground">
              {aside}
            </div>
          )}
        </header>
      )}
      <div className={flush ? '' : 'p-4 sm:p-5'}>{children}</div>
    </section>
  );
}

export const CARD_FRAME = 'min-w-0 rounded-lg bg-card ring-1 ring-border';

export function Part({
  label,
  title,
  count,
  aside,
  children,
}: {
  readonly label: string;
  readonly title: ReactNode;
  readonly count?: number;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section aria-label={label} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold text-secondary-foreground">
          {title}
          {count !== undefined && <CountBadge value={count} />}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function CountBadge({value}: {readonly value: number}): ReactElement {
  return <Badge>{value}</Badge>;
}

export function ToneBadge({
  tone,
  children,
  dot = true,
  size = 'sm',
}: {
  readonly tone: Tone | 'accent';
  readonly children: ReactNode;
  readonly dot?: boolean;
  readonly size?: 'sm' | 'md';
}): ReactElement {
  return (
    <Badge
      variant={TONE_BADGE[tone]}
      className={cx(size === 'md' && 'h-6 px-2.5 text-sm')}
    >
      {dot && (
        <span
          aria-hidden
          className="size-1.5 shrink-0 rounded-full bg-current opacity-70"
        />
      )}
      {children}
    </Badge>
  );
}

/** The card a table sits in, with the table reaching its edges. */
export function TableCard({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  return <Card className={cx('gap-0 py-0', className)}>{children}</Card>;
}

export function TableCardHeader({
  title,
  badge,
  description,
  contentTrailing,
}: {
  readonly title: string;
  readonly badge?: ReactNode;
  readonly description?: string;
  readonly contentTrailing?: ReactNode;
}): ReactElement {
  return (
    <CardHeader className="flex flex-col items-start gap-4 rounded-none border-b border-border px-4 py-4 md:flex-row md:px-5">
      <div className="flex flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <CardTitle>
            <h2 className="text-md font-semibold text-foreground">{title}</h2>
          </CardTitle>
          {badge}
        </div>
        {description !== undefined && (
          <CardDescription>{description}</CardDescription>
        )}
      </div>
      {contentTrailing}
    </CardHeader>
  );
}

export const SORT_DIRECTIONS = ['ascending', 'descending'] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

/** A column's heading that sorts the table by that column when pressed. */
export function SortHead({
  direction,
  onSort,
  align = 'left',
  className,
  children,
}: {
  /** How the table is sorted by this column, or null when it is not. */
  readonly direction: SortDirection | null;
  readonly onSort: () => void;
  readonly align?: TableAlign;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <TableHead
      align={align}
      aria-sort={direction ?? 'none'}
      className={className}
    >
      <button
        type="button"
        onClick={onSort}
        className={cx(
          'inline-flex cursor-pointer items-center gap-1 rounded-sm font-semibold hover:text-foreground',
          align === 'right' && 'flex-row-reverse'
        )}
      >
        {children}
        {direction === null ? (
          <ChevronsUpDownIcon aria-hidden className="size-3 text-unlit" />
        ) : direction === 'ascending' ? (
          <ArrowUpIcon aria-hidden className="size-3" />
        ) : (
          <ArrowDownIcon aria-hidden className="size-3" />
        )}
      </button>
    </TableHead>
  );
}

/**
 * The control inside a row's header cell that picks the row. The row itself
 * takes the click, so a press anywhere on the row does the same.
 */
export function RowPick({
  picked,
  className,
  children,
}: {
  /** Whether the row is the chosen one; leave out where a row only opens. */
  readonly picked?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <button
      type="button"
      aria-pressed={picked}
      className={cx('cursor-pointer rounded-sm text-left', className)}
    >
      {children}
    </button>
  );
}

export function StandingMark({
  tone,
  icon,
  children,
  className,
}: {
  readonly tone: Tone;
  readonly icon: StateIconName;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <span
      className={cx(
        'inline-flex min-w-0 items-start gap-1.5 text-sm font-semibold',
        TONE_TEXT[tone],
        className
      )}
    >
      <span className="mt-0.5 shrink-0">
        <StateIcon name={icon} />
      </span>
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

export type NoticeTone = 'proceed' | 'caution' | 'danger';

const NOTICE_FRAME: Readonly<Record<NoticeTone, string>> = {
  proceed: 'bg-proceed/8 ring-proceed/26',
  caution: 'bg-caution/8 ring-caution/26',
  danger: 'bg-destructive/8 ring-destructive/45',
};

function noticeIcon(tone: NoticeTone): ReactElement {
  switch (tone) {
    case 'proceed':
      return <CircleCheckIcon className="size-5" aria-hidden />;
    case 'caution':
      return <TriangleAlertIcon className="size-5" aria-hidden />;
    case 'danger':
      return <CircleAlertIcon className="size-5" aria-hidden />;
  }
}

export function Notice({
  tone,
  icon,
  children,
}: {
  readonly tone: NoticeTone;
  readonly icon?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  const shown = icon === undefined ? noticeIcon(tone) : icon;
  return (
    <div
      className={cx(
        'flex min-w-0 gap-3 rounded-xl p-4 ring-1 ring-inset',
        NOTICE_FRAME[tone]
      )}
    >
      {shown !== null && (
        <span className={cx('mt-0.5 shrink-0', TONE_TEXT[tone])}>{shown}</span>
      )}
      <div className="min-w-0 flex-1 text-sm break-words text-secondary-foreground">
        {children}
      </div>
    </div>
  );
}

export function Metric({
  label,
  value,
  note,
  icon,
  tone,
  onOpen,
  children,
}: {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly note?: ReactNode;
  readonly icon?: ReactNode;
  readonly tone?: Tone | 'accent';
  readonly onOpen?: () => void;
  readonly children?: ReactNode;
}): ReactElement {
  const body = (
    <>
      <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        {icon}
        {label}
      </span>
      <span className="mt-2 flex items-end justify-between gap-3">
        <span
          className={cx(
            'text-display-xs font-semibold tabular-nums',
            tone === 'proceed'
              ? 'text-proceed'
              : tone === 'caution'
                ? 'text-caution'
                : tone === 'danger'
                  ? 'text-destructive'
                  : 'text-foreground'
          )}
        >
          {value}
        </span>
        {children}
      </span>
      {note !== undefined && (
        <span className="mt-1 block text-sm text-muted-foreground">{note}</span>
      )}
    </>
  );
  const frame =
    'flex min-w-0 flex-col rounded-xl bg-card p-4 text-left shadow-xs ring-1 ring-border sm:p-5';
  return onOpen === undefined ? (
    <div className={frame}>{body}</div>
  ) : (
    <button
      type="button"
      onClick={onOpen}
      className={cx(
        frame,
        'cursor-pointer transition duration-100 hover:ring-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      )}
    >
      {body}
    </button>
  );
}

export function Metrics({
  children,
  columns = 4,
}: {
  readonly children: ReactNode;
  readonly columns?: 2 | 3 | 4;
}): ReactElement {
  return (
    <div
      className={cx(
        'grid grid-cols-1 gap-4 sm:grid-cols-2',
        columns === 3 && 'lg:grid-cols-3',
        columns === 4 && 'xl:grid-cols-4'
      )}
    >
      {children}
    </div>
  );
}

export function SearchField({
  label,
  placeholder = label,
  value,
  onChange,
  inputRef,
  hint,
  className,
}: {
  readonly label: string;
  readonly placeholder?: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly hint?: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <label
      className={cx(
        'flex w-full min-w-0 items-center gap-2 rounded-lg bg-card px-3 py-2 shadow-xs ring-1 ring-input transition duration-100 ring-inset focus-within:ring-2 focus-within:ring-primary sm:w-80',
        className
      )}
    >
      <SearchIcon className="size-5 shrink-0 text-unlit" aria-hidden />
      <input
        ref={inputRef}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onChange={event => {
          onChange(event.target.value);
        }}
        className="w-full min-w-0 bg-transparent text-md text-foreground outline-hidden placeholder:text-muted-foreground"
      />
      {value !== '' && (
        <button
          type="button"
          aria-label="Clear the search"
          className="rounded-md p-0.5 text-unlit hover:text-muted-foreground"
          onClick={() => {
            onChange('');
          }}
        >
          <XIcon className="size-4" aria-hidden />
        </button>
      )}
      {hint}
    </label>
  );
}

export interface FilterChoice<T extends string> {
  readonly value: T;
  readonly label: ReactNode;
  readonly count?: number;
  readonly icon?: ReactNode;
}

export function Filters<T extends string>({
  label,
  name,
  choices,
  value,
  onChange,
  all,
}: {
  readonly label: string;
  readonly name?: ReactNode;
  readonly choices: ReadonlyArray<FilterChoice<T>>;
  readonly value: T | null;
  readonly onChange: (value: T | null) => void;
  readonly all?: {readonly label: string; readonly count?: number} | null;
}): ReactElement {
  const item = (
    key: string,
    on: boolean,
    text: ReactNode,
    count: number | undefined,
    icon: ReactNode,
    press: () => void
  ): ReactElement => (
    <button
      key={key}
      type="button"
      aria-pressed={on}
      onClick={press}
      className={cx(
        'inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold shadow-xs ring-1 transition duration-100 ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        on
          ? 'bg-primary/8 text-accent-strong ring-primary'
          : 'bg-card text-secondary-foreground ring-input hover:bg-muted hover:text-foreground'
      )}
    >
      {icon}
      {text}
      {count !== undefined && (
        <span
          className={cx(
            'shrink-0 rounded-full px-1.5 text-xs tabular-nums ring-1 ring-inset',
            on
              ? 'bg-card text-accent-strong ring-primary'
              : 'bg-background text-muted-foreground ring-border'
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
  const row = (
    <div className="max-w-full min-w-0">
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {all !== null &&
          item(
            '__all',
            value === null,
            all?.label ?? 'All',
            all?.count,
            null,
            () => {
              onChange(null);
            }
          )}
        {choices.map(choice =>
          item(
            choice.value,
            value === choice.value,
            choice.label,
            choice.count,
            choice.icon,
            () => {
              onChange(
                value === choice.value && all !== null ? null : choice.value
              );
            }
          )
        )}
      </div>
    </div>
  );
  return name === undefined ? (
    row
  ) : (
    <div className="flex max-w-full min-w-0 items-center gap-2">
      <span className="shrink-0 text-sm font-medium text-muted-foreground">
        {name}
      </span>
      <div className="min-w-0">{row}</div>
    </div>
  );
}

export function Toolbar({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
      {children}
    </div>
  );
}

export function CommandLine({
  text,
  className,
}: {
  readonly text: string;
  readonly className?: string;
}): ReactElement {
  const [copied, setCopied] = useState(false);
  const acting = useActing();
  const shown = acting === null ? null : actionOf(text);
  useEffect(() => {
    if (!copied) return;
    const reset = window.setTimeout(() => {
      setCopied(false);
    }, 1500);
    return () => {
      window.clearTimeout(reset);
    };
  }, [copied]);
  const line = (
    <span
      className={cx(
        'inline-flex max-w-full min-w-0 items-center gap-2 rounded-lg bg-[var(--board)] py-1 pr-1 pl-3 align-middle text-[var(--board-ink)] ring-1 ring-black/10 ring-inset',
        shown === null && className
      )}
      title="Copy this, then run it in a terminal"
    >
      <span aria-hidden className="font-mono text-sm text-[var(--board-soft)]">
        $
      </span>
      <code
        tabIndex={0}
        className="min-w-0 overflow-x-auto font-mono text-sm whitespace-nowrap"
      >
        {text}
      </code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard
            .writeText(text)
            .then(() => {
              setCopied(true);
            })
            .catch(() => {
              setCopied(false);
            });
        }}
        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs font-semibold text-on-accent transition duration-100 hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {copied ? (
          <CheckIcon className="size-3.5" aria-hidden />
        ) : (
          <CopyIcon className="size-3.5" aria-hidden />
        )}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
  if (shown === null) return line;
  return (
    <span
      className={cx(
        'inline-flex max-w-full min-w-0 flex-wrap items-center gap-2 align-middle',
        className
      )}
    >
      <ActButton shown={shown} command={text} />
      <span className="text-xs text-muted-foreground">or</span>
      {line}
    </span>
  );
}

export function Act({
  lead,
  command,
}: {
  readonly lead: ReactNode;
  readonly command: string;
}): ReactElement {
  return (
    <p className="flex min-w-0 flex-col gap-1.5 text-sm text-secondary-foreground sm:flex-row sm:items-center sm:gap-2">
      <span className="shrink-0">{lead}</span>
      <CommandLine text={command} />
    </p>
  );
}

export function Empty({
  title,
  children,
  icon,
}: {
  readonly title: ReactNode;
  readonly children?: ReactNode;
  readonly icon?: ReactNode;
}): ReactElement {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      {icon !== undefined && (
        <span className="mb-4 inline-flex size-12 items-center justify-center rounded-lg bg-card text-secondary-foreground shadow-xs ring-1 ring-border">
          {icon}
        </span>
      )}
      <p className="text-md font-semibold text-foreground">{title}</p>
      {children !== undefined && (
        <div className="mt-1 max-w-md text-sm text-muted-foreground">
          {children}
        </div>
      )}
    </div>
  );
}

export function Spinner(): ReactElement {
  return (
    <span
      aria-hidden
      className="size-5 shrink-0 animate-spin rounded-full border-2 border-border border-t-primary"
    />
  );
}

/** Stands where a page will be, until what it shows has been read. */
export function Loading({text}: {readonly text: string}): ReactElement {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <p className="flex items-center gap-3 text-md text-muted-foreground">
        <Spinner />
        {text}
      </p>
    </div>
  );
}

export function RowList({
  children,
  label,
}: {
  readonly children: ReactNode;
  readonly label?: string;
}): ReactElement {
  return (
    <ul aria-label={label} className="divide-y divide-border">
      {children}
    </ul>
  );
}

export function Row({
  onOpen,
  href,
  title,
  children,
  className,
}: {
  readonly onOpen?: () => void;
  readonly href?: string;
  readonly title?: string | undefined;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const frame = cx(
    'flex w-full min-w-0 flex-col gap-2 px-4 py-3.5 text-left sm:flex-row sm:items-center sm:gap-4 sm:px-6',
    (onOpen !== undefined || href !== undefined) &&
      'cursor-pointer transition duration-100 hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
    className
  );
  return (
    <li>
      {href !== undefined ? (
        <a
          href={href}
          title={title}
          className={frame}
          onClick={
            onOpen === undefined
              ? undefined
              : event => {
                  event.preventDefault();
                  onOpen();
                }
          }
        >
          {children}
        </a>
      ) : onOpen !== undefined ? (
        <button type="button" title={title} className={frame} onClick={onOpen}>
          {children}
        </button>
      ) : (
        <div title={title} className={frame}>
          {children}
        </div>
      )}
    </li>
  );
}

export function Details({
  summary,
  open = false,
  className,
  children,
}: {
  readonly summary: ReactNode;
  readonly open?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <details className={cx('group min-w-0', className)} open={open}>
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-accent-strong hover:text-accent-strong [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden="true"
          className="transition duration-100 group-open:rotate-90"
        >
          ›
        </span>
        {summary}
      </summary>
      {children}
    </details>
  );
}

export function Disclosure({
  summary,
  children,
}: {
  readonly summary: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <details className="group min-w-0 rounded-xl bg-card shadow-xs ring-1 ring-border">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-md font-semibold text-foreground sm:px-6">
        {summary}
        <span
          aria-hidden
          className="text-unlit transition duration-100 group-open:rotate-90"
        >
          ›
        </span>
      </summary>
      <div className="border-t border-border">{children}</div>
    </details>
  );
}
