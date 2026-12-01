import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import type {RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type {Engine} from '../engine/engine.js';
import {openProject} from '../project/project.js';
import type {ActivitySource} from '../store/schema.js';
import {MAX_GRAPH_TARGETS, type RunGraph} from './run_graph.js';
import {PROMPT_ACTIVITY} from './session_records.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-run-graph-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

async function withEngine<T>(
  use: (engine: Engine) => T | Promise<T>,
  actor = 'harness:claude'
): Promise<T> {
  const project = openProject(root, {actor});
  try {
    return await use(project.engine);
  } finally {
    project.close();
  }
}

function called(
  engine: Engine,
  name: string,
  args: unknown,
  source: ActivitySource = 'harness',
  ok = true
): void {
  engine.recordActivity({source, name, args, ok, durationMs: 0});
}

const graphOf = (run: RunId): Promise<RunGraph> =>
  withEngine(engine => engine.runGraph(run));

describe('runGraph', () => {
  it('is empty for a run nothing was called in', async () => {
    const run = await withEngine(
      engine => engine.startRun('idle', {goal: 'Wait'}).id
    );

    expect(await graphOf(run)).toEqual({
      nodes: [],
      links: [],
      steps: [],
      whole: false,
      truncated: false,
    });
  });

  it('names each tool and what it was pointed at, in the order of the calls', async () => {
    const run = await withEngine(engine => {
      const started = engine.startRun('idle', {goal: 'Wait'}).id;
      called(engine, 'Read', {file_path: path.join(root, 'src', 'a.ts')});
      called(engine, 'Read', {file_path: 'docs/GUIDE.md'});
      called(engine, 'Edit', {file_path: path.join(root, 'src', 'a.ts')});
      called(
        engine,
        'Bash',
        {command: 'FORCE=1 pnpm verify --filter x'},
        'harness',
        false
      );
      called(engine, 'memory_recall', {query: 'anything'}, 'mcp');
      called(engine, 'status', [], 'cli');
      return started;
    });

    const graph = await graphOf(run);

    expect(graph.nodes).toEqual([
      {id: 'tool:Read', kind: 'tool', label: 'Read', calls: 2, group: null},
      {id: 'src/a.ts', kind: 'file', label: 'a.ts', calls: 2, group: 'src'},
      {
        id: 'docs/GUIDE.md',
        kind: 'document',
        label: 'GUIDE.md',
        calls: 1,
        group: 'docs',
      },
      {id: 'tool:Edit', kind: 'tool', label: 'Edit', calls: 1, group: null},
      {id: 'tool:Bash', kind: 'tool', label: 'Bash', calls: 1, group: null},
      {
        id: 'script:pnpm verify',
        kind: 'script',
        label: 'pnpm verify',
        calls: 1,
        group: null,
      },
      {
        id: 'tool:memory_recall',
        kind: 'tool',
        label: 'memory_recall',
        calls: 1,
        group: null,
      },
      {
        id: 'tool:status',
        kind: 'tool',
        label: 'lilcaddie status',
        calls: 1,
        group: null,
      },
    ]);
    expect(
      graph.steps.map(step => [step.tool, step.target, step.ok, step.actor])
    ).toEqual([
      ['tool:Read', 'src/a.ts', true, 'harness:claude'],
      ['tool:Read', 'docs/GUIDE.md', true, 'harness:claude'],
      ['tool:Edit', 'src/a.ts', true, 'harness:claude'],
      ['tool:Bash', 'script:pnpm verify', false, 'harness:claude'],
      ['tool:memory_recall', null, true, 'harness:claude'],
      ['tool:status', null, true, 'harness:claude'],
    ]);
    expect(graph.links).toEqual([]);
    expect(graph.truncated).toBe(false);
  });

  it('names nothing outside the repository, nothing of a command but what it is called, and no record that is not a call', async () => {
    const run = await withEngine(engine => {
      const started = engine.startRun('idle', {goal: 'Wait'}).id;
      called(engine, 'Read', {
        file_path: path.join(os.tmpdir(), 'elsewhere.txt'),
      });
      called(engine, 'Grep', {pattern: 'x', path: root});
      called(engine, 'Bash', {
        command:
          '"/usr/bin/curl" -H "Authorization: secret" https://example.test',
      });
      called(engine, PROMPT_ACTIVITY, {
        prompt: 'hello',
        chars: 5,
        session: 's',
      });
      called(engine, 'hook:pre-search', {searchedFor: 'x'});
      return started;
    });

    const graph = await graphOf(run);

    expect(graph.nodes.map(node => node.id)).toEqual([
      'tool:Read',
      'tool:Grep',
      'tool:Bash',
      'script:curl',
    ]);
    expect(JSON.stringify(graph)).not.toMatch(/secret|elsewhere|example\.test/);
    expect(graph.steps.map(step => step.target)).toEqual([
      null,
      null,
      'script:curl',
    ]);
  });

  it('leaves out the calls of another run', async () => {
    const first = await withEngine(engine => {
      const started = engine.startRun('idle', {goal: 'One'}).id;
      called(engine, 'Read', {file_path: 'one.ts'});
      engine.abort();
      return started;
    });
    const second = await withEngine(engine => {
      const started = engine.startRun('idle', {goal: 'Two'}).id;
      called(engine, 'Read', {file_path: 'two.ts'});
      return started;
    });

    expect((await graphOf(first)).steps.map(step => step.target)).toEqual([
      'one.ts',
    ]);
    expect((await graphOf(second)).steps.map(step => step.target)).toEqual([
      'two.ts',
    ]);
  });

  async function runOverFourFiles(): Promise<RunId> {
    writeFixture(
      root,
      'src/a.ts',
      "import {b} from './b.js';\nexport const a = b;\n"
    );
    writeFixture(root, 'src/b.ts', 'export const b = 1;\n');
    writeFixture(
      root,
      'src/deep/c.ts',
      "import {a} from '../a.js';\nexport const c = a;\n"
    );
    writeFixture(
      root,
      'src/deep/d.ts',
      "import {b} from '../b.js';\nexport const d = b;\n"
    );
    return withEngine(async engine => {
      await engine.refreshCodeMap();
      const started = engine.startRun('idle', {goal: 'Wait'}).id;
      called(engine, 'Read', {file_path: 'src/a.ts'});
      return started;
    });
  }

  it('draws the run on the whole code map where that is small enough, each file in its part of the repository', async () => {
    const run = await runOverFourFiles();

    const graph = await graphOf(run);

    expect(graph.whole).toBe(true);
    expect(graph.truncated).toBe(false);
    expect(graph.links).toEqual([
      {from: 'src/a.ts', to: 'src/b.ts'},
      {from: 'src/deep/c.ts', to: 'src/a.ts'},
      {from: 'src/deep/d.ts', to: 'src/b.ts'},
    ]);
    expect(
      graph.nodes
        .filter(node => node.kind === 'file')
        .map(node => [node.id, node.calls, node.group])
    ).toEqual([
      ['src/a.ts', 1, 'src'],
      ['src/b.ts', 0, 'src'],
      ['src/deep/c.ts', 0, 'src/deep'],
      ['src/deep/d.ts', 0, 'src/deep'],
    ]);
  });

  it('draws only the imports of the files the run touched, in both directions, where the code map is too large to draw whole', async () => {
    const run = await runOverFourFiles();

    const graph = await withEngine(engine =>
      engine.runGraph(run, {maxFiles: 3})
    );

    expect(graph.whole).toBe(false);
    expect(graph.links).toEqual([
      {from: 'src/a.ts', to: 'src/b.ts'},
      {from: 'src/deep/c.ts', to: 'src/a.ts'},
    ]);
    expect(
      graph.nodes
        .filter(node => node.kind === 'file')
        .map(node => [node.id, node.calls])
    ).toEqual([
      ['src/a.ts', 1],
      ['src/b.ts', 0],
      ['src/deep/c.ts', 0],
    ]);
  });

  it('says so when a run reached more than one answer names', async () => {
    const run = await withEngine(engine => {
      const started = engine.startRun('idle', {goal: 'Wait'}).id;
      for (let index = 0; index <= MAX_GRAPH_TARGETS; index += 1) {
        called(engine, 'Read', {file_path: `src/f${index}.ts`});
      }
      return started;
    });

    const graph = await graphOf(run);

    expect(graph.truncated).toBe(true);
    expect(graph.nodes).toHaveLength(MAX_GRAPH_TARGETS + 1);
    expect(graph.steps).toHaveLength(MAX_GRAPH_TARGETS + 1);
    expect(graph.steps.at(-1)?.target).toBeNull();
  });
});
