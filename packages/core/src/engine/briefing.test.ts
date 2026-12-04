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

import {
  BRIEFING_ACTIVITY,
  briefingRecordSchema,
} from '../activity/session_records.js';
import {openProject, type OpenProject} from '../project/project.js';
import {promptBriefing} from './briefing.js';
import {relevantMemories} from './describe.js';
import type {Engine} from './engine.js';
import {recordExposure} from './exposure.js';

allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-briefing-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/notes.json', {
    name: 'notes',
    phases: [
      {
        id: 'write',
        instructions: 'Write the notes.',
        gates: [{type: 'evidence', kind: 'checked'}],
      },
    ],
  });
  writeFixture(
    root,
    'src/store.ts',
    ['export function openStore() {}', 'export function record() {}'].join('\n')
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function project(): Engine {
  const session = openProject(root, {actor: 'test'});
  sessions.push(session);
  return session.engine;
}

function briefings(engine: Engine): unknown[] {
  return engine
    .activity({name: BRIEFING_ACTIVITY})
    .map(row => briefingRecordSchema.parse(JSON.parse(row.args)));
}

const ASKED = 'Why does openStore fail on a second call?';

describe('promptBriefing', () => {
  it('says where a name in the prompt is defined and what was learned about it', async () => {
    const engine = project();
    const memory = engine.writeMemory({
      kind: 'warning',
      content: 'openStore must be closed on every path.',
    });
    engine.writeMemory({content: 'The viewer caches for eight seconds.'});

    const text = await promptBriefing(engine, ASKED, 's1', 'harness');

    expect(text).toContain('- function openStore — src/store.ts:1');
    expect(text).toContain(
      '- (warning) openStore must be closed on every path.'
    );
    expect(text).not.toContain('viewer');
    const [row] = engine.activity({name: BRIEFING_ACTIVITY});
    expect(row).toMatchObject({source: 'harness', runId: null, ok: true});
    expect(briefings(engine)).toEqual([
      {
        session: 's1',
        phase: null,
        symbols: ['src/store.ts#openStore'],
        memories: [memory.id],
      },
    ]);
  });

  it('says nothing for a prompt that names nothing the code map knows', async () => {
    const engine = project();
    engine.writeMemory({content: 'Record the notes before the gate runs.'});

    expect(
      await promptBriefing(engine, 'Record the notes.', 's1', 'harness')
    ).toBeNull();
    expect(
      await promptBriefing(engine, 'What is closeStore for?', 's1', 'harness')
    ).toBeNull();

    expect(briefings(engine)).toEqual([]);
  });

  it('shows a session nothing twice, and another session all of it', async () => {
    const engine = project();
    engine.writeMemory({content: 'openStore must be closed on every path.'});

    expect(await promptBriefing(engine, ASKED, 's1', 'harness')).not.toBeNull();
    expect(await promptBriefing(engine, ASKED, 's1', 'harness')).toBeNull();
    expect(await promptBriefing(engine, ASKED, 's2', 'harness')).not.toBeNull();
    expect(await promptBriefing(engine, ASKED, null, 'harness')).not.toBeNull();
    expect(await promptBriefing(engine, ASKED, null, 'harness')).not.toBeNull();

    expect(briefings(engine)).toHaveLength(4);
  });

  it('leaves out a memory the status of the run has already shown', async () => {
    const engine = project();
    engine.writeMemory({content: 'openStore must be closed on every path.'});
    engine.startRun('notes');
    const view = engine.status();
    recordExposure(engine, view, relevantMemories(engine, view), 'mcp');

    const text = await promptBriefing(engine, ASKED, 's1', 'harness');

    expect(text).toContain('function openStore');
    expect(text).not.toContain('must be closed');
    expect(briefings(engine)).toMatchObject([{phase: 'write', memories: []}]);
  });

  it('is counted by the tune report under the phase it was given in', async () => {
    const engine = project();
    const memory = engine.writeMemory({
      content: 'openStore must be closed on every path.',
    });
    await promptBriefing(engine, ASKED, 's0', 'harness');
    engine.startRun('notes');
    await promptBriefing(engine, ASKED, 's1', 'harness');
    engine.addEvidence({kind: 'checked', summary: 'read them'});
    expect((await engine.advance()).outcome).toBe('completed');

    const report = engine.tuneReport();

    expect(report.memories).toEqual([
      {
        id: memory.id,
        content: 'openStore must be closed on every path.',
        shown: 1,
        passed: 1,
        firstTry: 1,
        failedEvaluations: 0,
      },
    ]);
    expect(report).toMatchObject({exposures: 0, briefings: 2, unread: 0});
  });

  it('leaves out a decision memory the status of the run leaves out', async () => {
    // Arrange
    const engine = project();
    await engine.refreshCodeMap();
    engine.startRun('notes');
    vi.stubEnv(ENV.now, '2026-01-02T03:00:00.000Z');
    engine.recordDecision({
      question: 'Should openStore retry?',
      chosen: 'no',
      rationale: 'The caller decides.',
      reversibility: 'two-way',
      confidence: 0.9,
    });
    for (let later = 1; later <= 4; later++) {
      vi.stubEnv(ENV.now, `2026-01-02T03:00:0${later}.000Z`);
      engine.abort();
      engine.startRun('notes');
    }

    // Act
    const text = await promptBriefing(engine, ASKED, 's1', 'harness');

    // Assert
    expect(text ?? '').not.toContain('Should openStore retry?');
  });

  it('lets the prompt go ahead when nothing can be looked up', async () => {
    const engine = project();
    sessions.pop()?.close();

    expect(await promptBriefing(engine, ASKED, 's1', 'harness')).toBeNull();
  });
});
