import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {newId, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject} from '../project/project.js';
import {openStore, type Store} from '../store/store.js';
import {runStartPayload} from './context.js';

allowLongTests();

let root: string;
let store: Store | undefined;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-run-start-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [{id: 'write', instructions: 'Write it down.'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  store?.close();
  store = undefined;
  fs.rmSync(root, {recursive: true, force: true});
});

/** Starts a run of `notes` naming the ticket T-12, and gives its id once the session that started it is closed. */
function started(): RunId {
  const session = openProject(root, {actor: 'test'});
  try {
    return session.engine.startRun('notes', {
      goal: 'Take notes',
      ticket: 'T-12',
    }).id;
  } finally {
    session.close();
  }
}

function record(): Store {
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  return store;
}

describe('runStartPayload', () => {
  it('gives what a run’s start recorded', () => {
    // Arrange
    const run = started();
    const {db} = record();

    // Act
    const payload = runStartPayload(db, run);

    // Assert
    expect(payload).toMatchObject({
      loop: 'notes',
      goal: 'Take notes',
      ticket: 'T-12',
    });
  });

  it('gives null for a run the record holds no start of', () => {
    // Arrange
    started();
    const {db} = record();
    const unknown = newId('run');

    // Act
    const payload = runStartPayload(db, unknown);

    // Assert
    expect(payload).toBeNull();
  });
});
