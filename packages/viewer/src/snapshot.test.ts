import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  appendEvent,
  openProject,
  openStore,
  resolveStoreFile,
  type EventKind,
} from '@lilcaddie/core';
import {parseId, type RunId} from '@lilcaddie/shared';
import {clearLilCaddieEnv, exitWith, writeFixture} from '@lilcaddie/testing';

import {recordsView, runDetailView, stateView} from './snapshot.js';

let root: string;
let session: ReturnType<typeof openProject>;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-snapshot-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [
      {
        id: 'do',
        gates: [
          {id: 'lint', type: 'command', run: exitWith(1), mode: 'observe'},
          {type: 'evidence', kind: 'checked'},
          {type: 'evidence', kind: 'reviewed'},
        ],
      },
      {id: 'next'},
    ],
  });
  session = openProject(root, {actor: 'mcp:claude'});
});

afterEach(() => {
  session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function append(kind: EventKind, times: number, runId?: RunId): void {
  const store = openStore(resolveStoreFile(root));
  try {
    store.write(tx => {
      for (let n = 1; n <= times; n++) {
        appendEvent(tx, {kind, actor: 'test', payload: {n}, runId});
      }
    });
  } finally {
    store.close();
  }
}

describe('the activity of a project with a long ledger', () => {
  it('shows the last thing that happened, however many tool calls came before and after it', () => {
    // Arrange
    session.engine.cursor();
    append('activity.recorded', 2_100);
    append('memory.retired', 1);
    append('activity.recorded', 600);

    // Act
    const [newest] = recordsView(session.engine).events;
    const [recent] = stateView(session.engine, root).recent;

    // Assert
    expect(newest?.kind).toBe('memory.retired');
    expect(recent?.kind).toBe('memory.retired');
  });
});

describe('the page of a long run', () => {
  it('shows how the run ended, and says that its beginning is left out', () => {
    // Arrange
    const run = session.engine.startRun('work');
    append('activity.recorded', 1_600, run.id);
    append('agent.message', 400, run.id);
    append('run.completed', 1, run.id);

    // Act
    const detail = runDetailView(session.engine, run.id, root);

    // Assert
    expect(detail.events[0]?.kind).toBe('run.completed');
    expect(detail.truncated).toBe(true);
  });
});

describe('the checks of a phase', () => {
  it('tells a check that is only observed from one that failed', async () => {
    // Arrange
    session.engine.startRun('work');
    session.engine.addEvidence({kind: 'checked', summary: 'read them'});
    await session.engine.advance();

    // Act
    const [run] = stateView(session.engine, root).runs;

    // Assert
    expect(run?.phases?.[0]?.gates.map(gate => gate.state)).toEqual([
      'observed',
      'pass',
      'fail',
    ]);
  });
});

describe('the requests that wait for a person', () => {
  it('hold what an agent asked for outside a run', () => {
    // Arrange
    const memory = session.engine.writeMemory({
      content: 'Deploys use Jenkins.',
    });
    const asked = session.engine.requestRetirement(
      parseId('memory', memory.id),
      'Deploys moved.'
    );

    // Act
    const {requests, waiting} = stateView(session.engine, root);

    // Assert
    expect(requests).toMatchObject([{kind: 'retirement', id: asked.id}]);
    expect(waiting).toEqual([]);
  });
});
