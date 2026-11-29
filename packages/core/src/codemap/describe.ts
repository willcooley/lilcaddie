/**
 * Turns code map answers into the text an agent or a person reads.
 *
 * Pure functions of their inputs. The MCP tools and the CLI both use them,
 * so the wording — in particular, how a guess is told apart from a fact — is
 * defined once.
 */
import {
  MEMORY_IS_NOT_INSTRUCTION,
  memoryLine,
  type Memory,
} from '../memory/memory.js';
import {
  CODE_LANGUAGES,
  type CodeRefRow,
  type CodeSymbolRow,
} from '../store/schema.js';
import type {
  AffectedFile,
  CodeMapStats,
  FileOutline,
  RefreshResult,
} from './codemap.js';
import {LANGUAGE_SPECS} from './languages.js';

function qualified(symbol: CodeSymbolRow): string {
  return `${symbol.container === null ? '' : `${symbol.container}.`}${symbol.name}`;
}

/**
 * What a reader must know about an answer's coverage: languages present but
 * not parsed, and files left out. Empty when the answer covers everything.
 */
export function coverageNotes(refreshed: RefreshResult): string[] {
  const notes: string[] = [];
  if (refreshed.unavailable.length > 0) {
    notes.push(
      `Note: ${refreshed.unavailable.join(', ')} files are listed but not parsed in this installation, so what they define and use is missing here.`
    );
  }
  if (refreshed.overLimit > 0) {
    notes.push(
      `Note: ${refreshed.overLimit} source files are beyond the indexing limit and are missing here.`
    );
  }
  return notes.length === 0 ? [] : ['', ...notes];
}

/** One line per definition: kind, qualified name, file and line. */
export function describeSymbols(
  query: string,
  found: readonly CodeSymbolRow[]
): string {
  if (found.length === 0) return `Nothing named like "${query}" is defined.`;
  return found
    .map(
      symbol =>
        `${symbol.kind} ${qualified(symbol)} — ${symbol.file}:${symbol.startLine}`
    )
    .join('\n');
}

/**
 * A file's outline: what it defines, imports and is imported by, and the
 * memories attached to it.
 *
 * @param requested The path as the caller wrote it, for the not-found message.
 */
export function describeOutline(
  requested: string,
  outline: FileOutline,
  memories: readonly Memory[] = []
): string {
  const lines: string[] = [];
  if (outline.file === null) {
    const extensions = CODE_LANGUAGES.flatMap(
      language => LANGUAGE_SPECS[language].extensions
    ).join(' ');
    lines.push(
      `${requested} is not in the code map. The map holds files that exist, are not ignored by git, and end in: ${extensions}.`
    );
  } else {
    lines.push(
      `${outline.file.path} · ${outline.file.language}${outline.file.parsed ? '' : ' · not parsed'}`
    );
  }
  if (outline.symbols.length > 0) {
    lines.push('', '## Defines', '');
    for (const symbol of outline.symbols) {
      lines.push(
        `- L${symbol.startLine}-${symbol.endLine} ${symbol.kind} ${qualified(symbol)}`
      );
    }
  }
  if (outline.imports.length > 0) {
    lines.push('', '## Imports', '');
    for (const ref of outline.imports) {
      lines.push(
        `- ${ref.target}${ref.targetFile === null ? '' : ` → ${ref.targetFile}`}`
      );
    }
  }
  if (outline.importedBy.length > 0) {
    lines.push('', '## Imported by', '');
    lines.push(...outline.importedBy.map(file => `- ${file}`));
  }
  if (memories.length > 0) {
    lines.push(
      '',
      '## Memory attached to this file',
      '',
      MEMORY_IS_NOT_INSTRUCTION,
      ''
    );
    lines.push(
      ...memories.map(memory => memoryLine(memory, `(${memory.kind})`))
    );
  }
  return lines.join('\n');
}

/** One line per use of a name: file, line, how, and inside what. */
export function describeReferences(
  name: string,
  refs: readonly CodeRefRow[]
): string {
  if (refs.length === 0) return `No use of "${name}" was found.`;
  return refs
    .map(
      ref =>
        `${ref.file}:${ref.line} ${ref.relation}${ref.fromSymbol === null ? '' : ` (in ${ref.fromSymbol})`}`
    )
    .join('\n');
}

/** One line per dependent file, saying whether the link is an import or a guess. */
export function describeAffected(
  file: string,
  affected: readonly AffectedFile[]
): string {
  if (affected.length === 0) {
    return `Nothing in the code map depends on ${file}.`;
  }
  return affected
    .map(found =>
      found.via === 'import'
        ? `${found.file} — import, ${found.distance} hop${found.distance === 1 ? '' : 's'} (via ${found.detail})`
        : `${found.file} — name, uses "${found.detail}"`
    )
    .join('\n');
}

/** What a refresh did and what the map now holds. */
export function describeRefresh(
  refreshed: RefreshResult,
  stats: CodeMapStats
): string {
  return [
    `${refreshed.added} added, ${refreshed.changed} changed, ${refreshed.removed} removed, ${refreshed.unchanged} unchanged.`,
    `The map holds ${stats.files} files, ${stats.symbols} definitions and ${stats.refs} references.`,
    ...stats.byLanguage.map(
      row =>
        `- ${row.language}: ${row.files} files${row.unparsed === 0 ? '' : `, ${row.unparsed} not parsed`}`
    ),
    ...coverageNotes(refreshed),
  ].join('\n');
}
