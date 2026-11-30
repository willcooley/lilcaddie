/**
 * The viewer's own building blocks, made from Untitled UI components (ui/)
 * in looprig's theme. Every page is laid out from these, so a page reads the
 * same as the next: a header that says what the page is for, cards that each
 * hold one part, badges that say how something stands, and the one way of
 * acting, a command to copy.
 *
 *   the frame      Page, PageHeader, Toolbar
 *   a part         Section (a card with a heading), Part (a heading over a
 *                  set of cards), CARD_FRAME (a card that is neither)
 *   how it stands  ToneBadge, CountBadge, StandingMark, Notice, PhaseSteps
 *   figures        Metric, Metrics
 *   narrowing      SearchField, Filters
 *   acting         CommandLine, Act
 *   lists          RowList, Row, Empty
 *   opened on ask  Details (a line that opens), Disclosure (raw records)
 *
 * A page that needs one of these takes it from here; a helper two pages
 * would both write belongs here, once.
 *
 * What a colour means is fixed here and nowhere else:
 *
 *   proceed → success   passed, or working
 *   caution → warning   held: waiting on a person
 *   danger  → error     failed, or ended without completing
 *   unlit   → gray      not reached, not evaluated, not run
 *   accent  → brand     selected, or looprig's own
 */
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle,
  Copy01,
  SearchLg,
  XClose,
} from '@untitledui/icons';
import {
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';

import type {Tone} from '@looprig/shared';

import type {RunView} from '../api.js';

import {StateIcon, type StateIconName} from './icons.js';
import {Badge, BadgeWithDot, cx, type BadgeColor} from './ui/index.js';

/** The badge colour that says a tone. */
export const TONE_BADGE: Readonly<Record<Tone | 'accent', BadgeColor>> = {
  proceed: 'success',
  caution: 'warning',
  danger: 'error',
  unlit: 'gray',
  accent: 'brand',
};

/** The text colour that says a tone: for an icon, or a word that is a verdict. */
export const TONE_TEXT: Readonly<Record<Tone | 'accent', string>> = {
  proceed: 'text-success-primary',
  caution: 'text-warning-primary',
  danger: 'text-error-primary',
  unlit: 'text-quaternary',
  accent: 'text-brand-secondary',
};

/** The fill of one segment of {@link PhaseSteps}, by the phase's state. */
const STEP_FILL: Readonly<Record<string, string>> = {
  done: 'bg-proceed',
  current: 'bg-linear-to-r from-proceed from-50% to-rule to-50%',
  waiting: 'bg-caution',
  stopped: 'bg-danger',
  ahead: 'bg-rule',
};

/** A run's phases as a row of segments: how far it has got. */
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

/** The page: its own scroll, a width that reads, room at the edges. */
export function Page({
  children,
  wide = false,
  className,
}: {
  readonly children: ReactNode;
  /** Use the whole width, for a page of tables or a diagram. */
  readonly wide?: boolean;
  readonly className?: string;
}): ReactElement {
  return (
    <div className="h-full overflow-y-auto bg-secondary">
      <main
        className={cx(
          'mx-auto flex w-full flex-col gap-6 px-4 pt-6 pb-16 sm:px-6 lg:px-8',
          wide ? 'max-w-[1600px]' : 'max-w-[1280px]',
          className
        )}
      >
        {children}
      </main>
    </div>
  );
}

/** The top of a page: what it is, one sentence on what it is for, and actions. */
export function PageHeader({
  title,
  lead,
  eyebrow,
  actions,
  children,
}: {
  readonly title: ReactNode;
  /** One sentence: what the page is for, or how things stand. */
  readonly lead?: ReactNode;
  /** A short line above the title: where this is. */
  readonly eyebrow?: ReactNode;
  /** Buttons or commands, beside the title where there is room. */
  readonly actions?: ReactNode;
  /** Anything under the lead: filters, a search. */
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <header className="flex flex-col gap-4 border-b border-secondary pb-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          {eyebrow !== undefined && (
            <div className="mb-2 text-sm font-semibold text-brand-secondary">
              {eyebrow}
            </div>
          )}
          <h1 className="text-display-xs font-semibold break-words text-primary">
            {title}
          </h1>
          {lead !== undefined && (
            <p className="mt-1 max-w-3xl text-md text-tertiary">{lead}</p>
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

/** A card: one part of a page, with a heading and what belongs under it. */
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
  /**
   * At the end of the heading: a count, a link, a button. Where there is no
   * room beside the title it goes under it, and wraps there.
   */
  readonly aside?: ReactNode;
  /** Beside the title: a count. */
  readonly badge?: ReactNode;
  /** No padding inside, for a table or a list that reaches the edges. */
  readonly flush?: boolean;
  readonly className?: string;
  /** The name a screen reader gives the part, where the title is not it. */
  readonly 'aria-label'?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section
      aria-label={ariaLabel}
      className={cx(
        'min-w-0 overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary',
        className
      )}
    >
      {title !== undefined && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-secondary px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-primary">{title}</h2>
              {badge}
            </div>
            {description !== undefined && (
              <p className="mt-0.5 text-sm text-tertiary">{description}</p>
            )}
          </div>
          {aside !== undefined && (
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm break-words text-tertiary">
              {aside}
            </div>
          )}
        </header>
      )}
      <div className={flush ? '' : 'p-4 sm:p-6'}>{children}</div>
    </section>
  );
}

/** The frame of a card that is not a {@link Section}: a link, or a list item. */
export const CARD_FRAME =
  'min-w-0 rounded-xl bg-primary shadow-xs ring-1 ring-secondary';

/**
 * One part of a page whose content is a set of cards: a heading with an
 * optional count and aside, then the cards. The part is named for a screen
 * reader by `label`.
 */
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
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-semibold text-primary">
          {title}
          {count !== undefined && <CountBadge value={count} />}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A count beside a heading. */
export function CountBadge({value}: {readonly value: number}): ReactElement {
  return (
    <Badge type="pill-color" color="gray" size="sm">
      {value}
    </Badge>
  );
}

/** How something stands, in words, coloured by its tone. */
export function ToneBadge({
  tone,
  children,
  dot = true,
  size = 'sm',
}: {
  readonly tone: Tone | 'accent';
  readonly children: ReactNode;
  readonly dot?: boolean;
  readonly size?: 'sm' | 'md' | 'lg';
}): ReactElement {
  return dot ? (
    <BadgeWithDot type="pill-color" color={TONE_BADGE[tone]} size={size}>
      {children}
    </BadgeWithDot>
  ) : (
    <Badge type="pill-color" color={TONE_BADGE[tone]} size={size}>
      {children}
    </Badge>
  );
}

/**
 * How something stands, as its glyph and words in the colour of its tone:
 * never a colour alone.
 */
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

/** The tones a {@link Notice} is said in. */
export type NoticeTone = 'proceed' | 'caution' | 'danger';

/** The wash and the edge of a {@link Notice}, by its tone. */
const NOTICE_FRAME: Readonly<Record<NoticeTone, string>> = {
  proceed: 'bg-success-primary ring-utility-success-200',
  caution: 'bg-warning-primary ring-utility-warning-200',
  danger: 'bg-error-primary ring-error_subtle',
};

/** The icon a {@link Notice} carries unless it is given another. */
function noticeIcon(tone: NoticeTone): ReactElement {
  switch (tone) {
    case 'proceed':
      return <CheckCircle className="size-5" aria-hidden />;
    case 'caution':
      return <AlertTriangle className="size-5" aria-hidden />;
    case 'danger':
      return <AlertCircle className="size-5" aria-hidden />;
  }
}

/**
 * Something a person has to know before reading on: held, gone wrong, or
 * working as it should. Its children are a sentence, or several blocks the
 * caller spaces.
 */
export function Notice({
  tone,
  icon,
  children,
}: {
  readonly tone: NoticeTone;
  /** In place of the tone's own icon; null for none. */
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
      <div className="min-w-0 flex-1 text-sm break-words text-secondary">
        {children}
      </div>
    </div>
  );
}

/** A figure with its label: how many, how long, how much. */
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
  /** Opening the figure goes to what it counts. */
  readonly onOpen?: () => void;
  /** Drawn beside the figure: a small chart. */
  readonly children?: ReactNode;
}): ReactElement {
  const body = (
    <>
      <span className="flex items-center gap-2 text-sm font-medium text-tertiary">
        {icon}
        {label}
      </span>
      <span className="mt-2 flex items-end justify-between gap-3">
        <span
          className={cx(
            'text-display-xs font-semibold tabular-nums',
            tone === 'proceed'
              ? 'text-success-primary'
              : tone === 'caution'
                ? 'text-warning-primary'
                : tone === 'danger'
                  ? 'text-error-primary'
                  : 'text-primary'
          )}
        >
          {value}
        </span>
        {children}
      </span>
      {note !== undefined && (
        <span className="mt-1 block text-sm text-tertiary">{note}</span>
      )}
    </>
  );
  const frame =
    'flex min-w-0 flex-col rounded-xl bg-primary p-4 text-left shadow-xs ring-1 ring-secondary sm:p-5';
  return onOpen === undefined ? (
    <div className={frame}>{body}</div>
  ) : (
    <button
      type="button"
      onClick={onOpen}
      className={cx(
        frame,
        'cursor-pointer transition duration-100 hover:ring-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring'
      )}
    >
      {body}
    </button>
  );
}

/** A row of figures that wraps on a narrow screen. */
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

/** A search field. */
export function SearchField({
  label,
  placeholder = label,
  value,
  onChange,
  inputRef,
  hint,
  className,
}: {
  /** What is searched, for a screen reader; shown in the empty field too. */
  readonly label: string;
  /** Shown in the empty field in place of the label, where that is long. */
  readonly placeholder?: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Reaches the field itself, for a key that moves the caret to it. */
  readonly inputRef?: Ref<HTMLInputElement>;
  /** At the end of the field: the key that reaches it. */
  readonly hint?: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <label
      className={cx(
        'flex w-full min-w-0 items-center gap-2 rounded-lg bg-primary px-3 py-2 shadow-xs ring-1 ring-primary transition duration-100 ring-inset focus-within:ring-2 focus-within:ring-brand sm:w-80',
        className
      )}
    >
      <SearchLg className="size-5 shrink-0 text-fg-quaternary" aria-hidden />
      <input
        ref={inputRef}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onChange={event => {
          onChange(event.target.value);
        }}
        className="w-full min-w-0 bg-transparent text-md text-primary outline-hidden placeholder:text-placeholder"
      />
      {value !== '' && (
        <button
          type="button"
          aria-label="Clear the search"
          className="rounded-md p-0.5 text-fg-quaternary hover:text-fg-quaternary_hover"
          onClick={() => {
            onChange('');
          }}
        >
          <XClose className="size-4" aria-hidden />
        </button>
      )}
      {hint}
    </label>
  );
}

/** One of the categories a list can be narrowed to. */
export interface FilterChoice<T extends string> {
  readonly value: T;
  readonly label: ReactNode;
  readonly count?: number;
  readonly icon?: ReactNode;
}

/**
 * A row of categories, as buttons: choosing one narrows the list to it. Where
 * the row is too long for the screen it wraps onto another line, so every
 * category is always in view. With a
 * `name`, the word for what the categories are is written before the row.
 */
export function Filters<T extends string>({
  label,
  name,
  choices,
  value,
  onChange,
  all,
}: {
  /** What the row is for, for a screen reader. */
  readonly label: string;
  /** What the categories are, in a word, shown before them. */
  readonly name?: ReactNode;
  readonly choices: ReadonlyArray<FilterChoice<T>>;
  /** The category chosen, or null for all of them. */
  readonly value: T | null;
  readonly onChange: (value: T | null) => void;
  /** The first choice, which clears the filter; its count, or none. */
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
        'inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold shadow-xs ring-1 transition duration-100 ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
        on
          ? 'bg-brand-primary text-brand-secondary ring-brand'
          : 'bg-primary text-secondary ring-primary hover:bg-primary_hover hover:text-secondary_hover'
      )}
    >
      {icon}
      {text}
      {count !== undefined && (
        <span
          className={cx(
            'shrink-0 rounded-full px-1.5 text-xs tabular-nums ring-1 ring-inset',
            on
              ? 'bg-primary text-brand-secondary ring-brand'
              : 'bg-secondary text-tertiary ring-secondary'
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
      <span className="shrink-0 text-sm font-medium text-tertiary">{name}</span>
      <div className="min-w-0">{row}</div>
    </div>
  );
}

/** A toolbar under a page's header: a search and the filters, wrapping. */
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

/**
 * The viewer's one way of acting: a command to run in a terminal, with a
 * button that copies it. The viewer itself changes nothing.
 */
export function CommandLine({
  text,
  className,
}: {
  readonly text: string;
  readonly className?: string;
}): ReactElement {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const reset = window.setTimeout(() => {
      setCopied(false);
    }, 1500);
    return () => {
      window.clearTimeout(reset);
    };
  }, [copied]);
  return (
    <span
      className={cx(
        'inline-flex max-w-full min-w-0 items-center gap-2 rounded-lg bg-[var(--board)] py-1 pr-1 pl-3 align-middle text-[var(--board-ink)] ring-1 ring-black/10 ring-inset',
        className
      )}
      title="Copy this, then run it in a terminal"
    >
      <span aria-hidden className="font-mono text-sm text-[var(--board-soft)]">
        $
      </span>
      <code className="min-w-0 overflow-x-auto font-mono text-sm whitespace-nowrap">
        {text}
      </code>
      <button
        type="button"
        onClick={() => {
          // Where the clipboard is not allowed, the command is still on
          // screen to select by hand.
          void navigator.clipboard
            .writeText(text)
            .then(() => {
              setCopied(true);
            })
            .catch(() => {
              setCopied(false);
            });
        }}
        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-brand-solid px-2 py-1 text-xs font-semibold text-on-accent transition duration-100 hover:bg-brand-solid_hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {copied ? (
          <Check className="size-3.5" aria-hidden />
        ) : (
          <Copy01 className="size-3.5" aria-hidden />
        )}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}

/**
 * A command to copy, after the words that say what running it does. On a
 * narrow screen the command goes under the words.
 */
export function Act({
  lead,
  command,
}: {
  readonly lead: ReactNode;
  readonly command: string;
}): ReactElement {
  return (
    <p className="flex min-w-0 flex-col gap-1.5 text-sm text-secondary sm:flex-row sm:items-center sm:gap-2">
      <span className="shrink-0">{lead}</span>
      <CommandLine text={command} />
    </p>
  );
}

/** Nothing to show yet: a sentence, and what to do about it. */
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
        <span className="mb-4 inline-flex size-12 items-center justify-center rounded-lg bg-primary text-fg-secondary shadow-xs ring-1 ring-secondary">
          {icon}
        </span>
      )}
      <p className="text-md font-semibold text-primary">{title}</p>
      {children !== undefined && (
        <div className="mt-1 max-w-md text-sm text-tertiary">{children}</div>
      )}
    </div>
  );
}

/**
 * A list of rows inside a section: each a way into something, divided by a
 * rule, the whole row a link.
 */
export function RowList({
  children,
  label,
}: {
  readonly children: ReactNode;
  readonly label?: string;
}): ReactElement {
  return (
    <ul aria-label={label} className="divide-y divide-secondary">
      {children}
    </ul>
  );
}

/** One row of a {@link RowList}. */
export function Row({
  onOpen,
  href,
  title,
  children,
  className,
}: {
  readonly onOpen?: () => void;
  readonly href?: string;
  /** Shown on hover: what the row cuts short, in full. */
  readonly title?: string | undefined;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const frame = cx(
    'flex w-full min-w-0 flex-col gap-2 px-4 py-3.5 text-left sm:flex-row sm:items-center sm:gap-4 sm:px-6',
    (onOpen !== undefined || href !== undefined) &&
      'cursor-pointer transition duration-100 hover:bg-primary_hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring',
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

/**
 * A line that opens: a summary in the colour of a link, with a chevron that
 * turns, and what it holds beneath. For something a reader may want and need
 * not see; raw records go in a {@link Disclosure}.
 */
export function Details({
  summary,
  open = false,
  className,
  children,
}: {
  readonly summary: ReactNode;
  /** Open to begin with. */
  readonly open?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <details className={cx('group min-w-0', className)} open={open}>
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-brand-secondary hover:text-brand-secondary_hover [&::-webkit-details-marker]:hidden">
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

/** Raw records, closed until opened: the audit trail behind a page. */
export function Disclosure({
  summary,
  children,
}: {
  readonly summary: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <details className="group min-w-0 rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-md font-semibold text-primary sm:px-6">
        {summary}
        <span
          aria-hidden
          className="text-fg-quaternary transition duration-100 group-open:rotate-90"
        >
          ›
        </span>
      </summary>
      <div className="border-t border-secondary">{children}</div>
    </details>
  );
}
