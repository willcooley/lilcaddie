import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {parseId} from '@lilcaddie/shared';
import {clearLilCaddieEnv} from '@lilcaddie/testing';

import {parseLoop} from '../loop/definition.js';
import {openStore, type Store} from '../store/store.js';
import {catchUp} from './catch_up.js';
import {describeStatus} from './describe.js';
import {Engine} from './engine.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-requests-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const WORK = parseLoop(
  {
    name: 'work',
    phases: [
      {
        id: 'do',
        gates: [
          {
            id: 'no-todo',
            type: 'grep',
            path: 'src/**',
            pattern: 'TODO',
            absent: true,
          },
          {type: 'evidence', kind: 'checked'},
        ],
      },
    ],
  },
  'test'
);

const engineAs = (actor: string): Engine =>
  new Engine({store, root, loops: new Map([[WORK.name, WORK]]), actor});

function askToRetire(engine: Engine): string {
  const written = engine.writeMemory({content: 'Deploys go through Jenkins.'});
  return engine.requestRetirement(
    parseId('memory', written.id),
    'Deploys moved.'
  ).id;
}

function askForWaiver(engine: Engine): string {
  return engine.recordWaiver({
    gate: 'no-todo',
    scope: 'file',
    file: 'src/a.ts',
    reason: 'The marker is quoted in a test fixture.',
  }).id;
}

async function draftLesson(engine: Engine): Promise<void> {
  engine.startRun('work');
  await engine.advance();
  await engine.advance();
  engine.addEvidence({kind: 'checked', summary: 'read them'});
  expect((await engine.advance()).outcome).toBe('completed');
}

describe('what waits for a person', () => {
  it('holds a request to retire a memory, with the commands that settle it', () => {
    // Arrange
    const engine = engineAs('mcp:claude');

    // Act
    const id = askToRetire(engine);

    // Assert
    expect(engine.personRequests()).toMatchObject([
      {
        kind: 'retirement',
        id,
        runId: null,
        why: 'Deploys moved.',
        accept: `lilcaddie approve ${id}`,
        refuse: `lilcaddie reject ${id}`,
      },
    ]);
  });

  it('holds a waiver an agent recorded in a run under way, with the run it holds', () => {
    // Arrange
    const engine = engineAs('mcp:claude');
    const run = engine.startRun('work');

    // Act
    const id = askForWaiver(engine);

    // Assert
    expect(engine.personRequests()).toMatchObject([
      {
        kind: 'waiver',
        id,
        runId: run.id,
        accept: `lilcaddie waiver confirm ${id}`,
        refuse: `lilcaddie waiver refuse ${id}`,
      },
    ]);
  });

  it('leaves out a waiver whose run has ended, since it holds nothing', () => {
    // Arrange
    const agent = engineAs('mcp:claude');
    const run = agent.startRun('work');
    askForWaiver(agent);

    // Act
    engineAs('cli:ada').abort(run.id, 'No longer wanted.');

    // Assert
    expect(agent.personRequests()).toEqual([]);
  });

  it('holds a lesson drafted from check results', async () => {
    // Arrange
    const engine = engineAs('mcp:claude');

    // Act
    await draftLesson(engine);

    // Assert
    expect(engine.personRequests().map(request => request.kind)).toEqual([
      'lesson',
    ]);
  });
});

describe('a brief', () => {
  it('names each request with the command that accepts it, and the drafted lessons as one', async () => {
    // Arrange
    const engine = engineAs('mcp:claude');
    await draftLesson(engine);
    const id = askToRetire(engine);

    // Act
    const brief = catchUp(engine);

    // Assert
    expect(brief.needsYou.map(item => item.command)).toEqual([
      `lilcaddie approve ${id}`,
      'lilcaddie tune',
    ]);
  });
});

describe('a status', () => {
  it('names the requests that wait for a person, and leaves the drafted lessons out', async () => {
    // Arrange
    const engine = engineAs('mcp:claude');
    await draftLesson(engine);
    const [lesson] = engine.personRequests();
    const id = askToRetire(engine);

    // Act
    const said = describeStatus(engine.status());

    // Assert
    expect(said).toContain(`- ${id}: Retire this`);
    expect(said).not.toContain(lesson?.id);
  });
});
