import {namedFew} from '@lilcaddie/shared';

import {contrast} from './colour.js';
import {
  MODES,
  type Component,
  type Design,
  type Note,
  type Problem,
  type Shades,
  type Style,
} from './design.js';
import {parseSize, pixelsOf} from './values.js';

/** WCAG 2.2, success criterion 1.4.3 (level AA): the least contrast of text, and of large text. */
export const LEAST_CONTRAST = 4.5;
export const LEAST_CONTRAST_LARGE = 3;
/** Large text in WCAG's sense, 18 point or 14 point bold, in CSS pixels. */
const LARGE_PX = 24;
const LARGE_BOLD_PX = 18.66;
const BOLD = 700;

const NEEDED_COLOURS = ['primary', 'surface', 'on-surface'] as const;
const ON = 'on-';
const MAX_NAMES_SHOWN = 8;

function isLarge(style: Style | null): boolean {
  const size = parseSize(style?.properties.fontSize ?? '');
  const pixels = size === null ? null : pixelsOf(size);
  if (pixels === null) return false;
  const weight = Number(style?.properties.fontWeight ?? 0);
  return pixels >= LARGE_PX || (pixels >= LARGE_BOLD_PX && weight >= BOLD);
}

/** A ratio with two decimals, never rounded up to the one it misses. */
function ratioText(ratio: number): string {
  return (Math.floor(ratio * 100) / 100).toFixed(2);
}

function pairProblems(
  about: string,
  line: number,
  text: Shades,
  background: Shades,
  least: number,
  dual: boolean
): readonly Problem[] {
  const seen = new Set<string>();
  return MODES.slice(0, dual ? MODES.length : 1).flatMap(
    (mode): readonly Problem[] => {
      const [front, back] = [text[mode], background[mode]];
      const pair = `${front.written} on ${back.written}`;
      // Colours that both looks share are one pair, and one problem.
      if (seen.has(pair)) return [];
      seen.add(pair);
      const where = dual ? ` in ${mode}` : '';
      if (front.colour.alpha < 1 || back.colour.alpha < 1) {
        return [
          {
            rule: 'design/see-through',
            line,
            about,
            message: `The text and its background are ${pair}${where}, and what lies behind a see-through colour is not known here. Give both a solid colour, or leave backgroundColor out where there is none.`,
          },
        ];
      }
      const ratio = contrast(front.colour, back.colour);
      if (ratio >= least) return [];
      return [
        {
          rule: 'design/contrast',
          line,
          about,
          message: `The text is ${pair}${where}: ${ratioText(ratio)} to 1, and WCAG 2.2 (1.4.3, AA) asks for at least ${least} to 1.`,
        },
      ];
    }
  );
}

function missing(design: Design): readonly Problem[] {
  const groups = design.dual ? ['light.', ''] : [''];
  const lost = NEEDED_COLOURS.filter(
    name => !groups.some(group => design.colours.has(`${group}${name}`))
  );
  const problems: Problem[] = [];
  if (lost.length > 0) {
    problems.push({
      rule: 'design/minimum',
      line: null,
      about: 'colors',
      message: `There is no colour ${lost.join(', ')}${design.dual ? ', in the light and dark groups or beside them' : ''}. A theme has at least ${NEEDED_COLOURS.join(', ')}.`,
    });
  }
  if (design.typography.size === 0) {
    problems.push({
      rule: 'design/minimum',
      line: null,
      about: 'typography',
      message:
        'A theme has at least one text style, with its fontFamily and fontSize.',
    });
  }
  return problems;
}

function unpaired(name: string, component: Component): readonly Note[] {
  const {text, background} = component;
  if ((text === null) === (background === null)) return [];
  const [has, lacks] =
    text === null
      ? ['backgroundColor', 'textColor']
      : ['textColor', 'backgroundColor'];
  return [
    {
      rule: 'design/unpaired',
      line: component.line,
      about: `components.${name}`,
      message: `It has a ${has} and no ${lacks}, so the contrast of its text was not checked.`,
    },
  ];
}

/** Judges a theme that could be read: what every theme needs, the contrast of its text, and what is worth a look. */
export function judgeDesign(design: Design): {
  readonly problems: readonly Problem[];
  readonly notes: readonly Note[];
} {
  const problems: Problem[] = [...missing(design)];
  const notes: Note[] = [];
  const paired = new Set<string>();
  for (const [name, token] of design.colours) {
    // The dark group is judged with the light one, name by name.
    if (design.dual && name.startsWith('dark.')) continue;
    const parts = name.split('.');
    const last = parts.pop() ?? '';
    if (!last.startsWith(ON)) continue;
    const base = last.slice(ON.length);
    // A pair may be split between the groups and what both looks share.
    const groundName = [
      [...parts, base].join('.'),
      base,
      ...(design.dual ? [`light.${base}`] : []),
    ].find(candidate => design.colours.has(candidate));
    const ground = design.colours.get(groundName ?? '');
    if (groundName === undefined || ground === undefined) {
      notes.push({
        rule: 'design/unpaired',
        line: token.line,
        about: `colors.${name}`,
        message: `There is no colour ${base} for it to stand on, so its contrast was not checked.`,
      });
      continue;
    }
    paired.add(name).add(groundName);
    problems.push(
      ...pairProblems(
        `colors.${name}`,
        token.line,
        token.shades,
        ground.shades,
        LEAST_CONTRAST,
        design.dual
      )
    );
  }
  for (const [name, component] of design.components) {
    notes.push(...unpaired(name, component));
    const {text, background, style} = component;
    if (text === null || background === null) continue;
    problems.push(
      ...pairProblems(
        `components.${name}`,
        component.line,
        text,
        background,
        isLarge(style) ? LEAST_CONTRAST_LARGE : LEAST_CONTRAST,
        design.dual
      )
    );
  }
  for (const [name, {line, shades}] of design.colours) {
    if (!shades.light.colour.beyondScreen) continue;
    notes.push({
      rule: 'design/beyond-screen',
      line,
      about: `colors.${name}`,
      message: `${shades.light.written} is more vivid than an ordinary screen shows. Its contrast was worked out from the nearest colour one can.`,
    });
  }
  if (design.components.size > 0) {
    const idle = [...design.colours.keys()].filter(
      name =>
        !(design.dual && name.startsWith('dark.')) &&
        !design.named.has(name) &&
        !paired.has(name)
    );
    const [first] = idle;
    if (first !== undefined) {
      notes.push({
        rule: 'design/unused',
        line: design.colours.get(first)?.line ?? null,
        about: 'colors',
        message: `No component or other colour uses ${namedFew(idle, MAX_NAMES_SHOWN)}.`,
      });
    }
  }
  return {problems, notes};
}
