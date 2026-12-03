import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {readCandidate, readDefinitions} from '@lilcaddie/core';
import {findFlow} from '@lilcaddie/harness';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  fileContains,
  stubHome,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {selfVariables} from './commands/flow.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;
let commit: string;

const CASE = 'r_aaaaaaaaaaaaaaaa';
const FOLDER = 'docs/tune/notes-text';
const LOOP = '.lilcaddie/loops/notes.json';

const TUNE_WON_GATE = `import * as fs from 'node:fs';
import * as path from 'node:path';

export default context => {
  const results = JSON.parse(
    fs.readFileSync(
      path.join(
        context.root,
        'docs',
        'tune',
        String(context.outputs().slug),
        'results.json'
      ),
      'utf8'
    )
  );
  return {
    pass: true,
    message: 'Won.',
    evidence: {candidateDigest: results.candidateDigest},
  };
};
`;

const loop = (instructions: string): unknown => ({
  name: 'notes',
  phases: [
    {
      id: 'write',
      instructions,
      gates: [{type: 'command', run: fileContains('notes.txt', 'done')}],
    },
  ],
});

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-tune-replay-'));
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, LOOP, loop('Write the notes.'));
  writeFixture(root, '.lilcaddie/loops/tune.json', {
    name: 'tune',
    phases: [
      {
        id: 'propose',
        outputs: {slug: {}},
        gates: [{type: 'custom', name: 'tune-won'}],
      },
    ],
  });
  writeFixture(root, '.lilcaddie/gates/tune-won.mjs', TUNE_WON_GATE);
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'first');
  commit = git('rev-parse', 'HEAD');
  writeFixture(root, `.lilcaddie/cases/${CASE}.json`, {
    format: 'lilcaddie.case/1',
    run: CASE,
    loop: 'notes',
    loopHash: 'as-it-was',
    goal: 'Write the notes.',
    commit,
    attempts: 2,
    phases: [],
    startedAt: '2026-11-29T00:00:00.000Z',
    endedAt: '2026-11-29T00:10:00.000Z',
    frozenAt: '2026-11-29T00:11:00.000Z',
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

function candidate(instructions: string): void {
  writeFixture(
    root,
    `${FOLDER}/candidate/loops/notes.json`,
    loop(instructions)
  );
}

function measuredAs(results: Record<string, unknown>): void {
  writeFixture(root, `${FOLDER}/results.json`, {
    pass: true,
    candidateDigest: readCandidate(root, path.join(root, FOLDER, 'candidate'))
      .digest,
    definitions: readDefinitions(root).digest,
    ...results,
  });
}

async function wonInTheRecord(): Promise<void> {
  expect((await lilcaddie('start', 'tune', '--goal', 'Tune it')).code).toBe(
    EXIT_OK
  );
  await lilcaddie('output', 'set', 'slug', 'notes-text');
  const advanced = await lilcaddie('advance');
  expect(advanced.code, advanced.err).toBe(EXIT_OK);
}

describe('tune replay', () => {
  it('does a case again on a copy and prints how it went, as a document a gate reads', async () => {
    candidate('Write the notes, and end with the word done.');

    const result = await lilcaddie(
      'tune',
      'replay',
      CASE,
      '--candidate',
      `${FOLDER}/candidate`,
      '--json',
      '--',
      writeToFile('notes.txt', 'done')
    );

    expect(result.code, result.err).toBe(EXIT_OK);
    const document: unknown = JSON.parse(result.out);
    expect(document).toMatchObject({
      schema: 'lilcaddie.tune-replay/1',
      case: CASE,
      commit,
      completed: true,
      score: 1,
      failedEvaluations: 0,
      tokens: null,
      approvalsLeftOut: 0,
      agentFailed: null,
      candidate: {changes: [{path: 'loops/notes.json', added: 1, removed: 1}]},
      definitions: readDefinitions(root).digest,
      output: {untrusted: true},
    });
    expect(fs.existsSync(path.join(root, 'notes.txt'))).toBe(false);
  });

  it('says in words how a replay that did not complete went', async () => {
    const result = await lilcaddie(
      'tune',
      'replay',
      CASE,
      '--rounds',
      '1',
      '--',
      exitWith(0)
    );

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toContain('active, not completed in 1 round(s)');
    expect(result.out).toContain(
      '1 of 1 gate evaluation(s) failed. Score 0.00.'
    );
    expect(result.out).toContain('No token reading was recorded');
  });

  it('copies in a folder git ignores when --include names it', async () => {
    writeFixture(root, '.gitignore', 'deps/\n');
    writeFixture(root, 'deps/notes.txt', 'done\n');
    writeFixture(root, LOOP, {
      name: 'notes',
      phases: [
        {
          id: 'write',
          gates: [
            {
              type: 'command',
              run: fileContains(path.join('deps', 'notes.txt'), 'done'),
            },
          ],
        },
      ],
    });

    const result = await lilcaddie(
      'tune',
      'replay',
      CASE,
      '--include',
      'deps',
      '--rounds',
      '1',
      '--',
      exitWith(0)
    );

    expect(result.code, result.err).toBe(EXIT_OK);
  });

  it('says so when the command itself failed', async () => {
    const result = await lilcaddie(
      'tune',
      'replay',
      CASE,
      '--rounds',
      '1',
      '--',
      exitWith(3)
    );

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toContain(
      'The command exited 3 in round 1. That is the command failing, not the work'
    );
  });

  it('takes the command from a file, with its quoting as written', async () => {
    writeFixture(root, 'agent.txt', `${writeToFile('notes.txt', '"done"')}\n`);

    const result = await lilcaddie(
      'tune',
      'replay',
      CASE,
      '--command-file',
      'agent.txt'
    );

    expect(result.code, result.err).toBe(EXIT_OK);
    expect(result.out).toContain('completed in 1 round(s)');
  });

  it('needs one command, a case that is there, and definitions a person agreed to run', async () => {
    const noCommand = await lilcaddie('tune', 'replay', CASE);
    expect(noCommand.code).toBe(EXIT_ERROR);
    expect(noCommand.err).toMatch(/Give the command that does the work once/);
    writeFixture(root, 'two.txt', 'echo one\necho two\n');
    const twoLines = await lilcaddie(
      'tune',
      'replay',
      CASE,
      '--command-file',
      'two.txt'
    );
    expect(twoLines.err).toMatch(/must hold one command on one line/);
    const missing = await lilcaddie(
      'tune',
      'replay',
      CASE,
      '--command-file',
      'absent.txt'
    );
    expect(missing.err).toMatch(/cannot be read/);

    const noCase = await lilcaddie(
      'tune',
      'replay',
      'r_bbbbbbbbbbbbbbbb',
      '--',
      exitWith(0)
    );
    expect(noCase.err).toMatch(/There is no case at/);

    const untrusted = await runIn(
      root,
      ['tune', 'replay', CASE, '--', writeToFile('notes.txt', 'done')],
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );
    expect(untrusted.code).toBe(EXIT_ERROR);
    expect(untrusted.err).toMatch(/Nothing was run/);
    expect(untrusted.err).toMatch(/lilcaddie trust/);
  });

  it('refuses a candidate that changes what is judged, before any copy is made', async () => {
    writeFixture(root, `${FOLDER}/candidate/loops/notes.json`, {
      name: 'notes',
      phases: [{id: 'write', instructions: 'Write.', gates: []}],
    });

    const result = await lilcaddie(
      'tune',
      'replay',
      CASE,
      '--candidate',
      `${FOLDER}/candidate`,
      '--',
      exitWith(0)
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/changes more than the "instructions"/);
  });
});

describe('tune apply', () => {
  it('puts the measured candidate in place and says what a person does next', async () => {
    candidate('Write the notes, and end with the word done.');
    measuredAs({});
    await wonInTheRecord();

    const result = await lilcaddie('tune', 'apply', 'notes-text');

    expect(result.code, result.err).toBe(EXIT_OK);
    expect(result.out).toContain(
      'Changed .lilcaddie/loops/notes.json: 1 line(s) added, 1 removed.'
    );
    expect(result.out).toContain('lilcaddie trust');
    expect(fs.readFileSync(path.join(root, LOOP), 'utf8')).toContain(
      'end with the word done'
    );
  });

  it.each([
    ['a tuning that was never measured', null, /is not there/],
    [
      'a candidate that did not win',
      {pass: false},
      /does not record a candidate that won/,
    ],
    [
      'a candidate edited after it was measured',
      {candidateDigest: 'another'},
      /is not the candidate that was measured/,
    ],
    [
      'definitions that changed since',
      {definitions: 'another'},
      /is not what the candidate was measured against/,
    ],
  ])('refuses %s, and changes nothing', async (_what, results, why) => {
    candidate('Write the notes, and end with the word done.');
    if (results !== null) {
      measuredAs({});
      await wonInTheRecord();
      measuredAs(results);
    }

    const result = await lilcaddie('tune', 'apply', 'notes-text');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(why);
    expect(fs.readFileSync(path.join(root, LOOP), 'utf8')).not.toContain(
      'end with the word done'
    );
  });

  it('refuses a result that lilcaddie’s own record does not bear out', async () => {
    candidate('Write the notes, and end with the word done.');
    measuredAs({});

    const result = await lilcaddie('tune', 'apply', 'notes-text');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /holds no completed run of the tune flow named "notes-text"/
    );
    expect(fs.readFileSync(path.join(root, LOOP), 'utf8')).not.toContain(
      'end with the word done'
    );
  });

  it('is a person’s to run, and takes a slug and nothing else', async () => {
    candidate('Write the notes, and end with the word done.');
    measuredAs({});
    await wonInTheRecord();
    const elsewhere = await lilcaddie('tune', 'apply', '../notes-text');
    expect(elsewhere.code).toBe(EXIT_ERROR);
    expect(elsewhere.err).toMatch(/is not the name of a tuning/);

    vi.stubEnv('CLAUDECODE', '1');
    const agent = await lilcaddie('tune', 'apply', 'notes-text');

    expect(agent.code).toBe(EXIT_ERROR);
    expect(agent.err).toMatch(/inside an agent process/);
    expect(fs.readFileSync(path.join(root, LOOP), 'utf8')).not.toContain(
      'end with the word done'
    );
  });
});

describe('flow install tune', () => {
  it('fills in how lilcaddie is run, and leaves the agent command to start with it', async () => {
    fs.rmSync(path.join(root, '.lilcaddie', 'loops', 'tune.json'));
    fs.rmSync(path.join(root, '.lilcaddie', 'gates'), {recursive: true});

    const result = await lilcaddie('flow', 'install', 'tune');

    expect(result.code, result.err).toBe(EXIT_OK);
    expect(result.out).toMatch(/lilcaddie_command = /);
    expect(result.out).not.toContain('(agent_command)');
    const installed: unknown = JSON.parse(
      fs.readFileSync(path.join(root, '.lilcaddie/loops/tune.json'), 'utf8')
    );
    expect(JSON.stringify(installed)).toContain('{lilcaddie} sandbox run');
    expect(JSON.stringify(installed)).not.toContain('__LILCADDIE_COMMAND__');
  });

  it('is found current by update, which fills in the same value', async () => {
    fs.rmSync(path.join(root, '.lilcaddie', 'loops', 'tune.json'));
    fs.rmSync(path.join(root, '.lilcaddie', 'gates'), {recursive: true});
    await lilcaddie('flow', 'install', 'tune');

    const updated = await lilcaddie('update', '--harness', 'claude');

    expect(updated.code, updated.err).toBe(EXIT_OK);
    expect(updated.out).toContain('Flow "tune" is current.');
    const tune = findFlow('tune', root);
    expect(selfVariables(tune, 'node "/opt/lilcaddie.js"')).toEqual({
      lilcaddie_command: 'node "/opt/lilcaddie.js"',
    });
    expect(selfVariables(findFlow('quick', root), 'lilcaddie')).toEqual({});
  });
});
