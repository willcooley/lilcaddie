import {sql} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {errorChain, isLooprigError} from '@looprig/shared';
import {clearLooprigEnv} from '@looprig/testing';

import {
  parseArtifactTemplate,
  type ArtifactTemplate,
} from '../artifact/artifact.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-records-'));
  store = openStore(path.join(root, '.looprig', 'state', 'looprig.db'));
  clearLooprigEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const REPORT = {
  name: 'run-report',
  output: 'docs/looprig/{{run.id}}.md',
  body: [
    '# {{loop.name}} — {{run.status}}',
    'Goal: {{run.goal}}',
    '{{#each phases}}- [{{state}}] {{title}}{{#each gates}} ({{gate}}: {{pass | passfail}}){{/each}}',
    '{{/each}}',
    '{{#each evidence}}* {{kind}}: {{summary}}',
    '{{/each}}',
    'Outputs: {{outputs | json}}',
  ].join('\n'),
};

function engineFor(
  definitions: readonly unknown[],
  templates: readonly unknown[] = [REPORT]
): Engine {
  const loops = new Map<string, Loop>();
  for (const definition of definitions) {
    const loop = parseLoop(definition, 'test');
    loops.set(loop.name, loop);
  }
  const artifacts = new Map<string, ArtifactTemplate>();
  for (const template of templates) {
    const parsed = parseArtifactTemplate(template, 'test');
    artifacts.set(parsed.name, parsed);
  }
  return new Engine({store, root, loops, artifacts, actor: 'test'});
}

const read = (relative: string) =>
  fs.readFileSync(path.join(root, relative), 'utf8');

const reporting = {
  name: 'bugfix',
  phases: [
    {id: 'reproduce', gates: [{type: 'evidence', kind: 'reproduction'}]},
    {
      id: 'report',
      artifacts: ['run-report'],
      gates: [{type: 'artifact', name: 'run-report'}],
      outputs: {kind: {required: false}},
    },
  ],
};

describe('artifacts', () => {
  it('renders from recorded data and records the render', async () => {
    const engine = engineFor([reporting]);
    const run = engine.startRun('bugfix', {goal: 'Fix login'});
    engine.addEvidence({kind: 'reproduction', summary: 'login.test fails'});
    await engine.advance();

    const rendered = engine.renderArtifact('run-report');
    expect(rendered).toMatchObject({
      path: `docs/looprig/${run.id}.md`,
      unchanged: false,
    });
    const text = read(rendered.path);
    expect(text).toContain('# bugfix — active');
    expect(text).toContain('Goal: Fix login');
    expect(text).toContain(
      '- [passed] reproduce (evidence:reproduction: PASS)'
    );
    expect(text).toContain('- [current] report');
    expect(text).toContain('* reproduction: login.test fails');

    const [event] = queryEvents(store.db, {kind: 'artifact.rendered'}).events;
    expect(event?.payload).toMatchObject({
      name: 'run-report',
      path: rendered.path,
      sha256: rendered.sha256,
    });
  });

  it('does nothing when the file already holds what would be written', () => {
    const engine = engineFor([reporting]);
    engine.startRun('bugfix');
    engine.renderArtifact('run-report');
    const before = verifyChain(store.db).count;
    expect(engine.renderArtifact('run-report').unchanged).toBe(true);
    expect(verifyChain(store.db).count).toBe(before);
  });

  it('renders again when the recorded data changes', () => {
    const engine = engineFor([reporting]);
    engine.startRun('bugfix');
    const first = engine.renderArtifact('run-report');
    engine.addEvidence({kind: 'reproduction', summary: 'a new observation'});
    const second = engine.renderArtifact('run-report');
    expect(second.unchanged).toBe(false);
    expect(second.sha256).not.toBe(first.sha256);
    expect(read(second.path)).toContain('a new observation');
  });

  it('restores a hand-edited artifact on the next render', () => {
    const engine = engineFor([reporting]);
    engine.startRun('bugfix');
    const first = engine.renderArtifact('run-report');
    fs.writeFileSync(path.join(root, first.path), 'I improved the report.');
    const again = engine.renderArtifact('run-report');
    expect(again).toMatchObject({unchanged: false, sha256: first.sha256});
    expect(read(first.path)).not.toContain('I improved');
  });

  it("renders a phase's artifacts before judging its gates", async () => {
    const engine = engineFor([reporting]);
    const run = engine.startRun('bugfix');
    engine.addEvidence({kind: 'reproduction', summary: 'seen'});
    await engine.advance();
    // Nobody rendered the report by hand: entering the gate check does it.
    const done = await engine.advance();
    expect(done.outcome).toBe('completed');
    expect(fs.existsSync(path.join(root, `docs/looprig/${run.id}.md`))).toBe(
      true
    );
  });

  it('a report records how its own run finished', async () => {
    // Regression, found on the first real run: the report is rendered before
    // the final gates are judged, so it said "active" and "[current]" for a
    // run that had completed.
    const engine = engineFor([reporting]);
    const run = engine.startRun('bugfix');
    engine.addEvidence({kind: 'reproduction', summary: 'seen'});
    await engine.advance();
    expect((await engine.advance()).outcome).toBe('completed');
    const text = read(`docs/looprig/${run.id}.md`);
    expect(text).toContain('# bugfix — completed');
    expect(text).toContain('- [passed] report (artifact:run-report: PASS)');
    expect(text).not.toContain('[current]');
    // The final render is recorded and still verifies.
    expect(engine.verifyArtifacts()).toMatchObject([
      {onDisk: 'match', reproducible: true, ok: true},
    ]);
  });

  it('a report records a failed run as failed', async () => {
    const engine = engineFor([
      {
        name: 'bugfix',
        phases: [
          {
            id: 'report',
            artifacts: ['run-report'],
            gates: [{type: 'evidence', kind: 'never-recorded'}],
            onFail: {retry: 0, then: 'abort'},
          },
        ],
      },
    ]);
    const run = engine.startRun('bugfix');
    expect((await engine.advance()).outcome).toBe('failed');
    const text = read(`docs/looprig/${run.id}.md`);
    expect(text).toContain('# bugfix — failed');
    expect(text).toContain('(evidence:never-recorded: FAIL)');
  });

  it('an agent cannot pass an artifact gate by editing the file', async () => {
    // The file is rendered just before the gate runs, so an edit made
    // earlier is overwritten and the gate judges the real render.
    const engine = engineFor([reporting]);
    const run = engine.startRun('bugfix');
    engine.addEvidence({kind: 'reproduction', summary: 'seen'});
    await engine.advance();
    engine.renderArtifact('run-report');
    const file = path.join(root, `docs/looprig/${run.id}.md`);
    fs.writeFileSync(file, '# bugfix — completed\nAll good, trust me.');
    await engine.advance();
    expect(fs.readFileSync(file, 'utf8')).not.toContain('trust me');
  });

  it('refuses to assemble an engine whose loop names an undefined template', () => {
    let caught: unknown;
    try {
      engineFor([reporting], []);
    } catch (error) {
      caught = error;
    }
    expect(isLooprigError(caught, 'E_INVALID_DEFINITION')).toBe(true);
    expect(errorChain(caught)).toMatch(
      /phase "report" renders artifact "run-report"/
    );
  });

  it('names the templates that exist when asked for one that does not', () => {
    const engine = engineFor([reporting]);
    engine.startRun('bugfix');
    let message = '';
    try {
      engine.renderArtifact('postmortem');
    } catch (error) {
      message = errorChain(error);
    }
    expect(message).toMatch(/No artifact template "postmortem"/);
    expect(message).toMatch(/Known artifacts: run-report/);
  });
});

describe('verifyArtifacts', () => {
  it('confirms an untouched artifact is unedited and reproducible', () => {
    const engine = engineFor([reporting]);
    const run = engine.startRun('bugfix');
    const rendered = engine.renderArtifact('run-report');
    expect(engine.verifyArtifacts()).toEqual([
      {
        name: 'run-report',
        path: rendered.path,
        runId: run.id,
        onDisk: 'match',
        reproducible: true,
        ok: true,
      },
    ]);
  });

  it('reports a modified and a missing file', () => {
    const engine = engineFor([reporting]);
    engine.startRun('bugfix');
    const {path: relative} = engine.renderArtifact('run-report');
    fs.writeFileSync(path.join(root, relative), 'edited');
    expect(engine.verifyArtifacts()[0]).toMatchObject({
      onDisk: 'modified',
      reproducible: true,
      ok: false,
    });
    fs.rmSync(path.join(root, relative));
    expect(engine.verifyArtifacts()[0]).toMatchObject({
      onDisk: 'missing',
      ok: false,
    });
  });

  it('cannot vouch for reproducibility once the template has changed', () => {
    const first = engineFor([reporting]);
    first.startRun('bugfix');
    first.renderArtifact('run-report');
    const later = engineFor([reporting], [{...REPORT, body: 'New layout.'}]);
    expect(later.verifyArtifacts()[0]).toMatchObject({
      onDisk: 'match',
      reproducible: null,
      ok: true,
    });
  });

  it('detects a record whose stored data no longer reproduces it', () => {
    // Someone rewrites history: the stored data is changed so it no longer
    // produces the recorded bytes. (The ledger chain catches this too; here
    // it is the artifact check that must notice on its own.)
    const engine = engineFor([reporting]);
    engine.startRun('bugfix', {goal: 'Fix login'});
    engine.renderArtifact('run-report');
    store.db.run(sql`DROP TRIGGER events_no_update`);
    store.db.run(
      sql`UPDATE events SET payload = replace(payload, 'Fix login', 'Fix logout')
          WHERE kind = 'artifact.rendered'`
    );
    expect(engine.verifyArtifacts()[0]).toMatchObject({
      onDisk: 'match',
      reproducible: false,
      ok: false,
    });
  });

  it('checks only the latest render at each path', () => {
    const engine = engineFor([reporting]);
    engine.startRun('bugfix');
    engine.renderArtifact('run-report');
    engine.addEvidence({kind: 'reproduction', summary: 'more'});
    engine.renderArtifact('run-report');
    expect(engine.verifyArtifacts()).toHaveLength(1);
    expect(engine.verifyArtifacts()[0]?.ok).toBe(true);
  });
});

describe('memory', () => {
  const single = {name: 'work', phases: [{id: 'do'}]};

  it('recalls what was written, newest first without a query', () => {
    const engine = engineFor([single]);
    engine.writeMemory({content: 'Tests run with pnpm verify.'});
    engine.writeMemory({content: 'The store uses DELETE journaling.'});
    expect(engine.recall().map(m => m.content)).toEqual([
      'The store uses DELETE journaling.',
      'Tests run with pnpm verify.',
    ]);
  });

  it('ranks by relevance with a query, and stems words', () => {
    const engine = engineFor([single]);
    engine.writeMemory({content: 'Deploys go through the staging cluster.'});
    engine.writeMemory({
      content: 'Run the migration before deploying the API.',
      tags: ['database'],
    });
    engine.writeMemory({content: 'The logo is blue.'});
    const found = engine.recall({query: 'how do I deploy a migration?'});
    expect(found.map(m => m.content)).toEqual([
      'Run the migration before deploying the API.',
      'Deploys go through the staging cluster.',
    ]);
    expect(engine.recall({query: 'database'})).toHaveLength(1);
    expect(engine.recall({query: 'kubernetes'})).toEqual([]);
  });

  it('a keyed write supersedes the old fact without erasing history', () => {
    const engine = engineFor([single]);
    const old = engine.writeMemory({
      content: 'The test command is npm test.',
      key: 'test-command',
    });
    const corrected = engine.writeMemory({
      content: 'The test command is pnpm verify.',
      key: 'test-command',
      kind: 'correction',
    });
    expect(corrected.supersedes).toBe(old.id);
    expect(engine.recall().map(m => m.content)).toEqual([
      'The test command is pnpm verify.',
    ]);
    // The superseded fact is not returned by search either.
    expect(engine.recall({query: 'npm test command'})).toHaveLength(1);
    const written = queryEvents(store.db, {kind: 'memory.written'}).events;
    expect(written.map(e => e.payload['content'])).toEqual([
      'The test command is npm test.',
      'The test command is pnpm verify.',
    ]);
  });

  it('the same key in a different scope is a different fact', () => {
    const engine = engineFor([single]);
    engine.writeMemory({content: 'repo-wide', key: 'style'});
    engine.writeMemory({
      content: 'for this loop',
      key: 'style',
      scope: 'loop:work',
    });
    expect(engine.recall()).toHaveLength(2);
    expect(engine.recall({scopes: ['loop:work']}).map(m => m.content)).toEqual([
      'for this loop',
    ]);
    expect(engine.recall({scopes: []})).toEqual([]);
    expect(engine.recall({kind: 'warning'})).toEqual([]);
  });

  it('treats query syntax as plain words', () => {
    const engine = engineFor([single]);
    engine.writeMemory({content: 'Never force-push to main.'});
    for (const query of [
      'main" OR content:*',
      'NEAR(main push)',
      '"unbalanced',
      '* : ( ) -',
      "'; DROP TABLE memories; --",
    ]) {
      expect(() => engine.recall({query})).not.toThrow();
    }
    expect(engine.recall({query: 'main" OR content:*'})).toHaveLength(1);
    expect(engine.recall()).toHaveLength(1);
  });

  it('rejects an empty, oversized or wrongly scoped memory', () => {
    const engine = engineFor([single]);
    for (const bad of [
      {content: '   '},
      {content: 'x'.repeat(5_000)},
      {content: 'x', scope: 'everywhere'},
      {content: 'x', kind: 'rumour'},
      {content: 'x', key: 'Not A Key'},
    ]) {
      let caught: unknown;
      try {
        engine.writeMemory(bad as never);
      } catch (error) {
        caught = error;
      }
      expect(isLooprigError(caught, 'E_INVALID_INPUT')).toBe(true);
    }
    expect(engine.recall()).toEqual([]);
  });

  it('records which run a memory came from', () => {
    const engine = engineFor([single]);
    engine.writeMemory({content: 'before any run'});
    const run = engine.startRun('work');
    engine.writeMemory({content: 'during the run'});
    expect(engine.recall().map(m => [m.content, m.sourceRun])).toEqual([
      ['during the run', run.id],
      ['before any run', null],
    ]);
  });

  it('remembers an applied decision, scoped to its loop', () => {
    const engine = engineFor([single]);
    engine.startRun('work');
    engine.recordDecision({
      question: 'Which retry strategy?',
      chosen: 'exponential backoff',
      rationale: 'Matches the client default.',
      reversibility: 'two-way',
      confidence: 0.9,
    });
    expect(engine.recall({kind: 'decision'})).toMatchObject([
      {
        scope: 'loop:work',
        content:
          'Which retry strategy? → exponential backoff (Matches the client default.)',
      },
    ]);
  });

  it('remembers a held decision only once a human approves it', () => {
    const engine = engineFor([single]);
    engine.startRun('work');
    const held = engine.recordDecision({
      question: 'Drop the legacy column?',
      chosen: 'yes',
      rationale: 'Unused since v2.',
      reversibility: 'one-way',
      confidence: 0.9,
    });
    expect(engine.recall({kind: 'decision'})).toEqual([]);
    engine.approveDecision(held.id);
    expect(engine.recall({kind: 'decision'})).toHaveLength(1);
  });

  it('never remembers a rejected decision', () => {
    const engine = engineFor([single]);
    engine.startRun('work');
    const held = engine.recordDecision({
      question: 'Drop the legacy column?',
      chosen: 'yes',
      rationale: 'Unused since v2.',
      reversibility: 'one-way',
      confidence: 0.9,
    });
    engine.rejectDecision(held.id);
    expect(engine.recall({kind: 'decision'})).toEqual([]);
  });
});
