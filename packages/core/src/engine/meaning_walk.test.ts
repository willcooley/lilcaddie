import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, thrownBy, writeFixture} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents} from '../store/ledger.js';
import type {RunRow} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

/** Every folder whose entries were listed, as the system was asked for them, while `listed.on` is set. */
const listed = vi.hoisted(() => ({on: false, folders: [] as string[]}));

/** The full paths of the folders the system refuses to let lilcaddie look at, set by each test. */
const locked = vi.hoisted(() => ({paths: new Set<string>()}));

// The file system is watched, not changed: each listing of a folder is noted and then done as the system does it.
// A folder the system will not let lilcaddie look at is stood in for, the same way on every system: asking after it fails as it does without permission.
vi.mock('node:fs', async importOriginal => {
  const actual = await importOriginal<typeof fs>();
  const readdirSync = ((...args: Parameters<typeof actual.readdirSync>) => {
    if (listed.on) listed.folders.push(String(args[0]));
    return actual.readdirSync(...args);
  }) as typeof actual.readdirSync;
  const statSync = ((...args: Parameters<typeof actual.statSync>) => {
    const full = String(args[0]);
    if (locked.paths.has(full)) {
      const refused: NodeJS.ErrnoException = new Error(
        `EACCES: permission denied, stat '${full}'`
      );
      refused.code = 'EACCES';
      throw refused;
    }
    return actual.statSync(...args);
  }) as typeof actual.statSync;
  return {
    ...actual,
    default: {...actual, readdirSync, statSync},
    readdirSync,
    statSync,
  };
});

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-meaning-walk-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  listed.on = false;
  listed.folders = [];
  locked.paths.clear();
  clearLilCaddieEnv();
});

afterEach(() => {
  listed.on = false;
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function engineFor(meaning: readonly string[]): Engine {
  const loop = parseLoop(
    {
      name: 'held',
      meaning,
      phases: [{id: 'do', gates: [{type: 'file', path: 'done.txt'}]}],
    },
    'test'
  );
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    actor: 'test',
  });
}

/** The folders listed while `act` ran, each relative to the repository, with `/` between its parts. */
function foldersListedBy(act: () => unknown): string[] {
  listed.folders = [];
  listed.on = true;
  try {
    act();
  } finally {
    listed.on = false;
  }
  return listed.folders.map(folder =>
    path.relative(root, folder).split(path.sep).join('/')
  );
}

describe('the meaning files a wildcard under one folder names (R-100)', () => {
  it('are found without listing a folder outside the pattern’s literal start', () => {
    // Arrange
    write('config/a.json', '{}\n');
    write('config/deep/b.json', '{}\n');
    write('other/c.json', '{}\n');
    write('other/deep/d.json', '{}\n');
    const engine = engineFor(['config/**/*.json']);
    engine.startRun('held');

    // Act
    const folders = foldersListedBy(() => engine.status());

    // Assert
    expect(folders).toContain('config');
    expect(folders).toContain('config/deep');
    expect(folders).not.toContain('other');
    expect(folders).not.toContain('other/deep');
  });

  it('still names in the drift a file added under the pattern’s folder, and none added elsewhere', () => {
    // Arrange
    write('config/a.json', '{}\n');
    write('other/c.json', '{}\n');
    const engine = engineFor(['config/*.json']);
    const run = engine.startRun('held');
    write('config/added.json', '{}\n');
    write('other/added.json', '{}\n');

    // Act
    const view = engine.status();

    // Assert
    expect(view.drift).toBe(
      `What judges run ${run.id} changed while it was in progress: the meaning file config/added.json. A run is held to the rules it started under, so that nothing it is checked by can be edited to let it pass.`
    );
  });
});

const pinsRecord = z.record(z.string(), z.unknown());

/** The meaning files the run's `pins` column holds, by their path from the root. */
function meaningPinsOf(run: RunRow): unknown {
  const stored: unknown = JSON.parse(run.pins ?? '{}');
  return pinsRecord.parse(stored)['meaning'];
}

/** The hash of a file's bytes, worked out here and not by the code under test. */
const hashOf = (content: string): string =>
  createHash('sha256').update(content).digest('hex');

const eventSeqs = (): number[] =>
  queryEvents(store.db, {limit: 500}).events.map(event => event.seq);

describe('the meaning files a wildcard with no `**` names', () => {
  it('are found without listing any subfolder of the repository when the pattern is `*.json`', () => {
    // Arrange
    write('a.json', '{}\n');
    write('config/b.json', '{}\n');
    write('config/deep/c.json', '{}\n');
    const engine = engineFor(['*.json']);
    engine.startRun('held');

    // Act
    const folders = foldersListedBy(() => engine.status());

    // Assert
    expect(folders).toContain('');
    expect(folders.filter(folder => folder !== '')).toEqual([]);
  });

  it('are found without listing `config/deep` when the pattern is `config/*.json`', () => {
    // Arrange
    write('config/a.json', '{}\n');
    write('config/deep/b.json', '{}\n');
    const engine = engineFor(['config/*.json']);
    engine.startRun('held');

    // Act
    const folders = foldersListedBy(() => engine.status());

    // Assert
    expect(folders).toEqual(['config']);
  });

  it('are found without listing a folder two below `config` when the pattern is `config/*/x.json`', () => {
    // Arrange
    write('config/one/x.json', '{}\n');
    write('config/one/deeper/x.json', '{}\n');
    const engine = engineFor(['config/*/x.json']);
    engine.startRun('held');

    // Act
    const folders = foldersListedBy(() => engine.status());

    // Assert
    expect(folders).toEqual(['config', 'config/one']);
  });

  it('are, for `*.json`, the files at the root that end in `.json` and none in a folder below it', () => {
    // Arrange
    write('a.json', 'a\n');
    write('b.json', 'b\n');
    write('config/c.json', 'c\n');
    const engine = engineFor(['*.json']);

    // Act
    const run = engine.startRun('held');

    // Assert
    expect(meaningPinsOf(engine.getRun(run.id))).toEqual({
      'a.json': hashOf('a\n'),
      'b.json': hashOf('b\n'),
    });
  });

  it('still include, for `config/**/*.json`, a file added in `config/deep`, named in the drift', () => {
    // Arrange
    write('config/a.json', '{}\n');
    write('config/deep/b.json', '{}\n');
    const engine = engineFor(['config/**/*.json']);
    const run = engine.startRun('held');
    write('config/deep/added.json', '{}\n');

    // Act
    const view = engine.status();

    // Assert
    expect(view.drift).toBe(
      `What judges run ${run.id} changed while it was in progress: the meaning file config/deep/added.json. A run is held to the rules it started under, so that nothing it is checked by can be edited to let it pass.`
    );
  });
});

describe('the folder a wildcard meaning pattern is walked from', () => {
  it('is not walked where it is reached through a link out of the repository, so no file outside it is held', () => {
    // Arrange
    const outside = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lilcaddie-outside-')
    );
    try {
      fs.writeFileSync(path.join(outside, 'tool.json'), '{}\n');
      fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
      const engine = engineFor(['linked/*.json']);
      let run: RunRow | undefined;

      // Act
      const folders = foldersListedBy(() => {
        run = engine.startRun('held');
      });

      // Assert
      expect(run?.status).toBe('active');
      expect(
        run === undefined ? undefined : meaningPinsOf(engine.getRun(run.id))
      ).toEqual({});
      expect(folders).not.toContain('linked');
      expect(folders.filter(folder => folder.startsWith('..'))).toEqual([]);
    } finally {
      fs.rmSync(path.join(root, 'linked'), {recursive: true, force: true});
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it('is not walked where the pattern names it in another case than it has on disk', () => {
    // Arrange
    write('Config/a.json', '{}\n');
    const engine = engineFor(['config/*.json']);
    let run: RunRow | undefined;

    // Act
    const folders = foldersListedBy(() => {
      run = engine.startRun('held');
    });

    // Assert
    expect(run?.status).toBe('active');
    expect(
      run === undefined ? undefined : meaningPinsOf(engine.getRun(run.id))
    ).toEqual({});
    expect(folders).not.toContain('config');
    expect(folders).not.toContain('Config');
  });

  it('is not walked where it lies in another checkout kept inside the repository', () => {
    // Arrange
    write('nested/.git/HEAD', 'ref: refs/heads/main\n');
    write('nested/a.json', '{}\n');
    const engine = engineFor(['nested/*.json']);
    let run: RunRow | undefined;

    // Act
    const folders = foldersListedBy(() => {
      run = engine.startRun('held');
    });

    // Assert
    expect(run?.status).toBe('active');
    expect(
      run === undefined ? undefined : meaningPinsOf(engine.getRun(run.id))
    ).toEqual({});
    expect(folders).not.toContain('nested');
  });

  it('refuses the run’s start, saying the folder cannot be read and why, and starts no run, where the system will not let it be read', () => {
    // Arrange
    write('config/a.json', '{}\n');
    locked.paths.add(path.join(root, 'config'));
    const engine = engineFor(['config/*.json']);
    engine.cursor();
    const before = eventSeqs();

    // Act
    const error = thrownBy(() => engine.startRun('held'));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(isLilCaddieError(error) ? error.message.split('\n')[0] : '').toBe(
      'The folder "config" that the meaning patterns of loop "held" are read from cannot be read: the system refused to read it (EACCES).'
    );
    expect(engine.runs()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});
