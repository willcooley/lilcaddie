import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

import {RUN_STATUS_TONE, themeStylesheet} from '@lilcaddie/shared';
import {describe, expect, it} from 'vitest';
import {z} from 'zod';

/**
 * The Clubhouse page is built where `@lilcaddie/shared` is not, so it keeps
 * its own copy of the theme's colours, written by a script, and of the tone of
 * each run's state. These tests hold both to the one source,
 * and hold what the page's build and its document do for its look.
 */

const pageFile = (name: string): URL =>
  new URL(`../../../apps/clubhouse-web/${name}`, import.meta.url);

/** The page's copy of the theme, without the comment that says what wrote it. */
const themeOfThePage = (): string =>
  readFileSync(pageFile('src/theme.css'), 'utf8')
    .replace(/\/\*[^]*?\*\//g, '')
    .replaceAll('\r\n', '\n')
    .trim();

const buildSchema = z.object({
  projects: z.object({
    'clubhouse-web': z.object({
      architect: z.object({
        build: z.object({
          options: z.object({
            styles: z.array(z.string()),
            assets: z.array(z.unknown()).default([]),
          }),
        }),
      }),
    }),
  }),
});

/** What the page's build is told. */
const buildOptions = () =>
  buildSchema.parse(JSON.parse(readFileSync(pageFile('angular.json'), 'utf8')))
    .projects['clubhouse-web'].architect.build.options;

const outcomeSchema = z.object({
  toneOf: z.custom<(state: string) => unknown>(
    given => typeof given === 'function'
  ),
});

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

/** The colour the page's copy of the theme gives `name` in the scheme whose rule starts with `start`. */
function colourOf(start: string, name: string): string {
  const css = themeOfThePage();
  const from = css.indexOf(start);
  if (from === -1) throw new Error(`No rule starts with "${start}".`);
  const colours = css.slice(from).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g);
  for (const [, named, colour] of colours) {
    if (named === name && colour !== undefined) return colour;
  }
  throw new Error(`No colour is "${name}".`);
}

describe("the Clubhouse page's copy of the theme", () => {
  it('holds the colours of the shared theme; `node scripts/write_theme.mjs` in apps/clubhouse-web writes it again', () => {
    // Act
    const written = themeOfThePage();

    // Assert
    expect(written).toBe(themeStylesheet());
  });

  it('is put before the page’s own styles', () => {
    // Act
    const {styles} = buildOptions();

    // Assert
    expect(styles).toEqual(['src/theme.css', 'src/styles.scss']);
  });

  it.each([
    ['light', ':root {'],
    ['dark', ":root[data-theme='dark']"],
  ])(
    'gives text a contrast of at least 4.5 to 1 in the %s scheme',
    (_scheme, start) => {
      // Arrange
      const pairs = ['ink', 'soft', 'accent', 'proceed', 'danger'].flatMap(
        text => ['paper', 'panel'].map(behind => [text, behind] as const)
      );

      // Act
      const tooFaint = pairs.filter(
        ([text, behind]) =>
          contrast(colourOf(start, text), colourOf(start, behind)) < 4.5
      );

      // Assert
      expect(tooFaint).toEqual([]);
    }
  );
});

describe("the Clubhouse page's tone of a run's state", () => {
  it.each(Object.entries(RUN_STATUS_TONE))(
    'is, for "%s", the shared theme’s: %s',
    async (state, tone) => {
      // Arrange
      const loaded: unknown = await import(
        pageFile('src/app/run_outcome.ts').href
      );
      const {toneOf} = outcomeSchema.parse(loaded);

      // Act
      const given = toneOf(state);

      // Assert
      expect(given).toBe(tone);
    }
  );
});

describe("the Clubhouse page's copy of lucide's icons", () => {
  it('goes with lucide’s licence in what the build leaves', () => {
    // Act
    const {assets} = buildOptions();

    // Assert
    expect(assets).toEqual([
      {glob: 'LICENSE-lucide.txt', input: 'src/app', output: '/'},
    ]);
  });

  it('has that licence beside it, naming whose icons they are', () => {
    // Act
    const [name, , copyright] = readFileSync(
      pageFile('src/app/LICENSE-lucide.txt'),
      'utf8'
    ).split(/\r?\n/);

    // Assert
    expect([name, copyright]).toEqual([
      'ISC License',
      'Copyright (c) 2026 Lucide Icons and Contributors',
    ]);
  });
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
