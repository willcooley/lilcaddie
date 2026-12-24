import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

import {THEME, type ThemeMode} from '@lilcaddie/shared';
import {describe, expect, it} from 'vitest';

/**
 * The Clubhouse page and the dashboard take their colours from the one shared
 * theme and their parts from the one kit. These tests hold what that theme
 * has to give text to be readable, and what the page's document does before
 * the page's code has loaded.
 */

const pageFile = (name: string): URL =>
  new URL(`../../../apps/clubhouse-web/${name}`, import.meta.url);

/** The share of light a colour written `#rrggbb` gives back, as WCAG 2.2 defines it. */
function luminance(colour: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map(at => {
    const part = Number.parseInt(colour.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort(
    (a, b) => b - a
  );
  return (light + 0.05) / (dark + 0.05);
}

const TEXTS = ['ink', 'soft', 'accent', 'proceed', 'danger'] as const;
const BEHIND = ['paper', 'panel'] as const;

describe('the theme the Clubhouse page and the dashboard share', () => {
  it.each<ThemeMode>(['light', 'dark'])(
    'gives text a contrast of at least 4.5 to 1 in the %s scheme',
    scheme => {
      // Arrange
      const colours = THEME[scheme];
      const pairs = TEXTS.flatMap(text =>
        BEHIND.map(behind => [text, behind] as const)
      );

      // Act
      const tooFaint = pairs.filter(
        ([text, behind]) => contrast(colours[text], colours[behind]) < 4.5
      );

      // Assert
      expect(tooFaint).toEqual([]);
    }
  );
});

describe("the Clubhouse page's document, before the page's code has loaded", () => {
  /** Runs the script in the document's head, which the server's policy lets run for its nonce, in a browser that kept `kept`, and gives the scheme it set. */
  function schemeSetWhere(kept: () => string | null): string | undefined {
    const page = readFileSync(pageFile('src/index.html'), 'utf8');
    const head = /<head>([^]*)<\/head>/.exec(page)?.[1] ?? '';
    const script = /<script nonce="\{\{nonce\}\}">([^]*?)<\/script>/.exec(
      head
    )?.[1];
    if (script === undefined)
      throw new Error('The head holds no script with a nonce.');
    const dataset: {theme?: string} = {};
    runInNewContext(script, {
      document: {documentElement: {dataset}},
      localStorage: {
        getItem: (name: string) => (name === 'lilcaddie.theme' ? kept() : null),
      },
    });
    return dataset.theme;
  }

  it.each([
    ['dark', 'dark', 'dark'],
    ['light', 'light', 'light'],
    ['no scheme', null, undefined],
    ['another word', 'blue', undefined],
  ])(
    'where the browser kept %s, has the scheme it kept, if any',
    (_what, kept, expected) => {
      // Act
      const scheme = schemeSetWhere(() => kept);

      // Assert
      expect(scheme).toBe(expected);
    }
  );

  it('has no scheme of its own where the browser refuses to say what it kept', () => {
    // Act
    const scheme = schemeSetWhere(() => {
      throw new Error('The browser refuses storage.');
    });

    // Assert
    expect(scheme).toBeUndefined();
  });
});
