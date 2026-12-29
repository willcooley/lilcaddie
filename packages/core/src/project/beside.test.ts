import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError, type ErrorCode} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInForClubhouse,
  stubHome,
  writeFixture,
  type ClubhouseStandIn,
} from '@lilcaddie/testing';

import {MAX_GOAL_CHARS} from '../work/work.js';
import {startBeside, startRunBeside, type BesideOptions} from './beside.js';
import {openProject} from './project.js';
import {readDefinitions, recordTrust} from './trust.js';

allowLongTests();

let base: string;
let root: string;
let home: string;

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-beside-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write', gates: [{type: 'evidence', kind: 'written'}]}],
  });
  writeFixture(root, '.gitignore', '.lilcaddie/\n');
  writeFixture(root, 'README.md', 'An app.\n');
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const beside = (options: Partial<BesideOptions> = {}) =>
  startBeside(root, {
    loop: 'notes',
    goal: 'Write the notes',
    name: 'second',
    ...options,
  });

const made = (): string => path.join(base, 'app.second');

async function codeOf(act: () => unknown): Promise<ErrorCode | null> {
  try {
    await act();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : null;
  }
  return null;
}

/** The payload of each `run.started` in the record of the checkout at a folder, oldest first. */
function startsIn(folder: string): unknown[] {
  const session = openProject(folder, {actor: 'test'});
  try {
    return session.engine
      .queryLedger({kind: 'run.started'})
      .events.map(event => event.payload);
  } finally {
    session.close();
  }
}

async function messageOf(act: () => unknown): Promise<string | null> {
  try {
    await act();
  } catch (error) {
    return isLilCaddieError(error) ? error.message : null;
  }
  return null;
}

const nothingMade = (): {folder: boolean; branch: string} => ({
  folder: fs.existsSync(made()),
  branch: git('branch', '--list', 'run/second'),
});

describe('a workflow started in a checkout of its own', () => {
  it('makes a new checkout of the repository in a folder beside it, on a new branch', async () => {
    // Arrange
    const before = git('rev-parse', 'HEAD');

    // Act
    await beside();

    // Assert
    // git writes a text file out with the line endings this machine is set to.
    expect(
      fs
        .readFileSync(path.join(made(), 'README.md'), 'utf8')
        .replaceAll('\r\n', '\n')
    ).toBe('An app.\n');
    expect(git('rev-parse', 'run/second')).toBe(before);
    expect(git('worktree', 'list', '--porcelain')).toContain(
      'branch refs/heads/run/second'
    );
  });

  it('gives the new checkout the definitions the repository has, though git does not track them', async () => {
    // Arrange
    const here = readDefinitions(root).digest;

    // Act
    await beside();

    // Assert
    expect(readDefinitions(made()).digest).toBe(here);
  });

  it('starts a run of that workflow in the new checkout with the goal given', async () => {
    // Arrange
    const goal = 'Write the notes';

    // Act
    await beside({goal});

    // Assert
    const session = openProject(made(), {actor: 'test'});
    try {
      const {run} = session.engine.status();
      expect([run?.loop, run?.goal, run?.status]).toEqual([
        'notes',
        'Write the notes',
        'active',
      ]);
    } finally {
      session.close();
    }
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
  });

  it('starts the run where a person has agreed to run the repository’s definitions, and is not asked again for the new checkout', async () => {
    // Arrange
    recordTrust(root);

    // Act
    const started = await beside({requireTrust: true});

    // Assert
    expect(started.branch).toBe('run/second');
    expect(readDefinitions(made()).digest).toBe(readDefinitions(root).digest);
  });

  it('says the new checkout’s folder, its branch and the run’s id', async () => {
    // Arrange
    const folder = made();

    // Act
    const started = await beside();

    // Assert
    expect(fs.realpathSync.native(started.path)).toBe(
      fs.realpathSync.native(folder)
    );
    expect(started.branch).toBe('run/second');
    expect(started.runId).toMatch(/^r_[a-z0-9]{8,32}$/);
  });

  it('records the key of the ticket it is given with the start of the run in the new checkout', async () => {
    // Arrange
    const ticket = 'T-12';

    // Act
    const started = await beside({ticket});

    // Assert
    expect(started.runId).toMatch(/^r_[a-z0-9]{8,32}$/);
    expect(startsIn(made())).toHaveLength(1);
    expect(startsIn(made())[0]).toHaveProperty('ticket', 'T-12');
  });

  it('records nothing of a ticket with the start of a run that is given none', async () => {
    // Arrange
    const goal = 'Write the notes';

    // Act
    await beside({goal});

    // Assert
    expect(startsIn(made())).toHaveLength(1);
    expect(startsIn(made())[0]).not.toHaveProperty('ticket');
  });

  it('takes a goal of exactly 2,000 characters', async () => {
    // Arrange
    const goal = 'g'.repeat(2_000);

    // Act
    const started = await beside({goal});

    // Assert
    expect(MAX_GOAL_CHARS).toBe(2_000);
    expect(started.branch).toBe('run/second');
  });
});

describe('a workflow that is not started in a checkout of its own', () => {
  it('is started for an agent by the entry that does not ask who it is, under the harness given', async () => {
    // Arrange
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const started = await startRunBeside(root, {
      loop: 'notes',
      name: 'second',
      harness: 'some-harness',
    });

    // Assert
    const there = openProject(started.path);
    try {
      expect(there.engine.currentRun()?.harness).toBe('some-harness');
    } finally {
      there.close();
    }
    expect(started.branch).toBe('run/second');
  });

  it('is refused to an agent, making no checkout and no branch', async () => {
    // Arrange
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const code = await codeOf(() => beside());

    // Assert
    expect(code).toBe('E_HUMAN_ONLY');
    expect(nothingMade()).toEqual({folder: false, branch: ''});
  });

  it('is refused where the definitions are not ones a person has agreed to run, making no checkout and no branch', async () => {
    // Arrange
    const requireTrust = true;

    // Act
    const code = await codeOf(() => beside({requireTrust}));

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(nothingMade()).toEqual({folder: false, branch: ''});
  });

  it('is refused a goal of 2,001 characters, making no checkout and no branch', async () => {
    // Arrange
    const goal = 'g'.repeat(2_001);

    // Act
    const code = await codeOf(() => beside({goal}));

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(nothingMade()).toEqual({folder: false, branch: ''});
  });

  it.each([
    ['a number alone', '12'],
    ['the number zero', 'T-0'],
    ['a number one past the highest', 'T-1000000000'],
    ['an empty text', ''],
  ])(
    'is refused %s (%j) as a ticket’s key, making no checkout and no branch',
    async (_what, ticket) => {
      // Arrange
      const options = {ticket};

      // Act
      const code = await codeOf(() => beside(options));

      // Assert
      expect(code).toBe('E_INVALID_INPUT');
      expect(nothingMade()).toEqual({folder: false, branch: ''});
    }
  );

  it('is refused a text that is not a ticket’s key by the entry an agent’s session uses, making no checkout and no branch', async () => {
    // Arrange
    const options = {loop: 'notes', name: 'second', ticket: '12'};

    // Act
    const code = await codeOf(() => startRunBeside(root, options));

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(nothingMade()).toEqual({folder: false, branch: ''});
  });

  it('is refused for the key, before a checkout is tried, where the name is taken as well', async () => {
    // Arrange
    writeFixture(made(), 'mine.txt', 'kept\n');
    const options = {ticket: '12'};

    // Act
    const message = await messageOf(() => beside(options));

    // Assert
    expect(message?.split('\n')[0]).toBe('"12" is not a ticket\'s key.');
    expect(fs.readdirSync(made())).toEqual(['mine.txt']);
  });

  it('is refused where the folder already exists, and leaves what is in it', async () => {
    // Arrange
    writeFixture(made(), 'mine.txt', 'kept\n');

    // Act
    const code = await codeOf(() => beside());

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(fs.readdirSync(made())).toEqual(['mine.txt']);
    expect(git('branch', '--list', 'run/second')).toBe('');
  });

  it('is refused where the branch already exists, and leaves the branch where it was', async () => {
    // Arrange
    git('branch', 'run/second');
    const before = git('rev-parse', 'run/second');

    // Act
    const code = await codeOf(() => beside());

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(git('rev-parse', 'run/second')).toBe(before);
    expect(fs.existsSync(made())).toBe(false);
  });

  it('is refused where the folder is not a git repository with a commit', async () => {
    // Arrange
    fs.rmSync(path.join(root, '.git'), {recursive: true, force: true});

    // Act
    const code = await codeOf(() => beside());

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(fs.existsSync(made())).toBe(false);
  });

  it('is refused a name that could not name a folder and a branch', async () => {
    // Arrange
    const name = '../Second One';

    // Act
    const code = await codeOf(() => beside({name}));

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(fs.readdirSync(base)).toEqual(['app']);
  });

  it('takes the checkout and the branch away again when the run cannot be started in it', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/reported.json', {
      name: 'reported',
      phases: [{id: 'report', artifacts: ['missing-template']}],
    });

    // Act
    const code = await codeOf(() => beside());

    // Assert
    expect(code).toBe('E_INVALID_DEFINITION');
    expect(nothingMade()).toEqual({folder: false, branch: ''});
  });
});

describe('a run started in a checkout the repository says how to prepare', () => {
  const WRITE_PREPARED = `node -e "require('fs').writeFileSync('prepared.txt','yes')"`;
  const FAIL_WITH_3 = `node -e "process.exit(3)"`;

  it('runs the preparation commands in the new checkout', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [WRITE_PREPARED]},
    });
    recordTrust(root);

    // Act
    await beside({requireTrust: true});

    // Assert
    expect(fs.readFileSync(path.join(made(), 'prepared.txt'), 'utf8')).toBe(
      'yes'
    );
  });

  it('keeps the checkout and its branch, and starts no run, when a preparation command fails', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [FAIL_WITH_3]},
    });
    recordTrust(root);

    // Act
    const started = await beside({requireTrust: true});

    // Assert
    expect(started.runId).toBe(null);
    expect(fs.existsSync(made())).toBe(true);
    expect(git('rev-parse', 'run/second')).toBe(git('rev-parse', 'main'));
  });

  it('tells an agent in that checkout that it is not ready, naming the failed command', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [FAIL_WITH_3]},
    });
    recordTrust(root);
    await beside({requireTrust: true});

    // Act
    const there = openProject(made(), {actor: 'test'});
    let notReady: unknown;
    try {
      notReady = there.engine.status().notReady;
    } finally {
      there.close();
    }

    // Assert
    expect(notReady).toEqual({command: FAIL_WITH_3, code: 3, timedOut: false});
  });

  it('no longer says the checkout is not ready once a run is started there', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [FAIL_WITH_3]},
    });
    recordTrust(root);
    await beside({requireTrust: true});
    const there = openProject(made(), {actor: 'cli:chris'});

    // Act
    there.engine.startRun('notes', {goal: 'Write the notes'});

    // Assert
    try {
      expect(there.engine.status().notReady).toBe(null);
    } finally {
      there.close();
    }
  });

  it('refuses a run started there from inside an agent process, and still says the checkout is not ready', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [FAIL_WITH_3]},
    });
    recordTrust(root);
    await beside({requireTrust: true});
    const there = openProject(made(), {actor: 'cli:chris'});
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const code = await codeOf(() =>
      there.engine.startRun('notes', {goal: 'Write the notes'})
    );

    // Assert
    try {
      expect(code).toBe('E_HUMAN_ONLY');
      expect(there.engine.status().notReady).toEqual({
        command: FAIL_WITH_3,
        code: 3,
        timedOut: false,
      });
    } finally {
      there.close();
    }
  });

  it('refuses a run an agent starts there through the MCP server', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [FAIL_WITH_3]},
    });
    recordTrust(root);
    await beside({requireTrust: true});
    const there = openProject(made(), {actor: 'mcp:claude-code'});

    // Act
    const code = await codeOf(() =>
      there.engine.startRun('notes', {goal: 'Write the notes'})
    );

    // Assert
    there.close();
    expect(code).toBe('E_HUMAN_ONLY');
  });

  it('is refused, making no checkout and no branch, where the statement changed since a person agreed to it', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [WRITE_PREPARED]},
    });
    recordTrust(root);
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [WRITE_PREPARED, FAIL_WITH_3]},
    });

    // Act
    const code = await codeOf(() => beside({requireTrust: true}));

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(nothingMade()).toEqual({folder: false, branch: ''});
  });

  it('is refused where there is a statement nobody agreed to, even when the caller does not ask for trust', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [WRITE_PREPARED]},
    });

    // Act
    const code = await codeOf(() => beside({requireTrust: false}));

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(nothingMade()).toEqual({folder: false, branch: ''});
  });
});

describe('a workflow started in a checkout of its own on a ticket', () => {
  let clubhouse: ClubhouseStandIn;

  beforeEach(async () => {
    clubhouse = await standInForClubhouse();
    const session = openProject(root, {actor: 'cli:chris'});
    try {
      await session.engine.linkCheckout({
        server: clubhouse.address,
        code: 'A'.repeat(22),
      });
      session.engine.setForwardLevel('results');
    } finally {
      session.close();
    }
    recordTrust(root);
  });

  afterEach(async () => {
    await clubhouse.stop();
  });

  it('is given the words of the ticket, read as the checkout it is started from', async () => {
    // Arrange
    const words = {title: 'Fix the door', description: 'It sticks.'};
    clubhouse.answerWith({status: 200, body: {key: 'T-12', ...words}});

    // Act
    const started = await beside({goal: undefined, ticket: 'T-12'});

    // Assert
    expect(clubhouse.readings()).toHaveLength(1);
    expect(clubhouse.readings()[0]?.body).toContain('\\"checkout\\":\\"c1\\"');
    expect(started.reading).toEqual({
      title: 'Fix the door',
      readFrom: clubhouse.address,
      warnings: [],
    });
    expect(startsIn(made())).toHaveLength(1);
    expect(startsIn(made())[0]).toMatchObject({
      goal: 'Fix the door',
      ticket: 'T-12',
      ticketWords: words,
    });
  });

  it('is refused where the ticket cannot be read and no goal is given, making no checkout and no branch', async () => {
    // Arrange
    clubhouse.answerWith({
      status: 404,
      body: {reason: 'No ticket is held under this key.'},
    });

    // Act
    const code = await codeOf(() => beside({goal: undefined, ticket: 'T-12'}));

    // Assert
    expect(code).toBe('E_FETCH');
    expect(nothingMade()).toEqual({folder: false, branch: ''});
  });

  it('is started with the goal given and a warning where the ticket cannot be read', async () => {
    // Arrange
    clubhouse.answerWith({
      status: 404,
      body: {reason: 'No ticket is held under this key.'},
    });

    // Act
    const started = await beside({ticket: 'T-12'});

    // Assert
    expect(started.reading.warnings).toHaveLength(1);
    expect(started.reading.warnings[0]).toContain('T-12 was not read');
    expect(startsIn(made())[0]).toMatchObject({goal: 'Write the notes'});
  });
});
