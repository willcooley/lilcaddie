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
    paper: '#f7f6fb',
    panel: '#ffffff',
    ink: '#1e2230',
    soft: '#5b6072',
    rule: '#e4e2ee',
    track: '#2f3546',
    accent: '#6d3fc0',
    proceed: '#06756e',
    caution: '#935700',
    danger: '#c0362c',
    unlit: '#a8a9b8',
  },
  dark: {
    paper: '#12141c',
    panel: '#1a1d28',
    ink: '#eeeef4',
    soft: '#9ea2b4',
    rule: '#2a2e3d',
    track: '#cfd2e0',
    accent: '#a98bf5',
    proceed: '#2fd6c8',
    caution: '#e8a942',
    danger: '#f2766c',
    unlit: '#585c70',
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
