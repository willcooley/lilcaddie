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

import {EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

const LEFT_OUT =
  '1 decision from earlier runs is no longer shown here. `lilcaddie memory recall <query>` still finds it.';

let root: string;
let seconds: number;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-decay-'));
  clearLilCaddieEnv();
  seconds = 0;
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write', instructions: 'Write it down.'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function lilcaddie(...argv: string[]) {
  seconds += 1;
  vi.stubEnv(
    ENV.now,
    new Date(Date.UTC(2026, 0, 2, 3, 0, seconds)).toISOString()
  );
  return runIn(root, argv);
}

async function decidedThenRuns(later: number): Promise<void> {
  await lilcaddie('start', 'notes');
  await lilcaddie(
    'decide',
    'Which retry strategy?',
    '--chosen',
    'exponential backoff',
    '--rationale',
    'Matches the client default.',
    '--reversibility',
    'two-way',
    '--confidence',
    '0.9'
  );
  for (let started = 0; started < later; started++) {
    await lilcaddie('abort');
    await lilcaddie('start', 'notes');
  }
}

describe('a status after a decision has faded', () => {
  it('says how many decisions were left out and how to search for them', async () => {
    // Arrange
    await decidedThenRuns(4);

    // Act
    const result = await lilcaddie('status');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(LEFT_OUT);
    expect(result.out).not.toContain('Which retry strategy?');
  });

  it('says nothing of it while the decision is still shown', async () => {
    // Arrange
    await decidedThenRuns(3);

    // Act
    const result = await lilcaddie('status');

    // Assert
    expect(result.out).toContain('Which retry strategy?');
    expect(result.out).not.toContain('no longer shown');
  });

  it('gives the number in the status document, with no faded decision among its memories', async () => {
    // Arrange
    await decidedThenRuns(4);

    // Act
    const result = await lilcaddie('status', '--json');

    // Assert
    expect(JSON.parse(result.out) as unknown).toMatchObject({
      schema: 'lilcaddie.status/1',
      decisionsNotShown: 1,
      memories: [],
    });
  });

  it('gives 0 in the status document while every decision is shown', async () => {
    // Arrange
    await decidedThenRuns(3);

    // Act
    const result = await lilcaddie('status', '--json');

    // Assert
    expect(JSON.parse(result.out) as unknown).toMatchObject({
      decisionsNotShown: 0,
      memories: [{kind: 'decision'}],
    });
  });

  it('still finds the decision by a search of the memories', async () => {
    // Arrange
    await decidedThenRuns(4);

    // Act
    const result = await lilcaddie('memory', 'recall', 'retry strategy');

    // Assert
    expect(result.out).toContain('Which retry strategy?');
  });

  it('still lists the decision among the memories', async () => {
    // Arrange
    await decidedThenRuns(4);

    // Act
    const result = await lilcaddie('memory', 'list');

    // Assert
    expect(result.out).toContain('Which retry strategy?');
  });
});
