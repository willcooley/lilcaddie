import {cssName} from './css_names.js';
import {DESIGN_FILE, type Design} from './design.js';
import {TAILWIND_WIDTHS} from './tailwind.js';
import {isCount} from './values.js';

export const DESIGN_FORMATS = ['css', 'tailwind'] as const;
export type DesignFormat = (typeof DESIGN_FORMATS)[number];

/** How a theme file begins, and how one is known from a file a person wrote. */
export const THEME_HEADER = `/* Written by lilcaddie from ${DESIGN_FILE}. Do not edit it: change ${DESIGN_FILE} and run \`lilcaddie design build\`. */`;

/** What Tailwind looks a width up as before it looks among the spacings. */
const WIDTH_KEYS = ['width', 'min-width', 'max-width', 'flex-basis'] as const;

const INDENT = '  ';

interface Declarations {
  /** Everything, as it is in light or in a theme with one look. */
  readonly base: readonly string[];
  /** Counts, such as a number of columns, which are no size to make a class of. */
  readonly counts: readonly string[];
  /** The colours that are another in dark. */
  readonly dark: readonly string[];
}

function declare(path: string, value: string): string {
  const name = cssName(path);
  if (name === null) throw new Error(`${path} has no name in CSS.`);
  return `${name}: ${value};`;
}

function declarationsOf(design: Design): Declarations {
  const base: string[] = [];
  const counts: string[] = [];
  const dark: string[] = [];
  for (const [name, {shades}] of design.colours) {
    if (design.dual && name.startsWith('dark.')) continue;
    const path = `colors.${name}`;
    base.push(declare(path, shades.light.written));
    if (shades.dark.written !== shades.light.written) {
      dark.push(declare(path, shades.dark.written));
    }
  }
  for (const [section, values] of [
    ['typography', design.typography],
    ['motion', design.motion],
  ] as const) {
    for (const [name, {properties}] of values) {
      for (const [property, value] of Object.entries(properties)) {
        base.push(declare(`${section}.${name}.${property}`, value));
      }
    }
  }
  for (const [section, values] of [
    ['rounded', design.rounded],
    ['spacing', design.spacing],
  ] as const) {
    for (const [name, {value}] of values) {
      const into = section === 'spacing' && isCount(value) ? counts : base;
      into.push(declare(`${section}.${name}`, value));
    }
  }
  return {base, counts, dark};
}

/** Tailwind's own widths, under the names it looks at first: without them `max-w-sm` would be the spacing `sm`. */
function keptWidths(design: Design): readonly string[] {
  return [...design.spacing]
    .filter(([name, {value}]) => TAILWIND_WIDTHS.has(name) && !isCount(value))
    .flatMap(([name]) =>
      WIDTH_KEYS.map(key => `--${key}-${name}: var(--container-${name});`)
    );
}

function rule(selector: string, lines: readonly string[]): readonly string[] {
  return [`${selector} {`, ...lines.map(line => `${INDENT}${line}`), '}'];
}

/**
 * The theme as CSS. The same theme always gives the same text, which is how a file somebody edited is told from one
 * lilcaddie wrote.
 */
export function themeCss(design: Design, format: DesignFormat): string {
  const {base, counts, dark} = declarationsOf(design);
  const light = design.dual ? ['color-scheme: light;'] : [];
  const blocks: Array<readonly string[]> = [];
  if (format === 'tailwind') {
    blocks.push(rule('@theme static', [...base, ...keptWidths(design)]));
    const rest = [...light, ...counts];
    if (rest.length > 0) blocks.push(rule(':root', rest));
  } else {
    blocks.push(rule(':root', [...light, ...base, ...counts]));
  }
  if (design.dual) {
    const inDark = ['color-scheme: dark;', ...dark];
    blocks.push(
      rule(
        '@media (prefers-color-scheme: dark)',
        rule(':root:not([data-theme="light"])', inDark)
      ),
      rule(':root[data-theme="dark"]', inDark)
    );
  }
  return `${[THEME_HEADER, ...blocks.map(lines => lines.join('\n'))].join('\n\n')}\n`;
}
