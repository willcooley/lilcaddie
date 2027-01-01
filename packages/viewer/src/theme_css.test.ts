import * as fs from 'node:fs';
import {createRequire} from 'node:module';
import * as path from 'node:path';

import {__unstable__loadDesignSystem, compile} from 'tailwindcss';
import {describe, expect, it} from 'vitest';

import {
  checkDesign,
  tailwindClashes,
  themeCss,
  type Design,
} from '@lilcaddie/core';
import {allowLongTests} from '@lilcaddie/testing';

// The theme file is written in core; Tailwind itself, which has to read it, is installed here.
allowLongTests();

const TAILWIND = path.dirname(
  createRequire(import.meta.url).resolve('tailwindcss/package.json')
);
const OPTIONS = {
  base: TAILWIND,
  loadStylesheet: () => {
    const file = path.join(TAILWIND, 'index.css');
    return Promise.resolve({
      path: file,
      base: TAILWIND,
      content: fs.readFileSync(file, 'utf8'),
    });
  },
};
const IMPORT = '@import "tailwindcss";\n';

const EMPTY: Design = {
  name: null,
  dual: false,
  colours: new Map(),
  typography: new Map(),
  rounded: new Map(),
  spacing: new Map(),
  motion: new Map(),
  components: new Map(),
  named: new Set(),
};

function all<T>(names: readonly string[], value: T): ReadonlyMap<string, T> {
  return new Map(names.map(name => [name, value]));
}

const SHADE = {
  written: '#123456',
  colour: {red: 0, green: 0, blue: 0, alpha: 1, beyondScreen: false},
};

/** A theme that gives every one of the names to one kind of token. */
const WITH = {
  colours: (names: readonly string[]): Design => ({
    ...EMPTY,
    colours: all(names, {line: 1, shades: {light: SHADE, dark: SHADE}}),
  }),
  typography: (names: readonly string[]): Design => ({
    ...EMPTY,
    typography: all(names, {
      line: 1,
      properties: {fontFamily: 'Foo', fontSize: '77px'},
    }),
  }),
  rounded: (names: readonly string[]): Design => ({
    ...EMPTY,
    rounded: all(names, {line: 1, value: '77px'}),
  }),
  spacing: (names: readonly string[]): Design => ({
    ...EMPTY,
    spacing: all(names, {line: 1, value: '77px'}),
  }),
  motion: (names: readonly string[]): Design => ({
    ...EMPTY,
    motion: all(names, {
      line: 1,
      properties: {duration: '77ms', delay: '77ms', timingFunction: 'ease'},
    }),
  }),
} as const;

/** What a class says before the theme where the theme may replace it: it is on the scale the theme is a scale of. */
const SAME_SCALE: Readonly<Record<keyof typeof WITH, RegExp>> = {
  colours: /var\(--color-/,
  typography: /var\(--(?:text|font)-/,
  rounded: /var\(--radius-|border-[a-z-]*radius: (?:0|calc\(infinity)/,
  // `p-0` is on the scale too, and Tailwind writes it as 0.
  spacing: /var\(--spacing\)|: 0(?:px)?;/,
  motion: /var\(--ease-|(?:duration|delay): \d+ms/,
};

/** These take a spacing before a width and have no name of their own to keep the width under. The guide says so. */
const FOLLOWS_SPACING =
  /^(?:min-|max-)?inline-(?:[23]xs|xs|sm|md|lg|[2-7]?xl)$/;

describe('the theme file in Tailwind', () => {
  it.each(Object.keys(WITH) as ReadonlyArray<keyof typeof WITH>)(
    'changes no class to another meaning, whatever name %s has',
    async kind => {
      // Arrange
      const plain = await __unstable__loadDesignSystem(IMPORT, OPTIONS);
      const classes = plain.getClassList().map(([name]) => name);
      const before = plain.candidatesToCss(classes);
      const names = new Set<string>();
      for (const name of classes) {
        const words = name.replace(/^-/, '').split('-');
        for (let from = 1; from < words.length; from++) {
          const ending = words.slice(from).join('-');
          if (/^[A-Za-z0-9_-]+$/.test(ending)) names.add(ending);
        }
      }
      const refused = new Set(
        tailwindClashes(WITH[kind]([...names])).map(one =>
          one.about.slice(one.about.indexOf('.') + 1)
        )
      );
      const allowed = [...names].filter(name => !refused.has(name));

      // Act
      const themed = await __unstable__loadDesignSystem(
        IMPORT + themeCss(WITH[kind](allowed), 'tailwind'),
        OPTIONS
      );
      const after = themed.candidatesToCss(classes);

      // Assert
      const changed = classes.filter((name, index) => {
        const was = before[index] ?? null;
        return (
          was !== null &&
          was !== after[index] &&
          !SAME_SCALE[kind].test(was) &&
          !FOLLOWS_SPACING.test(name) &&
          // Kept under a name of its own, which the next test reads to its end.
          !/var\(--(?:min-|max-)?width-|var\(--flex-basis-/.test(
            after[index] ?? ''
          )
        );
      });
      expect(changed).toEqual([]);
      expect(allowed.length).toBeGreaterThan(100);
    }
  );

  it('makes classes of every kind of value, with the dark colours after the light', async () => {
    // Arrange
    const {design, problems} = checkDesign(
      `---
colors:
  light: {primary: "#1a4b8c", surface: "#ffffff", on-surface: "#1c1b1f"}
  dark: {primary: "#a8c7fa", surface: "#1c1b1f", on-surface: "#e6e1e5"}
typography:
  body-md: {fontFamily: Inter, fontSize: 16px, lineHeight: 1.5, fontWeight: 450}
rounded: {full: 9999px, card_lg: 12px}
spacing: {sm: 8px, gutter: 24px}
motion:
  enter: {duration: 150ms, delay: 20ms, timingFunction: ease-in}
---
`,
      'tailwind'
    );
    if (design === null) throw new Error('The theme was not read.');
    const tailwind = await compile(
      IMPORT + themeCss(design, 'tailwind'),
      OPTIONS
    );

    // Act
    const css = tailwind.build([
      'bg-primary',
      'text-on-surface',
      'text-body-md',
      'font-body-md',
      'rounded-full',
      'rounded-card_lg',
      'p-gutter',
      'p-sm',
      'max-w-sm',
      'ease-enter',
      'duration-enter',
      'delay-enter',
    ]);

    // Assert
    expect(problems).toEqual([]);
    for (const declaration of [
      'background-color: var(--color-primary)',
      'color: var(--color-on-surface)',
      'font-size: var(--text-body-md)',
      'line-height: var(--tw-leading, var(--text-body-md--line-height))',
      'font-family: var(--font-body-md)',
      'border-radius: var(--radius-full)',
      'border-radius: var(--radius-card_lg)',
      'padding: var(--spacing-gutter)',
      'padding: var(--spacing-sm)',
      'max-width: var(--max-width-sm)',
      '--max-width-sm: var(--container-sm)',
      '--container-sm: 24rem',
      'transition-timing-function: var(--ease-enter)',
      'transition-duration: var(--transition-duration-enter)',
      'transition-delay: var(--transition-delay-enter)',
    ]) {
      expect(css).toContain(declaration);
    }
    expect(css.lastIndexOf('--color-primary: #1a4b8c')).toBeLessThan(
      css.indexOf('--color-primary: #a8c7fa')
    );
    expect(css).not.toContain('@theme');
  });
});
