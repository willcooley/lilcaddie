/**
 * Turns source text into definitions and references, with tree-sitter.
 *
 * The parsing is syntactic only: it sees that `Foo` extends `Bar` and that
 * `run` calls `helper`, not which `Bar` or which `helper`. Linking names to
 * files is done afterwards, in `codemap.ts`, and only where it can be done
 * honestly.
 *
 * FAILURE DIRECTION: OPEN, per language. A grammar that is missing or will
 * not load makes its language unavailable — its files are still recorded,
 * just not parsed — and never stops the other languages. A query that does
 * not compile is a bug in `languages.ts` and is thrown.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {Language, Parser, Query, type Node} from 'web-tree-sitter';

import {LooprigError, invariant} from '@looprig/shared';

import {
  CODE_LANGUAGES,
  CODE_RELATIONS,
  SYMBOL_KINDS,
  type CodeLanguage,
  type CodeRelation,
  type SymbolKind,
} from '../store/schema.js';
import {LANGUAGE_SPECS} from './languages.js';

/**
 * Bumped whenever a query or this module changes what is extracted, so that
 * files indexed by the older extractor are parsed again.
 */
export const EXTRACTOR_VERSION = 4;

/** Bounds on what one file may contribute (ENGINEERING.md D10). */
const MAX_SYMBOLS_PER_FILE = 5_000;
const MAX_REFS_PER_FILE = 20_000;
const MAX_NAME_CHARS = 200;

const RUNTIME_WASM = 'web-tree-sitter.wasm';

/**
 * Where the grammars may be, relative to this file: beside the package when
 * it runs from its own files, or beside the file when everything has been
 * bundled into one. The same arrangement as the migrations in `store.ts`.
 */
const GRAMMAR_LOCATIONS = ['../../grammars', './grammars'] as const;

export interface ExtractedSymbol {
  readonly name: string;
  readonly kind: SymbolKind;
  /** The enclosing definition's name, or null at the top level. */
  readonly container: string | null;
  readonly startLine: number;
  readonly endLine: number;
}

export interface ExtractedRef {
  readonly relation: CodeRelation;
  /** The name or module specifier, as written. */
  readonly target: string;
  /** The definition the reference sits inside, or null at the top level. */
  readonly fromSymbol: string | null;
  readonly line: number;
}

export interface Extraction {
  readonly symbols: readonly ExtractedSymbol[];
  readonly refs: readonly ExtractedRef[];
}

/** Parsers for a set of languages. Holds WebAssembly memory until closed. */
export interface Extractor {
  /** Languages asked for that cannot be parsed: no grammar, or no query yet. */
  readonly unavailable: readonly CodeLanguage[];
  /**
   * Extracts from `source`, or returns null when `language` is unavailable or
   * the parser gave up on the text.
   */
  extract(language: CodeLanguage, source: string): Extraction | null;
  /** Frees the parsers. The extractor must not be used afterwards. */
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

/**
 * Whether files in `language` can be parsed by this installation: it has a
 * query and its grammar file is present. Reads no grammar.
 */
export function canParse(language: CodeLanguage): boolean {
  const directory = grammarsDir();
  const spec = LANGUAGE_SPECS[language];
  return (
    directory !== null &&
    spec.query !== null &&
    fs.existsSync(path.join(directory, spec.grammar))
  );
}

/** The parser runtime is one WebAssembly instance per process. */
let runtime: Promise<void> | null = null;

function initRuntime(directory: string): Promise<void> {
  runtime ??= Parser.init({
    locateFile: () => path.join(directory, RUNTIME_WASM),
  }).catch((error: unknown) => {
    // Let a later call try again instead of caching the failure forever.
    runtime = null;
    throw error;
  });
  return runtime;
}

/**
 * Loads parsers for `languages`.
 *
 * @throws LooprigError `E_STORE` if the grammars directory itself is missing:
 *     that is an incomplete installation, not a language without a grammar.
 */
export async function loadExtractor(
  languages: ReadonlySet<CodeLanguage>
): Promise<Extractor> {
  const directory = grammarsDir();
  if (directory === null) {
    throw new LooprigError('looprig’s tree-sitter grammars are missing.', {
      code: 'E_STORE',
      hint: 'The installation is incomplete. Rebuild it with `pnpm build`.',
    });
  }
  await initRuntime(directory);

  const loaded = new Map<CodeLanguage, Loaded>();
  const unavailable: CodeLanguage[] = [];
  // An HTML file embeds JavaScript, so asking for one asks for the other.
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
        throw new LooprigError(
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

type Capture =
  | {readonly type: 'def'; readonly kind: SymbolKind}
  | {readonly type: 'name'}
  | {readonly type: 'ref'; readonly relation: CodeRelation}
  | {readonly type: 'embed'; readonly language: CodeLanguage}
  | {readonly type: 'alias'}
  | {readonly type: 'ignored'};

/** Reads a capture name by the convention documented in `languages.ts`. */
function parseCapture(name: string): Capture | null {
  if (name.startsWith('_')) return {type: 'ignored'};
  if (name === 'name') return {type: 'name'};
  if (name === 'alias') return {type: 'alias'};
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

/** A definition or reference with its position, before nesting is worked out. */
interface Found {
  readonly start: number;
  readonly end: number;
  readonly startLine: number;
  readonly endLine: number;
  readonly text: string;
  readonly what:
    | {readonly type: 'def'; readonly kind: SymbolKind}
    | {readonly type: 'ref'; readonly relation: CodeRelation};
}

/**
 * How much a kind says, for when two patterns match one definition: a
 * variable may turn out to be a function, a function a method, a class an
 * enum or an interface.
 */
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
    /** Start of each name that only stands for an import. */
    const aliases = new Set<number>();
    for (const match of entry.query.matches(tree.rootNode)) {
      let definition: {node: Node; kind: SymbolKind} | undefined;
      let nameNode: Node | undefined;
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
            // One name can match two patterns; the position makes it one row.
            found.set(`ref:${capture.relation}:${node.startIndex}`, {
              start: node.startIndex,
              end: node.endIndex,
              startLine: node.startPosition.row + 1 + lineOffset,
              endLine: node.endPosition.row + 1 + lineOffset,
              text: clip(node.text),
              what: {type: 'ref', relation: capture.relation},
            });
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
      if (definition !== undefined && nameNode !== undefined) {
        const key = `def:${nameNode.startIndex}`;
        const earlier = found.get(key);
        // `const f = () => …` is matched as a function and as a variable,
        // a Kotlin method as a method and as a function: the more specific
        // kind wins whichever was seen first.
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

    // `const fs = require('fs')` names something defined elsewhere. Listing
    // it as a definition would bury the real one under every file that uses it.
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

/**
 * Works out what each item sits inside, by sweeping them in source order
 * with a stack of the definitions still open.
 */
function nest(
  items: Found[],
  symbols: ExtractedSymbol[],
  refs: ExtractedRef[]
): void {
  // Outer before inner when two start together; a definition before the
  // references inside it.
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
        line: item.startLine,
      });
    }
  }
}
