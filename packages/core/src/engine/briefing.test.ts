import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {
  BRIEFING_ACTIVITY,
  briefingRecordSchema,
} from '../activity/session_records.js';
import {openProject, type OpenProject} from '../project/project.js';
import {promptBriefing} from './briefing.js';
import {relevantMemories} from './describe.js';
import type {Engine} from './engine.js';
import {recordExposure} from './exposure.js';

// Each test indexes a source tree.
allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-briefing-'));
  clearLooprigEnv();
  writeFixture(root, '.looprig/loops/notes.json', {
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
  for (const session of sessions.splice(0)) session.close();
  // Fails on Windows if anything left the store open.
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
    // Shares the words "record" and "notes" with the prompts below.
    engine.writeMemory({content: 'Record the notes before the gate runs.'});

    // An ordinary word, though a function has that name.
    expect(
      await promptBriefing(engine, 'Record the notes.', 's1', 'harness')
    ).toBeNull();
    // Written as code, and defined nowhere.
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
    // A harness that names no session cannot be told from another.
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
    // Outside a run: read, and counted under no phase.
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

  it('lets the prompt go ahead when nothing can be looked up', async () => {
    const engine = project();
    sessions.pop()?.close();

    // The store is closed: looking up fails, and that is not thrown.
    expect(await promptBriefing(engine, ASKED, 's1', 'harness')).toBeNull();
  });
});
