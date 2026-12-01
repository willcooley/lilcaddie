import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  standingLimits,
  type LimitReading,
  type LimitStanding,
  type LimitWindow,
} from '@lilcaddie/core';
import {userHome, type HarnessId} from '@lilcaddie/shared';

const MAX_TRANSCRIPTS = 4000;
const CHUNK_BYTES = 4 * 1024 * 1024;
const NEWLINE = 0x0a;
const TRANSCRIPT_DEPTH = 3;
const HOUR_MS = 60 * 60 * 1000;

const count = z.number().int().nonnegative().catch(0);

interface Reply {
  readonly at: number;
  readonly tokens: number;
}

type LimitNote = Omit<LimitReading, 'harness'>;

interface Kept {
  offset: number;
  written: number;
  total: number | undefined;
  readonly replies: Map<string, Reply>;
  readonly limits: LimitNote[];
}

export interface TranscriptSource {
  readonly harness: HarnessId;
  readonly folders: ReadonlyArray<readonly string[]>;
  wanted(file: string): boolean;
  countLines(text: string, kept: Kept): void;
  countWhole?(json: unknown, kept: Kept): void;
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

const claudeSchema = z.looseObject({
  type: z.literal('assistant'),
  timestamp: z.string().min(1),
  message: z.looseObject({
    id: z.string().min(1),
    usage: z.looseObject({
      input_tokens: count,
      output_tokens: count,
      cache_read_input_tokens: count,
      cache_creation_input_tokens: count,
    }),
  }),
});

export const CLAUDE_TRANSCRIPTS: TranscriptSource = {
  harness: 'claude',
  folders: [['.claude', 'projects']],
  wanted: file => path.extname(file) === '.jsonl',
  countLines(text, kept) {
    for (const line of text.split('\n')) {
      if (!line.includes('"assistant"')) continue;
      const reply = claudeSchema.safeParse(parseLine(line));
      if (!reply.success) continue;
      const at = Date.parse(reply.data.timestamp);
      if (Number.isNaN(at)) continue;
      const {usage} = reply.data.message;
      kept.replies.set(reply.data.message.id, {
        at,
        tokens:
          usage.input_tokens +
          usage.output_tokens +
          usage.cache_read_input_tokens +
          usage.cache_creation_input_tokens,
      });
    }
  },
};

const codexUsageSchema = z.looseObject({total_tokens: count});

const codexWindowSchema = z.looseObject({
  used_percent: z.number().nonnegative(),
  window_minutes: z.number().positive(),
  resets_at: z.number().positive(),
});

const codexSchema = z.looseObject({
  timestamp: z.string().min(1),
  type: z.literal('event_msg'),
  payload: z.looseObject({
    type: z.literal('token_count'),
    info: z
      .looseObject({
        total_token_usage: codexUsageSchema,
        last_token_usage: codexUsageSchema,
      })
      .nullish()
      .catch(undefined),
    rate_limits: z
      .looseObject({
        primary: codexWindowSchema.nullish().catch(undefined),
        secondary: codexWindowSchema.nullish().catch(undefined),
      })
      .nullish()
      .catch(undefined),
  }),
});

const CODEX_WINDOWS: ReadonlyMap<number, LimitWindow> = new Map([
  [5 * 60, 'five_hour'],
  [7 * 24 * 60, 'seven_day'],
]);

function noteCodexLimit(
  limit: z.infer<typeof codexWindowSchema> | null | undefined,
  at: string,
  kept: Kept
): void {
  if (limit === null || limit === undefined) return;
  const window = CODEX_WINDOWS.get(limit.window_minutes);
  if (window === undefined) return;
  const note: LimitNote = {
    at,
    window,
    used: Math.min(100, limit.used_percent),
    resetsAt: new Date(limit.resets_at * 1000).toISOString(),
  };
  const last = kept.limits.findLast(other => other.window === window);
  if (last?.used === note.used && last.resetsAt === note.resetsAt) return;
  kept.limits.push(note);
}

export const CODEX_TRANSCRIPTS: TranscriptSource = {
  harness: 'codex',
  folders: [
    ['.codex', 'sessions'],
    ['.codex', 'archived_sessions'],
  ],
  wanted: file => path.extname(file) === '.jsonl',
  countLines(text, kept) {
    for (const line of text.split('\n')) {
      if (!line.includes('"token_count"')) continue;
      const event = codexSchema.safeParse(parseLine(line));
      if (!event.success) continue;
      const {timestamp, payload} = event.data;
      const at = Date.parse(timestamp);
      if (Number.isNaN(at)) continue;
      const moment = new Date(at).toISOString();
      noteCodexLimit(payload.rate_limits?.primary, moment, kept);
      noteCodexLimit(payload.rate_limits?.secondary, moment, kept);
      const {info} = payload;
      if (info === null || info === undefined) continue;
      const total = info.total_token_usage.total_tokens;
      const added =
        kept.total === undefined
          ? Math.min(total, info.last_token_usage.total_tokens)
          : total - kept.total;
      kept.total = total;
      if (added > 0) {
        kept.replies.set(`${timestamp} ${total}`, {at, tokens: added});
      }
    }
  },
};

const geminiSchema = z.looseObject({
  id: z.string().min(1),
  timestamp: z.string().min(1),
  type: z.literal('gemini'),
  tokens: z.looseObject({total: count}),
});

const geminiSessionSchema = z.looseObject({messages: z.array(z.unknown())});

function countGeminiRecord(json: unknown, kept: Kept): void {
  const reply = geminiSchema.safeParse(json);
  if (!reply.success) return;
  const at = Date.parse(reply.data.timestamp);
  if (Number.isNaN(at)) return;
  kept.replies.set(reply.data.id, {at, tokens: reply.data.tokens.total});
}

export const GEMINI_TRANSCRIPTS: TranscriptSource = {
  harness: 'gemini',
  folders: [['.gemini', 'tmp']],
  wanted: file =>
    ['.jsonl', '.json'].includes(path.extname(file)) &&
    file.split(path.sep).includes('chats'),
  countLines(text, kept) {
    for (const line of text.split('\n')) {
      if (!line.includes('"gemini"')) continue;
      countGeminiRecord(parseLine(line), kept);
    }
  },
  countWhole(json, kept) {
    const session = geminiSessionSchema.safeParse(json);
    if (!session.success) return;
    for (const message of session.data.messages) {
      countGeminiRecord(message, kept);
    }
  },
};

export const TRANSCRIPT_SOURCES: readonly TranscriptSource[] = [
  CLAUDE_TRANSCRIPTS,
  CODEX_TRANSCRIPTS,
  GEMINI_TRANSCRIPTS,
];

const keptBySource = new Map<HarnessId, Map<string, Kept>>();

function fresh(): Kept {
  return {
    offset: 0,
    written: 0,
    total: undefined,
    replies: new Map(),
    limits: [],
  };
}

function readWhole(
  source: TranscriptSource,
  kept: Map<string, Kept>,
  file: string,
  stat: fs.Stats
): Kept {
  const before = kept.get(file);
  if (before?.offset === stat.size && before.written === stat.mtimeMs) {
    return before;
  }
  const state = fresh();
  state.offset = stat.size;
  state.written = stat.mtimeMs;
  kept.set(file, state);
  source.countWhole?.(parseLine(fs.readFileSync(file, 'utf8')), state);
  return state;
}

function readAdded(
  source: TranscriptSource,
  kept: Map<string, Kept>,
  file: string
): Kept {
  const stat = fs.statSync(file);
  if (path.extname(file) === '.json') {
    return readWhole(source, kept, file, stat);
  }
  const {size} = stat;
  let state = kept.get(file);
  if (state === undefined || size < state.offset) {
    state = fresh();
    kept.set(file, state);
  }
  if (size === state.offset) return state;
  const descriptor = fs.openSync(file, 'r');
  try {
    const chunk = Buffer.alloc(CHUNK_BYTES);
    let pending = Buffer.alloc(0);
    let position = state.offset;
    while (position < size) {
      const read = fs.readSync(descriptor, chunk, 0, CHUNK_BYTES, position);
      if (read === 0) break;
      position += read;
      const data = Buffer.concat([pending, chunk.subarray(0, read)]);
      const end = data.lastIndexOf(NEWLINE);
      if (end === -1) {
        pending = data;
        continue;
      }
      source.countLines(data.subarray(0, end).toString('utf8'), state);
      pending = data.subarray(end + 1);
      state.offset = position - pending.length;
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return state;
}

function transcriptsSince(
  source: TranscriptSource,
  directory: string,
  since: number
): string[] {
  const found: string[] = [];
  const take = (folder: string, depth: number): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(folder, {withFileTypes: true});
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        if (depth < TRANSCRIPT_DEPTH) take(full, depth + 1);
        continue;
      }
      if (!entry.isFile() || !source.wanted(full)) continue;
      try {
        if (fs.statSync(full).mtimeMs >= since) found.push(full);
      } catch {
        // Removed between being listed and being looked at.
      }
    }
  };
  take(directory, 0);
  return found;
}

export interface TranscriptHours {
  readonly hours: number[];
  readonly transcripts: number;
  readonly limits: LimitStanding[];
  readonly truncated: boolean;
}

export function transcriptHours(
  until: string,
  hours: number,
  source: TranscriptSource = CLAUDE_TRANSCRIPTS,
  home: string = userHome()
): TranscriptHours {
  const end = Date.parse(until);
  const start = end - hours * HOUR_MS;
  const files = source.folders
    .flatMap(steps =>
      transcriptsSince(source, path.join(home, ...steps), start)
    )
    .sort();
  const read = files.slice(0, MAX_TRANSCRIPTS);
  const kept = keptBySource.get(source.harness) ?? new Map<string, Kept>();
  keptBySource.set(source.harness, kept);
  const totals = Array.from({length: hours}, () => 0);
  const counted = new Set<string>();
  const limits: LimitReading[] = [];
  let transcripts = 0;
  for (const file of read) {
    let state: Kept;
    try {
      state = readAdded(source, kept, file);
    } catch {
      continue;
    }
    let held = false;
    for (const [id, reply] of state.replies) {
      if (reply.at < start || reply.at >= end || counted.has(id)) continue;
      counted.add(id);
      held = true;
      const index = hours - 1 - Math.floor((end - 1 - reply.at) / HOUR_MS);
      totals[index] = (totals[index] ?? 0) + reply.tokens;
    }
    if (held) transcripts += 1;
    for (const note of state.limits) {
      if (Date.parse(note.at) < end) {
        limits.push({...note, harness: source.harness});
      }
    }
  }
  const listed = new Set(read);
  for (const file of kept.keys()) if (!listed.has(file)) kept.delete(file);
  return {
    hours: totals,
    transcripts,
    limits: standingLimits(
      limits.sort((a, b) => a.at.localeCompare(b.at)),
      until
    ),
    truncated: files.length > read.length,
  };
}
