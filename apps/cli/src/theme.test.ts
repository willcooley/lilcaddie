import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {THEME, ansiColor} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {
  colorWanted,
  paint,
  paintLine,
  takeColorFlag,
  terminalMode,
} from './theme.js';

const {dark} = THEME;

beforeEach(() => {
  clearLilCaddieEnv();
  vi.stubEnv('NO_COLOR', '');
  vi.stubEnv('FORCE_COLOR', '');
  vi.stubEnv('COLORFGBG', '');
  vi.stubEnv('TERM', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('paintLine', () => {
  it('colours a leading mark in the tone the theme gives it, and nothing after it', () => {
    expect(paintLine('✓ Created .lilcaddie/', dark)).toBe(
      `${ansiColor(dark.proceed, '✓')} Created .lilcaddie/`
    );
    expect(paintLine('✗ review — stale', dark)).toBe(
      `${ansiColor(dark.danger, '✗')} review — stale`
    );
    expect(paintLine('  · nothing to do', dark)).toBe(
      `  ${ansiColor(dark.unlit, '·')} nothing to do`
    );
  });

  it('colours a gate checklist: passed in green, not yet in grey', () => {
    expect(paintLine('- [x] file: FIXED exists', dark)).toBe(
      `- ${ansiColor(dark.proceed, '[x]')} file: FIXED exists`
    );
    expect(paintLine('- [ ] approval: a human approves', dark)).toBe(
      `- ${ansiColor(dark.unlit, '[ ]')} approval: a human approves`
    );
  });

  it('colours headings, a run held for a person, and an error', () => {
    expect(paintLine('## Exit gates — all must pass', dark)).toBe(
      ansiColor(dark.accent, '## Exit gates — all must pass', true)
    );
    expect(paintLine('**Escalated to a human:** budget spent', dark)).toBe(
      ansiColor(dark.caution, '**Escalated to a human:** budget spent', true)
    );
    expect(paintLine('lilcaddie: No loop "nope".', dark)).toBe(
      `${ansiColor(dark.danger, 'lilcaddie:', true)} No loop "nope".`
    );
  });

  it('colours the word advance answers with: passed, failed, or held', () => {
    expect(paintLine('completed: All exit gates passed.', dark)).toBe(
      `${ansiColor(dark.proceed, 'completed:', true)} All exit gates passed.`
    );
    expect(paintLine('retry: Gates failed (attempt 1 of 4).', dark)).toBe(
      `${ansiColor(dark.danger, 'retry:', true)} Gates failed (attempt 1 of 4).`
    );
    expect(paintLine('escalated: a human needs to look.', dark)).toBe(
      `${ansiColor(dark.caution, 'escalated:', true)} a human needs to look.`
    );
  });

  it('leaves every other line exactly as it was', () => {
    for (const line of [
      '',
      'note: not an outcome',
      'constructor: not an outcome either',
      'Started r_mx0abc (bugfix).',
      'a ✓ in the middle is not a mark',
      '-[x] not a checklist',
      '#not a heading',
    ]) {
      expect(paintLine(line, dark)).toBe(line);
    }
  });
});

describe('paint', () => {
  it('colours each line of a block on its own, in the palette for the mode', () => {
    expect(paint('✓ one\nplain\n✗ two', 'light')).toBe(
      [
        `${ansiColor(THEME.light.proceed, '✓')} one`,
        'plain',
        `${ansiColor(THEME.light.danger, '✗')} two`,
      ].join('\n')
    );
  });
});

describe('colorWanted', () => {
  it('colours a terminal and not a pipe', () => {
    expect(colorWanted(true)).toBe(true);
    expect(colorWanted(false)).toBe(false);
  });

  it('NO_COLOR switches it off, even for a terminal', () => {
    vi.stubEnv('NO_COLOR', '1');
    expect(colorWanted(true)).toBe(false);
  });

  it('FORCE_COLOR switches it on for a pipe, unless it is 0, and NO_COLOR still wins', () => {
    vi.stubEnv('FORCE_COLOR', '1');
    expect(colorWanted(false)).toBe(true);
    vi.stubEnv('FORCE_COLOR', '0');
    expect(colorWanted(true)).toBe(false);
    vi.stubEnv('FORCE_COLOR', '1');
    vi.stubEnv('NO_COLOR', '1');
    expect(colorWanted(false)).toBe(false);
  });

  it('TERM=dumb switches it off for a terminal, unless FORCE_COLOR asks for it', () => {
    vi.stubEnv('TERM', 'dumb');
    expect(colorWanted(true)).toBe(false);
    vi.stubEnv('FORCE_COLOR', '1');
    expect(colorWanted(true)).toBe(true);
  });
});

describe('takeColorFlag', () => {
  it('takes --no-color out of the command line, wherever it is before --', () => {
    expect(takeColorFlag(['status', '--no-color', '--json'])).toEqual({
      argv: ['status', '--json'],
      noColor: true,
    });
    expect(takeColorFlag(['--no-color', 'help'])).toEqual({
      argv: ['help'],
      noColor: true,
    });
  });

  it('leaves the command line alone without it, and after --', () => {
    expect(takeColorFlag(['status'])).toEqual({
      argv: ['status'],
      noColor: false,
    });
    expect(takeColorFlag(['observe', '--', 'echo', '--no-color'])).toEqual({
      argv: ['observe', '--', 'echo', '--no-color'],
      noColor: false,
    });
  });
});

describe('terminalMode', () => {
  it('is dark unless the terminal says its background is light', () => {
    expect(terminalMode()).toBe('dark');
    vi.stubEnv('COLORFGBG', '15;0');
    expect(terminalMode()).toBe('dark');
    vi.stubEnv('COLORFGBG', '0;15');
    expect(terminalMode()).toBe('light');
    vi.stubEnv('COLORFGBG', '0;default;7');
    expect(terminalMode()).toBe('light');
  });
});
