import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {parseLoop} from '../loop/definition.js';
import type {GateResult} from '../loop/gates.js';
import {withCommandRunner} from '../loop/remote_exec.js';
import {startCommandRunner} from '../loop/runner.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

const BINDING = '.lilcaddie/standards/bindings/shell.json';
const SAMPLES_PARENT = '.lilcaddie/state/standards';
/** Exits 1 where the file `a.txt` of the folder it runs in says "bad". */
const READS_ITS_FOLDER = `node -e "process.exit(require('fs').readFileSync('a.txt','utf8').includes('bad')?1:0)"`;

let base: string;
let root: string;
let store: Store;

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-samples-test-'));
  root = path.join(base, 'here');
  fs.mkdirSync(root);
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(base, {recursive: true, force: true});
});

function engineAs(actor: string): Engine {
  const work = parseLoop(
    {
      name: 'work',
      phases: [
        {id: 'bind', gates: [{type: 'standards', stage: 'approved'}]},
        {id: 'done'},
      ],
    },
    'test'
  );
  return new Engine({
    store,
    root,
    loops: new Map([[work.name, work]]),
    actor,
  });
}

/** A binding that a person signed, whose one check is `run`. */
async function sign(run: string): Promise<void> {
  writeFixture(
    root,
    BINDING,
    JSON.stringify({
      framework: 'shell',
      concepts: {
        layering: {
          means: 'a file that does not say bad',
          check: {type: 'command', run},
          samples: {
            good: [{path: 'a.txt', content: 'fine\n'}],
            bad: [{path: 'a.txt', content: 'bad\n'}],
          },
        },
      },
    })
  );
  await engineAs('cli:ada').recordStandardsSignoff({
    kind: 'approve',
    subject: BINDING,
    reason: 'Read the command and its samples.',
  });
}

async function judge(): Promise<GateResult> {
  const engine = engineAs('mcp:claude');
  engine.startRun('work', {goal: 'Bind the checks'});
  const [result] = await engine.checkGates();
  if (result === undefined) throw new Error('expected one result');
  return result;
}

async function judged(run: string): Promise<GateResult> {
  await sign(run);
  return judge();
}

const foldersLeft = (): readonly string[] =>
  fs
    .readdirSync(path.join(root, SAMPLES_PARENT))
    .filter(name => name.startsWith('sample-'));

describe('the samples of an approved binding’s command check', () => {
  it('are tried through the gate, and nothing of them is left', async () => {
    // Act
    const result = await judged(READS_ITS_FOLDER);

    // Assert
    expect(result.message).toContain(
      'shell layering: tells its good samples from its bad ones'
    );
    expect(result.pass).toBe(true);
    expect(foldersLeft()).toEqual([]);
  });

  it('refuse a check that passes the good and the bad alike', async () => {
    // Act
    const result = await judged('node -e "process.exit(0)"');

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain('It does not fail the bad sample a.txt');
    expect(foldersLeft()).toEqual([]);
  });

  it('are in the folder that {{target}} names', async () => {
    // Act
    const result = await judged(
      `node -e "const [at]=process.argv.slice(1);process.exit(require('fs').readFileSync(at+'/a.txt','utf8').includes('bad')?1:0)" {{target}}`
    );

    // Assert
    expect(result.message).toContain(
      'shell layering: tells its good samples from its bad ones'
    );
    expect(result.pass).toBe(true);
  });

  it('are seen by a check that leaves out what git ignores', async () => {
    // Arrange
    execFileSync('git', ['init', '--quiet'], {cwd: root});
    writeFixture(root, '.gitignore', '.lilcaddie/\n');

    // Act
    const result = await judged(
      `node -e "const r=require('child_process').spawnSync('git',['grep','-q','--untracked','bad']);process.exit(r.status===0?1:0)"`
    );

    // Assert
    expect(result.message).toContain(
      'shell layering: tells its good samples from its bad ones'
    );
    expect(result.pass).toBe(true);
  });

  it('are found by a machine that has the repository in another place', async () => {
    // Arrange
    const there = path.join(base, 'there');
    fs.symlinkSync(root, there, 'junction');
    await sign(`${READS_ITS_FOLDER} {{target}}`);
    const runner = await startCommandRunner(there, {requireTrust: false});
    vi.stubEnv(ENV.sandbox, '1');
    let result: GateResult;
    try {
      // Act
      result = await withCommandRunner(runner.localAddress, judge);
    } finally {
      await runner.close();
    }

    // Assert
    expect(result.message).toContain(
      'shell layering: tells its good samples from its bad ones'
    );
    expect(result.pass).toBe(true);
  });

  it('say so where they cannot be written', async () => {
    // Arrange
    writeFixture(root, SAMPLES_PARENT, 'a file where the folder should be');

    // Act
    const result = await judged(READS_ITS_FOLDER);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain(
      'The good sample a.txt could not be tried'
    );
  });
});
