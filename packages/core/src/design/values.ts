import type {MotionProperty, TypographyProperty} from './design.js';

const NUMBER = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const SIZE = new RegExp(`^(-?)(${NUMBER})(px|em|rem)$`);
const POSITIVE = new RegExp(`^${NUMBER}$`);
const DURATION = /^\d+(?:\.\d+)?ms$/;
const EASINGS: ReadonlySet<string> = new Set([
  'linear',
  'ease',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'step-start',
  'step-end',
]);
const CURVE = /^cubic-bezier\(([^()]*)\)$/;
const STEPS =
  /^steps\(\s*[1-9]\d{0,3}\s*(?:,\s*(?:jump-start|jump-end|jump-none|jump-both|start|end)\s*)?\)$/;
const SIGNED = new RegExp(`^-?${NUMBER}$`);
const QUOTED = /"[^"]*"|'[^']*'/g;
/** What could end a declaration in the CSS the theme becomes, or begin something else there. */
const NOT_A_VALUE = /[;{}<>\\()"']|\/\*|\*\/|\p{Cc}/u;
const MAX_TEXT_CHARS = 500;
const LEAST_WEIGHT = 1;
const MOST_WEIGHT = 1_000;
const MIN_STEP = 0;

export const SIZE_FORM =
  'a number with px, em or rem, as 16px; write none as 0px';

export interface Size {
  readonly amount: number;
  readonly unit: 'px' | 'em' | 'rem';
}

export function parseSize(text: string): Size | null {
  const match = SIZE.exec(text);
  if (match === null) return null;
  const unit = match[3];
  if (unit !== 'px' && unit !== 'em' && unit !== 'rem') return null;
  return {amount: Number(`${match[1] ?? ''}${match[2] ?? ''}`), unit};
}

function isSize(text: string): boolean {
  const size = parseSize(text);
  return size !== null && size.amount >= MIN_STEP;
}

/** Text that can stand in a CSS declaration as it is: quotes in pairs, and nothing that ends it. */
function isPlain(text: string): boolean {
  return (
    text.trim() !== '' &&
    text.length <= MAX_TEXT_CHARS &&
    [...text.matchAll(QUOTED)].every(
      ([quoted]) => !NOT_A_VALUE.test(quoted.slice(1, -1))
    ) &&
    !NOT_A_VALUE.test(text.replace(QUOTED, ''))
  );
}

function isWeight(text: string): boolean {
  const weight = Number(text);
  return POSITIVE.test(text) && weight >= LEAST_WEIGHT && weight <= MOST_WEIGHT;
}

function isEasing(text: string): boolean {
  if (EASINGS.has(text) || STEPS.test(text)) return true;
  const points = CURVE.exec(text)?.[1]
    ?.split(',')
    .map(point => point.trim());
  if (points?.length !== 4 || !points.every(point => SIGNED.test(point))) {
    return false;
  }
  const [startsAt = '', , endsAt = ''] = points;
  return [startsAt, endsAt].every(
    along => Number(along) >= 0 && Number(along) <= 1
  );
}

/** What a value of each kind looks like: the test, and the words that say what to write. */
interface Kind {
  readonly holds: (text: string) => boolean;
  readonly wanted: string;
}

const SIZE_KIND: Kind = {holds: isSize, wanted: SIZE_FORM};
const PLAIN_KIND: Kind = {
  holds: isPlain,
  wanted:
    'plain text for a CSS value, with its quotes in pairs and none of ; { } < > ( ) \\',
};
const DURATION_KIND: Kind = {
  holds: text => DURATION.test(text),
  wanted: 'a time in ms, as 150ms',
};

export const SIZE_VALUE = SIZE_KIND;

export const TYPOGRAPHY_VALUES: Readonly<Record<TypographyProperty, Kind>> = {
  fontFamily: PLAIN_KIND,
  fontSize: SIZE_KIND,
  fontWeight: {
    holds: isWeight,
    wanted: `a number from ${LEAST_WEIGHT} to ${MOST_WEIGHT}, as 400`,
  },
  lineHeight: {
    holds: text => isSize(text) || POSITIVE.test(text),
    wanted: 'a number, as 1.5, or a size, as 24px',
  },
  letterSpacing: {
    holds: text => parseSize(text) !== null,
    wanted: SIZE_FORM,
  },
  fontFeature: PLAIN_KIND,
  fontVariation: PLAIN_KIND,
};

export const MOTION_VALUES: Readonly<Record<MotionProperty, Kind>> = {
  duration: DURATION_KIND,
  delay: DURATION_KIND,
  timingFunction: {
    holds: isEasing,
    wanted:
      'an easing: ease, ease-in, ease-out, ease-in-out, linear, cubic-bezier(…) or steps(…)',
  },
};

/** A whole number above nothing: in `spacing` the format lets it stand for a count, such as columns. */
export function isCount(text: string): boolean {
  return /^[1-9]\d{0,3}$/.test(text);
}

const PX_PER_REM = 16;

/** A size in pixels, a rem read as a browser's own 16. Null for one in em, which depends on where it is used. */
export function pixelsOf(size: Size): number | null {
  if (size.unit === 'em') return null;
  return size.unit === 'rem' ? size.amount * PX_PER_REM : size.amount;
}
