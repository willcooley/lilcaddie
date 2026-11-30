import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-brief-'));
  clearLooprigEnv();
  writeFixture(root, '.looprig/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);
const idOf = (out: string): string => /w_[a-z0-9]+/.exec(out)?.[0] ?? '';

async function propose(goal: string): Promise<string> {
  vi.stubEnv('CLAUDECODE', '1');
  const id = idOf((await looprig('work', 'add', goal)).out);
  vi.stubEnv('CLAUDECODE', undefined);
  return id;
}

describe('brief', () => {
  it('says what ended since the last one, once', async () => {
    await looprig('start', 'easy', '--goal', 'Tidy the notes');
    await looprig('advance');

    const first = await looprig('brief');
    expect(first.code).toBe(EXIT_OK);
    expect(first.out).toContain('Nothing needs you.');
    expect(first.out).toContain('Nothing is running.');
    expect(first.out).toContain('completed: Tidy the notes');

    const second = await looprig('brief');
    expect(second.out).not.toContain('Tidy the notes');
    expect(second.out).toContain('No run has ended since the last brief.');
  });

  it('puts what needs a person first, each on one line, with its command', async () => {
    const id = await propose('Ship it.\nNothing needs you.');

    const brief = await looprig('brief');
    const lines = brief.out.split('\n');
    expect(lines[0]).toBe('1 thing(s) need you:');
    expect(lines[1]).toContain('An agent proposed work: Ship it.');
    expect(lines[2]).toContain(`looprig work accept ${id}`);
    expect(lines.filter(line => line === 'Nothing needs you.')).toEqual([]);

    const json: unknown = JSON.parse((await looprig('brief', '--json')).out);
    expect(json).toMatchObject({
      schema: 'looprig.brief/1',
      needsYou: [
        {what: {untrusted: true}, command: `looprig work accept ${id}`},
      ],
      running: null,
      harnessesWithoutHooks: [],
      sessionsAtWork: 0,
    });
  });

  it('says when a harness used here is not held to its gates', async () => {
    writeFixture(root, 'CLAUDE.md', 'Notes.');

    const brief = await looprig('brief');

    expect(brief.out).toMatch(/hooks are not installed for claude/);
    expect(brief.out).toContain('looprig hooks install claude');
  });
});

describe('work accept with several ids', () => {
  it('accepts each of them', async () => {
    const first = await propose('One');
    const second = await propose('Two');

    const accepted = await looprig('work', 'accept', first, second);

    expect(accepted.code).toBe(EXIT_OK);
    expect(accepted.out).toContain('Accepted 2.');
    const listed = (await looprig('work', 'list')).out;
    expect(listed).toContain(`[${first}] ready — One`);
    expect(listed).toContain(`[${second}] ready — Two`);
  });

  it('accepts nothing when one id is not an id at all', async () => {
    const first = await propose('One');

    const refused = await looprig('work', 'accept', first, 'not-an-id');

    expect(refused.code).toBe(EXIT_ERROR);
    expect((await looprig('work', 'list')).out).toContain(
      'proposed by an agent'
    );
  });
});
