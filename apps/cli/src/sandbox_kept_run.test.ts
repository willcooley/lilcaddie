import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  branchHead,
  copyRepository,
  createSigningKey,
  enrollApprover,
  openProject,
  type RunBundle,
} from '@lilcaddie/core';
import {keptRuns, noteKeptRun, sandboxRunStateVolume} from '@lilcaddie/harness';
import {
  ENV,
  isLilCaddieError,
  newId,
  type RunId,
  type WorkId,
} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {
  assertBranchFree,
  branchKeptWith,
  bringBack,
  holdSignals,
  keptToAnswer,
  queueResultLine,
  recordThere,
  settleDrivenOn,
  type DockerEnded,
} from './commands/sandbox.js';
import {keptStillThere, removedVolumes} from './commands/sandbox_disk.js';

allowLongTests();

const TAG = '2026-12-05t13-11-38-718z';
const BRANCH = 'sandbox/kept';

let base: string;
let root: string;
let home: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-kept-run-'));
  root = path.join(base, 'repository');
  fs.mkdirSync(root);
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, '.lilcaddie/loops/quick.json', {
    name: 'quick',
    phases: [{id: 'do'}],
  });
  fs.writeFileSync(path.join(root, '.gitignore'), '.lilcaddie/state/\n');
  fs.writeFileSync(path.join(root, 'a.txt'), 'a\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'first');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

function thrown(work: () => unknown): unknown {
  try {
    work();
  } catch (error) {
    return error;
  }
  return undefined;
}

async function rejected(work: () => Promise<unknown>): Promise<unknown> {
  try {
    await work();
  } catch (error) {
    return error;
  }
  return undefined;
}

const ended = (answer: Partial<DockerEnded> = {}): DockerEnded => ({
  code: EXIT_OK,
  out: '',
  err: '',
  ...answer,
});

const NO_SUCH_VOLUME: Partial<DockerEnded> = {
  code: EXIT_ERROR,
  err: 'Error response from daemon: get lilcaddie-state: no such volume',
};

function docker(answers: {
  readonly inspect?: Partial<DockerEnded>;
  readonly running?: Partial<DockerEnded>;
  readonly listed?: Partial<DockerEnded>;
}): (args: readonly string[]) => Promise<DockerEnded> {
  return args => {
    if (args[0] === 'volume') return Promise.resolve(ended(answers.inspect));
    if (args[0] === 'ps') return Promise.resolve(ended(answers.running));
    return Promise.resolve(ended(answers.listed));
  };
}

function aKeptRun(branch = BRANCH): RunId {
  const run = newId('run');
  noteKeptRun(root, {
    run,
    loop: 'quick',
    status: 'escalated',
    reason: 'This phase needs human approval.',
    tag: TAG,
    branch,
    work: null,
    at: '2026-12-05T13:12:00.000Z',
  });
  return run;
}

function commitIn(directory: string, file: string): void {
  fs.writeFileSync(path.join(directory, file), `${file}\n`);
  git(directory, 'add', '-A');
  git(directory, 'commit', '-q', '-m', `Add ${file}`);
}

describe('recordThere', () => {
  it('says a record is gone only where Docker says there is no such volume', async () => {
    const there = await recordThere(docker({}), 'lilcaddie-state-a');
    const gone = await recordThere(
      docker({inspect: NO_SUCH_VOLUME}),
      'lilcaddie-state-a'
    );
    const unasked = await recordThere(
      docker({inspect: {code: EXIT_ERROR, err: 'Cannot connect to Docker'}}),
      'lilcaddie-state-a'
    );

    expect(there).toEqual({there: true});
    expect(gone).toMatchObject({there: false, gone: true});
    expect(unasked).toEqual({
      there: false,
      gone: false,
      said: 'Cannot connect to Docker',
    });
  });
});

describe('a kept run that is to be answered or driven on', () => {
  it('is given with the commit its branch is at, where its record is there and nothing has it open', async () => {
    git(root, 'branch', BRANCH);
    const run = aKeptRun();

    const target = await keptToAnswer(root, run, docker({}));

    expect(target.kept.run).toBe(run);
    expect(target.head).toBe(git(root, 'rev-parse', BRANCH));
  });

  it('is forgotten, and said to be gone, where Docker has no such volume', async () => {
    git(root, 'branch', BRANCH);
    const run = aKeptRun();

    const refused = await rejected(() =>
      keptToAnswer(root, run, docker({inspect: NO_SUCH_VOLUME}))
    );

    expect(isLilCaddieError(refused) ? refused.code : null).toBe('E_NOT_FOUND');
    expect(isLilCaddieError(refused) ? refused.message : '').toContain(
      'is gone'
    );
    expect(keptRuns(root)).toEqual([]);
  });

  it('stays noted where Docker could not be asked for its record', async () => {
    git(root, 'branch', BRANCH);
    const run = aKeptRun();

    const refused = await rejected(() =>
      keptToAnswer(
        root,
        run,
        docker({inspect: {code: EXIT_ERROR, err: 'Cannot connect to Docker'}})
      )
    );

    expect(isLilCaddieError(refused) ? refused.message : '').toContain(
      'Docker could not be asked'
    );
    expect(keptRuns(root).map(kept => kept.run)).toEqual([run]);
  });

  it('is refused while a container has its record open', async () => {
    git(root, 'branch', BRANCH);
    const run = aKeptRun();

    const refused = await rejected(() =>
      keptToAnswer(root, run, docker({running: {out: '3f2a9c1b77d0\n'}}))
    );

    expect(isLilCaddieError(refused) ? refused.code : null).toBe(
      'E_INVALID_INPUT'
    );
    expect(isLilCaddieError(refused) ? refused.message : '').toContain(
      'is being driven or answered now'
    );
  });

  it('is refused, saying how to put it back, where its branch is not in the repository', async () => {
    const run = aKeptRun();

    const refused = await rejected(() => keptToAnswer(root, run, docker({})));

    expect(isLilCaddieError(refused) ? refused.code : null).toBe('E_NOT_FOUND');
    expect(isLilCaddieError(refused) ? refused.hint : '').toContain(
      `git branch ${BRANCH} <commit>`
    );
  });
});

describe('the kept runs Docker still has records of', () => {
  it('keeps the note of a run whose record a listing left out and Docker still has by name', async () => {
    const run = aKeptRun();

    const there = await keptStillThere(root, docker({listed: {out: ''}}));

    expect(there.kept.map(kept => kept.run)).toEqual([run]);
    expect(keptRuns(root).map(kept => kept.run)).toEqual([run]);
  });

  it('forgets a run whose record Docker says is no such volume', async () => {
    aKeptRun();

    const there = await keptStillThere(
      root,
      docker({listed: {out: ''}, inspect: NO_SUCH_VOLUME})
    );

    expect(there.kept).toEqual([]);
    expect(keptRuns(root)).toEqual([]);
  });

  it('says whether a container has a listed record open', async () => {
    aKeptRun();
    const volume = sandboxRunStateVolume(root, TAG);

    const there = await keptStillThere(
      root,
      docker({listed: {out: `${volume} 1\n`}})
    );

    expect(there.volumes.get(volume)).toBe(true);
  });
});

describe('removedVolumes', () => {
  it('names the volumes a clearing removed, and none it failed to or that were not volumes', () => {
    const step = (action: readonly string[]) => ({
      what: 'a thing',
      bytes: null,
      action: {docker: action},
    });

    const removed = removedVolumes([
      {step: step(['volume', 'rm', 'lilcaddie-state-a-one']), problem: null},
      {step: step(['volume', 'rm', 'lilcaddie-state-a-two']), problem: 'busy'},
      {step: step(['rm', '--force', 'lilcaddie-run-one']), problem: null},
      {
        step: {what: 'a copy', bytes: 1, action: {directory: 'a-copy'}},
        problem: null,
      },
    ]);

    expect(removed).toEqual(['lilcaddie-state-a-one']);
  });
});

describe('a branch for a run’s work', () => {
  it('is refused before anything is started where the repository already has it', () => {
    git(root, 'branch', 'sandbox/mine');

    const refused = thrown(() => {
      assertBranchFree(root, 'sandbox/mine');
    });

    expect(isLilCaddieError(refused) ? refused.code : null).toBe(
      'E_INVALID_INPUT'
    );
    expect(isLilCaddieError(refused) ? refused.message : '').toContain(
      'Nothing was started: there is already a branch called sandbox/mine'
    );
    expect(
      thrown(() => {
        assertBranchFree(root, 'sandbox/new');
      })
    ).toBeUndefined();
  });

  it('goes on from the kept run’s branch where that branch has not moved', () => {
    git(root, 'branch', BRANCH);
    const copy = copyRepository(root, path.join(base, 'copy'), {
      at: git(root, 'rev-parse', BRANCH),
    });
    commitIn(copy.directory, 'b.txt');

    const taken = bringBack(root, copy, BRANCH, true);

    expect(taken).toMatchObject({branch: BRANCH, commits: 1});
    expect(branchHead(root, BRANCH)).toBe(taken?.head);
  });

  it('comes back on a branch beside the kept run’s where that branch moved meanwhile', () => {
    git(root, 'branch', BRANCH);
    const started = git(root, 'rev-parse', BRANCH);
    const copy = copyRepository(root, path.join(base, 'copy'), {at: started});
    commitIn(copy.directory, 'b.txt');
    commitIn(root, 'c.txt');
    git(root, 'branch', '--force', BRANCH, 'main');

    const taken = bringBack(root, copy, BRANCH, true);

    expect(taken).toMatchObject({branch: `${BRANCH}-2`, commits: 1});
    expect(branchHead(root, BRANCH)).toBe(git(root, 'rev-parse', 'main'));
  });

  it('is made at the commit the run started from, for a run that is kept and committed nothing', () => {
    const copy = copyRepository(root, path.join(base, 'copy'));

    const on = branchKeptWith(root, copy, BRANCH, null, false);

    expect(on).toBe(BRANCH);
    expect(branchHead(root, BRANCH)).toBe(copy.start);
  });

  it('is the one the work came back on, or the run’s own where it went on and committed nothing more', () => {
    const copy = copyRepository(root, path.join(base, 'copy'));
    const taken = {
      branch: `${BRANCH}-2`,
      head: copy.start,
      commits: 1,
      files: [],
      more: false,
    };

    expect(branchKeptWith(root, copy, BRANCH, taken, true)).toBe(`${BRANCH}-2`);
    expect(branchKeptWith(root, copy, BRANCH, null, true)).toBe(BRANCH);
    expect(branchHead(root, BRANCH)).toBeNull();
  });
});

describe('a kept run that was driven on and has ended', () => {
  /** A run of a claimed piece of work that completed; signed, a person enrolled here approved it on the way. */
  async function completedRun(signed = false): Promise<{
    readonly bundle: RunBundle;
    readonly work: WorkId;
  }> {
    if (signed) {
      vi.stubEnv(ENV.keys, path.join(base, 'home-keys'));
      enrollApprover(path.join(root, '.lilcaddie'), {
        name: 'chris',
        publicKey: createSigningKey().publicKey,
      });
      writeFixture(root, '.lilcaddie/loops/checked.json', {
        name: 'checked',
        phases: [{id: 'do', gates: [{type: 'approval'}]}],
      });
    }
    const session = openProject(root, {actor: 'test'});
    try {
      const work = session.engine.addWork({goal: 'Fix the retry test'}).id;
      session.engine.claimWork(work, 'lilcaddie run --from-queue', 30);
      const run = session.engine.startRun(signed ? 'checked' : 'quick', {
        goal: 'Do it',
      });
      await session.engine.advance();
      if (signed) {
        session.engine.approveRun(undefined, {by: 'chris'});
        await session.engine.advance();
      }
      return {bundle: session.engine.exportBundle(run.id), work};
    } finally {
      session.close();
    }
  }

  function statusOf(work: WorkId): string | undefined {
    const session = openProject(root, {actor: 'test'});
    try {
      return session.engine
        .listWork({show: 'all'})
        .find(item => item.id === work)?.status;
    } finally {
      session.close();
    }
  }

  const io = (said: string[]) => ({
    err: (line: string) => {
      said.push(line);
    },
    trustsDefinitions: true,
  });

  it('marks its piece of work done where the driving ended well and a person signed its record', async () => {
    const {bundle, work} = await completedRun(true);
    const said: string[] = [];

    settleDrivenOn(io(said), root, {code: EXIT_OK, bundle, kept: null}, work);

    expect(statusOf(work)).toBe('done');
    expect(said.join(' ')).toContain(`${work} is marked done`);
  });

  it('leaves its piece of work for a person where nobody signed its record', async () => {
    const {bundle, work} = await completedRun();
    const said: string[] = [];

    settleDrivenOn(io(said), root, {code: EXIT_OK, bundle, kept: null}, work);

    expect(statusOf(work)).not.toBe('done');
    expect(said.join(' ')).toContain('nobody enrolled signed its record');
    expect(said.join(' ')).toContain(`lilcaddie work done ${work}`);
  });

  it('leaves its piece of work open, and says so, where its work was not brought back', async () => {
    const {bundle, work} = await completedRun();
    const said: string[] = [];

    settleDrivenOn(
      io(said),
      root,
      {code: EXIT_ERROR, bundle, kept: null},
      work
    );

    expect(statusOf(work)).not.toBe('done');
    expect(said.join(' ')).toContain('is noted in this repository’s record');
    expect(said.join(' ')).toContain(`${work} is not marked done`);
  });

  it('notes nothing for a run that still waits, or that brought no record back', async () => {
    const {bundle, work} = await completedRun();
    const said: string[] = [];

    settleDrivenOn(
      io(said),
      root,
      {code: EXIT_OK, bundle, kept: newId('run')},
      work
    );
    settleDrivenOn(
      io(said),
      root,
      {code: EXIT_OK, bundle: null, kept: null},
      work
    );

    expect(said).toEqual([]);
    expect(statusOf(work)).not.toBe('done');
  });
});

describe('the line that tells how a piece from the queue went', () => {
  const id = newId('work');

  it('says of a piece driven now that its run waits, and names its branch', () => {
    const line = queueResultLine({
      id,
      goal: 'Fix the retry test',
      outcome: 'waits',
      branch: `sandbox/${id}`,
    });

    expect(line).toContain('its run stopped on a record of its own');
    expect(line).toContain(`Its work is on the branch sandbox/${id}.`);
    expect(line).not.toContain('not taken again');
  });

  it('says of a piece passed over that it was not taken again, and of one with no room why', () => {
    const waits = queueResultLine({
      id,
      goal: 'Fix the retry test',
      outcome: 'waits',
      branch: null,
    });
    const full = queueResultLine({
      id,
      goal: 'Fix the retry test',
      outcome: 'no-room',
      branch: null,
    });

    expect(waits).toContain('so it was not taken again');
    expect(full).toContain('work.maxClaimed');
  });
});

describe('the line for a piece from the queue that had a problem', () => {
  const id = newId('work');

  it('says a piece that could not be taken was not, and why', () => {
    const line = queueResultLine({
      id,
      goal: 'Fix the retry test',
      outcome: 'problem',
      branch: null,
      problem: 'A claim says who holds the work',
    });

    expect(line).toContain(
      `${id}: it was not taken. A claim says who holds the work.`
    );
  });

  it('adds what went wrong to a piece that was driven, with its branch', () => {
    const line = queueResultLine({
      id,
      goal: 'Fix the retry test',
      outcome: 'given-back',
      branch: `sandbox/${id}`,
      problem: 'Its claim could not be given back.',
    });

    expect(line).toContain('Its claim could not be given back.');
    expect(line).toContain(`sandbox/${id}`);
  });
});

describe('holding a signal', () => {
  it('keeps the process going through it, says it came, and listens no more once released', () => {
    const before = process.listenerCount('SIGINT');

    const hold = holdSignals(['SIGINT']);
    const during = process.listenerCount('SIGINT');
    const quiet = hold.came();
    process.emit('SIGINT');
    const came = hold.came();
    hold.release();

    expect(during).toBe(before + 1);
    expect(quiet).toBe(false);
    expect(came).toBe(true);
    expect(process.listenerCount('SIGINT')).toBe(before);
  });
});
