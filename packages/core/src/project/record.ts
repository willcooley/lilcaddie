import * as fs from 'node:fs';

import type {RunId} from '@lilcaddie/shared';

import {
  queryActivity,
  summarizeActivity,
  type ActivityCount,
  type ActivityQuery,
} from '../activity/activity.js';
import {fleetSessions, type Fleet} from '../activity/fleet.js';
import {
  usageByHour,
  usageReport,
  type UsageByHour,
  type UsageReport,
} from '../activity/usage.js';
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
import {tuneReport, tuningWon, type TuneReport} from '../engine/tuning.js';
import {noteDrift, type DriftReport} from '../memory/drift.js';
import {openStore} from '../store/store.js';
import {checkoutHolder, type CheckoutClaim} from '../work/checkout.js';
import {findProjectRoot, resolveStoreFile} from './locate.js';

export interface ProjectRecord {
  queryLedger(query?: EventQuery): EventPage;
  verifyLedger(): ChainVerdict;
  ledgerTip(): LedgerAnchor | null;
  findAnchor(hash: string): LedgerAnchor | null;
  activity(query?: ActivityQuery): ActivityRow[];
  activitySummary(runId?: RunId): ActivityCount[];
  ledgerHead(): number;
  tuneReport(): TuneReport;
  tuningWon(slug: string, digest: string): boolean;
  usage(runId?: RunId): UsageReport;
  usageByHour(until: string, hours: number): UsageByHour;
  fleet(since: string): Fleet;
  checkoutHolder(): CheckoutClaim | null;
  /** Which notes in force name a file or a symbol that is gone. Reads only. */
  noteDrift(): DriftReport;
  close(): void;
}

export function openRecord(
  start: string,
  options: {
    readonly createStore?: boolean | undefined;
  } = {}
): ProjectRecord {
  const root = findProjectRoot(start);
  const file = resolveStoreFile(root);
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
    tuningWon: (slug, digest) => tuningWon(store.db, slug, digest),
    usage: runId => usageReport(store.db, runId),
    usageByHour: (until, hours) => usageByHour(store.db, until, hours),
    fleet: since => fleetSessions(store.db, since),
    checkoutHolder: () => checkoutHolder(store.db),
    noteDrift: () => noteDrift(store.db, root),
    close: () => {
      store.close();
    },
  };
}
