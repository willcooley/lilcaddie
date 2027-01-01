import * as fs from 'node:fs';

import {THEME, type Palette} from '@lilcaddie/shared/theme';
import type {ReactElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';

import {
  BUTTON_VARIANTS,
  Button,
  ButtonLink,
  Input,
  Select,
  Textarea,
} from './index.js';

type Rgb = readonly [number, number, number];

const TEXT_MINIMUM = 4.5;
const MARK_MINIMUM = 3;
const MODES = ['light', 'dark'] as const;
const GROUNDS = ['paper', 'panel'] as const;

const styles = fs.readFileSync(new URL('theme.css', import.meta.url), 'utf8');

function parsed(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 0xff, value & 0xff];
}

function mixed(top: Rgb, share: number, under: Rgb): Rgb {
  const channel = (at: 0 | 1 | 2): number =>
    top[at] * share + under[at] * (1 - share);
  return [channel(0), channel(1), channel(2)];
}

function declared(name: string): string {
  const line = styles
    .split(';')
    .find(part => part.trim().startsWith(`--color-${name}:`));
  if (line === undefined) throw new Error(`No --color-${name} in theme.css`);
  return line.slice(line.indexOf(':') + 1).trim();
}

/** The colour a class such as `text-icon` gives, worked out as a browser does. */
function colour(name: string, palette: Palette): Rgb {
  const value = declared(name);
  const own = (key: string): Rgb => {
    if (key === 'on-accent') {
      return parsed(palette === THEME.light ? '#ffffff' : palette.paper);
    }
    const hex = Object.entries(palette).find(([known]) => known === key)?.[1];
    if (hex === undefined) throw new Error(`No palette colour ${key}`);
    return parsed(hex);
  };
  const plain = /^var\(--([a-z-]+)\)$/.exec(value)?.[1];
  if (plain !== undefined) return own(plain);
  const mix =
    /^color-mix\(in srgb, var\(--([a-z-]+)\) (\d+)%, var\(--([a-z-]+)\)\)$/.exec(
      value
    );
  if (mix === null) throw new Error(`Cannot read --color-${name}: ${value}`);
  return mixed(own(mix[1] ?? ''), Number(mix[2]) / 100, own(mix[3] ?? ''));
}

function luminance(rgb: Rgb): number {
  const [red, green, blue] = rgb.map(channel => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
}

function contrast(one: Rgb, other: Rgb): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort(
    (a, b) => b - a
  );
  return (light + 0.05) / (dark + 0.05);
}

/** Every theme and ground on which `name` misses `minimum`. */
function misses(name: string, minimum: number): readonly string[] {
  return MODES.flatMap(mode =>
    GROUNDS.flatMap(ground => {
      const ratio = contrast(
        colour(name, THEME[mode]),
        colour(ground, THEME[mode])
      );
      return ratio < minimum
        ? [`${name} on ${ground}, ${mode}: ${ratio.toFixed(2)}`]
        : [];
    })
  );
}

/** The label's contrast with the button's fill, at rest or under the pointer. */
function buttonMisses(
  variant: 'default' | 'destructive',
  hovered: boolean
): readonly string[] {
  const markup = renderToStaticMarkup(<Button variant={variant}>Go</Button>);
  const classes = (/class="([^"]*)"/.exec(markup)?.[1] ?? '').split(' ');
  const drawn = (
    property: 'bg' | 'text'
  ): {name: string; share: number} | undefined => {
    const prefixes = hovered
      ? [`hover:${property}-`, `${property}-`]
      : [`${property}-`];
    for (const prefix of prefixes) {
      for (const name of classes.filter(known => known.startsWith(prefix))) {
        const [token = '', share = '100'] = name
          .slice(prefix.length)
          .split('/');
        if (styles.includes(`--color-${token}:`)) {
          return {name: token, share: Number(share) / 100};
        }
      }
    }
    return undefined;
  };
  const fill = drawn('bg');
  const label = drawn('text');
  if (fill === undefined || label === undefined) {
    throw new Error(`No fill or label colour in: ${classes.join(' ')}`);
  }
  return MODES.flatMap(mode =>
    GROUNDS.flatMap(ground => {
      const palette = THEME[mode];
      const ratio = contrast(
        colour(label.name, palette),
        mixed(colour(fill.name, palette), fill.share, colour(ground, palette))
      );
      return ratio < TEXT_MINIMUM
        ? [`${variant} on ${ground}, ${mode}: ${ratio.toFixed(2)}`]
        : [];
    })
  );
}

/**
 * What a control lacks of the kit's focus mark: a line two pixels wide, two
 * pixels off its edge so that what is around it is on both its sides, whose
 * colour stands out from that. A faint ring, or an edge in the control's own
 * colour, is no mark.
 */
function focusMisses(control: ReactElement): readonly string[] {
  const markup = renderToStaticMarkup(control);
  const classes = [...markup.matchAll(/class="([^"]*)"/g)]
    .map(match => (match[1] ?? '').split(' '))
    .find(names => names.some(name => name.startsWith('focus-visible:')));
  if (classes === undefined) return ['no focus mark'];
  const lacks = [
    'focus-visible:outline-2',
    'focus-visible:outline-offset-2',
  ].filter(name => !classes.includes(name));
  // It would take the line away, whatever its width is.
  const without = classes.filter(name => /(^|:)outline-none$/.test(name));
  const token = classes
    .map(name => /^(?:focus-visible:)?outline-([a-z-]+)$/.exec(name)?.[1])
    .find(name => name !== undefined && styles.includes(`--color-${name}:`));
  return [
    ...lacks.map(name => `lacks ${name}`),
    ...without.map(name => `has ${name}`),
    ...(token === undefined
      ? ['no colour of its own']
      : misses(token, MARK_MINIMUM)),
  ];
}

describe('contrast in both themes, on the page and on a card', () => {
  it('works a ratio out as WCAG does', () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrast(parsed('#767676'), [255, 255, 255])).toBeCloseTo(4.54, 2);
  });

  it('shows the edge of a field', () => {
    expect(misses('input', MARK_MINIMUM)).toEqual([]);
  });

  it('shows a resting icon', () => {
    expect(misses('icon', MARK_MINIMUM)).toEqual([]);
  });

  it('draws no part of the kit in the unlit colour, which is too faint for an icon', () => {
    const folder = new URL('./', import.meta.url);
    const faint = fs
      .readdirSync(folder)
      .filter(name => name.endsWith('.tsx') && !name.endsWith('.test.tsx'))
      .filter(name =>
        fs.readFileSync(new URL(name, folder), 'utf8').includes('text-unlit')
      );
    expect(faint).toEqual([]);
  });

  it('keeps a main button’s label readable, also under the pointer', () => {
    expect(buttonMisses('default', false)).toEqual([]);
    expect(buttonMisses('default', true)).toEqual([]);
  });

  it('keeps a destructive button’s label readable', () => {
    expect(buttonMisses('destructive', false)).toEqual([]);
  });

  it('keeps a destructive button’s label readable under the pointer', () => {
    expect(buttonMisses('destructive', true)).toEqual([]);
  });

  it.each(BUTTON_VARIANTS)(
    'marks the focus of a button drawn as %s with a line that stands out',
    variant => {
      expect(focusMisses(<Button variant={variant}>Go</Button>)).toEqual([]);
      expect(
        focusMisses(
          <ButtonLink variant={variant} href="#go">
            Go
          </ButtonLink>
        )
      ).toEqual([]);
    }
  );

  it.each([
    ['a field', <Input key="field" aria-label="Name" aria-invalid />],
    ['a long field', <Textarea key="long" aria-label="Text" aria-invalid />],
    [
      'a list to choose from',
      <Select
        key="list"
        aria-label="Kind"
        choices={[{value: 'one', label: 'One'}]}
        value="one"
        onChoose={() => undefined}
      />,
    ],
  ] as const)(
    'marks the focus of %s with that line too, which its red edge for a mistake does not replace',
    (_name, control) => {
      expect(focusMisses(control)).toEqual([]);
    }
  );
});
