import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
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
