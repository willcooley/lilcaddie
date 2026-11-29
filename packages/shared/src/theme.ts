/**
 * looprig's one theme: what each colour means, and what each colour is.
 *
 * The command line and the viewer both draw from here, so "green" says the
 * same thing in a terminal as on the page, and is the same green.
 *
 * This module imports nothing, on purpose: the viewer's page is bundled for a
 * browser and reaches it as `@looprig/shared/theme`, without the rest of this
 * package (which needs Node).
 */

/**
 * What a colour says. Each has exactly one meaning, everywhere:
 *
 *   proceed  passed, or working
 *   caution  held: waiting on a person, or a guess rather than a fact
 *   danger   failed, or ended without completing
 *   unlit    not reached, not evaluated, or nothing to do
 */
export const TONES = ['proceed', 'caution', 'danger', 'unlit'] as const;
export type Tone = (typeof TONES)[number];

/** Every colour the theme defines: the four tones and the surfaces. */
export const THEME_COLORS = [
  /** The page behind everything. */
  'paper',
  /** A raised surface: a panel, a selected row. */
  'panel',
  /** Text. */
  'ink',
  /** Secondary text. */
  'soft',
  /** A hairline between things. */
  'rule',
  /** Structure: the masthead, a heading, the line a run travels. */
  'track',
  /** looprig's own colour: what is selected, focused or can be acted on. */
  'accent',
  ...TONES,
] as const;
export type ThemeColor = (typeof THEME_COLORS)[number];

export type Palette = Readonly<Record<ThemeColor, string>>;

/** The palette on a light background, and on a dark one. Hex, `#rrggbb`. */
export const THEME: {readonly light: Palette; readonly dark: Palette} = {
  light: {
    paper: '#f4f6f8',
    panel: '#ffffff',
    ink: '#18212d',
    soft: '#5c6878',
    rule: '#dfe4ea',
    track: '#2d3a4d',
    accent: '#5046e5',
    proceed: '#12805c',
    caution: '#a96500',
    danger: '#c0362c',
    unlit: '#a4aebb',
  },
  dark: {
    paper: '#0f1319',
    panel: '#171c25',
    ink: '#e7ecf2',
    soft: '#9aa6b5',
    rule: '#262e3b',
    track: '#d3dae3',
    accent: '#8f8bff',
    proceed: '#3fbf8a',
    caution: '#e0a23a',
    danger: '#ef6f67',
    unlit: '#566273',
  },
};
export type ThemeMode = keyof typeof THEME;

/** The tone of each run status. A status not listed here is `unlit`. */
export const RUN_STATUS_TONE: Readonly<Record<string, Tone>> = {
  active: 'proceed',
  completed: 'proceed',
  paused: 'caution',
  escalated: 'caution',
  failed: 'danger',
  aborted: 'danger',
};

/**
 * The tone of the word `looprig advance` opens its answer with: the gates
 * passed, they failed, or the run is now held for a person. A word not listed
 * here is not an outcome and carries no tone.
 */
export const ADVANCE_OUTCOME_TONE: Readonly<Record<string, Tone>> = {
  advanced: 'proceed',
  completed: 'proceed',
  retry: 'danger',
  goto: 'danger',
  failed: 'danger',
  escalated: 'caution',
};

/**
 * The marks that open a line of output, and the tone each carries. The
 * viewer's signal lamps follow the same three: lit green, lit red, unlit.
 */
export const MARKS = {
  /** Done, passed, current. */
  pass: '✓',
  /** Failed, or out of line. */
  fail: '✗',
  /** Nothing was done, or nothing to do. */
  none: '·',
} as const;

export const MARK_TONE: Readonly<Record<keyof typeof MARKS, Tone>> = {
  pass: 'proceed',
  fail: 'danger',
  none: 'unlit',
};

/** The theme as CSS custom properties: `--paper: #e6ecef; …`. */
export function cssVariables(palette: Palette): string {
  return THEME_COLORS.map(name => `--${name}: ${palette[name]};`).join(' ');
}

/**
 * A stylesheet that defines every theme colour as a custom property on
 * `:root`: light by default, dark where the reader's system asks for it, and
 * either one where the page says so with `data-theme="light"` or `"dark"`.
 */
export function themeStylesheet(): string {
  return [
    `:root { color-scheme: light; ${cssVariables(THEME.light)} }`,
    // The reader's system decides, unless the page has been told otherwise.
    `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) { color-scheme: dark; ${cssVariables(THEME.dark)} } }`,
    `:root[data-theme='dark'] { color-scheme: dark; ${cssVariables(THEME.dark)} }`,
  ].join('\n');
}

const ESCAPE = '\u001b[';
const RESET = `${ESCAPE}0m`;

/** Wraps `text` in the terminal escape codes for a 24-bit colour. */
export function ansiColor(hex: string, text: string, bold = false): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const [red, green, blue] = [value >> 16, (value >> 8) & 0xff, value & 0xff];
  return `${ESCAPE}${bold ? '1;' : ''}38;2;${red};${green};${blue}m${text}${RESET}`;
}
