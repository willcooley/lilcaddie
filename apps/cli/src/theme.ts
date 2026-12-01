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

export function colorWanted(isTerminal: boolean): boolean {
  if (readEnv(ENV.noColor) !== undefined) return false;
  const forced = readEnv(ENV.forceColor);
  if (forced !== undefined) return forced !== '0';
  return isTerminal;
}

export function terminalMode(): ThemeMode {
  const background = readEnv(ENV.terminalColors)?.split(';').at(-1);
  return background === '7' || background === '15' ? 'light' : 'dark';
}

const MARK_NAMES = ['pass', 'fail', 'none'] as const;

function outcomeTone(word: string): Tone | undefined {
  return Object.hasOwn(ADVANCE_OUTCOME_TONE, word)
    ? ADVANCE_OUTCOME_TONE[word]
    : undefined;
}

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
