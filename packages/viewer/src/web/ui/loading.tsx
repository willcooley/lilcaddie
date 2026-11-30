/**
 * Showing that something is under way: a spinner for work of unknown
 * length, a bar for work whose progress is known.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/application/loading-indicator/loading-indicator.tsx` and
 * `components/base/progress-indicators/progress-indicators.tsx`.
 */
import {useId, type ReactElement, type ReactNode} from 'react';

import {cx} from './cx.js';

/** The spinners a `LoadingIndicator` comes in. */
export const LOADING_INDICATOR_TYPES = ['line-simple', 'dot-circle'] as const;
/** One of the spinners a `LoadingIndicator` comes in. */
export type LoadingIndicatorType = (typeof LOADING_INDICATOR_TYPES)[number];

/** The sizes a `LoadingIndicator` comes in. */
export const LOADING_INDICATOR_SIZES = ['sm', 'md', 'lg', 'xl'] as const;
/** One of the sizes a `LoadingIndicator` comes in. */
export type LoadingIndicatorSize = (typeof LOADING_INDICATOR_SIZES)[number];

interface IndicatorClasses {
  readonly root: string;
  readonly label: string;
  readonly spinner: string;
}

const SIZES: Readonly<Record<LoadingIndicatorSize, IndicatorClasses>> = {
  sm: {root: 'gap-4', label: 'text-sm font-medium', spinner: 'size-8'},
  md: {root: 'gap-4', label: 'text-sm font-medium', spinner: 'size-12'},
  lg: {root: 'gap-4', label: 'text-lg font-medium', spinner: 'size-14'},
  xl: {root: 'gap-5', label: 'text-lg font-medium', spinner: 'size-16'},
};

/** The ring with a turning arc. */
function lineSpinner(className: string): ReactElement {
  return (
    <svg
      className={cx('animate-spin', className)}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="text-bg-tertiary"
        cx="16"
        cy="16"
        r="14"
        stroke="currentColor"
        strokeWidth="4"
      />
      <circle
        className="stroke-fg-brand-primary"
        cx="16"
        cy="16"
        r="14"
        fill="none"
        strokeWidth="4"
        strokeDashoffset="75"
        strokeDasharray="100"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** The turning circle of dots. `id` keeps its gradients its own. */
function dotSpinner(className: string, id: string): ReactElement {
  return (
    <svg
      className={cx('animate-spin text-fg-brand-primary', className)}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M34 18C34 15.8989 33.5861 13.8183 32.7821 11.8771C31.978 9.93586 30.7994 8.17203 29.3137 6.68629C27.828 5.20055 26.0641 4.022 24.1229 3.21793C22.1817 2.41385 20.1011 2 18 2C15.8988 2 13.8183 2.41385 11.8771 3.21793C9.93585 4.022 8.17203 5.20055 6.68629 6.68629C5.20055 8.17203 4.022 9.93586 3.21793 11.8771C2.41385 13.8183 2 15.8989 2 18"
        stroke={`url(#${id}-a)`}
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="0.1 8"
      />
      <path
        d="M3.21793 24.1229C4.022 26.0641 5.20055 27.828 6.68629 29.3137C8.17203 30.7994 9.93585 31.978 11.8771 32.7821C13.8183 33.5861 15.8988 34 18 34C20.1011 34 22.1817 33.5861 24.1229 32.7821C26.0641 31.978 27.828 30.7994 29.3137 29.3137C30.7994 27.828 31.978 26.0641 32.7821 24.1229"
        stroke={`url(#${id}-b)`}
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="0.1 8"
      />
      <defs>
        <linearGradient
          id={`${id}-a`}
          x1="34"
          y1="18"
          x2="2"
          y2="18"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient
          id={`${id}-b`}
          x1="33"
          y1="23.5"
          x2="3"
          y2="24"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopOpacity="0" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.48" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export interface LoadingIndicatorProps {
  /** Default `line-simple`. */
  readonly type?: LoadingIndicatorType;
  /** Default `sm`. */
  readonly size?: LoadingIndicatorSize;
  /**
   * Text under the spinner. Without it the indicator is announced as
   * "Loading".
   */
  readonly label?: string;
  readonly className?: string;
}

/** A spinner, for work whose length is not known. */
export function LoadingIndicator({
  type = 'line-simple',
  size = 'sm',
  label,
  className,
}: LoadingIndicatorProps): ReactElement {
  const id = useId();
  return (
    <div
      role="status"
      aria-label={label ? undefined : 'Loading'}
      className={cx(
        'flex flex-col items-center justify-center',
        SIZES[size].root,
        className
      )}
    >
      {type === 'dot-circle'
        ? dotSpinner(SIZES[size].spinner, id)
        : lineSpinner(SIZES[size].spinner)}
      {label && (
        <span className={cx('text-secondary', SIZES[size].label)}>{label}</span>
      )}
    </div>
  );
}

/** Where a `ProgressBar` puts its label. */
export const PROGRESS_LABEL_POSITIONS = ['right', 'bottom'] as const;
/** One of the places a `ProgressBar` puts its label. */
export type ProgressLabelPosition = (typeof PROGRESS_LABEL_POSITIONS)[number];

export interface ProgressBarProps {
  /** How far along the work is, between `min` and `max`. */
  readonly value: number;
  /** Default 0. */
  readonly min?: number;
  /** Default 100. */
  readonly max?: number;
  /**
   * Text shown beside the bar, such as "40%" or "3 of 8". Without it the
   * bar is drawn alone.
   */
  readonly label?: ReactNode;
  /** Default `right`. */
  readonly labelPosition?: ProgressLabelPosition;
  /** The accessible name of the bar: what is progressing. */
  readonly 'aria-label'?: string;
  /** Classes for the track. */
  readonly className?: string;
  /** Classes for the filled part. */
  readonly progressClassName?: string;
}

/**
 * How full the bar is, from 0 to 100. A value outside the range is drawn at
 * the nearer end, and an empty range (`max` not above `min`) as no progress.
 */
function percentageOf(value: number, min: number, max: number): number {
  if (!(max > min)) return 0;
  const percentage = ((value - min) * 100) / (max - min);
  if (Number.isNaN(percentage)) return 0;
  return Math.min(100, Math.max(0, percentage));
}

/** A bar filled in proportion to `value`, with an optional label. */
export function ProgressBar({
  value,
  min = 0,
  max = 100,
  label,
  labelPosition = 'right',
  'aria-label': ariaLabel,
  className,
  progressClassName,
}: ProgressBarProps): ReactElement {
  const percentage = percentageOf(value, min, max);

  const bar = (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      className={cx(
        'h-2 w-full overflow-hidden rounded-md bg-quaternary',
        className
      )}
    >
      <div
        // A transform, not a width: it does not make the browser lay the
        // page out again, so the bar moves smoothly.
        style={{transform: `translateX(-${100 - percentage}%)`}}
        className={cx(
          'size-full rounded-md bg-fg-brand-primary transition duration-75 ease-linear',
          progressClassName
        )}
      />
    </div>
  );

  if (label == null || label === false || label === '') return bar;

  if (labelPosition === 'bottom') {
    return (
      <div className="flex flex-col items-end gap-2">
        {bar}
        <span className="text-sm font-medium text-secondary tabular-nums">
          {label}
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      {bar}
      <span className="shrink-0 text-sm font-medium text-secondary tabular-nums">
        {label}
      </span>
    </div>
  );
}
