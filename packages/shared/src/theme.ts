export const TONES = ['proceed', 'caution', 'danger', 'unlit'] as const;
export type Tone = (typeof TONES)[number];

export const THEME_COLORS = [
  'paper',
  'panel',
  'ink',
  'soft',
  'rule',
  'track',
  'accent',
  ...TONES,
] as const;
export type ThemeColor = (typeof THEME_COLORS)[number];

export type Palette = Readonly<Record<ThemeColor, string>>;

export const THEME: {readonly light: Palette; readonly dark: Palette} = {
  light: {
    paper: '#f7f7f8',
    panel: '#ffffff',
    ink: '#17171a',
    soft: '#62626b',
    rule: '#e5e5e9',
    track: '#2b2b31',
    accent: '#4f46e5',
    proceed: '#0f7b56',
    caution: '#a15c00',
    danger: '#c0362c',
    unlit: '#a6a6ae',
  },
  dark: {
    paper: '#0e0e10',
    panel: '#161618',
    ink: '#ededef',
    soft: '#9c9ca5',
    rule: '#26262b',
    track: '#cbcbd2',
    accent: '#8b8bff',
    proceed: '#3ecf8e',
    caution: '#e5a23c',
    danger: '#f0736b',
    unlit: '#56565f',
  },
};
export type ThemeMode = keyof typeof THEME;

export const RUN_STATUS_TONE: Readonly<Record<string, Tone>> = {
  active: 'proceed',
  completed: 'proceed',
  paused: 'caution',
  escalated: 'caution',
  failed: 'danger',
  aborted: 'danger',
};

export const ADVANCE_OUTCOME_TONE: Readonly<Record<string, Tone>> = {
  advanced: 'proceed',
  completed: 'proceed',
  retry: 'danger',
  goto: 'danger',
  failed: 'danger',
  escalated: 'caution',
};

export const MARKS = {
  pass: '✓',
  fail: '✗',
  none: '·',
} as const;

export const MARK_TONE: Readonly<Record<keyof typeof MARKS, Tone>> = {
  pass: 'proceed',
  fail: 'danger',
  none: 'unlit',
};

export function cssVariables(palette: Palette): string {
  return THEME_COLORS.map(name => `--${name}: ${palette[name]};`).join(' ');
}

export function themeStylesheet(): string {
  return [
    `:root { color-scheme: light; ${cssVariables(THEME.light)} }`,
    `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) { color-scheme: dark; ${cssVariables(THEME.dark)} } }`,
    `:root[data-theme='dark'] { color-scheme: dark; ${cssVariables(THEME.dark)} }`,
  ].join('\n');
}

const ESCAPE = '\u001b[';
const RESET = `${ESCAPE}0m`;

export function ansiColor(hex: string, text: string, bold = false): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const [red, green, blue] = [value >> 16, (value >> 8) & 0xff, value & 0xff];
  return `${ESCAPE}${bold ? '1;' : ''}38;2;${red};${green};${blue}m${text}${RESET}`;
}
