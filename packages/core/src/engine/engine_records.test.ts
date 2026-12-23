import {sql} from 'drizzle-orm';
import {z} from 'zod';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, errorChain, isLilCaddieError, parseId} from '@lilcaddie/shared';
import {clearLilCaddieEnv, printEnv} from '@lilcaddie/testing';

import {
  parseArtifactTemplate,
  type ArtifactTemplate,
} from '../artifact/artifact.js';
import {TOKENS_ACTIVITY} from '../activity/session_records.js';
import {recordActivity} from '../activity/activity.js';
import {MAX_USAGE_HOURS, usageByHour, usageReport} from '../activity/usage.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {decisionInputSchema} from './context.js';
import {Engine} from './engine.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-records-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const REPORT = {
  name: 'run-report',
  output: 'docs/lilcaddie/{{run.id}}.md',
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
      path: `docs/lilcaddie/${run.id}.md`,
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
    const done = await engine.advance();
    expect(done.outcome).toBe('completed');
    expect(fs.existsSync(path.join(root, `docs/lilcaddie/${run.id}.md`))).toBe(
      true
    );
  });

  it('a report records how its own run finished', async () => {
    const engine = engineFor([reporting]);
    const run = engine.startRun('bugfix');
    engine.addEvidence({kind: 'reproduction', summary: 'seen'});
    await engine.advance();
    expect((await engine.advance()).outcome).toBe('completed');
    const text = read(`docs/lilcaddie/${run.id}.md`);
    expect(text).toContain('# bugfix — completed');
    expect(text).toContain('- [passed] report (artifact:run-report: PASS)');
    expect(text).not.toContain('[current]');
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
    const text = read(`docs/lilcaddie/${run.id}.md`);
    expect(text).toContain('# bugfix — failed');
    expect(text).toContain('(evidence:never-recorded: FAIL)');
  });

  it('renders nothing for a run that has ended', () => {
    const engine = engineFor([reporting]);
    const run = engine.startRun('bugfix');
    engine.abort();
    const before = queryEvents(store.db, {}).events.length;

    let refused: unknown;
    try {
      engine.renderArtifact('run-report', run.id);
    } catch (error) {
      refused = error;
    }

    expect(isLilCaddieError(refused, 'E_NOT_ACTIVE')).toBe(true);
    expect(queryEvents(store.db, {}).events).toHaveLength(before);
    expect(fs.existsSync(path.join(root, `docs/lilcaddie/${run.id}.md`))).toBe(
      false
    );
  });

  it('an agent cannot pass an artifact gate by editing the file', async () => {
    const engine = engineFor([reporting]);
    const run = engine.startRun('bugfix');
    engine.addEvidence({kind: 'reproduction', summary: 'seen'});
    await engine.advance();
    engine.renderArtifact('run-report');
    const file = path.join(root, `docs/lilcaddie/${run.id}.md`);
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
    expect(isLilCaddieError(caught, 'E_INVALID_DEFINITION')).toBe(true);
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
    expect(engine.recall({query: 'npm test command'})).toHaveLength(1);
    const written = queryEvents(store.db, {kind: 'memory.written'}).events;
    expect(written.map(e => e.payload['content'])).toEqual([
      'The test command is npm test.',
      'The test command is pnpm verify.',
    ]);
  });

  it('lets an agent replace a keyed memory only by naming the one it read', () => {
    const person = engineFor([single]);
    const agent = new Engine({
      store,
      root,
      loops: new Map(),
      artifacts: new Map(),
      actor: 'mcp:claude-code',
    });
    const first = agent.writeMemory({content: 'Use npm.', key: 'tool'});

    const unnamed = (() => {
      try {
        agent.writeMemory({content: 'Use yarn.', key: 'tool'});
      } catch (error) {
        return error;
      }
      return null;
    })();
    expect(isLilCaddieError(unnamed, 'E_INVALID_INPUT')).toBe(true);
    expect(String(unnamed)).toContain(first.id);

    const second = person.writeMemory({content: 'Use pnpm.', key: 'tool'});
    const stale = (() => {
      try {
        agent.writeMemory({
          content: 'Use yarn.',
          key: 'tool',
          replaces: first.id,
        });
      } catch (error) {
        return error;
      }
      return null;
    })();
    expect(isLilCaddieError(stale, 'E_CONCURRENT')).toBe(true);
    expect(String(stale)).toContain(second.id);

    const third = agent.writeMemory({
      content: 'Use pnpm 10.',
      key: 'tool',
      replaces: second.id,
    });
    expect(third.supersedes).toBe(second.id);
    expect(person.recall().map(m => m.content)).toEqual(['Use pnpm 10.']);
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
      expect(isLilCaddieError(caught, 'E_INVALID_INPUT')).toBe(true);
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

describe('memory, over time', () => {
  const single = {name: 'work', phases: [{id: 'do'}]};

  it('lists every memory with where it stands, and recalls only the active', () => {
    const engine = engineFor([single]);
    const old = engine.writeMemory({
      content: 'Deploy on Fridays.',
      key: 'when',
    });
    const current = engine.writeMemory({
      content: 'Deploy on Tuesdays.',
      key: 'when',
    });
    const wrong = engine.writeMemory({
      content: 'The API is versioned by date.',
    });
    engine.retireMemory(
      parseId('memory', wrong.id),
      'It is versioned by number.'
    );

    expect(engine.listMemories().map(m => m.id)).toEqual([current.id]);
    expect(
      engine.listMemories({state: 'all'}).map(m => [m.id, m.state])
    ).toEqual([
      [wrong.id, 'retired'],
      [current.id, 'active'],
      [old.id, 'superseded'],
    ]);
    expect(engine.recall().map(m => m.id)).toEqual([current.id]);
    expect(engine.recall({query: 'versioned'})).toEqual([]);
  });

  it('retires with one event and keeps the memory and its reason', () => {
    const engine = engineFor([single]);
    const written = engine.writeMemory({content: 'Never run the slow suite.'});
    const id = parseId('memory', written.id);

    engine.retireMemory(id, '  The suite was made fast.  ');

    const [retired] = queryEvents(store.db, {kind: 'memory.retired'}).events;
    expect(retired?.payload).toMatchObject({
      id,
      reason: 'The suite was made fast.',
    });
    expect(engine.listMemories({state: 'all'})[0]).toMatchObject({
      content: 'Never run the slow suite.',
      state: 'retired',
      retiredReason: 'The suite was made fast.',
    });
    expect(queryEvents(store.db, {kind: 'memory.written'}).events).toHaveLength(
      1
    );
    expect(verifyChain(store.db).ok).toBe(true);
    expect(engine.conformance().every(check => check.pass)).toBe(true);
  });

  it('refuses an agent: retiring a warning would remove what guards it', () => {
    const engine = engineFor([single]);
    const written = engine.writeMemory({
      content: 'Do not edit the migrations.',
      kind: 'warning',
    });
    vi.stubEnv('CLAUDECODE', '1');

    let caught: unknown;
    try {
      engine.retireMemory(parseId('memory', written.id), 'In the way.');
    } catch (error) {
      caught = error;
    }

    expect(isLilCaddieError(caught, 'E_HUMAN_ONLY')).toBe(true);
    expect(engine.recall().map(m => m.id)).toEqual([written.id]);
    expect(queryEvents(store.db, {kind: 'memory.retired'}).events).toEqual([]);
  });

  it('refuses a missing reason, an unknown memory, and one already retired', () => {
    const engine = engineFor([single]);
    const written = engine.writeMemory({content: 'A lesson.'});
    const id = parseId('memory', written.id);
    const refusal = (act: () => unknown): unknown => {
      try {
        act();
      } catch (error) {
        return error;
      }
      return undefined;
    };

    expect(
      isLilCaddieError(
        refusal(() => engine.retireMemory(id, '   ')),
        'E_INVALID_INPUT'
      )
    ).toBe(true);
    expect(
      isLilCaddieError(
        refusal(() =>
          engine.retireMemory(parseId('memory', 'm_doesnotexist'), 'x')
        ),
        'E_NOT_FOUND'
      )
    ).toBe(true);
    engine.retireMemory(id, 'Once.');
    expect(
      isLilCaddieError(
        refusal(() => engine.retireMemory(id, 'Twice.')),
        'E_INVALID_INPUT'
      )
    ).toBe(true);
    expect(queryEvents(store.db, {kind: 'memory.retired'}).events).toHaveLength(
      1
    );
  });

  it('lets a key be used again once its memory is retired', () => {
    const engine = engineFor([single]);
    const first = engine.writeMemory({content: 'Use npm.', key: 'tool'});
    engine.retireMemory(parseId('memory', first.id), 'We moved to pnpm.');

    const second = engine.writeMemory({content: 'Use pnpm.', key: 'tool'});

    expect(second.supersedes).toBeNull();
    expect(engine.recall().map(m => m.content)).toEqual(['Use pnpm.']);
  });
});

describe('secrets and the record', () => {
  const single = {name: 'work', phases: [{id: 'do'}]};
  const token = ['gh', 'p_', 'a1B2'.repeat(9)].join('');
  const password = ['s3cret', 'Passw0rd'].join('');

  it('takes a secret out of a memory before it is written anywhere', () => {
    const engine = engineFor([single]);
    engine.writeMemory({content: `The deploy token is ${token}.`});

    expect(engine.recall()[0]?.content).toBe(
      'The deploy token is [redacted:github-token].'
    );
    expect(JSON.stringify(queryEvents(store.db, {}).events)).not.toContain(
      token
    );
    expect(engine.recall({query: 'deploy token'})).toHaveLength(1);
  });

  it('takes a secret out of a goal, an evidence record and a recorded call', () => {
    const engine = engineFor([single]);
    engine.startRun('work', {goal: `Rotate ${token} everywhere`});
    engine.addEvidence({
      kind: 'note',
      summary: `Used ${token}`,
      data: `Authorization: Bearer ${'t0k3n'.repeat(5)}`,
    });
    engine.recordActivity({
      source: 'harness',
      name: 'Bash',
      args: {
        command: `git push https://ci:${password}@example.com/x.git`,
      },
      ok: false,
      errorMessage: `rejected ${token}`,
      durationMs: 1,
    });

    expect(engine.status().run?.goal).toBe(
      'Rotate [redacted:github-token] everywhere'
    );
    const everything = JSON.stringify([
      queryEvents(store.db, {}).events,
      engine.activity({limit: 50}),
      store.db.all(sql`SELECT * FROM evidence`),
      store.db.all(sql`SELECT * FROM runs`),
    ]);
    expect(everything).not.toContain(token);
    expect(everything).not.toContain(password);
    expect(everything).not.toContain('t0k3n');
    expect(everything).toContain('[redacted:url-password]');
    expect(verifyChain(store.db).ok).toBe(true);
  });

  it('takes a secret out of a decision', () => {
    const engine = engineFor([single]);
    engine.startRun('work');

    engine.recordDecision({
      question: `Rotate ${token}?`,
      chosen: `Keep ${token}`,
      options: [`Keep ${token}`, 'Rotate it'],
      rationale: `Nothing else uses ${token}.`,
      reversibility: 'two-way',
      confidence: 0.9,
    });

    const everything = JSON.stringify([
      queryEvents(store.db, {}).events,
      store.db.all(sql`SELECT * FROM decisions`),
    ]);
    expect(everything).not.toContain(token);
    expect(everything).toContain('Rotate [redacted:github-token]?');
  });

  it('refuses an output that holds a secret and one too long to be a value, and keeps neither', () => {
    const engine = engineFor([
      {name: 'work', phases: [{id: 'do', outputs: {note: {required: false}}}]},
    ]);
    const run = engine.startRun('work');

    const refusals = [`Deployed with ${token}`, 'x'.repeat(4_001)].map(
      value => {
        try {
          engine.setOutput('note', value);
          return null;
        } catch (error) {
          return error;
        }
      }
    );

    const everything = JSON.stringify([
      queryEvents(store.db, {}).events,
      store.db.all(sql`SELECT * FROM outputs`),
    ]);
    expect(
      refusals.map(refused => isLilCaddieError(refused, 'E_INVALID_INPUT'))
    ).toEqual([true, true]);
    expect(String(refusals[0])).not.toContain(token);
    expect(String(refusals[1])).toContain('at most 4000');
    expect(everything).not.toContain(token);
    expect(engine.outputsFor(run.id)).toEqual({});
  });

  it('takes a secret out of what an observed command printed', async () => {
    vi.stubEnv('DEPLOY_API_KEY', 'no-recognisable-shape-here');
    const command = printEnv('DEPLOY_API_KEY');
    const engine = engineFor([
      {
        name: 'seen',
        phases: [
          {
            id: 'do',
            gates: [
              {
                type: 'evidence',
                kind: 'test-run',
                observed: true,
                fresh: false,
                commands: [command],
              },
            ],
          },
        ],
      },
    ]);
    engine.startRun('seen');

    const seen = await engine.observe({kind: 'test-run', command});

    expect(seen.output).toContain('[redacted:environment-secret]');
    expect(
      JSON.stringify([
        seen,
        queryEvents(store.db, {}).events,
        store.db.all(sql`SELECT * FROM evidence`),
      ])
    ).not.toContain('no-recognisable-shape-here');
  });

  it('takes out a secret this process was given, whatever its shape', () => {
    vi.stubEnv('DEPLOY_API_KEY', 'no-recognisable-shape-here');
    const engine = engineFor([single]);

    engine.writeMemory({content: 'Call it with no-recognisable-shape-here.'});

    expect(engine.recall()[0]?.content).toBe(
      'Call it with [redacted:environment-secret].'
    );
  });

  it('leaves a hash in evidence as it was: a hash is not a secret', () => {
    const engine = engineFor([single]);
    engine.startRun('work');
    const sha = 'a3f5'.repeat(16);

    engine.addEvidence({kind: 'report', summary: `sha256 ${sha}`});

    expect(JSON.stringify(store.db.all(sql`SELECT * FROM evidence`))).toContain(
      sha
    );
  });
});

describe('usageReport', () => {
  const twoPhases = {name: 'work', phases: [{id: 'plan'}, {id: 'build'}]};
  const reading = (engine: Engine, session: string, delta: number): void => {
    engine.recordActivity({
      source: 'harness',
      name: TOKENS_ACTIVITY,
      args: {
        session,
        input: delta,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        total: delta,
        delta,
      },
      ok: true,
      durationMs: 0,
    });
  };

  it('counts each reading under the phase its run was in when it was taken', async () => {
    const engine = engineFor([twoPhases]);
    reading(engine, 's0', 7);
    const run = engine.startRun('work');
    reading(engine, 's1', 100);
    reading(engine, 's1', 50);
    await engine.advance();
    reading(engine, 's1', 1_000);

    const report = usageReport(store.db);

    expect(report).toMatchObject({outsideRuns: 7, truncated: false});
    expect(report.runs).toEqual([
      {
        runId: run.id,
        loop: 'work',
        status: 'active',
        startedAt: run.startedAt,
        tokens: 1_150,
        phases: [
          {phase: 'plan', tokens: 150, readings: 2},
          {phase: 'build', tokens: 1_000, readings: 1},
        ],
      },
    ]);
  });

  it('reports one run when asked for it, and nothing where nothing was read', () => {
    const engine = engineFor([twoPhases]);
    expect(usageReport(store.db)).toEqual({
      runs: [],
      outsideRuns: 0,
      truncated: false,
    });
    const first = engine.startRun('work');
    reading(engine, 's1', 10);
    const second = engine.startRun('work', {force: true});
    reading(engine, 's2', 20);

    expect(usageReport(store.db, first.id).runs.map(run => run.tokens)).toEqual(
      [10]
    );
    expect(
      usageReport(store.db)
        .runs.map(run => run.runId)
        .sort()
    ).toEqual([first.id, second.id].sort());
  });

  it('passes over a reading that is not one, without failing the report', () => {
    const engine = engineFor([twoPhases]);
    engine.startRun('work');
    engine.recordActivity({
      source: 'harness',
      name: TOKENS_ACTIVITY,
      args: 'not a reading',
      ok: true,
      durationMs: 0,
    });
    reading(engine, 's1', 5);

    expect(usageReport(store.db).runs[0]?.tokens).toBe(5);
  });
});

describe('usageByHour', () => {
  const reading = (at: string, actor: string, delta: number): void => {
    vi.stubEnv(ENV.now, at);
    store.write(tx =>
      recordActivity(
        tx,
        {
          source: 'harness',
          name: TOKENS_ACTIVITY,
          args: {
            session: 's',
            input: delta,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            total: delta,
            delta,
          },
          ok: true,
          durationMs: 0,
        },
        actor
      )
    );
  };
  const NOON = '2026-11-30T12:00:00.000Z';

  it('adds readings up by the harness that took them and the hour they fell in', () => {
    reading('2026-11-30T08:59:00.000Z', 'hook:claude', 1_000);
    reading('2026-11-30T09:30:00.000Z', 'hook:claude', 40);
    reading('2026-11-30T09:45:00.000Z', 'hook:codex', 7);
    reading('2026-11-30T11:10:00.000Z', 'hook:claude', 500);
    reading('2026-11-30T12:00:00.000Z', 'hook:claude', 3);

    expect(usageByHour(store.db, NOON, 3)).toEqual({
      until: NOON,
      harnesses: [
        {harness: 'claude', hours: [40, 0, 503]},
        {harness: 'codex', hours: [7, 0, 0]},
      ],
      truncated: false,
    });
  });

  it('leaves out what was read after the instant asked about, and has no harness where nothing was read', () => {
    expect(usageByHour(store.db, NOON, 24).harnesses).toEqual([]);
    reading('2026-11-30T12:30:00.000Z', 'hook:claude', 9);

    expect(usageByHour(store.db, NOON, 24).harnesses).toEqual([]);
  });

  it('passes over a reading that is not one', () => {
    vi.stubEnv(ENV.now, '2026-11-30T11:30:00.000Z');
    store.write(tx =>
      recordActivity(
        tx,
        {
          source: 'harness',
          name: TOKENS_ACTIVITY,
          args: 'not a reading',
          ok: true,
          durationMs: 0,
        },
        'hook:claude'
      )
    );
    reading('2026-11-30T11:40:00.000Z', 'hook:claude', 5);

    expect(usageByHour(store.db, NOON, 1).harnesses).toEqual([
      {harness: 'claude', hours: [5]},
    ]);
  });

  it('refuses a span it cannot cover, saying what it takes', () => {
    for (const hours of [0, 1.5, MAX_USAGE_HOURS + 1]) {
      expect(() => usageByHour(store.db, NOON, hours)).toThrow(
        /whole number from 1 to/
      );
    }
    expect(() => usageByHour(store.db, 'yesterday', 1)).toThrow(
      /not an instant/
    );
  });
});

describe('a held decision approved with a choice', () => {
  const single = {name: 'work', phases: [{id: 'do'}]};
  const question = {
    question: 'Drop the legacy column?',
    chosen: 'yes',
    options: ['yes', 'no'],
    rationale: 'Unused since v2.',
    reversibility: 'one-way',
    confidence: 0.9,
  } as const;

  const approvals = () =>
    queryEvents(store.db, {kind: 'decision.approved', limit: 50}).events.map(
      event => event.payload
    );

  function refusal(act: () => unknown): unknown {
    try {
      act();
    } catch (error) {
      return error;
    }
    return undefined;
  }

  it('is recorded as approved with the person’s choice, the recommendation kept beside it', () => {
    // Arrange
    const engine = engineFor([single]);
    const run = engine.startRun('work');
    const held = engine.recordDecision(question);

    // Act
    engine.approveDecision(held.id, {chosen: 'no, archive it first'});

    // Assert
    expect(approvals()).toEqual([
      {
        id: held.id,
        note: null,
        by: 'human',
        chosen: 'no, archive it first',
        recommended: 'yes',
        runHistory: expect.stringMatching(/^[0-9a-f]{64}$/) as unknown,
      },
    ]);
    expect(engine.decisions(run.id)).toMatchObject([
      {id: held.id, status: 'approved', chosen: 'no, archive it first'},
    ]);
  });

  it('writes an approval without a choice exactly as before, beside one with a choice', () => {
    // Arrange
    const engine = engineFor([single]);
    engine.startRun('work');
    const first = engine.recordDecision(question);
    const second = engine.recordDecision({
      ...question,
      question: 'Rename the table?',
    });

    // Act
    engine.approveDecision(first.id);
    engine.approveDecision(second.id, {chosen: 'no'});

    // Assert
    expect(approvals()).toEqual([
      {
        id: first.id,
        note: null,
        by: 'human',
        runHistory: expect.stringMatching(/^[0-9a-f]{64}$/) as unknown,
      },
      {
        id: second.id,
        note: null,
        by: 'human',
        chosen: 'no',
        recommended: 'yes',
        runHistory: expect.stringMatching(/^[0-9a-f]{64}$/) as unknown,
      },
    ]);
  });

  it('becomes a memory that states the person’s choice and that a person made it', () => {
    // Arrange
    const engine = engineFor([single]);
    engine.startRun('work');
    const held = engine.recordDecision(question);

    // Act
    engine.approveDecision(held.id, {chosen: 'no, archive it first'});

    // Assert
    expect(
      engine.recall({kind: 'decision'}).map(memory => memory.content)
    ).toEqual([
      'Drop the legacy column? → no, archive it first (a person chose this; the agent recommended "yes": Unused since v2.)',
    ]);
  });

  it('accepts a choice that is not one of the options, and one of exactly 2,000 characters', () => {
    // Arrange
    const engine = engineFor([single]);
    const run = engine.startRun('work');
    const held = engine.recordDecision(question);
    const longest = 'c'.repeat(2_000);

    // Act
    engine.approveDecision(held.id, {chosen: longest});

    // Assert
    expect(engine.decisions(run.id)).toMatchObject([
      {status: 'approved', chosen: longest},
    ]);
  });

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
    ['2,001 characters', 'c'.repeat(2_001)],
  ])(
    'is refused for a choice that is %s, naming the limit, with nothing changed',
    (_, chosen) => {
      // Arrange
      const engine = engineFor([single]);
      const run = engine.startRun('work');
      const held = engine.recordDecision(question);

      // Act
      const error = refusal(() => {
        engine.approveDecision(held.id, {chosen});
      });

      // Assert
      expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
      expect(isLilCaddieError(error) ? error.hint : '').toContain('2,000');
      expect(engine.decisions(run.id)).toMatchObject([
        {status: 'pending-approval', chosen: 'yes'},
      ]);
      expect(approvals()).toEqual([]);
    }
  );

  it('is refused with a rejection, with nothing changed', () => {
    // Arrange
    const engine = engineFor([single]);
    const run = engine.startRun('work');
    const held = engine.recordDecision(question);

    // Act
    const error = refusal(() => {
      engine.rejectDecision(held.id, {chosen: 'no'});
    });

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.decisions(run.id)).toMatchObject([
      {status: 'pending-approval', chosen: 'yes'},
    ]);
  });

  it('is refused when a whole run is approved, with nothing changed', () => {
    // Arrange
    const engine = engineFor([single]);
    const run = engine.startRun('work');
    engine.recordDecision(question);

    // Act
    const error = refusal(() => engine.approveRun(run.id, {chosen: 'no'}));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(isLilCaddieError(error) ? error.message : '').toContain(
      'answers one decision'
    );
    expect(engine.decisions(run.id)).toMatchObject([
      {status: 'pending-approval', chosen: 'yes'},
    ]);
    expect(
      queryEvents(store.db, {kind: 'approval.granted', limit: 50}).events
    ).toEqual([]);
  });

  it('is refused for a request to retire a memory, which an agent did not decide', () => {
    // Arrange
    const engine = engineFor([single]);
    const memory = engine.writeMemory({content: 'The cache is per process.'});
    const request = engine.requestRetirement(
      parseId('memory', memory.id),
      'It is shared now.'
    );

    // Act
    const error = refusal(() => {
      engine.approveDecision(request.id, {chosen: 'keep it'});
    });

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.retirementRequests()).toHaveLength(1);
    expect(approvals()).toEqual([]);
  });

  it('is inside what is signed where the project has a signer', () => {
    // Arrange
    const signed: string[] = [];
    const loop = parseLoop(single, 'test');
    const engine = new Engine({
      store,
      root,
      loops: new Map<string, Loop>([[loop.name, loop]]),
      actor: 'test',
      signer: () => ({
        keyId: 'test-key',
        sign: message => {
          signed.push(message);
          return 'signature';
        },
      }),
    });
    engine.startRun('work');
    const held = engine.recordDecision(question);

    // Act
    engine.approveDecision(held.id, {chosen: 'no'});

    // Assert
    const message: unknown = JSON.parse(signed.at(-1) ?? 'null');
    expect(message).toMatchObject({
      kind: 'decision.approved',
      payload: {
        id: held.id,
        note: null,
        by: 'human',
        chosen: 'no',
        recommended: 'yes',
      },
    });
  });
});

describe('the input of a decision, as a tool is told it', () => {
  it('says options is a list of strings an agent sends, not one it only reads', () => {
    // Arrange
    const schema: unknown = z.toJSONSchema(decisionInputSchema, {io: 'input'});

    // Act
    const text = JSON.stringify(schema);

    // Assert
    expect(schema).toMatchObject({
      properties: {options: {type: 'array', items: {type: 'string'}}},
    });
    expect(text).not.toContain('readOnly');
  });
});
