/**
 * Makes the record lilcaddie builds of a run with given events, from a store in memory, and seals it with the key of a
 * checkout that lives only while it is used. Shared by core's scripts, which run on its built code: build the package
 * first.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {canonicalJson, sha256} from '@lilcaddie/shared';

import {buildRecord, recordText, sealRecord} from '../dist/forward/record.js';
import {eventHash} from '../dist/store/ledger.js';
import {events as eventsTable, runs} from '../dist/store/schema.js';
import {openStore} from '../dist/store/store.js';

export const RUN = 'r_example';
export const STARTED = '2026-03-01T10:00:00.000Z';
export const LATER = '2026-03-01T10:05:00.000Z';
export const GOAL = 'Say who sealed a record';
export const START = {loop: 'ship', hash: sha256('the loop'), goal: GOAL};

export const FIRST = {seq: 1, kind: 'run.started', payload: START};
export const SHORT_RUN = [
  FIRST,
  {seq: 2, kind: 'phase.entered', payload: {phase: 'build', index: 0}},
  {seq: 3, kind: 'run.completed', payload: {reason: 'Done'}},
];

export function ledgerHash(event) {
  return eventHash(event.prevHash, {
    seq: event.seq,
    run_id: event.runId,
    kind: event.kind,
    actor: event.actor,
    payload: event.payload,
    created_at: event.createdAt,
  });
}

/** The events of run `runId` with the hashes the ledger gives them; after a break the one before is another run's. */
export function asInLedger(events, runId = RUN) {
  let previous;
  return events.map(event => {
    const prevHash =
      previous?.seq === event.seq - 1
        ? previous.hash
        : sha256(`what stood before number ${event.seq}`);
    const whole = {
      runId,
      actor: 'cli:dev',
      createdAt: STARTED,
      ...event,
      prevHash,
    };
    previous = {...whole, hash: ledgerHash(whole)};
    return previous;
  });
}

/** The record lilcaddie builds of run `runId` with these events, from a store in memory. */
export function recordOf(level, events, described = {}, runId = RUN) {
  const store = openStore(':memory:');
  try {
    store.write(tx => {
      tx.insert(runs)
        .values({
          id: runId,
          loop: START.loop,
          loopVersion: '1',
          loopHash: START.hash,
          goal: GOAL,
          status: 'completed',
          phase: 'build',
          cursorId: 'main',
          cursorEpoch: 1,
          startedAt: STARTED,
          updatedAt: STARTED,
          endedAt: LATER,
          ...described,
        })
        .run();
      tx.insert(eventsTable)
        .values(
          asInLedger(events, runId).map(event => ({
            ...event,
            payload: canonicalJson(event.payload),
          }))
        )
        .run();
    });
    return buildRecord(store.db, runId, level);
  } finally {
    store.close();
  }
}

export const activeRecordOf = (level, events) =>
  recordOf(level, events, {status: 'active', endedAt: null});

/** The record with the event of that number replaced by what `change` gives. */
export function withEvent(record, seq, change) {
  return {
    ...record,
    events: record.events.map(event =>
      event.seq === seq ? change(event) : event
    ),
  };
}

export const byAnother = event => ({...event, actor: 'cli:someone'});

/** The text of the record with the seal of the checkout whose state folder is `checkout`, in place of any it had. */
export const sealedBy = (checkout, record) =>
  recordText(sealRecord(checkout, {...record, seal: undefined}));

/** Runs `use` with the state folders of two checkouts, and removes both with the keys in them. */
export async function withCheckouts(use) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-checkouts-'));
  try {
    return await use(path.join(root, 'ours'), path.join(root, 'theirs'));
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
}
