import type {Design, Problem} from './design.js';
import {cssWord} from './css_names.js';
import {isCount} from './values.js';

/**
 * Names a theme may not use with Tailwind, because a class it has already would come to mean something else: with a
 * spacing called `full`, `w-full` is no longer the whole width. `packages/viewer/src/theme_css.test.ts` finds them
 * in Tailwind itself, so a name missing here fails there.
 */
const SPACING =
  /^(?:auto|none|full|px|screen|min|max|fit|lh|reverse|3d|block|flex|grid|table|[dls]v[hw]|(?:x|y|z|s|e|bs|be)-(?:\d+|px|full|auto)|ring(?:-.*)?|shadow-.*)$/;
const COLOUR =
  /^(?:auto|none|initial|inset|hidden|solid|dashed|dotted|double|wavy|collapse|separate|from-font|fixed|local|scroll|contain|cover|center|(?:top|bottom)(?:-left|-right)?|left|right|start|end|justify|wrap|nowrap|balance|pretty|clip|ellipsis|base|xs|sm|lg|\d?xl|(?:radial|conic)(?:-.*)?|linear-.*|blend-.*|clip-.*|origin-.*|(?:no-)?repeat(?:-.*)?|spacing-.*|shadow-.*|offset-.*|[xy]-reverse|(?:x|y|t|r|b|l|s|e|bs|be)(?:-.*)?|\d+)$/;
const TEXT =
  /^(?:balance|center|clip|ellipsis|end|justify|left|nowrap|pretty|right|start|wrap|shadow(?:-.*)?|thin|extralight|light|normal|medium|semibold|bold|extrabold|black|weight-.*|stretch-.*|features-.*)$/;
const CORNER = /^(?:t|r|b|l|s|e|tl|tr|bl|br|ss|se|es|ee)(?:-.*)?$/;
const MOTION = /^(?:initial|linear)$/;
/** Tailwind takes two dashes in a name for the start of something else. */
const ODD_DASHES = /^-|--|-$/;

/** Spacings that would otherwise take the place of a width Tailwind has under the same name. */
export const TAILWIND_WIDTHS: ReadonlySet<string> = new Set([
  '3xs',
  '2xs',
  'xs',
  'sm',
  'md',
  'lg',
  'xl',
  '2xl',
  '3xl',
  '4xl',
  '5xl',
  '6xl',
  '7xl',
]);

/** What a theme names that Tailwind has another use for. */
export function tailwindClashes(design: Design): readonly Problem[] {
  const problems: Problem[] = [];
  const refuse = (
    section: string,
    names: Iterable<readonly [string, {readonly line: number}]>,
    taken: RegExp,
    why: string
  ): void => {
    for (const [name, {line}] of names) {
      const word =
        section === 'colors' ? cssWord(name) : name.replaceAll('.', '-');
      const odd = ODD_DASHES.test(word);
      if (!odd && !taken.test(word)) continue;
      problems.push({
        rule: 'design/tailwind',
        line,
        about: `${section}.${name}`,
        message: odd
          ? 'Tailwind makes no class from a name with two dashes together, or one at either end. Rename it.'
          : `Tailwind has classes that end in ${word} already, and this would change ${why}. Rename it.`,
      });
    }
  };
  // The dark group has the names of the light one.
  const colours = [...design.colours].filter(
    ([name]) => !(design.dual && name.startsWith('dark.'))
  );
  refuse('colors', colours, COLOUR, 'what they do');
  refuse('typography', design.typography, TEXT, 'what they do');
  refuse('rounded', design.rounded, CORNER, 'which corners they round');
  // A count makes no class, so its name takes none.
  const sizes = [...design.spacing].filter(([, {value}]) => !isCount(value));
  refuse('spacing', sizes, SPACING, 'the size they give');
  refuse('motion', design.motion, MOTION, 'what they do');

  const styles = new Set(
    [...design.typography.keys()].map(name => name.replaceAll('.', '-'))
  );
  for (const [name, {line}] of colours) {
    const word = cssWord(name);
    if (!styles.has(word)) continue;
    problems.push({
      rule: 'design/tailwind',
      line,
      about: `colors.${name}`,
      message: `A text style is called ${word} too, and text-${word} can be only one of them in Tailwind. Rename one.`,
    });
  }
  return problems;
}
