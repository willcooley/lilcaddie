/**
 * A run is held to what judged it when it started: its loop, the project's
 * policy and invariants, and its custom gates. These tests are about the
 * last two, read from a project's files as a real session reads them.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {errorChain, isLooprigError} from '@looprig/shared';
import {clearLooprigEnv, thrownBy, writeFixture} from '@looprig/testing';

import {describeStatus} from '../engine/describe.js';
import {DEFAULT_POLICY} from '../loop/policy.js';
import {loadProject, openProject, type OpenProject} from './project.js';

let root: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-pins-'));
  clearLooprigEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

/** Opens the project afresh, as each command and each tool call does. */
function session(): OpenProject {
  const opened = openProject(root);
  sessions.push(opened);
  return opened;
}

const gateFile = '.looprig/gates/ready.mjs';
const REFUSING = 'export default () => ({pass: false, message: "not yet"});';
const WAVING_THROUGH = 'export default () => ({pass: true, message: "fine"});';

function writeCustomLoop(): void {
  write('.looprig/loops/work.json', {
    name: 'work',
    phases: [{id: 'do', gates: [{type: 'custom', name: 'ready'}]}],
  });
}

async function refusal(action: () => Promise<unknown>): Promise<unknown> {
  try {
    await action();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('a run and its custom gates', () => {
  it('cannot be passed by rewriting the gate between two calls', async () => {
    writeCustomLoop();
    write(gateFile, REFUSING);
    const run = session().engine.startRun('work');
    expect((await session().engine.advance()).outcome).toBe('retry');

    write(gateFile, WAVING_THROUGH);
    const {engine} = session();
    const error = await refusal(() => engine.advance());
    expect(isLooprigError(error, 'E_DRIFT')).toBe(true);
    expect(errorChain(error)).toContain('a custom gate under .looprig/gates/');
    expect(errorChain(error)).toContain('looprig repin');
    // Nothing was judged, so nothing moved.
    expect(engine.getRun(run.id)).toMatchObject({
      status: 'active',
      phase: 'do',
      iteration: 1,
    });
  });

  it('tells the agent the run cannot continue, and why', () => {
    writeCustomLoop();
    write(gateFile, REFUSING);
    session().engine.startRun('work');
    write(gateFile, WAVING_THROUGH);
    const view = session().engine.status();
    expect(view.drift).toContain('a custom gate under .looprig/gates/');
    const text = describeStatus(view);
    expect(text).toContain('cannot continue');
    expect(text).toContain('looprig repin');
    expect(text).not.toContain('## Do this now');
  });

  it('continues when the gate is put back as it was', async () => {
    writeCustomLoop();
    write(gateFile, REFUSING);
    session().engine.startRun('work');
    write(gateFile, WAVING_THROUGH);
    write(gateFile, REFUSING);
    expect((await session().engine.advance()).outcome).toBe('retry');
  });

  it('continues under the edited gate once a person re-pins it, and records who', async () => {
    writeCustomLoop();
    write(gateFile, REFUSING);
    const run = session().engine.startRun('work');
    write(gateFile, WAVING_THROUGH);

    const {engine} = session();
    const repinned = engine.repin(undefined, {
      by: 'chris',
      note: 'The gate had a bug.',
    });
    expect(repinned.changed).toBe(true);
    expect((await engine.advance()).outcome).toBe('completed');
    const event = engine.queryLedger({runId: run.id, kind: 'run.repinned'})
      .events[0];
    expect(event?.payload).toMatchObject({
      by: 'chris',
      note: 'The gate had a bug.',
    });
    expect(event?.payload['from']).not.toEqual(event?.payload['to']);
  });

  it('cannot be re-pinned by an agent', () => {
    writeCustomLoop();
    write(gateFile, REFUSING);
    session().engine.startRun('work');
    write(gateFile, WAVING_THROUGH);
    vi.stubEnv('CLAUDECODE', '1');
    const {engine} = session();
    expect(
      isLooprigError(
        thrownBy(() => engine.repin()),
        'E_HUMAN_ONLY'
      )
    ).toBe(true);
  });

  it('re-pinning when nothing changed does nothing', () => {
    writeCustomLoop();
    write(gateFile, REFUSING);
    session().engine.startRun('work');
    const {engine} = session();
    expect(engine.repin().changed).toBe(false);
    expect(engine.queryLedger({kind: 'run.repinned'}).events).toEqual([]);
  });

  it('is not disturbed by a gate file its loop never uses', async () => {
    write('.looprig/loops/plain.json', {
      name: 'plain',
      phases: [{id: 'do', gates: [{type: 'file', path: 'done.txt'}]}],
    });
    write(gateFile, REFUSING);
    session().engine.startRun('plain');
    write(gateFile, WAVING_THROUGH);
    write('done.txt', 'done');
    expect((await session().engine.advance()).outcome).toBe('completed');
  });

  it('records in each evaluation the hashes of what did the judging', async () => {
    writeCustomLoop();
    write(gateFile, REFUSING);
    const {engine} = session();
    const run = engine.startRun('work');
    await engine.advance();
    const started = engine.queryLedger({runId: run.id, kind: 'run.started'})
      .events[0];
    const evaluated = engine.queryLedger({
      runId: run.id,
      kind: 'gates.evaluated',
    }).events[0];
    expect(evaluated?.payload['pins']).toEqual({
      policy: expect.stringMatching(/^[0-9a-f]{16}$/) as unknown,
      gates: expect.stringMatching(/^[0-9a-f]{16}$/) as unknown,
      // This loop renders no artifact.
      artifacts: null,
    });
    expect(evaluated?.payload['pins']).toEqual(started?.payload['pins']);
  });
});

describe('a run and the project policy', () => {
  const plainLoop = (): void => {
    write('.looprig/loops/plain.json', {
      name: 'plain',
      phases: [{id: 'do', gates: [{type: 'file', path: 'done.txt'}]}],
    });
  };

  it('stops when the policy is changed underneath it', async () => {
    plainLoop();
    write('.looprig/config.json', {policy: {retry: 1}});
    session().engine.startRun('plain');
    // More retries, granted to itself, is the edit an agent would make.
    write('.looprig/config.json', {policy: {retry: 20}});
    const {engine} = session();
    const error = await refusal(() => engine.advance());
    expect(isLooprigError(error, 'E_DRIFT')).toBe(true);
    expect(errorChain(error)).toContain(
      'the policy or the invariants in .looprig/config.json'
    );
  });

  it('stops when an invariant is removed underneath it', async () => {
    plainLoop();
    write('.env', 'SECRET=1\n');
    write('.looprig/config.json', {invariants: {protect: ['.env']}});
    session().engine.startRun('plain');
    write('.looprig/config.json', {invariants: {protect: []}});
    const {engine} = session();
    expect(
      isLooprigError(await refusal(() => engine.advance()), 'E_DRIFT')
    ).toBe(true);
  });

  it('holds a run to the invariants its project sets', async () => {
    plainLoop();
    write('.env', 'SECRET=1\n');
    write('.looprig/config.json', {invariants: {protect: ['.env']}});
    session().engine.startRun('plain');
    write('done.txt', 'done');
    write('.env', 'SECRET=2\n');
    const advanced = await session().engine.advance();
    expect(advanced.outcome).toBe('retry');
    if (!('results' in advanced)) throw new Error('expected results');
    expect(advanced.results.map(result => [result.gate, result.pass])).toEqual([
      ['file:done.txt', true],
      ['invariant', false],
    ]);
  });
});

describe('config.json', () => {
  it('reads the invariants and the breaker, leaving the rest at its defaults', () => {
    write('.looprig/loops/plain.json', {name: 'plain', phases: [{id: 'do'}]});
    write('.looprig/config.json', {
      policy: {stallAfter: 3},
      invariants: {protect: ['.env', 'pnpm-lock.yaml']},
    });
    const project = loadProject(root);
    expect(project.policy).toEqual({...DEFAULT_POLICY, stallAfter: 3});
    expect(project.invariants).toEqual({protect: ['.env', 'pnpm-lock.yaml']});
  });

  it('has no invariants and no breaker unless it says so', () => {
    write('.looprig/loops/plain.json', {name: 'plain', phases: [{id: 'do'}]});
    const project = loadProject(root);
    expect(project.invariants).toEqual({protect: []});
    expect(project.policy.stallAfter).toBe(0);
  });

  it('refuses an invariant key it does not know, as it does everywhere', () => {
    write('.looprig/loops/plain.json', {name: 'plain', phases: [{id: 'do'}]});
    write('.looprig/config.json', {invariants: {protects: ['.env']}});
    const error = thrownBy(() => loadProject(root));
    expect(isLooprigError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(errorChain(error)).toContain('protects');
  });
});
