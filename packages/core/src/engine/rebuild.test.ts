import {asc, desc, eq, sql} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  ENV,
  canonicalJson,
  isLilCaddieError,
  parseId,
  type RunId,
} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import {appendEvent} from '../store/ledger.js';
import {
  approvals,
  breakGlass,
  events,
  evidence,
  gateResults,
  outputs,
  standardSignoffs,
  waivers,
} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import type {ConformanceCheck} from './conformance.js';
import {Engine} from './engine.js';
import {rowDifferences} from './rebuild.js';

allowLongTests();

/** The comparison of rows with their events is the last check, so that no existing check changes its id. */
const REBUILD_CHECK = 'C11';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-rebuild-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const NO_TODO = {
  id: 'no-todo',
  type: 'grep',
  path: 'src/**',
  pattern: 'TODO',
  absent: true,
};

function engineAs(actor: string): Engine {
  const work = parseLoop(
    {
      name: 'work',
      phases: [
        {
          id: 'do',
          gates: [NO_TODO, {id: 'did-it', type: 'evidence', kind: 'done'}],
          outputs: {kind: {enum: ['bug', 'feature']}},
        },
        {id: 'after'},
      ],
    },
    'test'
  );
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[work.name, work]]),
    invariants: {protect: ['.env']},
    actor,
  });
}

const agent = (): Engine => engineAs('mcp:claude');
const person = (): Engine => engineAs('cli:ada');

/**
 * A run as it is really made, leaving at least one row in each of the seven
 * tables: gate results from a failing and a passing judging, a waiver an agent
 * recorded and a person confirmed, evidence, an output, a break-glass, an
 * approval, and two rule-pack sign-offs, one of them revoked.
 */
async function honestRecord(): Promise<RunId> {
  writeFixture(root, 'src/a.ts', '// TODO a\n');
  writeFixture(root, '.env', 'SECRET=1\n');
  const run = agent().startRun('work', {goal: 'Tidy'});
  await agent().advance();
  const waiver = agent().recordWaiver({
    gate: 'no-todo',
    scope: 'file',
    file: 'src/a.ts',
    reason: 'The marker is quoted in a test fixture.',
  });
  person().settleWaiver(waiver.id, 'confirm');
  agent().addEvidence({kind: 'done', summary: 'Did it.'});
  agent().setOutput('kind', 'bug');
  person().breakGlass({
    reason: 'Rotating the secret is the point of this run.',
    by: 'ada',
    minutes: 30,
  });
  person().approveRun(run.id, {note: 'Looks right.', by: 'ada'});
  for (const subject of ['secrets.not-in-source', 'web.hsts']) {
    await person().recordStandardsSignoff({
      kind: 'not-applicable',
      subject,
      runId: run.id,
      reason: 'The project has nothing this rule is about.',
    });
  }
  const [revoked] = person().standardsSignoffs();
  if (revoked === undefined) throw new Error('expected a sign-off');
  person().revokeStandardsSignoff(revoked.id);
  await agent().advance();
  const {db} = store;
  const held = [
    db.select({id: evidence.id}).from(evidence).all().length,
    db.select({id: outputs.id}).from(outputs).all().length,
    db.select({id: approvals.id}).from(approvals).all().length,
    db.select({id: waivers.id}).from(waivers).all().length,
    db.select({id: gateResults.id}).from(gateResults).all().length,
    db.select({id: breakGlass.id}).from(breakGlass).all().length,
    db.select({id: standardSignoffs.id}).from(standardSignoffs).all().length,
  ];
  if (held.includes(0)) {
    throw new Error(
      `The record lacks a row in one of the seven tables: ${held.join(', ')}.`
    );
  }
  return run.id;
}

function rebuildCheck(
  checks: readonly ConformanceCheck[]
): ConformanceCheck | undefined {
  return checks.find(check => check.id === REBUILD_CHECK);
}

const wordsOf = (text: string | undefined): readonly string[] =>
  (text ?? '').split(/\W+/);

describe('conformance, rebuilding stored rows from the events alone', () => {
  it('reports no difference for a record made by a run with evidence, an output, an approval, a waiver, gate results, a break-glass and sign-offs', async () => {
    // Arrange
    await honestRecord();

    // Act
    const checks = person().conformance();

    // Assert
    expect(checks.map(check => check.id)).toEqual([
      'C01',
      'C02',
      'C03',
      'C04',
      'C05',
      'C06',
      'C07',
      'C08',
      'C09',
      'C10',
      'C11',
    ]);
    expect(checks.filter(check => !check.pass)).toEqual([]);
  });

  it('reports the table, the row’s id and the field when a stored evidence row differs from its event', async () => {
    // Arrange
    await honestRecord();
    const row = store.db.select({id: evidence.id}).from(evidence).get();
    if (row === undefined) throw new Error('expected an evidence row');
    store.db
      .update(evidence)
      .set({summary: 'Did something else.'})
      .where(eq(evidence.id, row.id))
      .run();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(wordsOf(check?.detail)).toContain('evidence');
    expect(check?.detail).toContain(`evidence row ${row.id} (summary)`);
    expect(wordsOf(check?.detail)).toContain('summary');
  });

  it('reports the table, the row’s id and the field when a stored output row differs from its event', async () => {
    // Arrange
    await honestRecord();
    const row = store.db.select({id: outputs.id}).from(outputs).get();
    if (row === undefined) throw new Error('expected an output row');
    store.db
      .update(outputs)
      .set({value: '"feature"'})
      .where(eq(outputs.id, row.id))
      .run();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(wordsOf(check?.detail)).toContain('outputs');
    expect(check?.detail).toContain(`outputs row ${row.id} (value)`);
    expect(wordsOf(check?.detail)).toContain('value');
  });

  it('reports the table, the row’s id and the field when a stored approval row differs from its event', async () => {
    // Arrange
    await honestRecord();
    const row = store.db.select({id: approvals.id}).from(approvals).get();
    if (row === undefined) throw new Error('expected an approval row');
    store.db
      .update(approvals)
      .set({note: 'Never read.'})
      .where(eq(approvals.id, row.id))
      .run();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(wordsOf(check?.detail)).toContain('approvals');
    expect(check?.detail).toContain(`approvals row ${row.id} (note)`);
    expect(wordsOf(check?.detail)).toContain('note');
  });

  it('reports the table, the row’s id and the field when a stored waiver row differs from its events', async () => {
    // Arrange
    await honestRecord();
    const row = store.db
      .select({id: waivers.id, state: waivers.state})
      .from(waivers)
      .get();
    if (row?.state !== 'in-force') {
      throw new Error('expected a waiver a person confirmed');
    }
    store.db
      .update(waivers)
      .set({state: 'awaiting'})
      .where(eq(waivers.id, row.id))
      .run();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(wordsOf(check?.detail)).toContain('waivers');
    expect(check?.detail).toContain(row.id);
    expect(wordsOf(check?.detail)).toContain('state');
  });

  it('reports the table, the row’s id and the field when a stored gate result differs from its event', async () => {
    // Arrange
    await honestRecord();
    const row = store.db
      .select({id: gateResults.id, pass: gateResults.pass})
      .from(gateResults)
      .where(eq(gateResults.gate, 'no-todo'))
      .orderBy(asc(gateResults.id))
      .get();
    if (row?.pass !== false) {
      throw new Error('expected the first judging of no-todo to have failed');
    }
    store.db
      .update(gateResults)
      .set({pass: true})
      .where(eq(gateResults.id, row.id))
      .run();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(wordsOf(check?.detail)).toContain('gate_results');
    expect(check?.detail).toContain(`gate_results row ${row.id} (pass)`);
    expect(wordsOf(check?.detail)).toContain('pass');
  });

  it('reports the table, the row’s id and the field when a stored break-glass row differs from its event', async () => {
    // Arrange
    await honestRecord();
    const row = store.db.select({id: breakGlass.id}).from(breakGlass).get();
    if (row === undefined) throw new Error('expected a break-glass row');
    store.db
      .update(breakGlass)
      .set({paths: '["**"]'})
      .where(eq(breakGlass.id, row.id))
      .run();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(wordsOf(check?.detail)).toContain('break_glass');
    expect(check?.detail).toContain(`break_glass row ${row.id} (paths)`);
    expect(wordsOf(check?.detail)).toContain('paths');
  });

  it('names the first five of seven differing rows and says how many more there are (R-111)', () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Tidy'});
    for (let index = 0; index < 7; index++) {
      engine.addEvidence({kind: 'done', summary: `Step ${index} is done.`});
    }
    store.db
      .update(evidence)
      .set({summary: 'Changed after it was written.'})
      .run();
    const ids = store.db
      .select({id: evidence.id})
      .from(evidence)
      .orderBy(asc(evidence.id))
      .all()
      .map(row => row.id);
    const shown = ids
      .slice(0, 5)
      .map(id => `evidence row ${id} (summary)`)
      .join(', ');

    // Act
    const check = rebuildCheck(engine.conformance());

    // Assert
    expect(ids).toHaveLength(7);
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain(
      ` rows differ from their events: ${shown} and 2 more.`
    );
  });

  it('reports gate results as "not comparable", naming the fields their events do not carry', async () => {
    // Arrange
    await honestRecord();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(true);
    expect(check?.detail).toContain('not comparable');
    expect(wordsOf(check?.detail)).toContain('gate_results');
    expect(wordsOf(check?.detail)).toContain('attempt');
    expect(wordsOf(check?.detail)).toContain('message');
    expect(check?.detail).toContain(
      'Fields no event carries are not comparable: gate_results in attempt, message, evidence.'
    );
  });

  it('finishes the comparison of a record of 10,000 events within 5 seconds', () => {
    // Arrange
    const engine = agent();
    const run = engine.startRun('work', {goal: 'Tidy'});
    const before =
      store.db
        .select({n: sql<number>`count(*)`})
        .from(events)
        .get()?.n ?? 0;
    store.write(tx => {
      for (let index = before; index < 10_000; index++) {
        if (index % 2 === 0) {
          const summary = `Step ${index} is done.`;
          const event = appendEvent(tx, {
            runId: run.id,
            kind: 'evidence.added',
            actor: 'mcp:claude',
            payload: {kind: 'done', summary, data: null, phase: run.phase},
          });
          tx.insert(evidence)
            .values({
              runId: run.id,
              phase: run.phase,
              kind: 'done',
              summary,
              data: null,
              eventSeq: event.seq,
              createdAt: event.createdAt,
            })
            .run();
        } else {
          const value = index % 4 === 1 ? 'bug' : 'feature';
          const event = appendEvent(tx, {
            runId: run.id,
            kind: 'output.set',
            actor: 'mcp:claude',
            payload: {key: 'kind', value, phase: run.phase, loop: run.loop},
          });
          tx.insert(outputs)
            .values({
              runId: run.id,
              loop: run.loop,
              phase: run.phase,
              key: 'kind',
              value: canonicalJson(value),
              eventSeq: event.seq,
              createdAt: event.createdAt,
            })
            .run();
        }
      }
    });
    const last = store.db
      .select({id: evidence.id})
      .from(evidence)
      .orderBy(desc(evidence.id))
      .get();
    if (last === undefined) throw new Error('expected evidence rows');
    store.db
      .update(evidence)
      .set({summary: 'Changed after it was written.'})
      .where(eq(evidence.id, last.id))
      .run();

    // Act
    const started = performance.now();
    const checks = engine.conformance();
    const elapsedMs = performance.now() - started;

    // Assert
    expect(checks.find(check => check.id === 'C01')?.detail).toMatch(
      /^10000 events; /
    );
    const check = rebuildCheck(checks);
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain(`evidence row ${last.id} (summary)`);
    expect(elapsedMs).toBeLessThan(5000);
  });
});

describe('conformance, a stored row that is missing', () => {
  it('reports the table and the waiver’s id when a waiver row is deleted', async () => {
    // Arrange
    await honestRecord();
    const row = store.db.select({id: waivers.id}).from(waivers).get();
    if (row === undefined) throw new Error('expected a waiver row');
    store.db.delete(waivers).where(eq(waivers.id, row.id)).run();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(wordsOf(check?.detail)).toContain('waivers');
    expect(check?.detail).toContain(row.id);
  });

  it('reports the table and the event when the last gate-result row of a judging is deleted', async () => {
    // Arrange
    await honestRecord();
    const last = store.db
      .select({id: gateResults.id, seq: gateResults.eventSeq})
      .from(gateResults)
      .orderBy(desc(gateResults.id))
      .get();
    if (last === undefined) throw new Error('expected a gate result');
    store.db.delete(gateResults).where(eq(gateResults.id, last.id)).run();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(wordsOf(check?.detail)).toContain('gate_results');
    expect(check?.detail).toContain(
      `gate_results row of event ${last.seq} (no stored row)`
    );
  });
});

describe('conformance, a stored row no event of its kind states', () => {
  it('names a rule-pack sign-off in force that no person’s event states', async () => {
    // Arrange
    await honestRecord();
    const real = store.db.select().from(standardSignoffs).get();
    if (real === undefined) throw new Error('expected a sign-off');
    store.db
      .insert(standardSignoffs)
      .values({
        ...real,
        id: parseId('signoff', 's_forged0001'),
        eventSeq: 1,
      })
      .run();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain('standard_signoffs row s_forged0001');
  });

  it('names a revoked rule-pack sign-off put back in force', async () => {
    // Arrange
    await honestRecord();
    const row = store.db
      .update(standardSignoffs)
      .set({state: 'in-force'})
      .where(eq(standardSignoffs.state, 'revoked'))
      .returning()
      .get();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain(`standard_signoffs row ${row.id} (state)`);
  });

  it('names a rule-pack sign-off an agent recorded', async () => {
    // Arrange
    await honestRecord();
    store.write(tx =>
      appendEvent(tx, {
        kind: 'standards.signed',
        actor: 'mcp:claude',
        runId: null,
        payload: {
          id: 's_byanagent1',
          kind: 'not-applicable',
          subject: 'web.hsts',
          hash: null,
          reason: 'Recorded by an agent.',
        },
      })
    );

    // Act
    const check = person()
      .conformance()
      .find(one => one.id === 'C04');

    // Assert
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain('standards.signed by mcp:claude');
  });

  it('names a waiver row in force that no waiver event states, by its id and the column that names its event', async () => {
    // Arrange
    const runId = await honestRecord();
    const done = store.db
      .select({seq: evidence.eventSeq})
      .from(evidence)
      .orderBy(asc(evidence.id))
      .get();
    if (done === undefined) throw new Error('expected an evidence row');
    const forged = parseId('waiver', 'v_forged0001');
    store.db
      .insert(waivers)
      .values({
        id: forged,
        gate: 'no-todo',
        scope: 'file',
        file: 'src/a.ts',
        reason: 'Never recorded through lilcaddie.',
        by: 'ada',
        agent: false,
        runId,
        state: 'in-force',
        settledBy: 'ada',
        settledAt: '2026-01-10T12:00:00.000Z',
        eventSeq: done.seq,
        createdAt: '2026-01-10T12:00:00.000Z',
      })
      .run();
    const waiversBefore = store.db.select().from(waivers).all();

    // Act
    const check = rebuildCheck(person().conformance());

    // Assert
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain('waivers row v_forged0001 (event_seq)');
    expect(store.db.select().from(waivers).all()).toEqual(waiversBefore);
  });
});

describe('comparing stored rows with events, one of which holds a payload that is not JSON', () => {
  it('refuses with E_STORE and a hint, and changes nothing stored', async () => {
    // Arrange
    const runId = await honestRecord();
    const head =
      store.db
        .select({seq: events.seq})
        .from(events)
        .orderBy(desc(events.seq))
        .get()?.seq ?? 0;
    store.write(tx => {
      tx.insert(events)
        .values({
          seq: head + 1,
          runId,
          kind: 'evidence.added',
          actor: 'mcp:claude',
          payload: '{"kind": "done", "summary": ',
          createdAt: '2026-01-10T12:00:00.000Z',
          prevHash: 'x',
          hash: 'forged',
        })
        .run();
    });
    const eventsBefore = store.db.select().from(events).all();
    const evidenceBefore = store.db.select().from(evidence).all();

    // Act
    const error = thrownBy(() => rowDifferences(store.db, 'evidence'));

    // Assert
    expect(isLilCaddieError(error, 'E_STORE')).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : undefined).toContain(
      'lilcaddie ledger verify'
    );
    expect(store.db.select().from(events).all()).toEqual(eventsBefore);
    expect(store.db.select().from(evidence).all()).toEqual(evidenceBefore);
  });
});
