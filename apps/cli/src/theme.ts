/**
 * The command line's side of looprig's theme: the same colours, with the same
 * meanings, as the viewer (`@looprig/shared` `theme.ts` defines both).
 *
 * Commands print plain text and stay unaware of colour: tests, pipes, hooks
 * and agents all read that text. Colour is added to a line on its way to a
 * terminal, by what the line already says — a `✓` is green because it is a
 * `✓` — so no command can use a colour for something it does not mean.
 */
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
} from '@looprig/shared';

/**
 * Whether to colour output: yes to a terminal, no to a pipe or a file, and
 * the reader's `NO_COLOR` or `FORCE_COLOR` overrides either.
 */
export function colorWanted(isTerminal: boolean): boolean {
  if (readEnv(ENV.noColor) !== undefined) return false;
  const forced = readEnv(ENV.forceColor);
  if (forced !== undefined) return forced !== '0';
  return isTerminal;
}

/**
 * Which palette suits the terminal. Most terminals are dark and few say; the
 * ones that do, say it as `COLORFGBG=<foreground>;<background>`, where 7 and
 * 15 are the light backgrounds.
 */
export function terminalMode(): ThemeMode {
  const background = readEnv(ENV.terminalColors)?.split(';').at(-1);
  return background === '7' || background === '15' ? 'light' : 'dark';
}

const MARK_NAMES = ['pass', 'fail', 'none'] as const;

/** The tone of an `advance` outcome, or nothing for any other word. */
function outcomeTone(word: string): Tone | undefined {
  return Object.hasOwn(ADVANCE_OUTCOME_TONE, word)
    ? ADVANCE_OUTCOME_TONE[word]
    : undefined;
}

/**
 * Colours one line of output by what it says.
 *
 *   ✓ ✗ ·  at the start       the mark, in its tone
 *   - [x] / - [ ]             a gate checklist: passed, not yet
 *   # heading                 structure
 *   **Escalated… / **Paused…  held for a person
 *   looprig: …                an error
 *   completed: / retry: / …   what `advance` decided, in its tone
 *
 * A line that is none of these is returned exactly as it came.
 */
export function paintLine(line: string, palette: Palette): string {
  const indent = /^\s*/.exec(line)?.[0] ?? '';
  const rest = line.slice(indent.length);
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
  if (rest.startsWith('looprig: ')) {
    return `${indent}${ansiColor(palette.danger, 'looprig:', true)}${rest.slice(8)}`;
  }
  const outcome = /^([a-z]+): /.exec(rest)?.[1];
  const tone = outcome === undefined ? undefined : outcomeTone(outcome);
  if (outcome !== undefined && tone !== undefined) {
    const word = `${outcome}:`;
    return `${indent}${ansiColor(palette[tone], word, true)}${rest.slice(word.length)}`;
  }
  return line;
}

/** Colours text that may hold several lines; see {@link paintLine}. */
export function paint(text: string, mode: ThemeMode): string {
  const palette = THEME[mode];
  return text
    .split('\n')
    .map(line => paintLine(line, palette))
    .join('\n');
}
