import {lf, stripBom} from '@lilcaddie/shared';

import {nearest} from '../loop/explain.js';
import {blocksOf} from './blocks.js';
import {COLOUR_FORMS, parseColour} from './colour.js';
import {cssName} from './css_names.js';
import {
  COMPONENT_COLOURS,
  COMPONENT_PROPERTIES,
  COMPONENT_SIZES,
  MOTION_PROPERTIES,
  TOP_KEYS,
  TYPOGRAPHY_PROPERTIES,
  type ColourToken,
  type Component,
  type DesignReading,
  type Measure,
  type Mode,
  type Motion,
  type Note,
  type Problem,
  type SectionKey,
  type Shade,
  type Shades,
  type Style,
} from './design.js';
import {
  MOTION_VALUES,
  SIZE_VALUE,
  TYPOGRAPHY_VALUES,
  isCount,
} from './values.js';
import {fieldsOf, shown, type Field, type Value} from './yaml_tree.js';

const REFERENCE = /^\{([^{}]*)\}$/;
const NAME = /^[A-Za-z0-9_-]+$/;
const MAX_COLOUR_CHARS = 100;
const NO_COLOUR = 'transparent';
/** The most references followed from one value to the next, as the format has it. */
const MAX_TRAIL = 10;
/** Near names are looked for this often in one file: each look compares with every token. */
const MAX_SUGGESTIONS = 20;

/** What a value is, and so what may refer to it. */
type Kind =
  | 'colour'
  | 'size'
  | 'count'
  | 'style'
  | (typeof TYPOGRAPHY_PROPERTIES)[number]
  | (typeof MOTION_PROPERTIES)[number];

interface Token {
  /** Its whole path, as a reference names it: `colors.light.primary`. */
  readonly path: string;
  readonly line: number;
  readonly kind: Kind;
  readonly text: string;
}

/** What a place takes: the kinds a reference there may lead to, and the value itself. */
interface Place {
  readonly kinds: readonly Kind[];
  readonly holds: (text: string) => boolean;
  readonly wanted: string;
}

const SIZE_KINDS: readonly Kind[] = [
  'size',
  'fontSize',
  'lineHeight',
  'letterSpacing',
];
const COLOUR_PLACE: Place = {
  kinds: ['colour'],
  holds: text => text.length <= MAX_COLOUR_CHARS && parseColour(text) !== null,
  wanted: `a colour written as ${COLOUR_FORMS}`,
};
const SIZE_PLACE: Place = {kinds: SIZE_KINDS, ...SIZE_VALUE};

const LIGHT = 'colors.light.';
const DARK = 'colors.dark.';

function isOneOf<T extends string>(
  names: readonly T[],
  name: string
): name is T {
  return (names as readonly string[]).includes(name);
}

/** The reading of one file: what is declared, what is wrong, and which tokens are wrong already. */
class Reader {
  readonly problems: Problem[] = [];
  readonly notes: Note[] = [];
  readonly tokens = new Map<string, Token>();
  readonly groups = new Set<string>();
  /** The line of every value in a section, one that could not be read included. */
  readonly leaves = new Map<string, number>();
  /** Tokens a problem was given for: what refers to one is not a second problem. */
  readonly bad = new Set<string>();
  readonly named = new Set<string>();
  private suggestions = 0;

  problem(
    rule: Problem['rule'],
    line: number,
    about: string,
    message: string
  ): void {
    this.problems.push({rule, line, about, message});
  }

  note(rule: Note['rule'], line: number, about: string, message: string): void {
    this.notes.push({rule, line, about, message});
  }

  /** A field's text, or null with the problem said. */
  textOf(field: Field, path: string, wanted: string): string | null {
    const {value} = field;
    switch (value.kind) {
      case 'text':
        return value.text;
      case 'refused':
        break;
      case 'empty':
        this.problem(
          'design/value',
          field.line,
          path,
          `It holds nothing, and needs ${wanted}. If it looks filled in, put quotes round the value: in YAML a # after a space begins a comment.`
        );
        break;
      case 'map':
      case 'list':
        this.problem(
          'design/value',
          field.line,
          path,
          `It holds a ${value.kind === 'map' ? 'group' : 'list'}, and needs ${wanted}.`
        );
        break;
    }
    this.bad.add(path);
    return null;
  }

  isName(field: Field, path: string): boolean {
    if (NAME.test(field.name)) return true;
    this.problem(
      'design/value',
      field.line,
      path,
      'A name takes letters, digits, - and _, and nothing else. A dot would read as a group in a reference.'
    );
    this.bad.add(path);
    return false;
  }

  /** The fields of a section or a group, or none with the problem said. */
  fieldsIn(value: Value, line: number, path: string): readonly Field[] {
    if (value.kind === 'refused') return [];
    if (value.kind === 'map' && value.fields.length > 0) return value.fields;
    this.problem(
      'design/value',
      line,
      path,
      'It needs names under it, each with a value. Leave it out where there is nothing to say.'
    );
    this.bad.add(path);
    return [];
  }

  declare(token: Token): void {
    this.tokens.set(token.path, token);
  }

  /**
   * The value that `text` at a place comes to, each reference followed. Null where it comes to none; the problem is
   * then said once, at the token that has it.
   */
  follow(
    text: string,
    place: Place,
    from: {readonly path: string; readonly line: number},
    mode: Mode,
    dual: boolean
  ): string | null {
    const trail = new Set<string>([from.path]);
    let current = text;
    let holder = from.path;
    for (;;) {
      const reference = REFERENCE.exec(current)?.[1];
      if (reference === undefined) {
        if (place.holds(current)) return current;
        this.wrong(from, trail.size > 1, text, current, place);
        return null;
      }
      const direct = trail.size === 1;
      // In dark, what stands outside both groups and names a light colour means the dark one of that name.
      const turned =
        dual &&
        mode === 'dark' &&
        !holder.startsWith(LIGHT) &&
        !holder.startsWith(DARK) &&
        reference.startsWith(LIGHT)
          ? `${DARK}${reference.slice(LIGHT.length)}`
          : reference;
      const target = this.tokens.get(turned);
      if (target === undefined) {
        // The names the two groups do not share are a problem of their own.
        if (direct && turned === reference) this.leadsNowhere(from, reference);
        return null;
      }
      if (!place.kinds.includes(target.kind)) {
        if (direct) {
          this.problem(
            'design/reference',
            from.line,
            from.path,
            `${shown(text)} does not lead to what belongs here, which is ${place.wanted}.`
          );
        }
        return null;
      }
      if (trail.has(turned)) {
        if (turned === from.path) {
          this.problem(
            'design/reference',
            from.line,
            from.path,
            `${shown(text)} leads back to itself. Give one of them a value.`
          );
        }
        return null;
      }
      this.named.add(turned);
      if (this.bad.has(turned)) return null;
      if (trail.size > MAX_TRAIL) {
        this.problem(
          'design/reference',
          from.line,
          from.path,
          `${shown(text)} goes through more than ${MAX_TRAIL} others to its value. Refer to something nearer it.`
        );
        return null;
      }
      trail.add(turned);
      holder = turned;
      current = target.text;
    }
  }

  private wrong(
    from: {readonly path: string; readonly line: number},
    referred: boolean,
    text: string,
    value: string,
    place: Place
  ): void {
    this.problem(
      referred ? 'design/reference' : 'design/value',
      from.line,
      from.path,
      referred
        ? `${shown(text)} comes to ${shown(value)}, and this needs ${place.wanted}.`
        : value === NO_COLOUR && place === COLOUR_PLACE
          ? `${shown(value)} is no colour. Leave this line out where nothing is painted.`
          : `${shown(value)} is not ${place.wanted}.`
    );
    this.bad.add(from.path);
  }

  leadsNowhere(
    from: {readonly path: string; readonly line: number},
    reference: string
  ): void {
    // The token is there and wrong, which is said of it.
    if (this.bad.has(reference)) return;
    this.suggestions += 1;
    const near =
      this.suggestions > MAX_SUGGESTIONS
        ? undefined
        : nearest(reference, [...this.tokens.keys()]);
    this.problem(
      'design/reference',
      from.line,
      from.path,
      this.groups.has(reference)
        ? `{${reference}} is a group. Name one value in it.`
        : `${shown(`{${reference}}`)} names nothing in this file.${near === undefined ? '' : ` Did you mean {${near}}?`}`
    );
  }
}

/** Every value of a section that may hold groups, each under its flattened name. */
function leavesOf(
  reader: Reader,
  fields: readonly Field[],
  prefix: string,
  isGroup: (value: Value) => boolean
): ReadonlyArray<{readonly path: string; readonly field: Field}> {
  return fields.flatMap(field => {
    const path = `${prefix}.${field.name}`;
    if (!reader.isName(field, path)) return [];
    if (!isGroup(field.value)) {
      reader.leaves.set(path, field.line);
      return [{path, field}];
    }
    reader.groups.add(path);
    return leavesOf(
      reader,
      reader.fieldsIn(field.value, field.line, path),
      path,
      isGroup
    );
  });
}

const isMapping = (value: Value): boolean => value.kind === 'map';

/** Whether a mapping in `typography` is a group of styles: nothing in it is a property, and all of it is mappings. */
function isStyleGroup(value: Value): boolean {
  return (
    value.kind === 'map' &&
    value.fields.length > 0 &&
    value.fields.every(
      field =>
        field.value.kind === 'map' &&
        !isOneOf(TYPOGRAPHY_PROPERTIES, field.name)
    )
  );
}

/** Says that the format does not list a name: a note and no problem, since the format lets others add their own. */
function noteUnknown(
  reader: Reader,
  field: Field,
  path: string,
  known: readonly string[]
): void {
  const near = nearest(field.name, known);
  reader.note(
    'design/unknown',
    field.line,
    path,
    `The format has no such name here, so nothing checks it or puts it in the CSS.${near === undefined ? '' : ` Did you mean ${near}?`}`
  );
}

/** The fields of a mapping that are its known properties, each other one noted. */
function propertiesOf<T extends string>(
  reader: Reader,
  field: Field,
  path: string,
  known: readonly T[]
): ReadonlyArray<{readonly name: T; readonly field: Field}> {
  return reader.fieldsIn(field.value, field.line, path).flatMap(inner => {
    if (isOneOf(known, inner.name)) return [{name: inner.name, field: inner}];
    noteUnknown(reader, inner, `${path}.${inner.name}`, known);
    return [];
  });
}

/** The names of two values that are one in CSS, as `brand-soft` and the `soft` of a group `brand`. */
function refuseSameCss(reader: Reader): void {
  const seen = new Map<string, Token>();
  for (const token of reader.tokens.values()) {
    // The dark group shares its names with the light one, and is meant to.
    if (token.path.startsWith(DARK)) continue;
    const name = cssName(token.path)?.toLowerCase();
    if (name === undefined) continue;
    const earlier = seen.get(name);
    if (earlier === undefined) {
      seen.set(name, token);
      continue;
    }
    reader.problem(
      'design/twice',
      token.line,
      token.path,
      `In CSS its name is the same as that of ${earlier.path}, on line ${earlier.line}. Rename one.`
    );
  }
}

/** The colour groups of a file: whether it has a look for each mode, and what one group has that the other does not. */
function readModes(reader: Reader, colours: Field | undefined): boolean {
  if (colours?.value.kind !== 'map') return false;
  const {fields} = colours.value;
  const [light, dark] = (['light', 'dark'] as const).map(mode =>
    fields.find(field => field.name === mode && field.value.kind === 'map')
  );
  for (const field of fields) {
    if (field.value.kind !== 'map') continue;
    const names = field.value.fields.map(inner => inner.name).sort();
    if (names.length === 2 && names[0] === 'dark' && names[1] === 'light') {
      reader.problem(
        'design/modes',
        field.line,
        `colors.${field.name}`,
        `The two looks are two groups, each with every colour: colors.light.${field.name} and colors.dark.${field.name}.`
      );
    }
  }
  const only = light ?? dark;
  if (only === undefined) return false;
  if (light === undefined || dark === undefined) {
    const missing = light === undefined ? 'light' : 'dark';
    reader.problem(
      'design/modes',
      only.line,
      `colors.${only.name}`,
      `There is no colors.${missing} beside it. Add one with the same names, or take the group away for a theme with one look.`
    );
    return false;
  }
  const namesIn = (prefix: string): ReadonlyMap<string, number> =>
    new Map(
      [...reader.leaves]
        .filter(([path]) => path.startsWith(prefix))
        .map(([path, line]) => [path.slice(prefix.length), line])
    );
  const inLight = namesIn(LIGHT);
  const inDark = namesIn(DARK);
  for (const [mine, theirs, here, there] of [
    [inLight, inDark, 'light', 'dark'],
    [inDark, inLight, 'dark', 'light'],
  ] as const) {
    for (const [name, line] of mine) {
      if (theirs.has(name)) continue;
      reader.problem(
        'design/modes',
        line,
        `colors.${here}.${name}`,
        `colors.${there} has no ${name}. Both hold the same names.`
      );
    }
  }
  return true;
}

function shadesAt(
  reader: Reader,
  text: string,
  from: {readonly path: string; readonly line: number},
  dual: boolean
): Shades | null {
  const shade = (mode: Mode): Shade | null => {
    const written = reader.follow(text, COLOUR_PLACE, from, mode, dual);
    const colour = written === null ? null : parseColour(written);
    return written === null || colour === null ? null : {written, colour};
  };
  const light = shade('light');
  if (light === null) return null;
  const dark = dual ? shade('dark') : light;
  return dark === null ? null : {light, dark};
}

function readComponent(
  reader: Reader,
  field: Field,
  path: string,
  typography: ReadonlyMap<string, Style>,
  dual: boolean
): Component {
  const shades = new Map<string, Shades | null>();
  const sizes: Partial<Record<(typeof COMPONENT_SIZES)[number], string>> = {};
  let style: Style | null = null;
  for (const inner of reader.fieldsIn(field.value, field.line, path)) {
    const at = {path: `${path}.${inner.name}`, line: inner.line};
    if (isOneOf(COMPONENT_COLOURS, inner.name)) {
      const text = reader.textOf(inner, at.path, COLOUR_PLACE.wanted);
      if (text !== null)
        shades.set(inner.name, shadesAt(reader, text, at, dual));
    } else if (isOneOf(COMPONENT_SIZES, inner.name)) {
      const text = reader.textOf(inner, at.path, SIZE_PLACE.wanted);
      if (text === null) continue;
      const size = reader.follow(text, SIZE_PLACE, at, 'light', dual);
      if (size !== null) sizes[inner.name] = size;
    } else if (inner.name === 'typography') {
      const wanted = 'a style of this file, as "{typography.body-md}"';
      const text = reader.textOf(inner, at.path, wanted);
      if (text === null) continue;
      const name = REFERENCE.exec(text)?.[1];
      if (name === undefined) {
        reader.problem(
          'design/value',
          at.line,
          at.path,
          `${shown(text)} is not ${wanted}.`
        );
        continue;
      }
      reader.follow(
        text,
        {kinds: ['style'], holds: () => true, wanted},
        at,
        'light',
        dual
      );
      style = typography.get(name.slice('typography.'.length)) ?? null;
    } else {
      readUnknown(reader, inner, at.path);
    }
  }
  return {
    line: field.line,
    background: shades.get('backgroundColor') ?? null,
    text: shades.get('textColor') ?? null,
    style,
    sizes,
  };
}

/** A property the format does not list may stand; a reference in it has to lead somewhere all the same. */
function readUnknown(reader: Reader, field: Field, path: string): void {
  const reference =
    field.value.kind === 'text'
      ? REFERENCE.exec(field.value.text)?.[1]
      : undefined;
  if (reference !== undefined) {
    if (!reader.tokens.has(reference)) {
      reader.leadsNowhere({path, line: field.line}, reference);
      return;
    }
    reader.named.add(reference);
  }
  noteUnknown(reader, field, path, COMPONENT_PROPERTIES);
}

/** Every top-level key of the file, from all its blocks, each once. */
function topFields(reader: Reader, text: string): ReadonlyMap<string, Field> {
  const found = blocksOf(text);
  reader.problems.push(...found.problems);
  reader.notes.push(...found.notes);
  const top = new Map<string, Field>();
  for (const block of found.blocks) {
    const {fields, problems} = fieldsOf(block);
    reader.problems.push(...problems);
    for (const field of fields) {
      const earlier = top.get(field.name);
      if (earlier === undefined) {
        top.set(field.name, field);
        continue;
      }
      reader.problem(
        'design/twice',
        field.line,
        field.name,
        `It is defined already, on line ${earlier.line}. Join the two.`
      );
    }
  }
  if (top.size === 0 && reader.problems.length === 0) {
    reader.problem(
      'design/unreadable',
      1,
      '',
      'There are no tokens in this file. They stand as YAML between two lines of ---, at the very start, or in blocks that begin with ```yaml.'
    );
  }
  for (const field of top.values()) {
    if (isOneOf(TOP_KEYS, field.name)) continue;
    noteUnknown(reader, field, field.name, TOP_KEYS);
  }
  return top;
}

/** Declares every value of the file, so that a reference may name one defined further down. */
function declareTokens(
  reader: Reader,
  top: ReadonlyMap<string, Field>
): {
  readonly styles: ReadonlyArray<{
    readonly path: string;
    readonly field: Field;
  }>;
  readonly motions: ReadonlyArray<{
    readonly path: string;
    readonly field: Field;
  }>;
} {
  const section = (name: SectionKey): readonly Field[] => {
    const field = top.get(name);
    if (field === undefined) return [];
    reader.groups.add(name);
    return reader.fieldsIn(field.value, field.line, name);
  };
  for (const [name, kind, wanted] of [
    ['colors', 'colour', COLOUR_PLACE.wanted],
    ['rounded', 'size', SIZE_PLACE.wanted],
    ['spacing', 'size', SIZE_PLACE.wanted],
  ] as const) {
    for (const {path, field} of leavesOf(
      reader,
      section(name),
      name,
      isMapping
    )) {
      const text = reader.textOf(field, path, wanted);
      if (text === null) continue;
      const counts = name === 'spacing' && isCount(text);
      reader.declare({
        path,
        line: field.line,
        kind: counts ? 'count' : kind,
        text,
      });
    }
  }
  const styles = leavesOf(
    reader,
    section('typography'),
    'typography',
    isStyleGroup
  );
  for (const {path, field} of styles) {
    reader.declare({path, line: field.line, kind: 'style', text: ''});
    for (const {name, field: inner} of propertiesOf(
      reader,
      field,
      path,
      TYPOGRAPHY_PROPERTIES
    )) {
      const at = `${path}.${name}`;
      const text = reader.textOf(inner, at, TYPOGRAPHY_VALUES[name].wanted);
      if (text !== null)
        reader.declare({path: at, line: inner.line, kind: name, text});
    }
  }
  const motions = leavesOf(reader, section('motion'), 'motion', () => false);
  for (const {path, field} of motions) {
    for (const {name, field: inner} of propertiesOf(
      reader,
      field,
      path,
      MOTION_PROPERTIES
    )) {
      const at = `${path}.${name}`;
      const text = reader.textOf(inner, at, MOTION_VALUES[name].wanted);
      if (text !== null)
        reader.declare({path: at, line: inner.line, kind: name, text});
    }
  }
  return {styles, motions};
}

function placeOf(token: Token): Place | null {
  const {kind} = token;
  if (kind === 'colour') return COLOUR_PLACE;
  if (kind === 'size') return SIZE_PLACE;
  if (kind === 'count' || kind === 'style') return null;
  if (isOneOf(MOTION_PROPERTIES, kind)) {
    const kinds: readonly Kind[] =
      kind === 'timingFunction' ? [kind] : ['duration', 'delay'];
    return {kinds, ...MOTION_VALUES[kind]};
  }
  const kinds = SIZE_KINDS.includes(kind) ? SIZE_KINDS : [kind];
  return {kinds, ...TYPOGRAPHY_VALUES[kind]};
}

/** Reads a design file. It opens nothing and runs nothing: `text` is all it knows. */
export function readDesign(text: string): DesignReading {
  const reader = new Reader();
  const top = topFields(reader, lf(stripBom(text)));
  const name = top.get('name');
  const title =
    name === undefined ? null : reader.textOf(name, 'name', 'a name');
  const {styles, motions} = declareTokens(reader, top);
  refuseSameCss(reader);
  const dual = readModes(reader, top.get('colors'));

  const values = new Map<string, string>();
  const colours = new Map<string, ColourToken>();
  // A value that is wrong by itself is said before those that refer to it, so that it is said once.
  const literalFirst = [...reader.tokens.values()].sort(
    (one, other) =>
      Number(REFERENCE.test(one.text)) - Number(REFERENCE.test(other.text))
  );
  for (const token of literalFirst) {
    const place = placeOf(token);
    if (place === null) continue;
    if (token.kind === 'colour') {
      const shades = shadesAt(reader, token.text, token, dual);
      if (shades !== null)
        colours.set(token.path.slice('colors.'.length), {
          line: token.line,
          shades,
        });
      continue;
    }
    const value = reader.follow(token.text, place, token, 'light', dual);
    if (value !== null) values.set(token.path, value);
  }

  const inOrder = new Map<string, ColourToken>();
  for (const [colour, token] of [...colours].sort(
    ([, one], [, other]) => one.line - other.line
  )) {
    const twin = colour.startsWith('light.')
      ? colours.get(`dark.${colour.slice('light.'.length)}`)
      : undefined;
    inOrder.set(
      colour,
      twin === undefined
        ? token
        : {
            line: token.line,
            shades: {light: token.shades.light, dark: twin.shades.dark},
          }
    );
  }

  const typography = new Map<string, Style>(
    styles.map(({path, field}) => [
      path.slice('typography.'.length),
      {
        line: field.line,
        properties: valuesUnder(values, path, TYPOGRAPHY_PROPERTIES),
      },
    ])
  );
  const motion = new Map<string, Motion>(
    motions.map(({path, field}) => [
      path.slice('motion.'.length),
      {
        line: field.line,
        properties: valuesUnder(values, path, MOTION_PROPERTIES),
      },
    ])
  );
  const components = new Map<string, Component>();
  const parts = top.get('components');
  if (parts !== undefined) {
    for (const field of reader.fieldsIn(
      parts.value,
      parts.line,
      'components'
    )) {
      const path = `components.${field.name}`;
      if (!reader.isName(field, path)) continue;
      components.set(
        field.name,
        readComponent(reader, field, path, typography, dual)
      );
    }
  }

  const {problems, notes} = reader;
  if (problems.length > 0) return {ok: false, problems, notes};
  return {
    ok: true,
    notes,
    design: {
      name: title,
      dual,
      colours: inOrder,
      typography,
      rounded: measuresIn(reader, values, 'rounded'),
      spacing: measuresIn(reader, values, 'spacing'),
      motion,
      components,
      named: new Set(
        [...reader.named]
          .filter(path => path.startsWith('colors.'))
          .map(path => path.slice('colors.'.length))
      ),
    },
  };
}

function valuesUnder<T extends string>(
  values: ReadonlyMap<string, string>,
  path: string,
  names: readonly T[]
): Readonly<Partial<Record<T, string>>> {
  const found: Partial<Record<T, string>> = {};
  for (const name of names) {
    const value = values.get(`${path}.${name}`);
    if (value !== undefined) found[name] = value;
  }
  return found;
}

/** The values of a section, in the order of the file. */
function measuresIn(
  reader: Reader,
  values: ReadonlyMap<string, string>,
  section: 'rounded' | 'spacing'
): ReadonlyMap<string, Measure> {
  const prefix = `${section}.`;
  const found = new Map<string, Measure>();
  for (const {path, line, kind, text} of reader.tokens.values()) {
    const value = kind === 'count' ? text : values.get(path);
    if (!path.startsWith(prefix) || value === undefined) continue;
    found.set(path.slice(prefix.length), {line, value});
  }
  return found;
}
