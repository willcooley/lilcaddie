import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-choice-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [{id: 'do'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

async function held(): Promise<string> {
  await lilcaddie('start', 'work');
  const decided = await lilcaddie(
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
    '--option',
    'yes',
    '--option',
    'no',
    '--option',
    'archive it first'
  );
  return /d_[a-z0-9]+/.exec(decided.out)?.[0] ?? '';
}

const stillHeld = async (): Promise<boolean> =>
  (await lilcaddie('status')).out.includes('Waiting on a human');

const remembered = async (): Promise<string> =>
  (await lilcaddie('memory', 'list')).out;

describe('lilcaddie approve, with a choice', () => {
  it('approves with one of the options by its number, and says what was chosen and what had been recommended', async () => {
    // Arrange
    const id = await held();

    // Act
    const result = await lilcaddie('approve', id, '--option', '3');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.split('\n')[0]).toBe(
      `Approved decision ${id}: chosen "archive it first". The agent had recommended "yes".`
    );
    expect(await stillHeld()).toBe(false);
    expect(await remembered()).toContain(
      'Drop the legacy table? → archive it first (a person chose this; the agent recommended "yes": Unused since v2.)'
    );
  });

  it('approves with the person’s own words, which need not be an option', async () => {
    // Arrange
    const id = await held();

    // Act
    const result = await lilcaddie(
      'approve',
      id,
      '--choose',
      'not this release'
    );

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.split('\n')[0]).toBe(
      `Approved decision ${id}: chosen "not this release". The agent had recommended "yes".`
    );
  });

  it.each(['0', '4'])(
    'refuses option %s of three, naming how many there are, with nothing changed',
    async option => {
      // Arrange
      const id = await held();

      // Act
      const result = await lilcaddie('approve', id, '--option', option);

      // Assert
      expect(result.code).not.toBe(EXIT_OK);
      expect(result.err).toContain('3 option(s)');
      expect(await stillHeld()).toBe(true);
    }
  );

  it('refuses a number and words together, with nothing changed', async () => {
    // Arrange
    const id = await held();

    // Act
    const result = await lilcaddie(
      'approve',
      id,
      '--option',
      '2',
      '--choose',
      'no'
    );

    // Assert
    expect(result.code).not.toBe(EXIT_OK);
    expect(result.err).toContain('give one of them');
    expect(await stillHeld()).toBe(true);
  });

  it('refuses a choice where no decision is named, with nothing changed', async () => {
    // Arrange
    await held();

    // Act
    const result = await lilcaddie('approve', '--choose', 'no');

    // Assert
    expect(result.code).not.toBe(EXIT_OK);
    expect(result.err).toContain('answers one decision');
    expect(await stillHeld()).toBe(true);
  });

  it('refuses a choice with a rejection, with nothing changed', async () => {
    // Arrange
    const id = await held();

    // Act
    const result = await lilcaddie('reject', id, '--choose', 'no');

    // Assert
    expect(result.code).not.toBe(EXIT_OK);
    expect(result.err).toContain('A rejection takes no choice');
    expect(await stillHeld()).toBe(true);
  });

  it('refuses an agent that approves with a choice, and leaves the decision for a person to answer', async () => {
    // Arrange
    const id = await held();
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const result = await lilcaddie('approve', id, '--option', '2');
    vi.stubEnv('CLAUDECODE', undefined);

    const asPerson = await lilcaddie('approve', id, '--option', '2');

    // Assert
    expect(result.code).not.toBe(EXIT_OK);
    expect(asPerson.out.split('\n')[0]).toBe(
      `Approved decision ${id}: chosen "no". The agent had recommended "yes".`
    );
  });
});
