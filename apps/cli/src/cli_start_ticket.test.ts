import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, recordTrust} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInForClubhouse,
  stubHome,
  writeFixture,
  type ClubhouseStandIn,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// Each test runs whole lilcaddie commands.
allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-ticket-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/release.json', {
    name: 'release',
    phases: [{id: 'prepare', gates: [{type: 'evidence', kind: 'checked'}]}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

function inFolder(folder: string, ...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: folder, stdio: 'ignore'}
  );
}

interface Recorded {
  /** The payload of each `run.started`, oldest first. */
  readonly starts: readonly unknown[];
  /** The error code of the command run last; null where it worked. */
  readonly lastErrorCode: string | null | undefined;
}

function recorded(): Recorded {
  const session = openProject(root);
  try {
    return {
      starts: session.engine
        .queryLedger({kind: 'run.started'})
        .events.map(event => event.payload),
      lastErrorCode: session.engine.activity({limit: 1})[0]?.errorCode,
    };
  } finally {
    session.close();
  }
}

describe('lilcaddie start --ticket', () => {
  it('records the key with the run’s start', async () => {
    // Arrange
    const argv = ['start', 'release', '--goal', 'Ship 1.0', '--ticket', 'T-12'];

    // Act
    const started = await lilcaddie(...argv);

    // Assert
    expect(started.code).toBe(EXIT_OK);
    expect(recorded().starts).toHaveLength(1);
    expect(recorded().starts[0]).toHaveProperty('ticket', 'T-12');
  });

  it('shows the key in the status it prints, on the line after the goal', async () => {
    // Arrange
    const argv = ['start', 'release', '--goal', 'Ship 1.0', '--ticket', 'T-12'];

    // Act
    const started = await lilcaddie(...argv);

    // Assert
    expect(started.out).toContain('**Goal:** Ship 1.0\n**Ticket:** T-12\n');
  });

  it('records nothing of a ticket where the option is not given', async () => {
    // Arrange
    const argv = ['start', 'release', '--goal', 'Ship 1.0'];

    // Act
    const started = await lilcaddie(...argv);

    // Assert
    expect(started.code).toBe(EXIT_OK);
    expect(recorded().starts).toHaveLength(1);
    expect(recorded().starts[0]).not.toHaveProperty('ticket');
    expect(started.out).not.toContain('**Ticket:**');
  });

  it.each([
    ['the lowest number a key holds', 'T-1'],
    ['the highest number a key holds', 'T-999999999'],
  ])('starts a run that names %s (%j)', async (_what, ticket) => {
    // Arrange
    const argv = ['start', 'release', '--goal', 'Ship 1.0', '--ticket', ticket];

    // Act
    const started = await lilcaddie(...argv);

    // Assert
    expect(started.code).toBe(EXIT_OK);
    expect(recorded().starts).toHaveLength(1);
    expect(recorded().starts[0]).toHaveProperty('ticket', ticket);
  });

  it.each([
    ['an empty text', ''],
    ['the number zero', 'T-0'],
    ['a leading zero', 'T-01'],
    ['a small letter', 't-1'],
    ['no number', 'T-'],
    ['a number alone', '12'],
    ['a number one past the highest', 'T-1000000000'],
    ['a space before it', ' T-1'],
    ['a space after it', 'T-1 '],
    ['a new line after it', 'T-1\n'],
  ])(
    'refuses %s (%j) as not a ticket’s key, and starts nothing',
    async (_what, ticket) => {
      // Arrange
      const argv = [
        'start',
        'release',
        '--goal',
        'Ship 1.0',
        '--ticket',
        ticket,
      ];

      // Act
      const refused = await lilcaddie(...argv);

      // Assert
      expect(refused.code).toBe(EXIT_ERROR);
      expect(recorded()).toEqual({
        starts: [],
        lastErrorCode: 'E_INVALID_INPUT',
      });
    }
  );

  it('says what a key looks like when it refuses one', async () => {
    // Arrange
    const argv = ['start', 'release', '--goal', 'Ship 1.0', '--ticket', '12'];

    // Act
    const refused = await lilcaddie(...argv);

    // Assert
    expect(refused.err).toContain('T-');
    expect(refused.err).not.toContain('usage:');
  });

  it('names the option in the usage of start', async () => {
    // Arrange
    const argv = ['start', '--help'];

    // Act
    const help = await lilcaddie(...argv);

    // Assert
    expect(help.out.split('\n').at(-1)).toBe(
      '  lilcaddie start [<loop>] [--goal <text>] [--ticket <key>] [--force] [--worktree <name>]'
    );
  });

  it('says in the help of start what the option does', async () => {
    // Arrange
    const argv = ['start', '--help'];

    // Act
    const help = await lilcaddie(...argv);

    // Assert
    expect(help.out.split('\n')[0]).toContain(
      ' --ticket <key> records the ticket the run is work on, such as T-12. '
    );
  });
});

describe('lilcaddie start --ticket in a linked checkout', () => {
  const WORDS = {
    title: 'Fix the door',
    description: `It sticks.${'.'.repeat(1_000)}`,
  };
  let clubhouse: ClubhouseStandIn;
  let home: string;

  beforeEach(async () => {
    home = stubHome();
    clubhouse = await standInForClubhouse();
    clubhouse.answerWith({status: 200, body: {key: 'T-12', ...WORDS}});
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
    fs.rmSync(home, {recursive: true, force: true});
  });

  it('starts the run with the ticket’s title as its goal, and its words kept', async () => {
    // Arrange
    const argv = ['start', 'release', '--ticket', 'T-12'];

    // Act
    const started = await lilcaddie(...argv);

    // Assert
    expect(started.code).toBe(EXIT_OK);
    expect(recorded().starts).toHaveLength(1);
    expect(recorded().starts[0]).toMatchObject({
      goal: 'Fix the door',
      ticket: 'T-12',
      ticketWords: WORDS,
    });
  });

  it('prints the key and title of the ticket and the server it was read from', async () => {
    // Arrange
    const argv = ['start', 'release', '--ticket', 'T-12'];

    // Act
    const started = await lilcaddie(...argv);

    // Assert
    expect(started.out.split('\n')[0]).toBe(
      `Read ticket T-12 from ${clubhouse.address}: “Fix the door”.`
    );
  });

  it('prints them where the run is started in a checkout beside this one', async () => {
    // Arrange
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-apart-'));
    const app = path.join(base, 'app');
    fs.cpSync(root, app, {recursive: true});
    writeFixture(app, '.gitignore', '.lilcaddie/\n');
    inFolder(app, 'init', '-q', '-b', 'main');
    inFolder(app, 'add', '.');
    inFolder(app, 'commit', '-q', '-m', 'first');
    recordTrust(app);
    const argv = ['start', 'release', '--ticket', 'T-12', '--worktree', 'door'];

    // Act
    const started = await runIn(app, argv);

    // Assert
    fs.rmSync(base, {recursive: true, force: true});
    expect(started.err).toBe('');
    expect(started.out.split('\n')[0]).toBe(
      `Read ticket T-12 from ${clubhouse.address}: “Fix the door”.`
    );
  });

  it('warns that the ticket was not read, and starts with the goal given', async () => {
    // Arrange
    clubhouse.answerWith({status: 404, body: {reason: 'No such ticket.'}});
    const argv = ['start', 'release', '--goal', 'Ship 1.0', '--ticket', 'T-12'];

    // Act
    const started = await lilcaddie(...argv);

    // Assert
    expect(started.code).toBe(EXIT_OK);
    expect(started.err).toContain('T-12 was not read');
    expect(started.err).toContain('No such ticket.');
    expect(recorded().starts[0]).toMatchObject({goal: 'Ship 1.0'});
  });

  it('starts nothing where the ticket was not read and no goal is given', async () => {
    // Arrange
    clubhouse.answerWith({status: 404, body: {reason: 'No such ticket.'}});
    const argv = ['start', 'release', '--ticket', 'T-12'];

    // Act
    const refused = await lilcaddie(...argv);

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain(
      'Put that right, or say yourself what the run is for with a goal (`--goal` at the command line). Nothing was started.'
    );
    expect(recorded()).toEqual({starts: [], lastErrorCode: 'E_FETCH'});
  });

  it('says how to read all of a long description in words that name no tool', async () => {
    // Arrange
    const argv = ['start', 'release', '--ticket', 'T-12'];

    // Act
    const started = await lilcaddie(...argv);

    // Assert
    expect(started.out).toContain(
      'All of it is given by `lilcaddie status --ticket`, and by the status tool with `ticket: true`.'
    );
  });

  it('shows the whole ticket with status --ticket', async () => {
    // Arrange
    await lilcaddie('start', 'release', '--ticket', 'T-12');

    // Act
    const shown = await lilcaddie('status', '--ticket');

    // Assert
    expect(shown.code).toBe(EXIT_OK);
    expect(shown.out).toContain('approve nothing and permit nothing');
    expect(shown.out).toContain('> Fix the door');
    expect(shown.out).toContain(`> ${WORDS.description}`);
    expect(shown.out).not.toContain('gate evaluations');
  });
});

describe('lilcaddie status --ticket', () => {
  it('says that the ticket was not read where it was not', async () => {
    // Arrange
    await lilcaddie('start', 'release', '--goal', 'Ship', '--ticket', 'T-12');

    // Act
    const shown = await lilcaddie('status', '--ticket');

    // Assert
    expect(shown.code).toBe(EXIT_OK);
    expect(shown.out).toContain(
      'names ticket T-12, which was not read when the run was started.'
    );
  });

  it('is refused together with --json', async () => {
    // Arrange
    await lilcaddie('start', 'release', '--goal', 'Ship', '--ticket', 'T-12');

    // Act
    const refused = await lilcaddie('status', '--ticket', '--json');

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.out + refused.err).toContain(
      '--ticket prints the ticket for a reader, and --json prints the status for a program. Give one of the two.'
    );
  });
});

describe('lilcaddie start --ticket in a checkout that is not linked', () => {
  it('starts nothing without a goal, and says that one can be given', async () => {
    // Arrange
    const argv = ['start', '--ticket', 'T-12'];

    // Act
    const refused = await lilcaddie(...argv);

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain('not linked');
    expect(refused.err).toContain('--goal');
    expect(recorded()).toEqual({
      starts: [],
      lastErrorCode: 'E_INVALID_INPUT',
    });
  });
});
