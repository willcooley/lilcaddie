/**
 * Reading a project's record — the ledger and the activity — without loading
 * its definitions.
 *
 * The record is what a developer reads to find out what went wrong, and a
 * broken loop file is one of the things that goes wrong. So reading it must
 * not depend on the definitions being valid.
 */
import * as fs from 'node:fs';

import type {RunId} from '@looprig/shared';

import {
  queryActivity,
  summarizeActivity,
  type ActivityCount,
  type ActivityQuery,
} from '../activity/activity.js';
import {
  findAnchor,
  ledgerTip,
  queryEvents,
  verifyChain,
  type ChainVerdict,
  type EventPage,
  type EventQuery,
  type LedgerAnchor,
} from '../store/ledger.js';
import type {ActivityRow} from '../store/schema.js';
import {ledgerHead} from '../engine/history.js';
import {tuneReport, type TuneReport} from '../engine/tuning.js';
import {openStore} from '../store/store.js';
import {findProjectRoot, resolveStoreFile} from './locate.js';

export interface ProjectRecord {
  /** Reads the ledger; see {@link queryEvents}. */
  queryLedger(query?: EventQuery): EventPage;
  /** Checks the ledger's hash chain; see {@link verifyChain}. */
  verifyLedger(): ChainVerdict;
  /** The newest link of the chain; see {@link ledgerTip}. */
  ledgerTip(): LedgerAnchor | null;
  /** Finds a hash kept from earlier in the chain; see {@link findAnchor}. */
  findAnchor(hash: string): LedgerAnchor | null;
  /** Reads the activity record, newest first. */
  activity(query?: ActivityQuery): ActivityRow[];
  /** Calls and errors per tool or command. */
  activitySummary(runId?: RunId): ActivityCount[];
  /** The newest ledger event's number; see {@link ledgerHead}. */
  ledgerHead(): number;
  /** How attempts came out beside what was shown; see {@link tuneReport}. */
  tuneReport(): TuneReport;
  /** Releases the store. Call it when done; safe to call twice. */
  close(): void;
}

/**
 * Opens the record of the project at or above `start`.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` when there is no project.
 */
export function openRecord(
  start: string,
  options: {
    /**
     * False for a caller that only looks: where the project has no store
     * yet, none is made, and an empty one in memory answers.
     */
    readonly createStore?: boolean | undefined;
  } = {}
): ProjectRecord {
  const file = resolveStoreFile(findProjectRoot(start));
  const store = openStore(
    options.createStore === false && !fs.existsSync(file) ? ':memory:' : file
  );
  return {
    queryLedger: query => queryEvents(store.db, query),
    verifyLedger: () => verifyChain(store.db),
    ledgerTip: () => ledgerTip(store.db),
    findAnchor: hash => findAnchor(store.db, hash),
    activity: query => queryActivity(store.db, query),
    activitySummary: runId => summarizeActivity(store.db, runId),
    ledgerHead: () => ledgerHead(store.db),
    tuneReport: () => tuneReport(store.db),
    close: () => {
      store.close();
    },
  };
}
