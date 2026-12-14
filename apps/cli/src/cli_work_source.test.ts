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

allowLongTests();

const HASH = 'a'.repeat(64);
const ISSUE = 'acme/app#12';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-work-source-'));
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

/** A local piece a person filed and a piece taken in from an issue, in that order. */
function queueOfBoth(): {local: string; linked: string} {
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    const local = session.engine.addWork({goal: 'Add CSV export'}).id;
    const linked = session.engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    ).id;
    return {local, linked};
  } finally {
    session.close();
  }
}

describe('work list and where a piece came from', () => {
  it('shows, for a linked piece, the issue it names (AC-15)', async () => {
    // Arrange
    const {linked} = queueOfBoth();

    // Act
    const listed = await lilcaddie('work', 'list');

    // Assert
    expect(listed.code).toBe(EXIT_OK);
    expect(listed.out.split('\n')).toContain(
      `[${linked}] proposed; waits for a person to accept it · from acme/app#12 — Fix the login form`
    );
  });

  it('shows a local piece as it was shown before, with nothing added (AC-19)', async () => {
    // Arrange
    const {local, linked} = queueOfBoth();

    // Act
    const listed = await lilcaddie('work', 'list');

    // Assert
    const lines = listed.out.split('\n');
    expect(lines).toContain(`[${local}] ready — Add CSV export`);
    expect(lines.filter(line => line.includes(' · from '))).toEqual([
      `[${linked}] proposed; waits for a person to accept it · from acme/app#12 — Fix the login form`,
    ]);
  });

  it('gives each piece’s source and issue name as a document, the issue name null for a local piece (AC-16)', async () => {
    // Arrange
    const {local, linked} = queueOfBoth();

    // Act
    const listed = await lilcaddie('work', 'list', '--json');

    // Assert
    const document: unknown = JSON.parse(listed.out);
    expect(document).toMatchObject({
      work: [
        {id: local, source: 'local', external: null},
        {id: linked, source: 'github', external: ISSUE},
      ],
    });
  });

  it('gives a person filing a piece no way to name an issue for it (AC-24)', async () => {
    // Arrange
    await lilcaddie('work', 'add', 'Add CSV export');

    // Act
    const refused = await lilcaddie(
      'work',
      'add',
      'Fix the login form',
      '--external',
      ISSUE
    );

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    const document: unknown = JSON.parse(
      (await lilcaddie('work', 'list', '--all', '--json')).out
    );
    expect(document).toMatchObject({
      work: [{source: 'local', external: null}],
    });
  });
});
