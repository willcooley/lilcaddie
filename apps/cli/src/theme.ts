import {
  ADVANCE_OUTCOME_TONE,
  ENV,
  MARKS,
  MARK_TONE,
  THEME,
  ansiColor,
  readEnv,
  type Palette,
  type ThemeMode,
  type Tone,
} from '@lilcaddie/shared';

import {BANNER, isBannerLine} from './banner.js';

export const NO_COLOR_FLAG = '--no-color';

// The command line without --no-color, and whether it was there; words after `--` are left alone.
export function takeColorFlag(argv: readonly string[]): {
  readonly argv: readonly string[];
  readonly noColor: boolean;
} {
  const end = argv.indexOf('--');
  const before = end === -1 ? argv : argv.slice(0, end);
  const after = end === -1 ? [] : argv.slice(end);
  const kept = before.filter(word => word !== NO_COLOR_FLAG);
  return {
    argv: [...kept, ...after],
    noColor: kept.length !== before.length,
  };
}

export function colorWanted(isTerminal: boolean): boolean {
  if (readEnv(ENV.noColor) !== undefined) return false;
  const forced = readEnv(ENV.forceColor);
  if (forced !== undefined) return forced !== '0';
  return isTerminal && readEnv(ENV.term) !== 'dumb';
}

export function terminalMode(): ThemeMode {
  const background = readEnv(ENV.terminalColors)?.split(';').at(-1);
  return background === '7' || background === '15' ? 'light' : 'dark';
}

const BANNER_WIDTH = Math.max(...BANNER.map(line => line.length));

const MARK_NAMES = ['pass', 'fail', 'none'] as const;

function channels(hex: string): readonly [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 0xff, value & 0xff];
}

function mixed(from: string, to: string, share: number): string {
  const start = channels(from);
  const end = channels(to);
  const value = start
    .map((channel, index) =>
      Math.round(channel + ((end[index] ?? channel) - channel) * share)
    )
    .reduce((sum, channel) => (sum << 8) | channel, 0);
  return `#${value.toString(16).padStart(6, '0')}`;
}

/** Colours each character a step further from one colour to the other, left to right. */
export function shade(text: string, from: string, to: string): string {
  const characters = Array.from(
    new Intl.Segmenter().segment(text),
    part => part.segment
  );
  const last = Math.max(characters.length - 1, 1);
  return characters
    .map((character, index) =>
      character === ' '
        ? character
        : ansiColor(mixed(from, to, index / last), character, true)
    )
    .join('');
}

function outcomeTone(word: string): Tone | undefined {
  return Object.hasOwn(ADVANCE_OUTCOME_TONE, word)
    ? ADVANCE_OUTCOME_TONE[word]
    : undefined;
}

export function paintLine(line: string, palette: Palette): string {
  const indent = /^\s*/.exec(line)?.[0] ?? '';
  const rest = line.slice(indent.length);
  if (isBannerLine(line)) {
    return `${indent}${shade(rest.padEnd(BANNER_WIDTH), palette.accent, palette.proceed).trimEnd()}`;
  }
  for (const name of MARK_NAMES) {
    const mark = MARKS[name];
    if (rest.startsWith(`${mark} `)) {
      return `${indent}${ansiColor(palette[MARK_TONE[name]], mark)}${rest.slice(mark.length)}`;
    }
  }
  if (rest.startsWith('- [x] ')) {
    return `${indent}- ${ansiColor(palette.proceed, '[x]')}${rest.slice(5)}`;
  }
  if (rest.startsWith('- [ ] ')) {
    return `${indent}- ${ansiColor(palette.unlit, '[ ]')}${rest.slice(5)}`;
  }
  if (/^#{1,3} /.test(rest)) {
    return `${indent}${ansiColor(palette.accent, rest, true)}`;
  }
  if (/^\*\*(Escalated|Paused|Waiting)/.test(rest)) {
    return `${indent}${ansiColor(palette.caution, rest, true)}`;
  }
  if (rest.startsWith('lilcaddie: ')) {
    return `${indent}${ansiColor(palette.danger, 'lilcaddie:', true)}${rest.slice('lilcaddie:'.length)}`;
  }
  const outcome = /^([a-z]+): /.exec(rest)?.[1];
  const tone = outcome === undefined ? undefined : outcomeTone(outcome);
  if (outcome !== undefined && tone !== undefined) {
    const word = `${outcome}:`;
    return `${indent}${ansiColor(palette[tone], word, true)}${rest.slice(word.length)}`;
  }
  return line;
}

export function paint(text: string, mode: ThemeMode): string {
  const palette = THEME[mode];
  return text
    .split('\n')
    .map(line => paintLine(line, palette))
    .join('\n');
}
