import {describe, expect, it} from 'vitest';

import {
  MARKS,
  MARK_TONE,
  RUN_STATUS_TONE,
  THEME,
  THEME_COLORS,
  TONES,
  ansiColor,
  themeStylesheet,
} from './theme.js';

describe('the theme', () => {
  it('defines every colour, as six-digit hex, for both light and dark', () => {
    for (const mode of ['light', 'dark'] as const) {
      expect(Object.keys(THEME[mode]).sort()).toEqual([...THEME_COLORS].sort());
      for (const name of THEME_COLORS) {
        expect(THEME[mode][name]).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it('gives every mark and every run status one of the four tones', () => {
    for (const tone of [
      ...Object.values(MARK_TONE),
      ...Object.values(RUN_STATUS_TONE),
    ]) {
      expect(TONES).toContain(tone);
    }
    expect(Object.keys(MARK_TONE).sort()).toEqual(Object.keys(MARKS).sort());
  });

  it('says the same thing about a status wherever it is asked', () => {
    expect(RUN_STATUS_TONE['active']).toBe('proceed');
    expect(RUN_STATUS_TONE['escalated']).toBe('caution');
    expect(RUN_STATUS_TONE['paused']).toBe('caution');
    expect(RUN_STATUS_TONE['failed']).toBe('danger');
    expect(RUN_STATUS_TONE['aborted']).toBe('danger');
    // A status nobody has given a tone is unlit, never a guess.
    expect(RUN_STATUS_TONE['something-new']).toBeUndefined();
  });
});

describe('themeStylesheet', () => {
  it('declares every colour as a custom property, light first and dark where asked for', () => {
    const css = themeStylesheet();
    const [light, dark, forcedDark] = css.split('\n');
    for (const name of THEME_COLORS) {
      expect(light).toContain(`--${name}: ${THEME.light[name]};`);
      expect(dark).toContain(`--${name}: ${THEME.dark[name]};`);
    }
    expect(light).toMatch(/^:root \{/);
    expect(dark).toMatch(/^@media \(prefers-color-scheme: dark\)/);
    // The page can override the system, either way.
    expect(dark).toContain(":root:not([data-theme='light'])");
    expect(forcedDark).toMatch(/^:root\[data-theme='dark'\]/);
    expect(forcedDark).toContain(`--ink: ${THEME.dark.ink};`);
  });
});

describe('ansiColor', () => {
  it('wraps text in the 24-bit colour for a hex value, and resets after it', () => {
    expect(ansiColor('#12805c', 'ok')).toBe(
      '\u001b[38;2;18;128;92mok\u001b[0m'
    );
  });

  it('can make it bold', () => {
    expect(ansiColor('#ffffff', 'x', true)).toBe(
      '\u001b[1;38;2;255;255;255mx\u001b[0m'
    );
  });
});
