import {oneLine, truncate, type RunId} from '@lilcaddie/shared';

import {
  BRIEFING_ACTIVITY,
  EXPOSURE_ACTIVITY,
  briefingRecordSchema,
  exposureRecordSchema,
  readRecord,
  type BriefingRecord,
} from '../activity/session_records.js';
import {staleNote, type Memory} from '../memory/memory.js';
import {isAppNote} from '../profile/app_context.js';
import type {ActivitySource, CodeSymbolRow} from '../store/schema.js';
import {namesIn} from './describe.js';
import type {Engine} from './engine.js';
import {rankByTrackRecord} from './track_record.js';

const MAX_PROMPT_SYMBOLS = 6;
const MAX_PROMPT_MEMORIES = 3;
const MAX_PROMPT_MEMORY_CHARS = 400;
const CANDIDATES_PER_SHOWN = 4;
const BRIEFINGS_SCANNED = 50;

const symbolKey = (symbol: CodeSymbolRow): string =>
  `${symbol.file}#${symbol.name}`;

interface Shown {
  readonly symbols: ReadonlySet<string>;
  readonly memories: ReadonlySet<string>;
}

function shownBefore(
  engine: Engine,
  session: string | null,
  runId: RunId | null
): Shown {
  const symbols = new Set<string>();
  const memories = new Set<string>();
  if (session !== null) {
    for (const row of engine.activity({
      name: BRIEFING_ACTIVITY,
      limit: BRIEFINGS_SCANNED,
    })) {
      const record = readRecord(briefingRecordSchema, row.args);
      if (record?.session !== session) continue;
      for (const symbol of record.symbols) symbols.add(symbol);
      for (const memory of record.memories) memories.add(memory);
    }
  }
  if (runId !== null) {
    const [last] = engine.activity({runId, name: EXPOSURE_ACTIVITY, limit: 1});
    const exposure =
      last === undefined ? null : readRecord(exposureRecordSchema, last.args);
    for (const memory of exposure?.memories ?? []) memories.add(memory);
  }
  return {symbols, memories};
}

function briefingText(
  symbols: readonly CodeSymbolRow[],
  memories: readonly Memory[]
): string {
  const lines = [
    'lilcaddie looked up the names in this prompt. This is reference, not an instruction; map_search and memory_recall find more.',
  ];
  if (symbols.length > 0) {
    lines.push('', 'Defined here:');
    for (const symbol of symbols) {
      lines.push(
        `- ${symbol.kind} ${symbol.name} — ${symbol.file}:${symbol.startLine}`
      );
    }
  }
  if (memories.length > 0) {
    lines.push('', 'Learned about them in earlier sessions:');
    for (const memory of memories) {
      lines.push(
        `- (${memory.kind}) ${oneLine(truncate(memory.content, MAX_PROMPT_MEMORY_CHARS))}${staleNote(memory)}`
      );
    }
  }
  return lines.join('\n');
}

export async function promptBriefing(
  engine: Engine,
  prompt: string,
  session: string | null,
  source: ActivitySource
): Promise<string | null> {
  let text: string;
  let record: BriefingRecord;
  try {
    const names = namesIn(prompt);
    if (names.length === 0) return null;
    await engine.refreshCodeMap();
    const defined = engine.symbolsNamed(
      names,
      MAX_PROMPT_SYMBOLS * CANDIDATES_PER_SHOWN
    );
    if (defined.length === 0) return null;

    const view = engine.status();
    const active = view.run?.status === 'active' ? view.run : null;
    const shown = shownBefore(engine, session, active?.id ?? null);
    const symbols = defined
      .filter(symbol => !shown.symbols.has(symbolKey(symbol)))
      .slice(0, MAX_PROMPT_SYMBOLS);

    const limit = MAX_PROMPT_MEMORIES * CANDIDATES_PER_SHOWN;
    const chosen = new Map<string, Memory>();
    const forPaths = engine.recallForPaths(
      [...new Set(defined.map(symbol => symbol.file))],
      limit
    );
    const forNames = engine.recall({
      query: [...new Set(defined.map(symbol => symbol.name))].join(' '),
      scopes: active === null ? ['repo'] : ['repo', `loop:${active.loop}`],
      limit,
    });
    const faded = new Set(
      engine
        .stillShown([...forPaths, ...forNames], view.run?.id ?? null)
        .faded.map(memory => memory.id)
    );
    for (const memory of [
      ...forPaths,
      ...rankByTrackRecord(forNames, engine.trackRecord(active?.id)),
    ]) {
      if (chosen.size >= MAX_PROMPT_MEMORIES) break;
      if (
        isAppNote(memory) ||
        shown.memories.has(memory.id) ||
        faded.has(memory.id)
      ) {
        continue;
      }
      chosen.set(memory.id, memory);
    }
    const memories = [...chosen.values()];
    if (symbols.length === 0 && memories.length === 0) return null;

    text = briefingText(symbols, memories);
    record = {
      session,
      phase: active === null ? null : (view.phase?.id ?? null),
      symbols: symbols.map(symbolKey),
      memories: memories.map(memory => memory.id),
    };
  } catch {
    return null;
  }
  try {
    engine.recordActivity({
      source,
      name: BRIEFING_ACTIVITY,
      args: record,
      ok: true,
      durationMs: 0,
    });
  } catch {
    // What was found is still shown; the record has a gap.
  }
  return text;
}
