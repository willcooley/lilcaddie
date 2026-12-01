import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {writeFixture} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  CLAUDE_TRANSCRIPTS,
  CODEX_TRANSCRIPTS,
  GEMINI_TRANSCRIPTS,
  transcriptHours,
} from './transcripts.js';

let base: string;

function reply(id: string, at: string, tokens: number): string {
  return JSON.stringify({
    type: 'assistant',
    timestamp: at,
    message: {
      id,
      usage: {
        input_tokens: tokens,
        output_tokens: 0,
        cache_read_input_tokens: tokens,
        cache_creation_input_tokens: 0,
      },
    },
  });
}

function session(relative: string, ...lines: string[]): string {
  writeFixture(base, relative, lines.map(line => `${line}\n`).join(''));
  return path.join(base, relative);
}

function transcript(relative: string, ...lines: string[]): string {
  return session(`.claude/projects/${relative}`, ...lines);
}

function claudeHours(until: string, hours: number): number[] {
  return transcriptHours(until, hours, CLAUDE_TRANSCRIPTS, base).hours;
}

interface CodexLimit {
  readonly used: number;
  readonly minutes: number;
  readonly resetsAt: string;
}

function codexCount(
  at: string,
  total: number | null,
  last: number,
  limits?: {readonly primary?: CodexLimit; readonly secondary?: CodexLimit}
): string {
  const window = (limit: CodexLimit | undefined): unknown =>
    limit === undefined
      ? null
      : {
          used_percent: limit.used,
          window_minutes: limit.minutes,
          resets_at: Date.parse(limit.resetsAt) / 1000,
        };
  return JSON.stringify({
    timestamp: at,
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info:
        total === null
          ? null
          : {
              total_token_usage: {input_tokens: total, total_tokens: total},
              last_token_usage: {input_tokens: last, total_tokens: last},
              model_context_window: 272_000,
            },
      rate_limits:
        limits === undefined
          ? null
          : {
              primary: window(limits.primary),
              secondary: window(limits.secondary),
              credits: null,
            },
    },
  });
}

function geminiReply(id: string, at: string, total: number | null): string {
  return JSON.stringify({
    id,
    timestamp: at,
    type: 'gemini',
    content: 'done',
    tokens: total === null ? null : {input: total, output: 0, cached: 0, total},
  });
}

const NOON = '2026-11-30T12:00:00.000Z';

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-transcripts-'));
});

afterEach(() => {
  fs.rmSync(base, {recursive: true, force: true});
});

describe('transcriptHours', () => {
  it('adds up every reply by its hour, across projects and the agents a session started', () => {
    transcript(
      'shop/s1.jsonl',
      '{"type":"user","timestamp":"2026-11-30T11:00:00.000Z"}',
      reply('a', '2026-11-30T10:30:00.000Z', 50),
      reply('b', '2026-11-30T11:59:59.000Z', 2),
      reply('old', '2026-11-29T11:00:00.000Z', 999)
    );
    transcript(
      'shop/s1/subagents/agent-1.jsonl',
      reply('c', '2026-11-30T11:10:00.000Z', 5)
    );
    transcript('blog/s2.jsonl', reply('d', '2026-11-30T10:05:00.000Z', 1));

    const read = transcriptHours(NOON, 3, CLAUDE_TRANSCRIPTS, base);

    expect(read).toEqual({
      hours: [0, 102, 14],
      transcripts: 3,
      limits: [],
      truncated: false,
    });
  });

  it('counts a reply once: its last line in a file, and one file of a continued session', () => {
    transcript(
      'shop/s1.jsonl',
      reply('a', '2026-11-30T11:30:00.000Z', 3),
      reply('a', '2026-11-30T11:30:01.000Z', 10)
    );
    transcript(
      'shop/s2.jsonl',
      reply('a', '2026-11-30T11:30:01.000Z', 10),
      reply('b', '2026-11-30T11:40:00.000Z', 1)
    );

    expect(claudeHours(NOON, 1)).toEqual([22]);
  });

  it('reads only what was added to a transcript since it last looked, and a line once it is whole', () => {
    const file = transcript(
      'shop/s1.jsonl',
      reply('a', '2026-11-30T11:30:00.000Z', 10)
    );
    const half = reply('b', '2026-11-30T11:40:00.000Z', 4);
    fs.appendFileSync(file, half.slice(0, 40));
    expect(claudeHours(NOON, 1)).toEqual([20]);

    fs.appendFileSync(file, `${half.slice(40)}\n`);
    expect(claudeHours(NOON, 1)).toEqual([28]);

    transcript('shop/s1.jsonl', reply('z', '2026-11-30T11:50:00.000Z', 1));
    expect(claudeHours(NOON, 1)).toEqual([2]);
  });

  it('counts nothing for lines it cannot read, or where there are no transcripts', () => {
    transcript(
      'shop/s1.jsonl',
      '{"type":"assistant","message":',
      '{"type":"assistant","timestamp":"2026-11-30T11:00:00.000Z","message":{"id":"x"}}',
      reply('a', 'not a time', 5)
    );

    expect(transcriptHours(NOON, 2, CLAUDE_TRANSCRIPTS, base)).toEqual({
      hours: [0, 0],
      transcripts: 0,
      limits: [],
      truncated: false,
    });
    expect(
      transcriptHours(NOON, 1, CLAUDE_TRANSCRIPTS, path.join(base, 'absent'))
        .hours
    ).toEqual([0]);
  });
});

describe('transcriptHours, for Codex', () => {
  const ROLLOUT =
    '.codex/sessions/2026/11/30/rollout-2026-11-30T10-00-00-a.jsonl';

  it('counts how far a session’s running total moved, line by line', () => {
    session(
      ROLLOUT,
      '{"timestamp":"2026-11-30T10:00:00.000Z","type":"session_meta","payload":{}}',
      codexCount('2026-11-30T10:10:00.000Z', 100, 100),
      codexCount('2026-11-30T10:10:05.000Z', 100, 100),
      codexCount('2026-11-30T10:20:00.000Z', null, 0),
      codexCount('2026-11-30T11:30:00.000Z', 160, 60),
      codexCount('2026-11-30T11:40:00.000Z', 150, 5),
      codexCount('2026-11-30T11:50:00.000Z', 157, 7)
    );
    session(
      '.codex/archived_sessions/rollout-2026-11-30T09-00-00-b.jsonl',
      codexCount('2026-11-30T11:55:00.000Z', 1, 1)
    );

    expect(transcriptHours(NOON, 2, CODEX_TRANSCRIPTS, base)).toEqual({
      hours: [100, 68],
      transcripts: 2,
      limits: [],
      truncated: false,
    });
  });

  it('counts a fork from where it left its parent, and a line it copied once', () => {
    session(
      ROLLOUT,
      codexCount('2026-11-30T11:00:00.000Z', 100, 100),
      codexCount('2026-11-30T11:10:00.000Z', 130, 30)
    );
    session(
      '.codex/sessions/2026/11/30/rollout-2026-11-30T11-20-00-b.jsonl',
      codexCount('2026-11-30T11:00:00.000Z', 100, 100),
      codexCount('2026-11-30T11:10:00.000Z', 130, 30),
      codexCount('2026-11-30T11:30:00.000Z', 135, 5)
    );
    session(
      '.codex/sessions/2026/11/30/rollout-2026-11-30T11-40-00-c.jsonl',
      codexCount('2026-11-30T11:45:00.000Z', 132, 2)
    );

    expect(transcriptHours(NOON, 1, CODEX_TRANSCRIPTS, base).hours).toEqual([
      137,
    ]);
  });

  it('keeps counting from the total it read last, when a rollout grows', () => {
    const file = session(
      ROLLOUT,
      codexCount('2026-11-30T11:00:00.000Z', 40, 40)
    );
    expect(transcriptHours(NOON, 1, CODEX_TRANSCRIPTS, base).hours).toEqual([
      40,
    ]);

    fs.appendFileSync(
      file,
      `${codexCount('2026-11-30T11:30:00.000Z', 55, 15)}\n`
    );

    expect(transcriptHours(NOON, 1, CODEX_TRANSCRIPTS, base).hours).toEqual([
      55,
    ]);
  });

  it('reads how much of each limit is used, with how it got there', () => {
    const five = {minutes: 300, resetsAt: '2026-11-30T14:00:00.000Z'};
    const week = {minutes: 10_080, resetsAt: '2026-12-04T00:00:00.000Z'};
    session(
      ROLLOUT,
      codexCount('2026-11-30T08:00:00.000Z', 10, 10, {
        primary: {used: 90, minutes: 300, resetsAt: '2026-11-30T09:00:00.000Z'},
        secondary: {...week, used: 20},
      }),
      codexCount('2026-11-30T10:00:00.000Z', 20, 10, {
        primary: {...five, used: 12.5},
        secondary: {...week, used: 20},
      }),
      codexCount('2026-11-30T11:00:00.000Z', 30, 10, {
        primary: {...five, used: 104},
        secondary: {used: 1, minutes: 43_200, resetsAt: week.resetsAt},
      })
    );
    session(
      '.codex/sessions/2026/11/29/rollout-2026-11-29T10-00-00-z.jsonl',
      codexCount('2026-11-30T11:30:00.000Z', 5, 5, {
        secondary: {...week, used: 22},
      })
    );

    expect(transcriptHours(NOON, 1, CODEX_TRANSCRIPTS, base).limits).toEqual([
      {
        harness: 'codex',
        window: 'five_hour',
        used: 100,
        at: '2026-11-30T11:00:00.000Z',
        resetsAt: five.resetsAt,
        history: [
          {at: '2026-11-30T10:00:00.000Z', used: 12.5},
          {at: '2026-11-30T11:00:00.000Z', used: 100},
        ],
      },
      {
        harness: 'codex',
        window: 'seven_day',
        used: 22,
        at: '2026-11-30T11:30:00.000Z',
        resetsAt: week.resetsAt,
        history: [
          {at: '2026-11-30T08:00:00.000Z', used: 20},
          {at: '2026-11-30T11:30:00.000Z', used: 22},
        ],
      },
    ]);
  });
});

describe('transcriptHours, for Gemini CLI', () => {
  it('counts each reply once, by its last record, in sessions and the agents they started', () => {
    session(
      '.gemini/tmp/shop/chats/session-2026-11-30T10-00-abcd1234.jsonl',
      '{"sessionId":"s","projectHash":"h","startTime":"2026-11-30T10:00:00.000Z","kind":"main"}',
      '{"id":"u1","timestamp":"2026-11-30T10:00:01.000Z","type":"user","content":"gemini"}',
      geminiReply('a', '2026-11-30T10:30:00.000Z', null),
      geminiReply('a', '2026-11-30T10:30:00.000Z', 50),
      geminiReply('b', '2026-11-30T11:10:00.000Z', 7),
      '{"$rewindTo":"b"}'
    );
    session(
      '.gemini/tmp/shop/chats/s/agent.jsonl',
      geminiReply('c', '2026-11-30T11:20:00.000Z', 3)
    );
    session(
      '.gemini/tmp/shop/logs.json',
      JSON.stringify({messages: [JSON.parse(geminiReply('x', NOON, 999))]})
    );

    expect(transcriptHours(NOON, 2, GEMINI_TRANSCRIPTS, base)).toEqual({
      hours: [50, 10],
      transcripts: 2,
      limits: [],
      truncated: false,
    });
  });

  it('reads a session an earlier version kept as one document, again when it is rewritten', () => {
    const document = (...replies: string[]): string =>
      JSON.stringify({
        sessionId: 's',
        messages: replies.map(reply => JSON.parse(reply) as unknown),
      });
    const file = path.join(base, '.gemini/tmp/shop/chats/session-old.json');
    writeFixture(
      base,
      '.gemini/tmp/shop/chats/session-old.json',
      document(geminiReply('a', '2026-11-30T11:00:00.000Z', 20))
    );
    session(
      '.gemini/tmp/shop/chats/session-old.jsonl',
      geminiReply('a', '2026-11-30T11:00:00.000Z', 20)
    );
    expect(transcriptHours(NOON, 1, GEMINI_TRANSCRIPTS, base).hours).toEqual([
      20,
    ]);

    fs.writeFileSync(
      file,
      document(
        geminiReply('a', '2026-11-30T11:00:00.000Z', 20),
        geminiReply('b', '2026-11-30T11:30:00.000Z', 4)
      )
    );
    expect(transcriptHours(NOON, 1, GEMINI_TRANSCRIPTS, base).hours).toEqual([
      24,
    ]);

    fs.writeFileSync(file, 'not json');
    expect(transcriptHours(NOON, 1, GEMINI_TRANSCRIPTS, base).hours).toEqual([
      20,
    ]);
  });
});
