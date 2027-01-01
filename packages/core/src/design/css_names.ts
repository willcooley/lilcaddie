import {MODES} from './design.js';

/** The custom property each part of a text style becomes, after the style's name. Tailwind reads these names too. */
const TEXT_PARTS: Readonly<Record<string, readonly [string, string]>> = {
  fontFamily: ['--font-', ''],
  fontSize: ['--text-', ''],
  fontWeight: ['--text-', '--font-weight'],
  lineHeight: ['--text-', '--line-height'],
  letterSpacing: ['--text-', '--letter-spacing'],
  fontFeature: ['--font-', '--font-feature-settings'],
  fontVariation: ['--font-', '--font-variation-settings'],
};

const MOTION_PARTS: Readonly<Record<string, readonly [string, string]>> = {
  duration: ['--transition-duration-', ''],
  delay: ['--transition-delay-', ''],
  timingFunction: ['--ease-', ''],
};

const VALUE_PREFIXES: Readonly<Record<string, string>> = {
  colors: '--color-',
  rounded: '--radius-',
  spacing: '--spacing-',
};

/** A token's name as CSS has it: a group joined to what is in it, and no word of which look a colour belongs to. */
export function cssWord(name: string): string {
  const mode = MODES.find(one => name.startsWith(`${one}.`));
  return (mode === undefined ? name : name.slice(mode.length + 1)).replaceAll(
    '.',
    '-'
  );
}

/** The custom property of a value, from its whole path, as `typography.body-md.fontSize`. Null for what has none. */
export function cssName(path: string): string | null {
  const dot = path.indexOf('.');
  const section = path.slice(0, dot);
  const name = path.slice(dot + 1);
  const prefix = VALUE_PREFIXES[section];
  if (prefix !== undefined) {
    return `${prefix}${section === 'colors' ? cssWord(name) : name.replaceAll('.', '-')}`;
  }
  const parts =
    section === 'typography'
      ? TEXT_PARTS
      : section === 'motion'
        ? MOTION_PARTS
        : {};
  const last = name.lastIndexOf('.');
  const around = last === -1 ? undefined : parts[name.slice(last + 1)];
  return around === undefined
    ? null
    : `${around[0]}${name.slice(0, last).replaceAll('.', '-')}${around[1]}`;
}
