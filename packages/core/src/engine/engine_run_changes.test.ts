import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import type {ArtifactTemplate} from '../artifact/artifact.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import type {GateRegistry} from '../loop/gates.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

// Each test makes a git repository and judges gates in it.
allowLongTests();

let root: string;
let store: Store;

// Reports what the engine says changed, since the phase began and since the run began.
const registry: GateRegistry = {
  counting: context => ({
    pass: true,
    message: 'Counted.',
    evidence: {phase: context.changes(), run: context.runChanges()},
  }),
};

const COUNTING = {type: 'custom', name: 'counting', id: 'counting'};
const TWO_PHASES = {
  name: 'two',
  phases: [
    {id: 'first', gates: [{type: 'evidence', kind: 'done'}]},
    {id: 'second', allow: ['**'], gates: [COUNTING]},
  ],
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-run-changes-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

function committed(): void {
  git('init', '-q');
  write('.gitignore', '.lilcaddie/state/\n');
  write('src/a.ts', 'one\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'start');
}

function engineFor(definition: unknown): Engine {
  const loop = parseLoop(definition, 'test');
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    artifacts: new Map<string, ArtifactTemplate>(),
    gates: registry,
    actor: 'test',
  });
}

async function counted(engine: Engine): Promise<unknown> {
  const results = await engine.checkGates();
  return results.find(result => result.gate === 'counting')?.evidence;
}

describe('what a gate is told changed since the run began', () => {
  it('holds the files of every phase, where the phase’s own count holds only its own', async () => {
    // Arrange
    committed();
    const engine = engineFor(TWO_PHASES);
    engine.startRun('two');
    write('src/a.ts', 'two\n');
    engine.addEvidence({kind: 'done', summary: 'the first phase is done'});
    await engine.advance();
    write('src/b.ts', 'new\n');

    // Act
    const evidence = await counted(engine);

    // Assert
    expect(evidence).toEqual({
      phase: ['src/b.ts'],
      run: ['src/a.ts', 'src/b.ts'],
    });
  });

  it('still holds a file that was committed during the run', async () => {
    // Arrange
    committed();
    const engine = engineFor(TWO_PHASES);
    engine.startRun('two');
    write('src/a.ts', 'two\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'during the run');
    engine.addEvidence({kind: 'done', summary: 'the first phase is done'});
    await engine.advance();

    // Act
    const evidence = await counted(engine);

    // Assert
    expect(evidence).toEqual({phase: [], run: ['src/a.ts']});
  });

  it('leaves out what was already changed when the run began', async () => {
    // Arrange
    committed();
    write('scratch.txt', 'left lying around before the run\n');
    const engine = engineFor(TWO_PHASES);
    engine.startRun('two');
    engine.addEvidence({kind: 'done', summary: 'the first phase is done'});
    await engine.advance();
    write('src/b.ts', 'new\n');

    // Act
    const evidence = await counted(engine);

    // Assert
    expect(evidence).toEqual({phase: ['src/b.ts'], run: ['src/b.ts']});
  });

  it('is told in a phase that does not limit what may change', async () => {
    // Arrange
    committed();
    const engine = engineFor({
      name: 'one',
      phases: [{id: 'only', gates: [COUNTING]}],
    });
    engine.startRun('one');
    write('src/b.ts', 'new\n');

    // Act
    const evidence = await counted(engine);

    // Assert
    expect(evidence).toEqual({phase: null, run: ['src/b.ts']});
  });

  it('cannot be told outside a git working tree, and says so with null', async () => {
    // Arrange
    write('src/a.ts', 'one\n');
    const engine = engineFor({
      name: 'one',
      phases: [{id: 'only', gates: [COUNTING]}],
    });
    engine.startRun('one');
    write('src/a.ts', 'two\n');

    // Act
    const evidence = await counted(engine);

    // Assert
    expect(evidence).toEqual({phase: null, run: null});
  });
});
