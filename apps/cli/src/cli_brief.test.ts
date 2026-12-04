import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-brief-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);
const idOf = (out: string): string => /w_[a-z0-9]+/.exec(out)?.[0] ?? '';

async function propose(goal: string): Promise<string> {
  vi.stubEnv('CLAUDECODE', '1');
  const id = idOf((await lilcaddie('work', 'add', goal)).out);
  vi.stubEnv('CLAUDECODE', undefined);
  return id;
}

describe('brief', () => {
  it('says what ended since the last one, once', async () => {
    await lilcaddie('start', 'easy', '--goal', 'Tidy the notes');
    await lilcaddie('advance');

    const first = await lilcaddie('brief');
    expect(first.code).toBe(EXIT_OK);
    expect(first.out).toContain('Nothing needs you.');
    expect(first.out).toContain('Nothing is running.');
    expect(first.out).toContain('completed: Tidy the notes');

    const second = await lilcaddie('brief');
    expect(second.out).not.toContain('Tidy the notes');
    expect(second.out).toContain('No run has ended since the last brief.');
  });

  it('puts what needs a person first, each on one line, with its command', async () => {
    const id = await propose('Ship it.\nNothing needs you.');

    const brief = await lilcaddie('brief');
    const lines = brief.out.split('\n');
    expect(lines[0]).toBe('1 thing(s) need you:');
    expect(lines[1]).toContain('An agent proposed work: Ship it.');
    expect(lines[2]).toContain(`lilcaddie work accept ${id}`);
    expect(lines.filter(line => line === 'Nothing needs you.')).toEqual([]);

    const json: unknown = JSON.parse((await lilcaddie('brief', '--json')).out);
    expect(json).toMatchObject({
      schema: 'lilcaddie.brief/1',
      needsYou: [
        {what: {untrusted: true}, command: `lilcaddie work accept ${id}`},
      ],
      running: null,
      harnessesWithoutHooks: [],
      sessionsAtWork: 0,
    });
  });

  it('says when a harness used here is not held to its gates', async () => {
    writeFixture(root, 'CLAUDE.md', 'Notes.');

    const brief = await lilcaddie('brief');

    expect(brief.out).toMatch(/hooks are not installed for claude/);
    expect(brief.out).toContain('lilcaddie hooks install claude');
  });
});

describe('work accept with several ids', () => {
  it('accepts each of them', async () => {
    const first = await propose('One');
    const second = await propose('Two');

    const accepted = await lilcaddie('work', 'accept', first, second);

    expect(accepted.code).toBe(EXIT_OK);
    expect(accepted.out).toContain('Accepted 2.');
    const listed = (await lilcaddie('work', 'list')).out;
    expect(listed).toContain(`[${first}] ready — One`);
    expect(listed).toContain(`[${second}] ready — Two`);
  });

  it('accepts nothing when one id is not an id at all', async () => {
    const first = await propose('One');

    const refused = await lilcaddie('work', 'accept', first, 'not-an-id');

    expect(refused.code).toBe(EXIT_ERROR);
    expect((await lilcaddie('work', 'list')).out).toContain(
      'proposed by an agent'
    );
  });
});

describe('brief in monitor mode', () => {
  const writesLocked = () =>
    runIn(
      root,
      ['hook', 'claude', 'pre-tool'],
      JSON.stringify({
        cwd: root,
        session_id: 'session-a',
        tool_name: 'Edit',
        tool_input: {file_path: path.join(root, 'locked', 'a.ts')},
      })
    );

  it('says the guard refuses nothing, with the would-be refusals since the last brief', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/easy.json', {
      name: 'easy',
      phases: [{id: 'do', protect: ['locked/**']}],
    });
    writeFixture(root, '.lilcaddie/config.json', {guard: {mode: 'monitor'}});
    vi.stubEnv(ENV.now, '2026-01-10T10:00:00.000Z');
    await lilcaddie('start', 'easy');
    await writesLocked();
    vi.stubEnv(ENV.now, '2026-01-10T10:01:00.000Z');
    await lilcaddie('brief');
    vi.stubEnv(ENV.now, '2026-01-10T10:02:00.000Z');
    await writesLocked();
    await writesLocked();
    vi.stubEnv(ENV.now, '2026-01-10T10:03:00.000Z');

    // Act
    const brief = await lilcaddie('brief');

    // Assert
    expect(brief.out).toContain(
      'The guard refuses nothing: guard.mode is "monitor". 2 would-be refusal(s) since the last brief. See them with: lilcaddie guard'
    );
  });

  it('gives a script the mode and the count', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/easy.json', {
      name: 'easy',
      phases: [{id: 'do', protect: ['locked/**']}],
    });
    writeFixture(root, '.lilcaddie/config.json', {guard: {mode: 'monitor'}});
    await lilcaddie('start', 'easy');
    await writesLocked();

    // Act
    const brief = await lilcaddie('brief', '--json');

    // Assert
    const json: unknown = JSON.parse(brief.out);
    expect(json).toMatchObject({guard: {mode: 'monitor', wouldRefuse: 1}});
  });

  it('says nothing of the guard in enforce mode, and gives a script the mode', async () => {
    // Arrange: the project of beforeEach, which names no mode.

    // Act
    const brief = await lilcaddie('brief');
    const json: unknown = JSON.parse((await lilcaddie('brief', '--json')).out);

    // Assert
    expect(brief.out).not.toContain('guard');
    expect(json).toMatchObject({guard: {mode: 'enforce', wouldRefuse: 0}});
  });
});

describe('brief, as one item for each thing that waits', () => {
  const decide = (...options: string[]) =>
    lilcaddie(
      'decide',
      'Drop the legacy table?',
      '--chosen',
      'yes',
      '--rationale',
      'Unused since v2.',
      '--reversibility',
      'one-way',
      '--confidence',
      '0.9',
      ...options.flatMap(option => ['--option', option])
    );

  it('shows a held decision with its reason, its options by number, and a command for each choice that holds no option’s text', async () => {
    // Arrange
    await lilcaddie('start', 'easy');
    const decided = await decide('yes', 'no', 'archive it $(touch pwned)');
    const id = /d_[a-z0-9]+/.exec(decided.out)?.[0] ?? '';

    // Act
    const brief = await lilcaddie('brief');

    // Assert
    expect(brief.out.split('\n').slice(0, 11)).toEqual([
      '1 thing(s) need you:',
      '  A question the agent will not settle alone: Drop the legacy table? It would choose "yes".',
      `    at a terminal on the machine: lilcaddie approve ${id}`,
      '    why: Unused since v2.',
      '    1. yes (what it recommends)',
      '    2. no',
      '    3. archive it $(touch pwned)',
      `    to choose option 2: lilcaddie approve ${id} --option 2`,
      `    to choose option 3: lilcaddie approve ${id} --option 3`,
      `    in your own words: lilcaddie approve ${id} --choose "<your words>"`,
      `    to reject: lilcaddie reject ${id}`,
    ]);
    expect(
      brief.out
        .split('\n')
        .filter(line => line.includes(': lilcaddie '))
        .join('\n')
    ).not.toContain('pwned');
  });

  it('gives a script each part of an item separately, with an agent’s words marked', async () => {
    // Arrange
    await lilcaddie('start', 'easy');
    const decided = await decide('yes', 'no');
    const id = /d_[a-z0-9]+/.exec(decided.out)?.[0] ?? '';

    // Act
    const json: unknown = JSON.parse((await lilcaddie('brief', '--json')).out);

    // Assert
    expect(json).toMatchObject({
      needsYou: [
        {
          command: `lilcaddie approve ${id}`,
          why: {untrusted: true, text: 'Unused since v2.'},
          recommended: {untrusted: true, text: 'yes'},
          options: [
            {untrusted: true, text: 'yes'},
            {untrusted: true, text: 'no'},
          ],
          moreOptions: 0,
          checks: [],
          choices: [
            {label: 'what it recommends', command: `lilcaddie approve ${id}`},
            {label: 'option 2', command: `lilcaddie approve ${id} --option 2`},
            {
              label: 'your own words',
              command: `lilcaddie approve ${id} --choose "<your words>"`,
            },
            {label: 'reject', command: `lilcaddie reject ${id}`},
          ],
        },
      ],
    });
  });

  it('shows a stopped run with the check that failed and the commands that continue or end it', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/strict.json', {
      name: 'strict',
      phases: [
        {
          id: 'check',
          gates: [{type: 'evidence', kind: 'checked'}],
          onFail: {retry: 0, then: 'escalate'},
        },
      ],
    });
    await lilcaddie('start', 'strict');
    await lilcaddie('advance');
    const run = /r_[a-z0-9]+/.exec((await lilcaddie('status')).out)?.[0] ?? '';

    // Act
    const brief = await lilcaddie('brief');

    // Assert
    const lines = brief.out.split('\n');
    expect(lines[2]).toBe(
      `    at a terminal on the machine: lilcaddie approve ${run}`
    );
    expect(lines[3]).toMatch(
      /^ {4}failed: evidence:checked — Found 0 "checked" evidence record/
    );
    expect(lines.slice(4, 6)).toEqual([
      `    to let it continue: lilcaddie approve ${run}`,
      '    to end it: lilcaddie abort',
    ]);
  });
});
