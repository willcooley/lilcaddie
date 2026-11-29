import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {sha256} from '@looprig/shared';
import {clearLooprigEnv, writeFixture} from '@looprig/testing';

import {
  EXPOSURE_ACTIVITY,
  exposureRecordSchema,
} from '../activity/session_records.js';
import {openProject, type OpenProject} from '../project/project.js';
import {relevantMemories} from './describe.js';
import type {Engine} from './engine.js';
import {exposureOf, recordExposure} from './exposure.js';

let root: string;
const sessions: OpenProject[] = [];

const INSTRUCTIONS = 'Write the notes, then record that you checked them.';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-tuning-'));
  clearLooprigEnv();
  writeLoop(INSTRUCTIONS);
});

afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
  // Fails on Windows if anything left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

function writeLoop(instructions: string): void {
  writeFixture(root, '.looprig/loops/notes.json', {
    name: 'notes',
    phases: [
      {
        id: 'write',
        instructions,
        gates: [{type: 'evidence', kind: 'checked'}],
      },
    ],
  });
}

function project(): Engine {
  const session = openProject(root, {actor: 'test'});
  sessions.push(session);
  return session.engine;
}

/** Serves a status the way an interface does, recording what it showed. */
function showStatus(engine: Engine): boolean {
  const view = engine.status();
  return recordExposure(engine, view, relevantMemories(engine, view), 'mcp');
}

function exposures(engine: Engine): unknown[] {
  return engine
    .activity({name: EXPOSURE_ACTIVITY})
    .map(row => exposureRecordSchema.parse(JSON.parse(row.args)));
}

describe('recordExposure', () => {
  it('records the instructions by hash and the memories by id', () => {
    const engine = project();
    const memory = engine.writeMemory({
      content: 'Notes live in docs/notes.md.',
    });
    const run = engine.startRun('notes');

    expect(showStatus(engine)).toBe(true);

    const [row] = engine.activity({name: EXPOSURE_ACTIVITY});
    expect(row).toMatchObject({source: 'mcp', runId: run.id, ok: true});
    expect(exposures(engine)).toEqual([
      {
        loop: 'notes',
        phase: 'write',
        attempt: 0,
        instructions: sha256(INSTRUCTIONS),
        skill: null,
        memories: [memory.id],
      },
    ]);
  });

  it('records once for statuses that show the same thing', () => {
    const engine = project();
    engine.startRun('notes');

    expect(showStatus(engine)).toBe(true);
    expect(showStatus(engine)).toBe(false);

    expect(exposures(engine)).toHaveLength(1);
  });

  it('records again when the attempt or the memories change', async () => {
    const engine = project();
    engine.startRun('notes');
    showStatus(engine);

    expect((await engine.advance()).outcome).toBe('retry');
    expect(showStatus(engine)).toBe(true);
    engine.writeMemory({content: 'The checker is slow on Windows.'});
    expect(showStatus(engine)).toBe(true);

    expect(exposures(engine)).toHaveLength(3);
  });

  it('records nothing where no instructions are shown', async () => {
    const engine = project();
    expect(showStatus(engine)).toBe(false);

    engine.startRun('notes');
    engine.addEvidence({kind: 'checked', summary: 'read them'});
    expect((await engine.advance()).outcome).toBe('completed');
    const view = engine.status();
    expect(exposureOf(view, [])).toBeNull();
    expect(showStatus(engine)).toBe(false);

    expect(exposures(engine)).toEqual([]);
  });

  it('serves the status when the record cannot be written', () => {
    const engine = project();
    engine.startRun('notes');
    const view = engine.status();
    const session = sessions.pop();
    session?.close();

    // The store is closed: recording fails, and that is not thrown.
    expect(recordExposure(engine, view, [], 'mcp')).toBe(false);
  });
});

describe('tuneReport', () => {
  it('is empty when nothing has been shown', () => {
    expect(project().tuneReport()).toEqual({
      surfaces: [],
      memories: [],
      exposures: 0,
      briefings: 0,
      unread: 0,
    });
  });

  it('counts how the phases a version of the instructions was shown in came out', async () => {
    const engine = project();
    const memory = engine.writeMemory({
      content: 'Notes live in docs/notes.md.',
    });

    // One run passes first time.
    engine.startRun('notes');
    showStatus(engine);
    engine.addEvidence({kind: 'checked', summary: 'read them'});
    expect((await engine.advance()).outcome).toBe('completed');

    // One fails once, is shown the status again, then passes.
    engine.startRun('notes');
    showStatus(engine);
    expect((await engine.advance()).outcome).toBe('retry');
    showStatus(engine);
    engine.addEvidence({kind: 'checked', summary: 'read them'});
    expect((await engine.advance()).outcome).toBe('completed');

    // One is shown the status and never evaluated.
    engine.startRun('notes');
    showStatus(engine);

    const report = engine.tuneReport();
    const outcomes = {shown: 3, passed: 2, firstTry: 1, failedEvaluations: 1};
    expect(report.surfaces).toEqual([
      {
        loop: 'notes',
        phase: 'write',
        instructions: sha256(INSTRUCTIONS),
        skill: null,
        ...outcomes,
      },
    ]);
    expect(report.memories).toEqual([
      {id: memory.id, content: 'Notes live in docs/notes.md.', ...outcomes},
    ]);
    expect(report).toMatchObject({exposures: 4, unread: 0});
  });

  it('keeps versions of the instructions apart', async () => {
    const first = project();
    first.startRun('notes');
    showStatus(first);
    expect((await first.advance()).outcome).toBe('retry');
    first.abort();
    sessions.pop()?.close();

    const reworded = 'Write the notes. Then record evidence of kind "checked".';
    writeLoop(reworded);
    const second = project();
    second.startRun('notes');
    showStatus(second);
    second.addEvidence({kind: 'checked', summary: 'read them'});
    expect((await second.advance()).outcome).toBe('completed');

    const byVersion = new Map(
      second
        .tuneReport()
        .surfaces.map(surface => [surface.instructions, surface])
    );
    expect(byVersion.get(sha256(INSTRUCTIONS))).toMatchObject({
      shown: 1,
      passed: 0,
      firstTry: 0,
      failedEvaluations: 1,
    });
    expect(byVersion.get(sha256(reworded))).toMatchObject({
      shown: 1,
      passed: 1,
      firstTry: 1,
      failedEvaluations: 0,
    });
  });

  it('leaves out a record it cannot read, and says how many', () => {
    const engine = project();
    engine.startRun('notes');
    showStatus(engine);
    engine.recordActivity({
      source: 'harness',
      name: EXPOSURE_ACTIVITY,
      args: {loop: 'notes'},
      ok: true,
      durationMs: 0,
    });

    const report = engine.tuneReport();
    expect(report.surfaces).toHaveLength(1);
    expect(report).toMatchObject({exposures: 2, unread: 1});
  });
});
