import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  openProject,
  promptRecordSchema,
  tokenReadingSchema,
  type ActivityRow,
} from '@lilcaddie/core';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {hookConfig} from './config.js';
import {handleHook} from './hooks.js';
import {readTranscriptUsage, totalTokens} from './tokens.js';

let root: string;
let transcripts: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-tokens-'));
  transcripts = path.join(root, 'transcripts');
  fs.mkdirSync(transcripts);
  clearLilCaddieEnv();
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

function reply(
  id: string,
  usage: Readonly<Record<string, unknown>>
): Record<string, unknown> {
  return {type: 'assistant', message: {id, usage}, timestamp: 'whenever'};
}

function writeTranscript(name: string, lines: readonly unknown[]): string {
  const file = path.join(transcripts, name);
  fs.writeFileSync(
    file,
    lines
      .map(line => (typeof line === 'string' ? line : JSON.stringify(line)))
      .join('\n')
  );
  return file;
}

describe('readTranscriptUsage', () => {
  it('adds up the usage of each reply, by what the tokens were', () => {
    const file = writeTranscript('a.jsonl', [
      {type: 'user', message: {content: 'hello'}},
      reply('msg_1', {
        input_tokens: 10,
        output_tokens: 20,
        cache_read_input_tokens: 300,
        cache_creation_input_tokens: 40,
      }),
      reply('msg_2', {input_tokens: 1, output_tokens: 2}),
    ]);

    const usage = readTranscriptUsage(file, [root]);

    expect(usage).toEqual({
      input: 11,
      output: 22,
      cacheRead: 300,
      cacheWrite: 40,
      replies: 2,
    });
    expect(usage === null ? 0 : totalTokens(usage)).toBe(373);
  });

  it('counts a reply once, however many lines it was written across', () => {
    const file = writeTranscript('a.jsonl', [
      reply('msg_1', {input_tokens: 100, output_tokens: 5}),
      reply('msg_1', {input_tokens: 100, output_tokens: 40}),
      reply('msg_1', {input_tokens: 100, output_tokens: 80}),
    ]);

    expect(readTranscriptUsage(file, [root])).toMatchObject({
      input: 100,
      output: 80,
      replies: 1,
    });
  });

  it('skips a line it cannot read and still counts the rest', () => {
    const file = writeTranscript('a.jsonl', [
      reply('msg_1', {input_tokens: 5, output_tokens: 5}),
      '{"type":"assistant","message":{"id":"msg_2","usage":{"input_tok',
      {type: 'assistant', message: {id: 'msg_3'}},
      reply('msg_4', {input_tokens: 'many', output_tokens: 7}),
    ]);

    expect(readTranscriptUsage(file, [root])).toMatchObject({
      input: 5,
      output: 12,
      replies: 2,
    });
  });

  it('reads nothing from outside where transcripts are allowed to be', () => {
    const file = writeTranscript('a.jsonl', [
      reply('msg_1', {input_tokens: 5, output_tokens: 5}),
    ]);
    const elsewhere = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lilcaddie-other-')
    );
    try {
      expect(readTranscriptUsage(file, [elsewhere])).toBeNull();
      expect(
        readTranscriptUsage(path.join(root, '..', path.basename(file)), [root])
      ).toBeNull();
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });

  it('refuses a path that is relative, is not a .jsonl, or is not there', () => {
    const file = writeTranscript('a.jsonl', []);
    fs.writeFileSync(path.join(transcripts, 'notes.txt'), 'x');
    expect(readTranscriptUsage('transcripts/a.jsonl', [root])).toBeNull();
    expect(
      readTranscriptUsage(path.join(transcripts, 'notes.txt'), [root])
    ).toBeNull();
    expect(
      readTranscriptUsage(path.join(transcripts, 'gone.jsonl'), [root])
    ).toBeNull();
    expect(readTranscriptUsage(file, [root])).toMatchObject({replies: 0});
  });
});

describe('the prompt hook', () => {
  function writeProject(): void {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'file', path: 'DONE'}]}],
    });
  }

  function recorded(name: string): ActivityRow[] {
    const session = openProject(root, {actor: 'test'});
    try {
      return session.engine.activity({name, limit: 50});
    } finally {
      session.close();
    }
  }

  const send = (
    event: 'prompt' | 'stop',
    payload: Record<string, unknown>
  ): ReturnType<typeof handleHook> =>
    handleHook('claude', event, JSON.stringify({cwd: root, ...payload}), {
      cwd: root,
      transcriptRoots: [root],
    });

  it('records what the person typed, and says nothing back', async () => {
    writeProject();

    const outcome = await send('prompt', {
      prompt: '  Fix the login bug.  ',
      session_id: 's1',
    });

    expect(outcome).toEqual({output: null});
    const [row] = recorded(PROMPT_ACTIVITY);
    expect(row).toMatchObject({source: 'harness', ok: true});
    expect(promptRecordSchema.parse(JSON.parse(row?.args ?? ''))).toEqual({
      prompt: 'Fix the login bug.',
      chars: 18,
      session: 's1',
      agent: 'claude',
    });
  });

  it('attributes a prompt to the run that is live when it is sent', async () => {
    writeProject();
    const session = openProject(root, {actor: 'test'});
    let runId: string;
    try {
      runId = session.engine.startRun('work').id;
    } finally {
      session.close();
    }

    await send('prompt', {prompt: 'Carry on.'});

    expect(recorded(PROMPT_ACTIVITY)[0]?.runId).toBe(runId);
  });

  it('keeps a long prompt readable: cut to a length, with how long it was', async () => {
    writeProject();
    const long = 'word '.repeat(2_000).trim();

    await send('prompt', {prompt: long});

    const record = promptRecordSchema.parse(
      JSON.parse(recorded(PROMPT_ACTIVITY)[0]?.args ?? '')
    );
    expect(record.chars).toBe(long.length);
    expect(record.prompt.length).toBeLessThan(long.length);
    expect(long.startsWith(record.prompt)).toBe(true);
  });

  it('records nothing for an empty prompt, and does nothing outside a project', async () => {
    writeProject();
    expect(await send('prompt', {prompt: '   '})).toEqual({output: null});
    expect(recorded(PROMPT_ACTIVITY)).toEqual([]);

    const nowhere = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-none-'));
    try {
      expect(
        await handleHook(
          'claude',
          'prompt',
          JSON.stringify({cwd: nowhere, prompt: 'hello'}),
          {cwd: nowhere}
        )
      ).toEqual({output: null});
      expect(fs.readdirSync(nowhere)).toEqual([]);
    } finally {
      fs.rmSync(nowhere, {recursive: true, force: true});
    }
  });

  it('takes a token reading at each prompt and each stop, with what was used in between', async () => {
    writeProject();
    const file = writeTranscript('s1.jsonl', [
      reply('msg_1', {input_tokens: 100, output_tokens: 50}),
    ]);
    await send('prompt', {prompt: 'One.', transcript_path: file});

    fs.appendFileSync(
      file,
      `\n${JSON.stringify(reply('msg_2', {input_tokens: 200, output_tokens: 25, cache_read_input_tokens: 1_000}))}`
    );
    await send('stop', {transcript_path: file});
    await send('stop', {transcript_path: file});

    const readings = recorded(TOKENS_ACTIVITY)
      .map(row => tokenReadingSchema.parse(JSON.parse(row.args)))
      .reverse();
    expect(readings.map(reading => [reading.total, reading.delta])).toEqual([
      [150, 150],
      [1_375, 1_225],
    ]);
    expect(readings[1]).toMatchObject({
      session: 's1',
      input: 300,
      output: 75,
      cacheRead: 1_000,
    });
  });

  it('keeps two sessions’ readings apart', async () => {
    writeProject();
    const first = writeTranscript('s1.jsonl', [
      reply('msg_1', {input_tokens: 100, output_tokens: 0}),
    ]);
    const second = writeTranscript('s2.jsonl', [
      reply('msg_9', {input_tokens: 7, output_tokens: 0}),
    ]);

    await send('stop', {transcript_path: first});
    await send('stop', {transcript_path: second});

    expect(
      recorded(TOKENS_ACTIVITY)
        .map(row => tokenReadingSchema.parse(JSON.parse(row.args)))
        .map(reading => [reading.session, reading.delta])
    ).toEqual([
      ['s2', 7],
      ['s1', 100],
    ]);
  });

  it('finds a session’s last reading however many other readings came after it', async () => {
    writeProject();
    const file = writeTranscript('s1.jsonl', [
      reply('msg_1', {input_tokens: 100, output_tokens: 0}),
    ]);
    await send('stop', {transcript_path: file});
    const session = openProject(root, {actor: 'test'});
    try {
      for (let other = 1; other <= 201; other++) {
        session.engine.recordActivity({
          source: 'harness',
          name: TOKENS_ACTIVITY,
          args: {
            session: 'other',
            input: other,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            total: other,
            delta: 1,
          },
          ok: true,
          durationMs: 0,
        });
      }
    } finally {
      session.close();
    }
    fs.appendFileSync(
      file,
      `\n${JSON.stringify(reply('msg_2', {input_tokens: 5, output_tokens: 0}))}`
    );

    await send('stop', {transcript_path: file});

    const [latest] = recorded(TOKENS_ACTIVITY);
    expect(
      tokenReadingSchema.parse(JSON.parse(latest?.args ?? ''))
    ).toMatchObject({session: 's1', total: 105, delta: 5});
  }, 60_000);

  it('carries on when the transcript cannot be read: the prompt is still recorded', async () => {
    writeProject();

    await send('prompt', {
      prompt: 'Hello.',
      transcript_path: path.join(transcripts, 'missing.jsonl'),
    });

    expect(recorded(PROMPT_ACTIVITY)).toHaveLength(1);
    expect(recorded(TOKENS_ACTIVITY)).toEqual([]);
  });

  it('takes a secret out of a prompt before it is recorded, even one the cut would split', async () => {
    writeProject();
    const token = ['gh', 'p_', 'a1B2'.repeat(9)].join('');
    const padding = 'word '.repeat(296).trim();

    await send('prompt', {prompt: `Push with ${token} now.`});
    await send('prompt', {prompt: `${padding} ${token} and more`});

    const rows = recorded(PROMPT_ACTIVITY);
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain(token.slice(0, 12));
    expect(
      promptRecordSchema.parse(JSON.parse(rows[1]?.args ?? '')).prompt
    ).toBe('Push with [redacted:github-token] now.');
  });

  it('keeps only a prompt’s length where the project switches prompts off', async () => {
    writeProject();
    writeFixture(root, '.lilcaddie/config.json', {record: {prompts: false}});

    const outcome = await send('prompt', {prompt: 'Fix the login bug.'});

    expect(outcome).toEqual({output: null});
    const record = promptRecordSchema.parse(
      JSON.parse(recorded(PROMPT_ACTIVITY)[0]?.args ?? '')
    );
    expect(record.chars).toBe(18);
    expect(record.prompt).toMatch(/^\[not kept:/);
    expect(JSON.stringify(recorded(PROMPT_ACTIVITY))).not.toContain('login');
  });
});

describe('hookConfig', () => {
  it('asks each harness for its prompts, under that harness’s own event name', () => {
    const events = (harness: 'claude' | 'codex' | 'gemini'): string =>
      JSON.stringify(hookConfig(harness, 'lilcaddie')?.content);
    expect(events('claude')).toContain(
      '"UserPromptSubmit":[{"hooks":[{"type":"command","command":"lilcaddie hook claude prompt"}]}]'
    );
    expect(events('codex')).toContain('lilcaddie hook codex prompt');
    expect(events('gemini')).toContain(
      '"BeforeAgent":[{"hooks":[{"type":"command","command":"lilcaddie hook gemini prompt"}]}]'
    );
  });
});
