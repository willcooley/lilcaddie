import {
  LineCounter,
  isAlias,
  isMap,
  isScalar,
  isSeq,
  parseDocument,
  type Node,
} from 'yaml';

import {seenLine, truncate} from '@lilcaddie/shared';

import type {YamlBlock} from './blocks.js';
import type {Problem} from './design.js';

/** The deepest the format lets tokens be nested. */
const MAX_DEPTH = 20;
const MAX_SHOWN_CHARS = 80;
const MERGE_KEY = '<<';

export type Value =
  | {readonly kind: 'map'; readonly fields: readonly Field[]}
  | {readonly kind: 'text'; readonly text: string}
  | {readonly kind: 'list'}
  | {readonly kind: 'empty'}
  /** A problem was given for it already. */
  | {readonly kind: 'refused'};

export interface Field {
  readonly name: string;
  readonly line: number;
  readonly value: Value;
}

const REFUSED: Value = {kind: 'refused'};

/** A piece of the file inside a message: one line, short, with nothing hidden in it. */
export function shown(text: string): string {
  return `"${truncate(seenLine(text), MAX_SHOWN_CHARS).replace(/\n/g, ' ')}"`;
}

/** What a scalar says: a number as the file writes it, so that 1.0 stays 1.0. */
function scalarText(value: unknown, source: string | undefined): string {
  return typeof value === 'string' ? value : (source ?? String(value));
}

/** A block's YAML as names, values and lines, and nothing else that YAML can do. */
export function fieldsOf(block: YamlBlock): {
  readonly fields: readonly Field[];
  readonly problems: readonly Problem[];
} {
  const problems: Problem[] = [];
  const lines = new LineCounter();
  const document = parseDocument(block.text, {
    version: '1.2',
    strict: true,
    // The package compares every key with every other; the walk below does it once for each.
    uniqueKeys: false,
    lineCounter: lines,
    prettyErrors: false,
    logLevel: 'error',
  });
  const lineAt = (offset: number | undefined): number =>
    lines.linePos(offset ?? 0).line + block.firstLine - 1;
  const add = (
    rule: Problem['rule'],
    line: number,
    about: string,
    message: string
  ): Value => {
    problems.push({rule, line, about, message});
    return REFUSED;
  };

  const [broken] = document.errors;
  if (broken !== undefined) {
    add(
      'design/unreadable',
      lineAt(broken.pos[0]),
      '',
      broken.code === 'RESOURCE_EXHAUSTION'
        ? 'The YAML is nested too deep to read.'
        : `The YAML cannot be read here: ${truncate(seenLine(broken.message), 200)}.`
    );
    return {fields: [], problems};
  }
  if (document.directives.yaml.explicit === true) {
    add(
      'design/yaml-feature',
      block.firstLine,
      '',
      'Take the %YAML line out: the file is read as YAML 1.2.'
    );
    return {fields: [], problems};
  }

  const valueOf = (
    node: Node | null,
    about: string,
    line: number,
    depth: number
  ): Value => {
    if (node === null) return {kind: 'empty'};
    if (isAlias(node) || node.anchor !== undefined) {
      return add(
        'design/yaml-feature',
        line,
        about,
        'A theme uses no anchors (&) or aliases (*). Write the value, or refer to it as in "{colors.primary}".'
      );
    }
    if (node.tag !== undefined) {
      return add(
        'design/yaml-feature',
        line,
        about,
        `A theme uses no YAML tags. Take ${shown(node.tag)} out.`
      );
    }
    if (isScalar(node)) {
      return node.value === null
        ? {kind: 'empty'}
        : {kind: 'text', text: scalarText(node.value, node.source)};
    }
    if (depth > MAX_DEPTH) {
      return add(
        'design/unreadable',
        line,
        about,
        `It is nested more than ${MAX_DEPTH} deep.`
      );
    }
    if (isSeq(node)) {
      for (const item of node.items) {
        const refused = valueOf(asNode(item), about, line, depth + 1);
        if (refused.kind === 'refused') return refused;
      }
      return {kind: 'list'};
    }
    if (!isMap(node)) {
      return add('design/value', line, about, 'This is not a value.');
    }
    const [only] = node.items;
    if (
      node.flow === true &&
      node.items.length === 1 &&
      only?.value === null &&
      isScalar(only.key)
    ) {
      return add(
        'design/value',
        line,
        about,
        `Put quotes round it, as in '{${scalarText(only.key.value, only.key.source).slice(0, MAX_SHOWN_CHARS)}}'. Without them YAML reads a group and not a reference.`
      );
    }
    const fields: Field[] = [];
    const seen = new Map<string, number>();
    for (const {key, value} of node.items) {
      const keyNode = asNode(key);
      const at = keyNode === null ? line : lineAt(keyNode.range?.[0]);
      if (!isScalar(keyNode) || keyNode.value === null) {
        add('design/value', at, about, 'A name here is not plain text.');
        continue;
      }
      if (keyNode.anchor !== undefined || keyNode.tag !== undefined) {
        add(
          'design/yaml-feature',
          at,
          about,
          'A name in a theme has no anchor and no tag.'
        );
        continue;
      }
      const name = scalarText(keyNode.value, keyNode.source);
      const inner = about === '' ? name : `${about}.${name}`;
      if (name === MERGE_KEY) {
        add(
          'design/yaml-feature',
          at,
          about,
          'A theme uses no merge key (<<). Write the values out.'
        );
        continue;
      }
      const earlier = seen.get(name);
      if (earlier !== undefined) {
        add(
          'design/twice',
          at,
          inner,
          `It is defined already, on line ${earlier}. Keep one.`
        );
        continue;
      }
      seen.set(name, at);
      fields.push({
        name,
        line: at,
        value: valueOf(asNode(value), inner, at, depth + 1),
      });
    }
    return {kind: 'map', fields};
  };

  const root = valueOf(document.contents, '', block.firstLine, 0);
  if (root.kind === 'map') return {fields: root.fields, problems};
  if (root.kind === 'text' || root.kind === 'list') {
    add(
      'design/unreadable',
      block.firstLine,
      '',
      'This block holds no names with values, as in `colors:`.'
    );
  }
  return {fields: [], problems};
}

function asNode(value: unknown): Node | null {
  return isScalar(value) || isMap(value) || isSeq(value) || isAlias(value)
    ? value
    : null;
}
