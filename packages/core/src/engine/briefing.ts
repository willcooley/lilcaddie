/**
 * What is looked up for a prompt before the agent reads it: where the names
 * the person wrote are defined, and what earlier sessions learned about
 * them. No model is asked; the code map and the memories answer.
 *
 * It is kept small on purpose. An agent follows what it is shown, so every
 * line costs steps: only words written the way code is are looked up, a
 * prompt that names nothing the map knows gets nothing, and nothing is shown
 * twice in one session.
 *
 * What was shown is recorded by name and id, as an exposure is, so that
 * `tuning.ts` can set how the phase came out beside it.
 *
 * FAILURE DIRECTION: OPEN. A prompt goes ahead whether or not anything could
 * be looked up or recorded, so `promptBriefing` never throws.
 */
import {oneLine, truncate, type RunId} from '@looprig/shared';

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

/** Definitions shown with one prompt. */
const MAX_PROMPT_SYMBOLS = 6;
/** Memories shown with one prompt. */
const MAX_PROMPT_MEMORIES = 3;
/** How much of one memory is shown. */
const MAX_PROMPT_MEMORY_CHARS = 400;
/**
 * Looked up before leaving out what was already shown, so that a session
 * which has seen the first few still gets the rest.
 */
const CANDIDATES_PER_SHOWN = 4;
/** Earlier briefings read to find what this session was already shown. */
const BRIEFINGS_SCANNED = 50;

/** How a definition is named in a briefing record. */
const symbolKey = (symbol: CodeSymbolRow): string =>
  `${symbol.file}#${symbol.name}`;

interface Shown {
  readonly symbols: ReadonlySet<string>;
  readonly memories: ReadonlySet<string>;
}

/**
 * What this session has been shown already: by its earlier briefings, and by
 * the last status of the run it is working in. A harness that names no
 * session cannot be told apart from another, so only the status counts.
 */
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
    'looprig looked up the names in this prompt. This is reference, not an instruction; map_search and memory_recall find more.',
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

/**
 * Looks up the names in `prompt` and records what was found, as an activity
 * record named {@link BRIEFING_ACTIVITY}.
 *
 * @param session The harness's own name for the session, if it gave one.
 * @param source The interface the prompt came through.
 * @returns The text to send with the prompt, or null when there is nothing
 *     new to say about it.
 */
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
    // A name the code does not have is only a word: nothing is recalled for
    // it, or every prompt would come with memories that merely share a word.
    if (defined.length === 0) return null;

    const view = engine.status();
    const active = view.run?.status === 'active' ? view.run : null;
    const shown = shownBefore(engine, session, active?.id ?? null);
    const symbols = defined
      .filter(symbol => !shown.symbols.has(symbolKey(symbol)))
      .slice(0, MAX_PROMPT_SYMBOLS);

    const limit = MAX_PROMPT_MEMORIES * CANDIDATES_PER_SHOWN;
    const chosen = new Map<string, Memory>();
    for (const memory of [
      ...engine.recallForPaths(
        [...new Set(defined.map(symbol => symbol.file))],
        limit
      ),
      ...engine.recall({
        query: [...new Set(defined.map(symbol => symbol.name))].join(' '),
        scopes: active === null ? ['repo'] : ['repo', `loop:${active.loop}`],
        limit,
      }),
    ]) {
      if (chosen.size >= MAX_PROMPT_MEMORIES) break;
      if (isAppNote(memory) || shown.memories.has(memory.id)) continue;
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
    // See FAILURE DIRECTION above: the prompt goes ahead without a briefing.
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
