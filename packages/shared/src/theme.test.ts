import * as fs from 'node:fs';

import {describe, expect, it} from 'vitest';

import {
  ADVANCE_OUTCOME_TONE,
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

/**
 * The project's web page (`site/`) is plain HTML that is published as it is,
 * so it cannot import the theme: it restates the colours. These tests are
 * what keeps the restatement true.
 */
describe("the web page's colours", () => {
  const site = new URL('../../../site/', import.meta.url);
  const page = fs.readFileSync(new URL('index.html', site), 'utf8');

  /** The six-digit hex custom properties declared in the first block `opening` matches. */
  function declared(opening: RegExp): ReadonlyMap<string, string> {
    const block = new RegExp(`${opening.source}([^}]*)[}]`).exec(page)?.[1];
    if (block === undefined) throw new Error(`No block ${opening.source}`);
    return new Map(
      [...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6});/g)].map(match => [
        match[1] ?? '',
        match[2] ?? '',
      ])
    );
  }

  it('are the theme, light by default and dark where the system asks', () => {
    const light = declared(/:root \{/);
    const dark = declared(
      /@media \(prefers-color-scheme: dark\) \{\s*:root \{/
    );
    for (const name of THEME_COLORS) {
      expect(light.get(name), `light --${name}`).toBe(THEME.light[name]);
      expect(dark.get(name), `dark --${name}`).toBe(THEME.dark[name]);
    }
  });

  it('draws its dark surfaces, the board and the band, in the dark palette', () => {
    const root = declared(/:root \{/);
    const band = declared(/\n\s*\.band \{/);
    expect(root.get('board')).toBe(THEME.dark.paper);
    for (const name of [
      'ink',
      'soft',
      'accent',
      'proceed',
      'caution',
      'danger',
      'unlit',
    ] as const) {
      expect(root.get(`board-${name}`), `--board-${name}`).toBe(
        THEME.dark[name]
      );
    }
    for (const name of THEME_COLORS) {
      expect(band.get(name), `band --${name}`).toBe(THEME.dark[name]);
    }
  });

  it('uses only theme colours on the page GitHub serves for a missing address', () => {
    const missing = fs.readFileSync(new URL('404.html', site), 'utf8');
    const known = new Set<string>([
      ...Object.values(THEME.light),
      ...Object.values(THEME.dark),
    ]);
    const used = [...missing.matchAll(/#[0-9a-f]{6}\b/g)].map(
      match => match[0]
    );
    expect(used.length).toBeGreaterThan(0);
    for (const colour of used) expect(known, colour).toContain(colour);
  });
});

describe('the tone of what advance answers', () => {
  it('is green for a pass, red for a failure and amber when held for a person', () => {
    expect(ADVANCE_OUTCOME_TONE['completed']).toBe('proceed');
    expect(ADVANCE_OUTCOME_TONE['advanced']).toBe('proceed');
    expect(ADVANCE_OUTCOME_TONE['retry']).toBe('danger');
    expect(ADVANCE_OUTCOME_TONE['escalated']).toBe('caution');
    for (const tone of Object.values(ADVANCE_OUTCOME_TONE)) {
      expect(TONES).toContain(tone);
    }
  });
});
