import {createPublicKey, verify} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, canonicalJson, sha256, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from '../project/project.js';
import {EVENT_KINDS} from '../store/ledger.js';
import {openStore} from '../store/store.js';
import {KEPT_FIELDS} from './kept_fields.js';
import {
  buildRecord,
  checkRecord,
  recordText,
  sealRecord,
  type ForwardLevel,
  type RunRecord,
} from './record.js';

allowLongTests();

const MARKER = 'written-by-somebody';
const NOW = '2026-03-01T11:00:00.000Z';
const ANOTHER_TIME = '2026-03-01T10:00:00.000Z';
let root: string;
let other: string;
let session: OpenProject;

beforeEach(() => {
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, NOW);
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-record-'));
  other = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-record-other-'));
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [
      {
        id: 'do',
        outputs: {note: {type: 'string', required: false}},
        gates: [{type: 'evidence', kind: 'built'}],
      },
      {id: 'ship', gates: [{type: 'approval'}]},
    ],
  });
  session = openProject(root, {actor: 'cli:chris'});
});

afterEach(() => {
  session.close();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(other, {recursive: true, force: true});
});

const stateFolder = (): string => path.join(root, '.lilcaddie', 'state');

/** A completed run with the marker in every text a person or an agent can write, naming the ticket where one is given. */
async function completedRun(ticket?: string): Promise<RunId> {
  const {engine} = session;
  const run = engine.startRun('work', {
    goal: `Goal ${MARKER}`,
    ...(ticket === undefined ? {} : {ticket}),
  });
  engine.setOutput('note', `Output ${MARKER}`);
  engine.addEvidence({
    kind: 'built',
    summary: `Summary ${MARKER}`,
    data: `Data ${MARKER}`,
  });
  engine.recordDecision({
    question: `Question ${MARKER}`,
    chosen: `Chosen ${MARKER}`,
    rationale: `Rationale ${MARKER}`,
    options: [`Option ${MARKER}`],
    reversibility: 'two-way',
    confidence: 0.9,
  });
  await engine.advance();
  await engine.advance();
  engine.approveRun(undefined, {by: 'chris', note: `Note ${MARKER}`});
  await engine.advance();
  return run.id;
}

/** The record of a run as it stands, without its seal, read from the checkout's store as sending reads it. */
function recordOf(
  runId: RunId,
  level: Exclude<ForwardLevel, 'off'>
): RunRecord {
  const store = openStore(session.project.storeFile);
  try {
    return buildRecord(store.db, runId, level);
  } finally {
    store.close();
  }
}

function sealed(runId: RunId, level: Exclude<ForwardLevel, 'off'>): RunRecord {
  return sealRecord(stateFolder(), recordOf(runId, level));
}

/** The record changed and sealed again by its own checkout, as its developer could. */
function resealed(
  record: RunRecord,
  change: (events: Array<RunRecord['events'][number]>) => void
): RunRecord {
  const events = record.events.map(event => ({...event}));
  change(events);
  return sealRecord(stateFolder(), {...record, seal: undefined, events});
}

const keyOf = (record: RunRecord): string => record.seal?.key ?? '';

/** The payload of the event that started the run, as the record holds it. */
const startOf = (record: RunRecord): object =>
  record.events.find(event => event.kind === 'run.started')?.payload ?? {};

describe('a record', () => {
  it('holds every event of the run except the activity log at full', async () => {
    // Arrange
    const runId = await completedRun();
    const inLedger = session.engine
      .exportBundle(runId)
      .events.map(event => event.seq);

    // Act
    const record = recordOf(runId, 'full');

    // Assert
    expect(record.events.map(event => event.seq)).toEqual(inLedger);
    expect(record.events.map(event => event.kind)).not.toContain(
      'activity.recorded'
    );
    expect(record.run.goal).toBe(`Goal ${MARKER}`);
  });

  it('holds no text a person or an agent wrote at results', async () => {
    // Arrange
    const runId = await completedRun();

    // Act
    const text = recordText(recordOf(runId, 'results'));

    // Assert
    expect(text.split(MARKER)).toHaveLength(1);
  });

  it('carries the key of the ticket a run names at results', async () => {
    // Arrange
    const runId = await completedRun('T-12');

    // Act
    const record = recordOf(runId, 'results');

    // Assert
    expect(startOf(record)).toHaveProperty('ticket', 'T-12');
  });

  it('carries the key of the ticket a run names at full', async () => {
    // Arrange
    const runId = await completedRun('T-12');

    // Act
    const record = recordOf(runId, 'full');

    // Assert
    expect(startOf(record)).toHaveProperty('ticket', 'T-12');
  });

  it('keeps of the start of a run that names a ticket only its loop, its pins and the key at results', async () => {
    // Arrange
    const runId = await completedRun('T-12');

    // Act
    const record = recordOf(runId, 'results');

    // Assert
    expect(Object.keys(startOf(record)).sort()).toEqual([
      'hash',
      'loop',
      'pins',
      'ticket',
    ]);
  });

  it('holds no text a person or an agent wrote at results when the run names a ticket', async () => {
    // Arrange
    const runId = await completedRun('T-12');

    // Act
    const text = recordText(recordOf(runId, 'results'));

    // Assert
    expect(text.split(MARKER)).toHaveLength(1);
  });

  it('carries no key at results for a run that names no ticket', async () => {
    // Arrange
    const runId = await completedRun();

    // Act
    const record = recordOf(runId, 'results');

    // Assert
    expect(Object.keys(startOf(record)).sort()).toEqual([
      'hash',
      'loop',
      'pins',
    ]);
  });

  it('keeps the result of each check at results', async () => {
    // Arrange
    const runId = await completedRun();

    // Act
    const record = recordOf(runId, 'results');

    // Assert
    const judged = record.events.find(
      event => event.kind === 'gates.evaluated'
    );
    expect(judged?.payload).toMatchObject({
      phase: 'do',
      results: [{gate: 'evidence:built', pass: true}],
    });
  });

  it('says for every kind of event what may leave at results', () => {
    // Arrange
    const kinds = [...EVENT_KINDS].sort();

    // Act
    const decided = Object.keys(KEPT_FIELDS).sort();

    // Assert
    expect(decided).toEqual(kinds);
  });

  it('keeps no free text a check carries below its result', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/reviewed.json', {
      name: 'reviewed',
      phases: [{id: 'read', gates: [{type: 'custom', name: 'reader'}]}],
    });
    session.close();
    session = openProject(root, {
      actor: 'cli:chris',
      gates: {
        reader: () => ({
          pass: true,
          message: `Message ${MARKER}`,
          review: {
            verdict: `Verdict ${MARKER}`,
            approved: true,
            findings: [
              {id: 'R-1', severity: 'Minor', problem: `Problem ${MARKER}`},
            ],
            answers: [],
          },
        }),
      },
    });
    const run = session.engine.startRun('reviewed', {goal: 'Read it'});
    await session.engine.advance();
    const whole = recordText(recordOf(run.id, 'full'));

    // Act
    const kept = recordText(recordOf(run.id, 'results'));

    // Assert
    expect(KEPT_FIELDS['gates.evaluated']).not.toContain('results');
    expect(KEPT_FIELDS['gates.evaluated']).not.toContain('results[].review');
    expect(whole).toContain(`"problem":"Problem ${MARKER}"`);
    expect(whole).toContain(`"verdict":"Verdict ${MARKER}"`);
    expect(kept.split(MARKER)).toHaveLength(1);
    expect(kept).not.toContain('"review"');
  });

  it('is the same bytes when it is built again after other work', async () => {
    // Arrange
    const runId = await completedRun();
    const first = recordText(sealed(runId, 'results'));
    session.engine.startRun('work', {goal: 'Another'});

    // Act
    const second = recordText(sealed(runId, 'results'));

    // Assert
    expect(second).toBe(first);
  });

  it('names the stretches of the ledger it leaves out', async () => {
    // Arrange
    const runId = await completedRun();
    const numbers = recordOf(runId, 'full').events.map(event => event.seq);
    const missing: Array<{from: number; to: number}> = [];
    for (const [index, seq] of numbers.entries()) {
      const next = numbers[index + 1];
      if (next !== undefined && next > seq + 1) {
        missing.push({from: seq + 1, to: next - 1});
      }
    }

    // Act
    const record = recordOf(runId, 'full');

    // Assert
    expect(record.withheld).toEqual(missing);
  });

  it('is sealed as a record and as nothing else', async () => {
    // Arrange
    const runId = await completedRun();

    // Act
    const record = sealed(runId, 'full');

    // Assert
    const {seal, ...rest} = record;
    const message = `{"digest":"${sha256(canonicalJson(rest))}","type":"lilcaddie.record/1"}`;
    const key = createPublicKey({
      key: Buffer.from(seal?.key ?? '', 'base64url'),
      format: 'der',
      type: 'spki',
    });
    expect(
      verify(
        null,
        Buffer.from(message, 'utf8'),
        key,
        Buffer.from(seal?.value ?? '', 'base64url')
      )
    ).toBe(true);
  });
});

describe('checking a record', () => {
  it.each([
    ['full', 'verified'],
    ['results', 'signed'],
  ] as const)('marks a %s record %s', async (level, mark) => {
    // Arrange
    const record = sealed(await completedRun(), level);

    // Act
    const verdict = checkRecord(recordText(record), keyOf(record));

    // Assert
    expect(verdict).toEqual({ok: true, mark});
  });

  it.each(['full', 'results'] as const)(
    'names an event whose kept content was changed at %s',
    async level => {
      // Arrange
      const record = sealed(await completedRun(), level);
      const seq = record.events[2]?.seq;
      const spoiled = resealed(record, events => {
        events.splice(
          2,
          1,
          ...events.slice(2, 3).map(event => ({
            ...event,
            createdAt: ANOTHER_TIME,
          }))
        );
      });

      // Act
      const verdict = checkRecord(recordText(spoiled), keyOf(record));

      // Assert
      expect(verdict).toMatchObject({ok: false, status: 422, event: seq});
    }
  );

  it.each(['full', 'results'] as const)(
    'refuses a %s record with any one inner event removed',
    async level => {
      // Arrange
      const record = sealed(await completedRun(), level);
      const inner = record.events.slice(1, -1).map((_, index) => index + 1);

      // Act
      const statuses = inner.map(index => {
        const spoiled = resealed(record, events => {
          events.splice(index, 1);
        });
        const verdict = checkRecord(recordText(spoiled), keyOf(record));
        return verdict.ok ? 200 : verdict.status;
      });

      // Assert
      expect(statuses).toEqual(inner.map(() => 422));
    }
  );

  it('names the first event that is out of order', async () => {
    // Arrange
    const record = sealed(await completedRun(), 'full');
    const spoiled = resealed(record, events => {
      events.splice(1, 2, ...events.slice(1, 3).reverse());
    });

    // Act
    const verdict = checkRecord(recordText(spoiled), keyOf(record));

    // Assert
    expect(verdict).toMatchObject({
      ok: false,
      status: 422,
      event: record.events[2]?.seq,
    });
  });

  it('refuses a state its events do not give', async () => {
    // Arrange
    const runId = await completedRun();
    const record = sealed(runId, 'full');
    const spoiled = sealRecord(stateFolder(), {
      ...record,
      seal: undefined,
      run: {...record.run, status: 'failed'},
    });

    // Act
    const verdict = checkRecord(recordText(spoiled), keyOf(spoiled));

    // Assert
    expect(verdict).toMatchObject({ok: false, status: 422});
  });

  it('refuses a record another checkout sealed', async () => {
    // Arrange
    const runId = await completedRun();
    const ours = sealed(runId, 'full');
    const theirs = sealRecord(other, {...ours, seal: undefined});

    // Act
    const verdict = checkRecord(recordText(theirs), keyOf(ours));

    // Assert
    expect(verdict).toMatchObject({ok: false, status: 403});
  });

  it('refuses a record without a seal', async () => {
    // Arrange
    const runId = await completedRun();
    const key = keyOf(sealed(runId, 'full'));
    const bare = recordOf(runId, 'full');

    // Act
    const verdict = checkRecord(recordText(bare), key);

    // Assert
    expect(verdict).toMatchObject({ok: false, status: 403});
  });

  it.each([
    ['text that is not JSON', 'not a record'],
    ['another object', '{"hello":"world"}'],
    ['a list', '[]'],
    ['an empty body', ''],
    ['a value 65 levels deep', `${'['.repeat(65)}${']'.repeat(65)}`],
  ])('refuses %s as no record', (_what, text) => {
    // Arrange: the text is in the table.

    // Act
    const verdict = checkRecord(text, 'MCow');

    // Assert
    expect(verdict).toMatchObject({ok: false, status: 400});
  });

  it('refuses a field the format does not name', async () => {
    // Arrange
    const record = sealed(await completedRun(), 'results');
    const text = canonicalJson({...record, extra: true});

    // Act
    const verdict = checkRecord(text, keyOf(record));

    // Assert
    expect(verdict).toMatchObject({ok: false, status: 400});
  });

  it('refuses a text one byte over 32 MiB and not one that is exactly that', () => {
    // Arrange
    const atLimit = ' '.repeat(33_554_432);

    // Act
    const statuses = [atLimit, `${atLimit} `].map(text => {
      const verdict = checkRecord(text, 'MCow');
      return verdict.ok ? 200 : verdict.status;
    });

    // Assert
    expect(statuses).toEqual([400, 413]);
  });

  it('refuses 20,001 events as too many and reads 20,000', async () => {
    // Arrange
    const record = sealed(await completedRun(), 'results');
    const [event] = record.events;
    const holding = (count: number): string =>
      canonicalJson({
        ...record,
        events: Array.from({length: count}, () => event),
      });

    // Act
    const statuses = [20_000, 20_001].map(count => {
      const verdict = checkRecord(holding(count), keyOf(record));
      return verdict.ok ? 200 : verdict.status;
    });

    // Assert
    expect(statuses).toEqual([422, 413]);
  });
});
