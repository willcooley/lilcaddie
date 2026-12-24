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
/** For one file, with the scripts written in it. */
const MAX_READING_MS = 5_000;

/**
 * How deep the brackets of a text may be nested. The grammars of JavaScript and TypeScript read objects 2,000 deep and
 * at 3,000 write past the end of their memory, which leaves no parser of this process fit for use.
 */
const MAX_NESTING = 1_000;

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
  /** There where the scripts of a page were not read, as their grammar is missing. */
  readonly isWithoutScripts?: true;
}

export interface Extractor {
  readonly unavailable: readonly CodeLanguage[];
  /** Null for a language that is `unavailable`, and for a file that takes too long to read or is nested too deeply. */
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
    extract: (language, source) => {
      const until = performance.now() + MAX_READING_MS;
      const isOutOfTime = (): boolean => performance.now() >= until;
      return extractWith(loaded, language, source, 0, isOutOfTime);
    },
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

interface FoundDefinition {
  readonly type: 'def';
  readonly kind: SymbolKind;
  /** Whether it is a module of Rust that is written inside its file. */
  readonly isInlineModule: boolean;
}

interface Found {
  readonly start: number;
  readonly end: number;
  readonly startLine: number;
  readonly endLine: number;
  readonly text: string;
  readonly what:
    | FoundDefinition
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

/** The path in a reference comment, or null where it is an ordinary comment. */
function referencedPath(comment: Node): string | null {
  const written = REFERENCE_PATH.exec(comment.text)?.[2];
  return written === undefined ? null : fromItsFolder(written);
}

/** Where the first code of a file starts. TypeScript reads reference comments only above it. */
function startOfCode(root: Node): number {
  const code = root.namedChildren.find(
    ({type}) => type !== 'comment' && type !== 'hash_bang_line'
  );
  return code?.startIndex ?? Number.POSITIVE_INFINITY;
}

/**
 * An import of Rust as it would be written outside the modules it stands in,
 * given outermost first. `mod x;` becomes the path of its file from the folder
 * of those modules: `tests/x`.
 */
function fromRustFile(
  written: string,
  modules: readonly string[],
  isModuleFile: boolean
): string {
  if (modules.length === 0) return written;
  // More modules than a name has characters would only be clipped off, once for every import in them.
  const outermost = (count: number): readonly string[] =>
    modules.slice(0, Math.min(count, MAX_NAME_CHARS));
  if (isModuleFile) return [...outermost(modules.length), written].join('/');
  const segments = written.split('::');
  if (segments[0] !== 'self' && segments[0] !== 'super') return written;
  let from = segments[0] === 'self' ? 1 : 0;
  let depth = modules.length;
  while (segments[from] === 'super' && depth > 0) {
    from++;
    depth--;
  }
  const rest = segments.slice(from);
  return rest[0] === 'super'
    ? rest.join('::')
    : ['self', ...outermost(depth), ...rest].join('::');
}

/**
 * Over a run of these the grammars of C# and Kotlin take time that grows with
 * its square, in one step of the parser, which the time limit cannot stop.
 */
const SLOW_SPACES =
  /[\u0085\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000]/g;

/** Whether brackets stand open in a text more than `MAX_NESTING` deep, those in its strings and comments counted too. */
function isNestedTooDeeply(source: string): boolean {
  let depth = 0;
  for (let at = 0; at < source.length; at++) {
    switch (source.charAt(at)) {
      case '(':
      case '[':
      case '{':
        depth++;
        if (depth > MAX_NESTING) return true;
        break;
      case ')':
      case ']':
      case '}':
        if (depth > 0) depth--;
        break;
      default:
    }
  }
  return false;
}

/** The source as its grammar is given it: every position in it stays. */
function forGrammar(language: CodeLanguage, source: string): string {
  return language === 'csharp' || language === 'kotlin'
    ? source.replace(SLOW_SPACES, ' ')
    : source;
}

function extractWith(
  loaded: ReadonlyMap<CodeLanguage, Loaded>,
  language: CodeLanguage,
  source: string,
  lineOffset: number,
  isOutOfTime: () => boolean
): Extraction | null {
  const entry = loaded.get(language);
  if (entry === undefined || isNestedTooDeeply(source)) return null;
  const limit = {progressCallback: isOutOfTime};
  const tree = entry.parser.parse(forGrammar(language, source), null, limit);
  if (tree === null) {
    // It would go on with this text at its next one.
    entry.parser.reset();
    return null;
  }
  try {
    // The text of a node is that given to the grammar, not always that of the file.
    const writtenAt = ({startIndex, endIndex}: Node): string =>
      source.slice(startIndex, endIndex);
    const found = new Map<string, Found>();
    const embedded: Array<{language: CodeLanguage; node: Node}> = [];
    const aliases = new Set<number>();
    let codeStart: number | undefined;
    const matches = entry.query.matches(tree.rootNode, limit);
    // A query that was stopped gives what it had found, and does not say so.
    if (isOutOfTime()) return null;
    for (const match of matches) {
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
              target: writtenAt(node),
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
            codeStart ??= startOfCode(tree.rootNode);
            const target = referencedPath(node);
            if (target !== null && node.startIndex < codeStart) {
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
          text: isWildcard ? `${target}.*` : target,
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
            text: clip(writtenAt(nameNode)),
            what: {
              type: 'def',
              kind: definition.kind,
              isInlineModule:
                definition.kind === 'module' &&
                definition.node.childForFieldName('body') !== null,
            },
          });
        }
      }
    }

    for (const start of aliases) found.delete(`def:${start}`);

    const symbols: ExtractedSymbol[] = [];
    const refs: ExtractedRef[] = [];
    nest(language, [...found.values()], symbols, refs);

    let isWithoutScripts = false;
    for (const {language: inner, node} of embedded) {
      if (!loaded.has(inner)) {
        isWithoutScripts = true;
        continue;
      }
      const nested = extractWith(
        loaded,
        inner,
        node.text,
        node.startPosition.row + lineOffset,
        isOutOfTime
      );
      if (nested === null) return null;
      symbols.push(...nested.symbols);
      refs.push(...nested.refs);
    }
    return {
      symbols: symbols.slice(0, MAX_SYMBOLS_PER_FILE),
      refs: refs.slice(0, MAX_REFS_PER_FILE),
      ...(isWithoutScripts ? {isWithoutScripts} : {}),
    };
  } finally {
    tree.delete();
  }
}

function nest(
  language: CodeLanguage,
  items: Found[],
  symbols: ExtractedSymbol[],
  refs: ExtractedRef[]
): void {
  items.sort((a, b) =>
    a.start === b.start ? b.end - a.end : a.start - b.start
  );
  const open: Found[] = [];
  const modules: string[] = [];
  const isInlineModule = ({what}: Found): boolean =>
    what.type === 'def' && what.isInlineModule;
  for (const item of items) {
    let around = open.at(-1);
    while (around !== undefined && around.end <= item.start) {
      if (isInlineModule(around)) modules.pop();
      open.pop();
      around = open.at(-1);
    }
    const enclosing = around?.text ?? null;
    if (item.what.type === 'def') {
      symbols.push({
        name: item.text,
        kind: item.what.kind,
        container: enclosing,
        startLine: item.startLine,
        endLine: item.endLine,
      });
      open.push(item);
      if (isInlineModule(item)) modules.push(item.text);
    } else {
      const isModuleFile =
        around?.what.type === 'def' &&
        around.what.kind === 'module' &&
        !around.what.isInlineModule;
      refs.push({
        relation: item.what.relation,
        target: clip(
          language === 'rust' && item.what.relation === 'imports'
            ? fromRustFile(item.text, modules, isModuleFile)
            : item.text
        ),
        fromSymbol: enclosing,
        writtenIn: item.what.writtenIn,
        line: item.startLine,
      });
    }
  }
}
