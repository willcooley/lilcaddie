import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  thrownBy,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import {DEFINITION_PATHS, readDefinitions} from '../project/trust.js';
import {queryEvents} from '../store/ledger.js';
import type {RunRow} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

allowLongTests();

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-meaning-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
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

const AS_STARTED = '{"scripts":{"test":"vitest run"}}\n';
const EDITED = '{"scripts":{"test":"exit 0"}}\n';

/** The hash of a file's bytes, worked out here and not by the code under test. */
const hashOf = (content: string): string =>
  createHash('sha256').update(content).digest('hex');

/** A loop of one phase, passed once `done.txt` exists, that names these meaning files. */
const holding = (meaning: readonly string[]): unknown => ({
  name: 'held',
  meaning,
  phases: [{id: 'do', gates: [{type: 'file', path: 'done.txt'}]}],
});

const NAMING_NONE: unknown = {
  name: 'plain',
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

const pinsRecord = z.record(z.string(), z.unknown());

/** What the run's `pins` column holds. */
function pinsOf(run: RunRow): Record<string, unknown> {
  const stored: unknown = JSON.parse(run.pins ?? '{}');
  return pinsRecord.parse(stored);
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

const eventsOf = (kind: string) =>
  queryEvents(store.db, {limit: 500}).events.filter(
    event => event.kind === kind
  );

/** `deps/maa.cfg`, `deps/mab.cfg`, …: names that hold no digit, so a number in a refusal is a count and not a name. */
function writeMatchedFiles(count: number): void {
  const letter = (index: number): string => String.fromCharCode(97 + index);
  for (let index = 0; index < count; index++) {
    write(
      `deps/m${letter(Math.floor(index / 26))}${letter(index % 26)}.cfg`,
      'x'
    );
  }
}

describe('starting a run of a loop that names meaning files', () => {
  it('records a hash of each named file that exists, together with the names of those that do not', () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor(holding(['package.json', 'tool.config.json']));

    // Act
    const run = engine.startRun('held');

    // Assert
    expect(pinsOf(engine.getRun(run.id))['meaning']).toEqual({
      'package.json': hashOf(AS_STARTED),
      'tool.config.json': 'absent',
    });
    expect(eventsOf('run.started')[0]?.payload['pins']).toMatchObject({
      meaning: {
        'package.json': hashOf(AS_STARTED),
        'tool.config.json': 'absent',
      },
    });
  });

  it('records a hash of every file a pattern matches', () => {
    // Arrange
    write('config/a.json', 'a\n');
    write('config/b.json', 'b\n');
    write('config/notes.md', 'not matched\n');
    const engine = engineFor(holding(['config/*.json']));

    // Act
    const run = engine.startRun('held');

    // Assert
    expect(pinsOf(engine.getRun(run.id))['meaning']).toEqual({
      'config/a.json': hashOf('a\n'),
      'config/b.json': hashOf('b\n'),
    });
  });

  it('starts the run when the patterns match exactly 500 files', () => {
    // Arrange
    writeMatchedFiles(500);
    const engine = engineFor(holding(['deps/*.cfg']));

    // Act
    const run = engine.startRun('held');

    // Assert
    expect(run.status).toBe('active');
    expect(
      Object.keys(pinsRecord.parse(pinsOf(engine.getRun(run.id))['meaning']))
        .length
    ).toBe(500);
  });

  it('refuses to start the run, naming the count and the limit, when the patterns match 501 files', () => {
    // Arrange
    writeMatchedFiles(501);
    const engine = engineFor(holding(['deps/*.cfg']));
    engine.cursor();
    const before = eventSeqs();

    // Act
    const error = thrownBy(() => engine.startRun('held'));

    // Assert
    expect(isLilCaddieError(error)).toBe(true);
    expect(messageOf(error)).toContain('501');
    expect(messageOf(error)).toContain('500');
    expect(engine.runs()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('a run whose meaning file changed', () => {
  it('refuses to judge the phase, with the drift error, when a meaning file’s content differs from what was recorded at the start', async () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor(holding(['package.json']));
    const run = engine.startRun('held');
    write('package.json', EDITED);
    write('done.txt', 'done');
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() => engine.advance());

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(messageOf(error)).toContain('lilcaddie repin');
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });

  it('names the file in the drift error', async () => {
    // Arrange
    write('package.json', AS_STARTED);
    write('config/tool.json', 'a\n');
    const engine = engineFor(holding(['package.json', 'config/*.json']));
    const run = engine.startRun('held');
    write('config/tool.json', 'b\n');
    write('done.txt', 'done');
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() => engine.advance());

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(messageOf(error)).toContain('config/tool.json');
    expect(messageOf(error)).not.toContain('package.json');
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });

  it('names the file in what the status says of the drift', () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor(holding(['package.json']));
    engine.startRun('held');
    write('package.json', EDITED);

    // Act
    const view = engine.status();

    // Assert
    expect(view.drift).toContain('package.json');
  });

  it('treats as drift a meaning file that did not exist at the start of the run and exists now', async () => {
    // Arrange
    const engine = engineFor(holding(['tool.config.json']));
    const run = engine.startRun('held');
    write('tool.config.json', '{}\n');
    write('done.txt', 'done');
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() => engine.advance());

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(messageOf(error)).toContain('tool.config.json');
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });

  it('treats as drift a file that a pattern did not match at the start of the run and matches now', async () => {
    // Arrange
    write('config/a.json', 'a\n');
    const engine = engineFor(holding(['config/*.json']));
    const run = engine.startRun('held');
    write('config/added.json', 'new\n');
    write('done.txt', 'done');
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() => engine.advance());

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(messageOf(error)).toContain('config/added.json');
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });

  it('treats as drift a meaning file that was removed after the start of the run', async () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor(holding(['package.json']));
    const run = engine.startRun('held');
    fs.rmSync(path.join(root, 'package.json'));
    write('done.txt', 'done');
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() => engine.advance());

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(messageOf(error)).toContain('package.json');
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });

  it('judges the phase when the meaning file is as it was at the start', async () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor(holding(['package.json']));
    engine.startRun('held');
    write('package.json', EDITED);
    write('package.json', AS_STARTED);
    write('done.txt', 'done');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('completed');
  });
});

describe('repinning a run whose meaning file changed', () => {
  it('records the meaning files’ current hashes as the run’s new pins when a person repins', () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor(holding(['package.json']));
    const run = engine.startRun('held');
    write('package.json', EDITED);

    // Act
    const repinned = engine.repin(undefined, {
      by: 'chris',
      note: 'A dependency was added.',
    });

    // Assert
    expect(repinned.changed).toBe(true);
    expect(pinsOf(engine.getRun(run.id))['meaning']).toEqual({
      'package.json': hashOf(EDITED),
    });
    expect(eventsOf('run.repinned').map(event => event.payload)).toMatchObject([
      {
        by: 'chris',
        note: 'A dependency was added.',
        from: {meaning: {'package.json': hashOf(AS_STARTED)}},
        to: {meaning: {'package.json': hashOf(EDITED)}},
      },
    ]);
  });

  it('judges the phase under the changed meaning file once a person has repinned', async () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor(holding(['package.json']));
    engine.startRun('held');
    write('package.json', EDITED);
    engine.repin(undefined, {by: 'chris'});
    write('done.txt', 'done');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('completed');
  });

  it('refuses an agent that asks to repin, changing no pin', () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor(holding(['package.json']));
    const run = engine.startRun('held');
    write('package.json', EDITED);
    const before = eventSeqs();
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const error = thrownBy(() => engine.repin());

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
    expect(pinsOf(engine.getRun(run.id))['meaning']).toEqual({
      'package.json': hashOf(AS_STARTED),
    });
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('a loop that names no meaning files', () => {
  it('judges the phase as it does today when a project file changed after the run started', async () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor(NAMING_NONE);
    engine.startRun('plain');
    write('package.json', EDITED);
    write('done.txt', 'done');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('completed');
  });

  it('refuses an agent that asks to repin as it does today, changing no pin', () => {
    // Arrange
    const engine = engineFor(NAMING_NONE);
    const run = engine.startRun('plain');
    const before = eventSeqs();
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const error = thrownBy(() => engine.repin());

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('what is compared with the base branch in CI', () => {
  it('is the same list of definition paths, with no meaning file among them', () => {
    // Arrange
    const paths = DEFINITION_PATHS;

    // Act
    const listed = [...paths];

    // Assert
    expect(listed).toEqual([
      '.lilcaddie/loops',
      '.lilcaddie/gates',
      '.lilcaddie/artifacts',
      '.lilcaddie/skills',
      '.lilcaddie/commands',
      '.lilcaddie/gate-tests',
      '.lilcaddie/config.json',
      '.lilcaddie/orchestrator.json',
      '.lilcaddie/approvers.json',
      '.lilcaddie/origins.json',
      '.lilcaddie/clubhouse.json',
    ]);
  });

  it('leaves a meaning file out of the definitions and their digest', () => {
    // Arrange
    write('.lilcaddie/loops/held.json', holding(['package.json']));
    write('package.json', AS_STARTED);
    const before = readDefinitions(root);
    write('package.json', EDITED);

    // Act
    const after = readDefinitions(root);

    // Assert
    expect(after.files).toEqual(['.lilcaddie/loops/held.json']);
    expect(after.digest).toBe(before.digest);
  });
});

describe('a meaning file named with no wildcard', () => {
  it('is hashed when it lies under node_modules', () => {
    // Arrange
    write('node_modules/tool/package.json', AS_STARTED);
    const engine = engineFor(holding(['node_modules/tool/package.json']));

    // Act
    const run = engine.startRun('held');

    // Assert
    expect(pinsOf(engine.getRun(run.id))['meaning']).toEqual({
      'node_modules/tool/package.json': hashOf(AS_STARTED),
    });
  });

  it('is drift, named in the error, when it lies under node_modules and is changed after the start', async () => {
    // Arrange
    write('node_modules/tool/package.json', AS_STARTED);
    const engine = engineFor(holding(['node_modules/tool/package.json']));
    const run = engine.startRun('held');
    write('node_modules/tool/package.json', EDITED);
    write('done.txt', 'done');
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() => engine.advance());

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(messageOf(error)).toContain('node_modules/tool/package.json');
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });

  it('refuses to start the run, naming it, when it names a folder', () => {
    // Arrange
    write('config/a.json', 'a\n');
    const engine = engineFor(holding(['config']));
    engine.cursor();
    const before = eventSeqs();

    // Act
    const error = thrownBy(() => engine.startRun('held'));

    // Assert
    expect(isLilCaddieError(error)).toBe(true);
    expect(messageOf(error)).toContain('"config"');
    expect(engine.runs()).toEqual([]);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('repinning a run whose meaning patterns match more files', () => {
  it('records the new pins when the patterns now match exactly 500 files', () => {
    // Arrange
    writeMatchedFiles(499);
    const engine = engineFor(holding(['deps/*.cfg']));
    const run = engine.startRun('held');
    write('deps/zzz.cfg', 'x');

    // Act
    const repinned = engine.repin(undefined, {by: 'chris'});

    // Assert
    expect(repinned.changed).toBe(true);
    expect(
      Object.keys(pinsRecord.parse(pinsOf(engine.getRun(run.id))['meaning']))
        .length
    ).toBe(500);
  });

  it('refuses, naming the count and the limit and changing no pin, when the patterns now match 501 files', () => {
    // Arrange
    writeMatchedFiles(500);
    const engine = engineFor(holding(['deps/*.cfg']));
    const run = engine.startRun('held');
    write('deps/zzz.cfg', 'x');
    const before = eventSeqs();

    // Act
    const error = thrownBy(() => engine.repin(undefined, {by: 'chris'}));

    // Assert
    expect(isLilCaddieError(error)).toBe(true);
    expect(messageOf(error)).toContain('501');
    expect(messageOf(error)).toContain('500');
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('a run whose meaning patterns came to match more files than the limit', () => {
  it('still answers its status, saying in the drift how many files the patterns name and the limit', () => {
    // Arrange
    writeMatchedFiles(500);
    const engine = engineFor(holding(['deps/*.cfg']));
    engine.startRun('held');
    write('deps/zzz.cfg', 'x');

    // Act
    const view = engine.status();

    // Assert
    expect(view.drift).toContain('501');
    expect(view.drift).toContain('500');
  });

  it('refuses to judge the phase with the drift error, whose hint does not ask for a change to the loop, changing nothing', async () => {
    // Arrange
    writeMatchedFiles(500);
    const engine = engineFor(holding(['deps/*.cfg']));
    const run = engine.startRun('held');
    write('deps/zzz.cfg', 'x');
    write('done.txt', 'done');
    const before = eventSeqs();

    // Act
    const error = await refusalOf(() => engine.advance());

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    expect(messageOf(error)).toContain('501');
    expect(messageOf(error)).toContain('500');
    expect(isLilCaddieError(error) ? error.hint : '').not.toContain(
      'Narrow `meaning`'
    );
    expect(isLilCaddieError(error) ? error.hint : '').toContain('abort');
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('what a judging records of the meaning files', () => {
  it('is the hashes the run was checked against before its gates ran, even where a gate’s command then changed a meaning file', async () => {
    // Arrange
    write('package.json', AS_STARTED);
    const engine = engineFor({
      name: 'held',
      meaning: ['package.json'],
      phases: [
        {
          id: 'do',
          gates: [
            {type: 'command', run: writeToFile('package.json', 'changed')},
          ],
        },
      ],
    });
    engine.startRun('held');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('completed');
    expect(
      eventsOf('gates.evaluated').map(event => event.payload['pins'])
    ).toMatchObject([{meaning: {'package.json': hashOf(AS_STARTED)}}]);
  });
});

describe('repinning a run whose meaning file became a folder', () => {
  it('refuses, naming it and changing no pin', () => {
    // Arrange
    write('config', 'a file at the start\n');
    const engine = engineFor(holding(['config']));
    const run = engine.startRun('held');
    fs.rmSync(path.join(root, 'config'));
    write('config/a.json', 'a\n');
    const before = eventSeqs();

    // Act
    const error = thrownBy(() => engine.repin(undefined, {by: 'chris'}));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(messageOf(error)).toContain('"config"');
    expect(pinsOf(engine.getRun(run.id))['meaning']).toEqual({
      config: hashOf('a file at the start\n'),
    });
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });
});

describe('a meaning file named with no wildcard in a folder linked from outside the repository', () => {
  it('refuses to start the run, naming the file and saying it leads outside the repository', () => {
    // Arrange
    const outside = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lilcaddie-outside-')
    );
    try {
      fs.writeFileSync(path.join(outside, 'tool.json'), '{}\n');
      fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
      const engine = engineFor(holding(['linked/tool.json']));
      engine.cursor();
      const before = eventSeqs();

      // Act
      const error = thrownBy(() => engine.startRun('held'));

      // Assert
      expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
      expect(messageOf(error)).toContain('"linked/tool.json"');
      expect(messageOf(error)).toContain('outside the repository');
      expect(engine.runs()).toEqual([]);
      expect(eventSeqs()).toEqual(before);
    } finally {
      fs.rmSync(path.join(root, 'linked'), {recursive: true, force: true});
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});

describe('a meaning file named with no wildcard whose folder becomes a link out of the repository during a run', () => {
  /** A run of `held` started with `linked/tool.json` inside the repository, whose folder is then replaced by a link to `outside`. */
  function linkedAway(outside: string): {engine: Engine; run: RunRow} {
    write('linked/tool.json', '{}\n');
    fs.writeFileSync(path.join(outside, 'tool.json'), '{}\n');
    const engine = engineFor(holding(['linked/tool.json']));
    const run = engine.startRun('held');
    fs.rmSync(path.join(root, 'linked'), {recursive: true});
    fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
    return {engine, run};
  }

  it('still answers its status, saying in the drift that the file lies in a folder that leads outside the repository', () => {
    // Arrange
    const outside = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lilcaddie-outside-')
    );
    try {
      const {engine, run} = linkedAway(outside);

      // Act
      const view = engine.status();

      // Assert
      expect(view.drift).toBe(
        `Run ${run.id} cannot be checked against the meaning files it started under: the meaning file "linked/tool.json" of loop "held" lies in a folder that leads outside the repository.`
      );
    } finally {
      fs.rmSync(path.join(root, 'linked'), {recursive: true, force: true});
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it('refuses to judge the phase with the drift error, whose hint does not ask for a change to the loop, changing nothing', async () => {
    // Arrange
    const outside = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lilcaddie-outside-')
    );
    try {
      const {engine, run} = linkedAway(outside);
      write('done.txt', 'done');
      const before = eventSeqs();

      // Act
      const error = await refusalOf(() => engine.advance());

      // Assert
      expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
      expect(messageOf(error).split('\n')[0]).toBe(
        `Run ${run.id} cannot be checked against the meaning files it started under: the meaning file "linked/tool.json" of loop "held" lies in a folder that leads outside the repository.`
      );
      expect(isLilCaddieError(error) ? error.hint : '').not.toContain(
        '`meaning`'
      );
      expect(isLilCaddieError(error) ? error.hint : '').toContain(
        'lilcaddie abort'
      );
      expect(engine.getRun(run.id)).toEqual(run);
      expect(eventSeqs()).toEqual(before);
    } finally {
      fs.rmSync(path.join(root, 'linked'), {recursive: true, force: true});
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});

/** The hint a refusal gives where the meaning files cannot be read as when the run started: it asks for no change to the loop. */
const MEANING_UNREAD_HINT =
  'Put the meaning files back so that they can be read as when the run started: make the file readable, put back as a folder one that was made a link out of the repository, or take out the files added since. If that cannot be done, a person aborts the run with `lilcaddie abort` and starts a new one.';

describe('repinning a run whose meaning files cannot be read as when it started (R-102)', () => {
  it('refuses where the patterns now match 501 files, with the hint to put the files back or abort, changing no pin', () => {
    // Arrange
    writeMatchedFiles(500);
    const engine = engineFor(holding(['deps/*.cfg']));
    const run = engine.startRun('held');
    write('deps/zzz.cfg', 'x');
    const before = eventSeqs();

    // Act
    const error = thrownBy(() => engine.repin(undefined, {by: 'chris'}));

    // Assert
    expect(isLilCaddieError(error)).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : '').toBe(MEANING_UNREAD_HINT);
    expect(engine.getRun(run.id)).toEqual(run);
    expect(eventSeqs()).toEqual(before);
  });

  it('refuses where a named file’s folder became a link out of the repository, with the hint to put it back or abort, changing no pin', () => {
    // Arrange
    const outside = fs.mkdtempSync(
      path.join(os.tmpdir(), 'lilcaddie-outside-')
    );
    try {
      write('linked/tool.json', '{}\n');
      fs.writeFileSync(path.join(outside, 'tool.json'), '{}\n');
      const engine = engineFor(holding(['linked/tool.json']));
      const run = engine.startRun('held');
      fs.rmSync(path.join(root, 'linked'), {recursive: true});
      fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
      const before = eventSeqs();

      // Act
      const error = thrownBy(() => engine.repin(undefined, {by: 'chris'}));

      // Assert
      expect(isLilCaddieError(error)).toBe(true);
      expect(messageOf(error)).toContain('"linked/tool.json"');
      expect(isLilCaddieError(error) ? error.hint : '').toBe(
        MEANING_UNREAD_HINT
      );
      expect(engine.getRun(run.id)).toEqual(run);
      expect(eventSeqs()).toEqual(before);
    } finally {
      fs.rmSync(path.join(root, 'linked'), {recursive: true, force: true});
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});
