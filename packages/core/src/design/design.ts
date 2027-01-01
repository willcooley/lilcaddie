import type {Colour} from './colour.js';

/** The theme's file, at the root of a repository. */
export const DESIGN_FILE = 'DESIGN.md';

/** What fails a theme. */
export const DESIGN_PROBLEMS = [
  'design/unreadable',
  'design/twice',
  'design/yaml-feature',
  'design/reference',
  'design/value',
  'design/modes',
  'design/minimum',
  'design/contrast',
  'design/see-through',
  'design/tailwind',
] as const;
export type DesignProblem = (typeof DESIGN_PROBLEMS)[number];

/** What is said of a theme and never fails it. */
export const DESIGN_NOTES = [
  'design/unknown',
  'design/unpaired',
  'design/unused',
  'design/order',
  'design/beyond-screen',
] as const;
export type DesignNote = (typeof DESIGN_NOTES)[number];

export interface DesignFinding<Rule extends string> {
  readonly rule: Rule;
  /** Where in the file, counted from 1; null for what is missing from all of it. */
  readonly line: number | null;
  /** The token or section it is about, as `colors.light.primary`; empty for the file. */
  readonly about: string;
  readonly message: string;
}

export type Problem = DesignFinding<DesignProblem>;
export type Note = DesignFinding<DesignNote>;

export const SECTION_KEYS = [
  'colors',
  'typography',
  'rounded',
  'spacing',
  'motion',
  'components',
] as const;

export type SectionKey = (typeof SECTION_KEYS)[number];

export const TOP_KEYS = [
  'version',
  'name',
  'description',
  'omitted',
  ...SECTION_KEYS,
] as const;

export const TYPOGRAPHY_PROPERTIES = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'letterSpacing',
  'fontFeature',
  'fontVariation',
] as const;
export type TypographyProperty = (typeof TYPOGRAPHY_PROPERTIES)[number];

export const MOTION_PROPERTIES = [
  'duration',
  'delay',
  'timingFunction',
] as const;
export type MotionProperty = (typeof MOTION_PROPERTIES)[number];

export const COMPONENT_COLOURS = ['backgroundColor', 'textColor'] as const;
export const COMPONENT_SIZES = [
  'rounded',
  'padding',
  'size',
  'height',
  'width',
] as const;
export const COMPONENT_PROPERTIES = [
  ...COMPONENT_COLOURS,
  'typography',
  ...COMPONENT_SIZES,
] as const;
export type ComponentSize = (typeof COMPONENT_SIZES)[number];

export const MODES = ['light', 'dark'] as const;
export type Mode = (typeof MODES)[number];

/** A colour as the file has it, a reference followed to its end, and what that is on a screen. */
export interface Shade {
  readonly written: string;
  readonly colour: Colour;
}

export type Shades = Readonly<Record<Mode, Shade>>;

export interface ColourToken {
  readonly line: number;
  /** What it is in each mode. A colour of the `light` group is, in dark, the one of that name in `dark`. */
  readonly shades: Shades;
}

/** A corner or a spacing. */
export interface Measure {
  readonly line: number;
  readonly value: string;
}

export interface Style {
  readonly line: number;
  readonly properties: Readonly<Partial<Record<TypographyProperty, string>>>;
}

export interface Motion {
  readonly line: number;
  readonly properties: Readonly<Partial<Record<MotionProperty, string>>>;
}

export interface Component {
  readonly line: number;
  readonly background: Shades | null;
  readonly text: Shades | null;
  readonly style: Style | null;
  readonly sizes: Readonly<Partial<Record<ComponentSize, string>>>;
}

/** A theme that could be read: every value is of its kind, and every reference followed. */
export interface Design {
  readonly name: string | null;
  /** Whether it has a look for light and one for dark. */
  readonly dual: boolean;
  /** By name, a group's name first: `light.primary`. */
  readonly colours: ReadonlyMap<string, ColourToken>;
  readonly typography: ReadonlyMap<string, Style>;
  readonly rounded: ReadonlyMap<string, Measure>;
  readonly spacing: ReadonlyMap<string, Measure>;
  readonly motion: ReadonlyMap<string, Motion>;
  readonly components: ReadonlyMap<string, Component>;
  /** The colours another token or a component names. */
  readonly named: ReadonlySet<string>;
}

export type DesignReading =
  | {
      readonly ok: true;
      readonly design: Design;
      readonly notes: readonly Note[];
    }
  | {
      readonly ok: false;
      readonly problems: readonly Problem[];
      readonly notes: readonly Note[];
    };
