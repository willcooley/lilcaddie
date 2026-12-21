import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type * as shared from '@lilcaddie/shared';
import {isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, thrownBy, writeFixture} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

/** The names of the files the system refuses to let lilcaddie read, set by each test. */
const locked = vi.hoisted(() => ({names: new Set<string>()}));

// A file the system will not let lilcaddie read is stood in for, the same way on every system: reading it fails as a file without read permission does.
vi.mock('@lilcaddie/shared', async importOriginal => {
  const actual = await importOriginal<typeof shared>();
  return {
    ...actual,
    hashFile: (full: string): string => {
      const name = full.split(/[\\/]/).at(-1) ?? '';
      if (locked.names.has(name)) {
        const refused: NodeJS.ErrnoException = new Error(
          `EACCES: permission denied, open '${full}'`
        );
        refused.code = 'EACCES';
        throw refused;
      }
      return actual.hashFile(full);
    },
  };
});

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-meaning-locked-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  locked.names.clear();
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

/** A loop of one phase, passed once `done.txt` exists, that names `locked.json` as a meaning file. */
const HOLDING_LOCKED: unknown = {
  name: 'held',
  meaning: ['locked.json'],
  phases: [{id: 'do', gates: [{type: 'file', path: 'done.txt'}]}],
};

function engineFor(definition: unknown): Engine {
  const loop = parseLoop(definition, 'test');
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    actor: 'test',
  });
}

async function refusalOf(action: () => Promise<unknown>): Promise<unknown> {
  try {
    await action();
  } catch (error) {
    return error;
  }
  return undefined;
}

const messageOf = (error: unknown): string =>
  isLilCaddieError(error) ? error.message : '';

const eventSeqs = (): number[] =>
  queryEvents(store.db, {limit: 500}).events.map(event => event.seq);

describe('starting a run whose meaning file cannot be read', () => {
  it('refuses, naming the file, and starts no run', () => {
    // Arrange
    write('locked.json', '{}\n');
    locked.names.add('locked.json');
    const engine = engineFor(HOLDING_LOCKED);
    engine.cursor();
    const before = eventSeqs();

    // Act
    const error = thrownBy(() => engine.startRun('held'));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(messageOf(error)).toContain(
      'The meaning file "locked.json" cannot be read'
    );
    expect(engine.runs()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('a run whose meaning file can no longer be read', () => {
  it('still answers its status, naming the file in the drift', () => {
    // Arrange
    write('locked.json', '{}\n');
    const engine = engineFor(HOLDING_LOCKED);
    engine.startRun('held');
    locked.names.add('locked.json');

    // Act
    const view = engine.status();

    // Assert
    expect(view.drift).toContain('locked.json');
  });

  it('refuses to judge the phase with the drift error, naming the file and changing nothing', async () => {
    // Arrange
    write('locked.json', '{}\n');
    const engine = engineFor(HOLDING_LOCKED);
    const run = engine.startRun('held');
    locked.names.add('locked.json');
    write('done.txt', 'done');
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() => engine.advance());

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(messageOf(error)).toContain('locked.json');
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('a run whose meaning file can no longer be read, in words (R-113)', () => {
  it('says in the drift, after its colon in lower case, that the file cannot be read and why', () => {
    // Arrange
    write('locked.json', '{}\n');
    const engine = engineFor(HOLDING_LOCKED);
    const run = engine.startRun('held');
    locked.names.add('locked.json');

    // Act
    const view = engine.status();

    // Assert
    expect(view.drift).toBe(
      `Run ${run.id} cannot be checked against the meaning files it started under: the meaning file "locked.json" cannot be read: the system refused to read it (EACCES).`
    );
  });
});

describe('a run whose meaning file can no longer be read and whose invariants changed too', () => {
  it('refuses to judge the phase with both sentences and both hints, the meaning files first, changing nothing', async () => {
    // Arrange
    write('locked.json', '{}\n');
    const loop = parseLoop(HOLDING_LOCKED, 'test');
    const started = engineFor(HOLDING_LOCKED);
    const run = started.startRun('held');
    locked.names.add('locked.json');
    write('done.txt', 'done');
    const engine = new Engine({
      store,
      root,
      loops: new Map<string, Loop>([[loop.name, loop]]),
      actor: 'test',
      invariants: {protect: ['.env']},
    });
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() => engine.advance());

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(messageOf(error).split('\n')[0]).toBe(
      `What judges run ${run.id} changed while it was in progress: the policy or the invariants in .lilcaddie/config.json. A run is held to the rules it started under, so that nothing it is checked by can be edited to let it pass. Run ${run.id} cannot be checked against the meaning files it started under: the meaning file "locked.json" cannot be read: the system refused to read it (EACCES).`
    );
    expect(isLilCaddieError(error) ? error.hint : '').toBe(
      "Put the meaning files back so that they can be read as when the run started: make the file readable, put back as a folder one that was made a link out of the repository, or take out the files added since. If that cannot be done, a person aborts the run with `lilcaddie abort` and starts a new one. Put it back as it was when the run started. If the change is meant, that is a person's decision: they accept it for this run with `lilcaddie repin`, or abort the run and start a new one."
    );
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('repinning a run whose meaning file can no longer be read (R-102)', () => {
  it('refuses, naming the file, with the hint to make it readable or abort and not to edit `meaning`, changing no pin', () => {
    // Arrange
    write('locked.json', '{}\n');
    const engine = engineFor(HOLDING_LOCKED);
    const run = engine.startRun('held');
    locked.names.add('locked.json');
    const before = eventSeqs();

    // Act
    const error = thrownBy(() => engine.repin(undefined, {by: 'chris'}));

    // Assert
    expect(isLilCaddieError(error)).toBe(true);
    expect(messageOf(error).split('\n')[0]).toBe(
      'The meaning file "locked.json" cannot be read: the system refused to read it (EACCES).'
    );
    expect(isLilCaddieError(error) ? error.hint : '').toBe(
      'Put the meaning files back so that they can be read as when the run started: make the file readable, put back as a folder one that was made a link out of the repository, or take out the files added since. If that cannot be done, a person aborts the run with `lilcaddie abort` and starts a new one.'
    );
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });
});
