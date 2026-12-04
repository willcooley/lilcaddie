import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, type ErrorCode} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  fileContains,
  printFile,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {CASE_FORMAT, parseCase, type FrozenCase} from '../engine/cases.js';
import {openProject} from './project.js';
import {
  COPY_PREFIX,
  MAX_CANDIDATE_LINES,
  STALE_COPY_HOURS,
  applyCandidate,
  measureCase,
  readCandidate,
  type MeasureOptions,
} from './tune.js';

allowLongTests();

let base: string;
let root: string;
let temporary: string;
let first: string;

const LOOP = '.lilcaddie/loops/notes.json';
const INSTRUCTIONS = 'Write the notes.';
const CHECK = fileContains('notes.txt', 'done');

function loop(instructions: string, check = CHECK): unknown {
  return {
    name: 'notes',
    phases: [
      {
        id: 'write',
        instructions,
        gates: [{type: 'command', run: check}],
        onFail: {retry: 5, then: 'escalate'},
      },
    ],
  };
}

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-tune-test-'));
  root = path.join(base, 'app');
  temporary = path.join(base, 'tmp');
  fs.mkdirSync(root);
  fs.mkdirSync(temporary);
  clearLilCaddieEnv();
  writeFixture(root, LOOP, loop(INSTRUCTIONS));
  writeFixture(root, '.lilcaddie/skills/notes/SKILL.md', 'Keep notes short.\n');
  writeFixture(root, 'old.txt', 'old\n');
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'first');
  first = git('rev-parse', 'HEAD');
  fs.rmSync(path.join(root, 'old.txt'));
  git('add', '-A');
  git('commit', '-q', '-m', 'second');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
});

function frozen(overrides: Record<string, unknown> = {}): FrozenCase {
  return parseCase(
    JSON.stringify({
      format: CASE_FORMAT,
      run: 'r_aaaaaaaaaaaaaaaa',
      loop: 'notes',
      loopHash: 'as-it-was',
      goal: 'Write the notes.',
      commit: first,
      attempts: 1,
      phases: [],
      startedAt: '2026-11-29T00:00:00.000Z',
      endedAt: '2026-11-29T00:10:00.000Z',
      frozenAt: '2026-11-29T00:11:00.000Z',
      ...overrides,
    })
  );
}

const measure = (command: string, options: Partial<MeasureOptions> = {}) =>
  measureCase(root, frozen(), {command, ...options});

function candidate(files: Record<string, unknown>): string {
  const directory = path.join(root, 'docs', 'tune', 'trial', 'candidate');
  fs.rmSync(directory, {recursive: true, force: true});
  for (const [relative, content] of Object.entries(files)) {
    writeFixture(directory, relative, content);
  }
  return directory;
}

async function codeOf(act: () => unknown): Promise<ErrorCode | null> {
  try {
    await act();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : null;
  }
  return null;
}

function messageOf(act: () => unknown): string {
  try {
    act();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return '';
}

describe('measureCase', () => {
  it('does the case’s work on a copy and scores a run that completes first try as 1', async () => {
    const measured = await measure(writeToFile('notes.txt', 'done'));

    expect(measured).toMatchObject({
      case: 'r_aaaaaaaaaaaaaaaa',
      loop: 'notes',
      commit: first,
      status: 'completed',
      completed: true,
      rounds: 1,
      evaluations: 1,
      failedEvaluations: 0,
      score: 1,
      tokens: null,
    });
    expect(measured.candidate.changes).toEqual([]);
    expect(fs.existsSync(path.join(root, 'notes.txt'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
  });

  it('halves the score for a failed evaluation, and keeps what the check last said', async () => {
    const secondTime = `${fileContains('seen.txt', 'x')} && ${writeToFile('notes.txt', 'done')} || ${writeToFile('seen.txt', 'x')}`;

    const measured = await measure(secondTime);

    expect(measured).toMatchObject({
      completed: true,
      rounds: 2,
      evaluations: 2,
      failedEvaluations: 1,
      score: 0.5,
    });
    expect(measured.gates).toHaveLength(1);
    expect(measured.gates[0]).toMatchObject({phase: 'write', failures: 1});
    expect(measured.gates[0]?.lastFailure).not.toBeNull();
  });

  it('scores a run that does not complete in its rounds as 0', async () => {
    const measured = await measure(exitWith(0), {rounds: 2});

    expect(measured).toMatchObject({
      status: 'active',
      completed: false,
      rounds: 2,
      failedEvaluations: 2,
      score: 0,
    });
  });

  it('scores a loop of several phases, each passed at the first try, as 1', async () => {
    writeFixture(root, LOOP, {
      name: 'notes',
      phases: [
        {id: 'write', gates: [{type: 'command', run: CHECK}]},
        {
          id: 'review',
          gates: [{type: 'command', run: fileContains('review.txt', 'read')}],
        },
      ],
    });
    const phaseByPhase = `${fileContains('notes.txt', 'done')} && ${writeToFile('review.txt', 'read')} || ${writeToFile('notes.txt', 'done')}`;

    const measured = await measure(phaseByPhase, {rounds: 3});

    expect(measured).toMatchObject({
      completed: true,
      rounds: 2,
      evaluations: 2,
      failedEvaluations: 0,
      score: 1,
    });
  });

  it('does not count a gate that only observes against the score', async () => {
    writeFixture(root, LOOP, {
      name: 'notes',
      phases: [
        {
          id: 'write',
          gates: [
            {type: 'command', run: CHECK},
            {type: 'command', run: exitWith(1), mode: 'observe'},
          ],
        },
      ],
    });

    const measured = await measure(writeToFile('notes.txt', 'done'));

    expect(measured).toMatchObject({failedEvaluations: 0, score: 1});
  });

  it('leaves a person’s approval out of the copy, so a run that needs one can be scored', async () => {
    writeFixture(root, LOOP, {
      name: 'notes',
      phases: [
        {
          id: 'write',
          gates: [{type: 'command', run: CHECK}, {type: 'approval'}],
        },
      ],
    });

    const measured = await measure(writeToFile('notes.txt', 'done'));

    expect(measured).toMatchObject({
      completed: true,
      score: 1,
      approvalsLeftOut: 1,
    });
    expect(fs.readFileSync(path.join(root, LOOP), 'utf8')).toContain(
      'approval'
    );
  });

  it('says the command failed where it exited badly and the run did not complete', async () => {
    const failed = await measure(exitWith(3), {rounds: 1});
    expect(failed).toMatchObject({completed: false, score: 0});
    expect(failed.agentFailed).toBe('The command exited 3 in round 1.');

    const notYet = await measure(exitWith(2), {rounds: 1});
    expect(notYet.agentFailed).toBeNull();

    const done = await measure(
      `${writeToFile('notes.txt', 'done')}&& ${exitWith(3)}`
    );
    expect(done).toMatchObject({completed: true, agentFailed: null});
  });

  it('gives the copy one commit and none of the repository’s history', async () => {
    const measured = await measure('git log --all --format=%s', {rounds: 1});

    expect(measured.output.trim().split(/\r?\n/)).toEqual([
      'Where this case began, under the definitions it is measured with',
    ]);
  });

  it('copies in what git ignores when told to, and only then', async () => {
    writeFixture(root, '.gitignore', 'deps/\n');
    writeFixture(root, 'deps/ready.txt', 'ready\n');
    writeFixture(
      root,
      LOOP,
      loop(INSTRUCTIONS, fileContains(path.join('deps', 'ready.txt'), 'ready'))
    );

    const without = await measure(exitWith(0), {rounds: 1});
    const withDeps = await measure(exitWith(0), {rounds: 1, include: ['deps']});

    expect(without.completed).toBe(false);
    expect(withDeps.completed).toBe(true);
  });

  it('refuses a candidate folder that is not there, or changes nothing', async () => {
    const missing = path.join(root, 'docs', 'tune', 'trial', 'candidat');
    expect(await codeOf(() => measure(exitWith(0), {candidate: missing}))).toBe(
      'E_INVALID_INPUT'
    );
    const same = candidate({'loops/notes.json': loop(INSTRUCTIONS)});
    expect(await codeOf(() => measure(exitWith(0), {candidate: same}))).toBe(
      'E_INVALID_INPUT'
    );
  });

  it('begins from the commit the case began at, under the definitions as they are now', async () => {
    writeFixture(
      root,
      LOOP,
      loop(INSTRUCTIONS, fileContains('old.txt', 'old'))
    );

    const measured = await measure(exitWith(0), {rounds: 1});

    expect(measured.completed).toBe(true);
  });

  it('shows the agent the candidate’s text, and leaves the project’s own as it was', async () => {
    const directory = candidate({
      'loops/notes.json': loop('Write the notes, and end with the word done.'),
    });

    const measured = await measure(printFile(path.join(...LOOP.split('/'))), {
      rounds: 1,
      candidate: directory,
    });

    expect(measured.output).toContain('end with the word done');
    expect(measured.candidate.changes).toEqual([
      {path: 'loops/notes.json', added: 1, removed: 1},
    ]);
    expect(fs.readFileSync(path.join(root, LOOP), 'utf8')).not.toContain(
      'end with the word done'
    );
  });

  it('lets the caller prepare the copy before the work starts', async () => {
    const measured = await measure(exitWith(0), {
      rounds: 1,
      prepare: copy => {
        fs.writeFileSync(path.join(copy, 'notes.txt'), 'done');
      },
    });

    expect(measured.completed).toBe(true);
  });

  it('starts the command as a run’s worker, with no record but the copy’s', async () => {
    vi.stubEnv(ENV.gate, '1');
    const marks = `echo ${process.platform === 'win32' ? `%${ENV.driver}%-%${ENV.gate}%-%${ENV.run}%` : `$${ENV.driver}-$${ENV.gate}-$${ENV.run}`}`;

    const measured = await measure(marks, {rounds: 1});

    // cmd prints a variable that is not set as its own name.
    expect(measured.output.trim()).toMatch(
      new RegExp(`^1-(%${ENV.gate}%)?-r_[a-z0-9]+$`)
    );
  });

  it('removes the copy when the work cannot start, and says why', async () => {
    vi.stubEnv('TEMP', temporary);
    vi.stubEnv('TMP', temporary);
    vi.stubEnv('TMPDIR', temporary);

    expect(
      await codeOf(() =>
        measureCase(root, frozen({commit: 'a'.repeat(40)}), {
          command: exitWith(0),
        })
      )
    ).toBe('E_INVALID_INPUT');
    const notText = candidate({'loops/notes.json': loop('')});
    fs.writeFileSync(
      path.join(notText, 'loops', 'notes.json'),
      JSON.stringify(loop('')).replace('"instructions":""', '"instructions":5')
    );
    expect(await codeOf(() => measure(exitWith(0), {candidate: notText}))).toBe(
      'E_INVALID_DEFINITION'
    );

    expect(fs.readdirSync(temporary)).toEqual([]);
  });

  it('removes copies abandoned a day ago before it makes its own, and leaves newer ones', async () => {
    vi.stubEnv('TEMP', temporary);
    vi.stubEnv('TMP', temporary);
    vi.stubEnv('TMPDIR', temporary);
    const abandoned = path.join(temporary, `${COPY_PREFIX}killed`);
    const recent = path.join(temporary, `${COPY_PREFIX}running`);
    const unrelated = path.join(temporary, 'someone-elses');
    for (const directory of [abandoned, recent, unrelated]) {
      writeFixture(directory, 'copy/file.txt', 'x');
    }
    const longAgo = new Date(
      Date.parse('2026-01-01T00:00:00.000Z') -
        (STALE_COPY_HOURS + 1) * 3_600_000
    );
    fs.utimesSync(abandoned, longAgo, longAgo);
    fs.utimesSync(unrelated, longAgo, longAgo);
    const now = new Date('2026-01-01T00:00:00.000Z');
    fs.utimesSync(recent, now, now);
    vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');

    await measure(writeToFile('notes.txt', 'done'));

    expect(fs.readdirSync(temporary).sort()).toEqual([
      `${COPY_PREFIX}running`,
      'someone-elses',
    ]);
  });

  it('refuses a case with no commit, a loop that is gone, rounds out of range and no command', async () => {
    const refused = (
      overrides: Record<string, unknown>,
      options: Partial<MeasureOptions> = {}
    ) =>
      codeOf(() =>
        measureCase(root, frozen(overrides), {
          command: exitWith(0),
          ...options,
        })
      );

    expect(await refused({commit: null})).toBe('E_INVALID_INPUT');
    expect(await refused({loop: 'gone'})).toBe('E_NOT_FOUND');
    expect(await refused({}, {rounds: 0})).toBe('E_INVALID_INPUT');
    expect(await refused({}, {command: ' '})).toBe('E_INVALID_INPUT');
  });

  it('is refused to a process that is itself doing a run’s work, and where the record is kept elsewhere', async () => {
    vi.stubEnv(ENV.driver, '1');
    expect(await codeOf(() => measure(exitWith(0)))).toBe('E_INVALID_INPUT');
    vi.stubEnv(ENV.driver, '');
    vi.stubEnv(ENV.db, path.join(base, 'elsewhere.db'));
    expect(await codeOf(() => measure(exitWith(0)))).toBe('E_INVALID_INPUT');
    expect(fs.existsSync(path.join(base, 'elsewhere.db'))).toBe(false);
  });
});

describe('tuningWon', () => {
  const DIGEST = 'the-candidate-digest';

  function tuned(evidence: Record<string, unknown>, pass = true) {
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
    return openProject(root, {
      gates: {
        'tune-won': () => ({pass, message: 'Measured.', evidence}),
      },
    });
  }

  it('is true only for a completed run of that name whose last measurement won with that candidate', async () => {
    const session = tuned({candidateDigest: DIGEST});
    try {
      const {engine} = session;
      const run = engine.startRun('tune', {goal: 'Tune the notes'});
      engine.setOutput('slug', 'notes-text');
      expect(engine.tuningWon('notes-text', DIGEST)).toBe(false);

      await engine.advance();

      expect(engine.getRun(run.id).status).toBe('completed');
      expect(engine.tuningWon('notes-text', DIGEST)).toBe(true);
      expect(engine.tuningWon('notes-text', 'another')).toBe(false);
      expect(engine.tuningWon('other-text', DIGEST)).toBe(false);
    } finally {
      session.close();
    }
  });
});

describe('readCandidate', () => {
  it('is no change where there is no folder, or the files are as they are', () => {
    expect(readCandidate(root, path.join(root, 'nowhere')).changes).toEqual([]);
    const same = candidate({'loops/notes.json': loop(INSTRUCTIONS)});
    expect(readCandidate(root, same).changes).toEqual([]);
  });

  it('counts the lines a reworded skill adds and removes, and names the change by its text', () => {
    const one = readCandidate(
      root,
      candidate({
        'skills/notes/SKILL.md': 'Keep notes short.\nEnd with done.\n',
      })
    );
    const other = readCandidate(
      root,
      candidate({'skills/notes/SKILL.md': 'Keep notes short.\nEnd with ok.\n'})
    );

    expect(one.changes).toEqual([
      {path: 'skills/notes/SKILL.md', added: 1, removed: 0},
    ]);
    expect(one.digest).not.toBe(other.digest);
  });

  it('refuses anything that is not text an agent is shown', () => {
    expect(
      messageOf(() =>
        readCandidate(root, candidate({'gates/easy.mjs': 'export default 1'}))
      )
    ).toContain('is not text an agent is shown');
    expect(
      messageOf(() =>
        readCandidate(root, candidate({'skills/new/SKILL.md': 'New.'}))
      )
    ).toContain('has no file of that name');
    expect(
      messageOf(() =>
        readCandidate(
          root,
          candidate({'loops/notes.json': loop(INSTRUCTIONS, exitWith(0))})
        )
      )
    ).toContain('changes more than the "instructions"');
    expect(
      messageOf(() =>
        readCandidate(root, candidate({'loops/notes.json': 'not json'}))
      )
    ).toContain('is not JSON');
  });

  it('refuses two changes at once, and a rewrite', () => {
    expect(
      messageOf(() =>
        readCandidate(
          root,
          candidate({
            'loops/notes.json': loop('Write them.'),
            'skills/notes/SKILL.md': 'Keep notes long.\n',
          })
        )
      )
    ).toContain('a candidate is one change');
    const rewrite = Array.from(
      {length: MAX_CANDIDATE_LINES + 1},
      (_, line) => `Rule ${line}.`
    ).join('\n');
    expect(
      messageOf(() =>
        readCandidate(root, candidate({'skills/notes/SKILL.md': rewrite}))
      )
    ).toContain(`at most ${MAX_CANDIDATE_LINES}`);
  });
});

describe('applyCandidate', () => {
  it('puts the one changed file in place, and nothing a candidate may not hold', () => {
    const directory = candidate({
      'skills/notes/SKILL.md': 'Keep notes short.\nEnd with done.\n',
    });

    const applied = applyCandidate(root, directory);

    expect(applied.changes.map(change => change.path)).toEqual([
      'skills/notes/SKILL.md',
    ]);
    expect(
      fs.readFileSync(
        path.join(root, '.lilcaddie', 'skills', 'notes', 'SKILL.md'),
        'utf8'
      )
    ).toContain('End with done.');
    expect(
      messageOf(() =>
        applyCandidate(root, candidate({'gates/easy.mjs': 'export default 1'}))
      )
    ).toContain('is not text an agent is shown');
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'gates'))).toBe(false);
  });

  it('is refused to an agent, and changes nothing', async () => {
    const directory = candidate({
      'skills/notes/SKILL.md': 'Keep notes short.\nEnd with done.\n',
    });
    vi.stubEnv('CLAUDECODE', '1');

    expect(await codeOf(() => applyCandidate(root, directory))).toBe(
      'E_HUMAN_ONLY'
    );
    expect(
      fs.readFileSync(
        path.join(root, '.lilcaddie', 'skills', 'notes', 'SKILL.md'),
        'utf8'
      )
    ).not.toContain('End with done.');
  });
});
