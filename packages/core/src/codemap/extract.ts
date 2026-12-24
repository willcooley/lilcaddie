import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {Language, Parser, Query, type Node} from 'web-tree-sitter';

import {LilCaddieError, invariant} from '@lilcaddie/shared';

import {
  CODE_LANGUAGES,
  CODE_RELATIONS,
  SYMBOL_KINDS,
  type CodeLanguage,
  type CodeRelation,
  type SymbolKind,
} from '../store/schema.js';
import {LANGUAGE_SPECS} from './languages.js';

export const EXTRACTOR_VERSION = 10;

const MAX_SYMBOLS_PER_FILE = 5_000;
const MAX_REFS_PER_FILE = 20_000;
const MAX_NAME_CHARS = 200;

const RUNTIME_WASM = 'web-tree-sitter.wasm';

const GRAMMAR_LOCATIONS = ['../../grammars', './grammars'] as const;

export interface ExtractedSymbol {
  readonly name: string;
  readonly kind: SymbolKind;
  readonly container: string | null;
  readonly startLine: number;
  readonly endLine: number;
}

export interface ExtractedRef {
  readonly relation: CodeRelation;
  readonly target: string;
  readonly fromSymbol: string | null;
  /** The tag and attribute of a page that it is written in, as `pagePlace` gives them; null for all else. */
  readonly writtenIn: string | null;
  readonly line: number;
}

/** The place of a reference in a page: `<script src>`. */
export function pagePlace(tag: string, attribute: string): string {
  return `<${tag.toLowerCase()} ${attribute}>`;
}

export interface Extraction {
  readonly symbols: readonly ExtractedSymbol[];
  readonly refs: readonly ExtractedRef[];
}

export interface Extractor {
  readonly unavailable: readonly CodeLanguage[];
  extract(language: CodeLanguage, source: string): Extraction | null;
  close(): void;
}

interface Loaded {
  readonly parser: Parser;
  readonly query: Query;
}

function grammarsDir(): string | null {
  const found = GRAMMAR_LOCATIONS.map(location =>
    fileURLToPath(new URL(location, import.meta.url))
  ).find(candidate => fs.existsSync(path.join(candidate, RUNTIME_WASM)));
  return found ?? null;
}

export function canParse(language: CodeLanguage): boolean {
  const directory = grammarsDir();
  const spec = LANGUAGE_SPECS[language];
  return (
    directory !== null &&
    spec.query !== null &&
    fs.existsSync(path.join(directory, spec.grammar))
  );
}

let runtime: Promise<void> | null = null;

function initRuntime(directory: string): Promise<void> {
  runtime ??= Parser.init({
    locateFile: () => path.join(directory, RUNTIME_WASM),
  }).catch((error: unknown) => {
    runtime = null;
    throw error;
  });
  return runtime;
}

export async function loadExtractor(
  languages: ReadonlySet<CodeLanguage>
): Promise<Extractor> {
  const directory = grammarsDir();
  if (directory === null) {
    throw new LilCaddieError('lilcaddie’s tree-sitter grammars are missing.', {
      code: 'E_STORE',
      hint: 'The installation is incomplete. Rebuild it with `pnpm build`.',
    });
  }
  await initRuntime(directory);

  const loaded = new Map<CodeLanguage, Loaded>();
  const unavailable: CodeLanguage[] = [];
  const wanted = new Set(languages);
  if (wanted.has('html')) wanted.add('javascript');
  try {
    for (const language of CODE_LANGUAGES) {
      if (!wanted.has(language)) continue;
      const spec = LANGUAGE_SPECS[language];
      const file = path.join(directory, spec.grammar);
      if (spec.query === null || !fs.existsSync(file)) {
        unavailable.push(language);
        continue;
      }
      const grammar = await Language.load(fs.readFileSync(file));
      const parser = new Parser();
      parser.setLanguage(grammar);
      let query: Query;
      try {
        query = new Query(grammar, spec.query);
      } catch (error) {
        parser.delete();
        throw new LilCaddieError(
          `The ${language} query in languages.ts does not fit its grammar.`,
          {
            code: 'E_INVARIANT',
            hint: 'A node type or field in the query is not one the grammar has. Compare it with the grammar’s node-types.json.',
            cause: error,
          }
        );
      }
      checkCaptureNames(language, query);
      loaded.set(language, {parser, query});
    }
  } catch (error) {
    closeAll(loaded);
    throw error;
  }

  return {
    unavailable,
    extract: (language, source) => extractWith(loaded, language, source, 0),
    close: () => {
      closeAll(loaded);
    },
  };
}

function closeAll(loaded: Map<CodeLanguage, Loaded>): void {
  for (const {parser, query} of loaded.values()) {
    query.delete();
    parser.delete();
  }
  loaded.clear();
}

const PLAIN_CAPTURES = [
  'name',
  'alias',
  /** An address that is read from the folder of the file. */
  'url',
  /** A comment that names a file. */
  'reference',
  /** What makes the import before it one of all in a package. */
  'wildcard',
  'tag',
  'attribute',
] as const;

type Capture =
  | {readonly type: 'def'; readonly kind: SymbolKind}
  | {readonly type: 'ref'; readonly relation: CodeRelation}
  | {readonly type: 'embed'; readonly language: CodeLanguage}
  | {readonly type: (typeof PLAIN_CAPTURES)[number]}
  | {readonly type: 'ignored'};

function parseCapture(name: string): Capture | null {
  if (name.startsWith('_')) return {type: 'ignored'};
  const plain = PLAIN_CAPTURES.find(known => known === name);
  if (plain !== undefined) return {type: plain};
  const [prefix, rest] = name.split('.', 2);
  if (prefix === 'def') {
    const kind = SYMBOL_KINDS.find(known => known === rest);
    return kind === undefined ? null : {type: 'def', kind};
  }
  if (prefix === 'ref') {
    const relation = CODE_RELATIONS.find(known => known === rest);
    return relation === undefined ? null : {type: 'ref', relation};
  }
  if (prefix === 'embed') {
    const language = CODE_LANGUAGES.find(known => known === rest);
    return language === undefined ? null : {type: 'embed', language};
  }
  return null;
}

function checkCaptureNames(language: CodeLanguage, query: Query): void {
  for (const name of query.captureNames) {
    invariant(
      parseCapture(name) !== null,
      `the ${language} query uses the capture @${name}, which the extractor does not understand`
    );
  }
}

interface Found {
  readonly start: number;
  readonly end: number;
  readonly startLine: number;
  readonly endLine: number;
  readonly text: string;
  readonly what:
    | {readonly type: 'def'; readonly kind: SymbolKind}
    | {
        readonly type: 'ref';
        readonly relation: CodeRelation;
        readonly writtenIn: string | null;
      };
}

const SPECIFICITY: Readonly<Record<SymbolKind, number>> = {
  variable: 0,
  function: 1,
  class: 1,
  method: 2,
  interface: 2,
  enum: 2,
  struct: 2,
  trait: 2,
  type: 2,
  namespace: 2,
  module: 2,
  element: 2,
};

function clip(text: string): string {
  return text.length <= MAX_NAME_CHARS ? text : text.slice(0, MAX_NAME_CHARS);
}

const REFERENCE_PATH =
  /^\/\/\/\s*<reference\s(?:[^>]*\s)?path\s*=\s*(["'])(.+?)\1/;
const SAYS_WHERE_IT_STARTS = /^(?:\.{0,2}\/|[a-z][a-z0-9+.-]*:)/i;

/** An address read from the folder of its file, written as an import of the same file is. */
function fromItsFolder(address: string): string {
  return SAYS_WHERE_IT_STARTS.test(address) ? address : `./${address}`;
}

/** The path in a reference comment, or null where it is an ordinary comment: TypeScript reads only those above all code. */
function referencedPath(comment: Node): string | null {
  const written = REFERENCE_PATH.exec(comment.text)?.[2];
  if (written === undefined) return null;
  let above = comment.previousNamedSibling;
  while (above?.type === 'comment' || above?.type === 'hash_bang_line') {
    above = above.previousNamedSibling;
  }
  return above === null ? fromItsFolder(written) : null;
}

/**
 * An import of Rust as it would be written outside every module that is
 * written inside its file. `mod x;` becomes the path of its file from the
 * folder of those modules: `tests/x`.
 */
function fromRustFile(node: Node, written: string): string {
  const modules: string[] = [];
  for (let above = node.parent; above !== null; above = above.parent) {
    if (above.type !== 'mod_item') continue;
    const name = above.childForFieldName('name');
    if (name === null || above.childForFieldName('body') === null) continue;
    modules.unshift(name.text);
  }
  if (modules.length === 0) return written;
  if (node.parent?.type === 'mod_item') return [...modules, written].join('/');
  const segments = written.split('::');
  if (segments[0] !== 'self' && segments[0] !== 'super') return written;
  if (segments[0] === 'self') segments.shift();
  while (segments[0] === 'super' && modules.length > 0) {
    segments.shift();
    modules.pop();
  }
  return segments[0] === 'super'
    ? segments.join('::')
    : ['self', ...modules, ...segments].join('::');
}

function extractWith(
  loaded: ReadonlyMap<CodeLanguage, Loaded>,
  language: CodeLanguage,
  source: string,
  lineOffset: number
): Extraction | null {
  const entry = loaded.get(language);
  if (entry === undefined) return null;
  const tree = entry.parser.parse(source);
  if (tree === null) return null;
  try {
    const found = new Map<string, Found>();
    const embedded: Array<{language: CodeLanguage; node: Node}> = [];
    const aliases = new Set<number>();
    for (const match of entry.query.matches(tree.rootNode)) {
      let definition: {node: Node; kind: SymbolKind} | undefined;
      let nameNode: Node | undefined;
      let reference:
        {node: Node; relation: CodeRelation; target: string} | undefined;
      let tag: string | undefined;
      let attribute: string | undefined;
      let isWildcard = false;
      for (const {name, node} of match.captures) {
        const capture = parseCapture(name);
        if (capture === null) continue;
        switch (capture.type) {
          case 'def':
            definition = {node, kind: capture.kind};
            break;
          case 'name':
            nameNode = node;
            break;
          case 'ref':
            reference = {
              node,
              relation: capture.relation,
              target:
                language === 'rust' && capture.relation === 'imports'
                  ? fromRustFile(node, node.text)
                  : node.text,
            };
            break;
          case 'url':
            reference = {
              node,
              relation: 'imports',
              target: fromItsFolder(node.text),
            };
            break;
          case 'reference': {
            const target = referencedPath(node);
            if (target !== null) {
              reference = {node, relation: 'imports', target};
            }
            break;
          }
          case 'wildcard':
            isWildcard = true;
            break;
          case 'tag':
            tag = node.text;
            break;
          case 'attribute':
            attribute = node.text;
            break;
          case 'embed':
            embedded.push({language: capture.language, node});
            break;
          case 'alias':
            aliases.add(node.startIndex);
            break;
          case 'ignored':
            break;
        }
      }
      if (reference !== undefined) {
        const {node, relation, target} = reference;
        found.set(`ref:${relation}:${node.startIndex}`, {
          start: node.startIndex,
          end: node.endIndex,
          startLine: node.startPosition.row + 1 + lineOffset,
          endLine: node.endPosition.row + 1 + lineOffset,
          text: clip(isWildcard ? `${target}.*` : target),
          what: {
            type: 'ref',
            relation,
            writtenIn:
              tag === undefined || attribute === undefined
                ? null
                : pagePlace(tag, attribute),
          },
        });
      }
      if (definition !== undefined && nameNode !== undefined) {
        const key = `def:${nameNode.startIndex}`;
        const earlier = found.get(key);
        const keepEarlier =
          earlier?.what.type === 'def' &&
          SPECIFICITY[earlier.what.kind] >= SPECIFICITY[definition.kind];
        if (!keepEarlier) {
          found.set(key, {
            start: definition.node.startIndex,
            end: definition.node.endIndex,
            startLine: definition.node.startPosition.row + 1 + lineOffset,
            endLine: definition.node.endPosition.row + 1 + lineOffset,
            text: clip(nameNode.text),
            what: {type: 'def', kind: definition.kind},
          });
        }
      }
    }

    for (const start of aliases) found.delete(`def:${start}`);

    const symbols: ExtractedSymbol[] = [];
    const refs: ExtractedRef[] = [];
    nest([...found.values()], symbols, refs);

    for (const {language: inner, node} of embedded) {
      const nested = extractWith(
        loaded,
        inner,
        node.text,
        node.startPosition.row + lineOffset
      );
      if (nested === null) continue;
      symbols.push(...nested.symbols);
      refs.push(...nested.refs);
    }
    return {
      symbols: symbols.slice(0, MAX_SYMBOLS_PER_FILE),
      refs: refs.slice(0, MAX_REFS_PER_FILE),
    };
  } finally {
    tree.delete();
  }
}

function nest(
  items: Found[],
  symbols: ExtractedSymbol[],
  refs: ExtractedRef[]
): void {
  items.sort((a, b) =>
    a.start === b.start ? b.end - a.end : a.start - b.start
  );
  const open: Found[] = [];
  for (const item of items) {
    while (open.length > 0 && (open.at(-1)?.end ?? 0) <= item.start) open.pop();
    const enclosing = open.at(-1)?.text ?? null;
    if (item.what.type === 'def') {
      symbols.push({
        name: item.text,
        kind: item.what.kind,
        container: enclosing,
        startLine: item.startLine,
        endLine: item.endLine,
      });
      open.push(item);
    } else {
      refs.push({
        relation: item.what.relation,
        target: item.text,
        fromSymbol: enclosing,
        writtenIn: item.what.writtenIn,
        line: item.startLine,
      });
    }
  }
}
