import {and, desc, eq, inArray, sql} from 'drizzle-orm';
import {z} from 'zod';

import type {RunId} from '@lilcaddie/shared';

import {
  keptReviewSchema,
  type AnswerStatus,
  type KeptFinding,
  type KeptReview,
} from '../loop/kept_review.js';
import {parsePayload} from '../store/ledger.js';
import {events} from '../store/schema.js';
import type {Conn} from '../store/store.js';

/**
 * What the reviews of a run found, read back from the ledger. A gate that
 * reads a review document hands back what it kept (`KeptReview`), and each
 * judging's `gates.evaluated` event carries it. Here those events are grouped
 * by visit to a phase, so that a later visit can be held to the findings of
 * the earlier ones, and a report can say how each finding ended.
 */

/** The most earlier findings a status lists; the total is always given. */
const MAX_EARLIER_SHOWN = 50;

/** The most events of one run read, newest first. */
const MAX_EVENTS_READ = 5_000;

const JUDGED = 'gates.evaluated';
const ENTERED = 'phase.entered';

/** What one visit to a phase kept: the review of its last judging that kept one. */
interface Visit {
  /** Which entry to the phase this was: 0 before any, then 1, 2, … */
  readonly entry: number;
  readonly review: KeptReview;
}

interface Read {
  /** The kept visits of each phase, oldest first. */
  readonly visits: ReadonlyMap<string, readonly Visit[]>;
  /** How many times each phase has been entered. */
  readonly entries: ReadonlyMap<string, number>;
}

const judgedSchema = z.object({
  results: z.array(z.object({review: z.unknown().optional()})),
});

function keptIn(payload: string): KeptReview | null {
  const judged = judgedSchema.safeParse(parsePayload(payload));
  if (!judged.success) return null;
  for (const result of judged.data.results) {
    const kept = keptReviewSchema.safeParse(result.review);
    if (kept.success) return kept.data;
  }
  return null;
}

function read(conn: Conn, runId: RunId): Read {
  const rows = conn
    .select({
      kind: events.kind,
      phase: sql<string | null>`json_extract(${events.payload}, '$.phase')`,
      // A phase's entry carries a snapshot of its files, which is not read here.
      payload: sql<
        string | null
      >`CASE WHEN ${events.kind} = ${JUDGED} THEN ${events.payload} END`,
    })
    .from(events)
    .where(
      and(eq(events.runId, runId), inArray(events.kind, [JUDGED, ENTERED]))
    )
    .orderBy(desc(events.seq))
    .limit(MAX_EVENTS_READ)
    .all()
    .reverse();
  const entries = new Map<string, number>();
  const visits = new Map<string, Visit[]>();
  for (const row of rows) {
    if (typeof row.phase !== 'string') continue;
    const entry = entries.get(row.phase) ?? 0;
    if (row.kind === ENTERED) {
      entries.set(row.phase, entry + 1);
      continue;
    }
    const review = row.payload === null ? null : keptIn(row.payload);
    if (review === null) continue;
    const kept = visits.get(row.phase) ?? [];
    if (kept.at(-1)?.entry === entry) kept.pop();
    kept.push({entry, review});
    visits.set(row.phase, kept);
  }
  return {visits, entries};
}

/**
 * The findings kept on visits to this phase before the current one: each id
 * once, with the severity and problem it was first kept with, oldest first.
 */
export function earlierFindings(
  conn: Conn,
  runId: RunId,
  phaseId: string
): KeptFinding[] {
  const {visits, entries} = read(conn, runId);
  const current = entries.get(phaseId) ?? 0;
  const first = new Map<string, KeptFinding>();
  for (const visit of visits.get(phaseId) ?? []) {
    if (visit.entry >= current) continue;
    for (const finding of visit.review.findings) {
      if (!first.has(finding.id)) first.set(finding.id, finding);
    }
  }
  return [...first.values()];
}

export interface EarlierFindings {
  /** At most MAX_EARLIER_SHOWN of them, oldest first. */
  readonly shown: readonly KeptFinding[];
  /** How many there are in all. */
  readonly total: number;
}

export const NO_EARLIER_FINDINGS: EarlierFindings = {shown: [], total: 0};

export function earlierFindingsShown(
  conn: Conn,
  runId: RunId,
  phaseId: string
): EarlierFindings {
  const all = earlierFindings(conn, runId, phaseId);
  return {shown: all.slice(0, MAX_EARLIER_SHOWN), total: all.length};
}

export type FindingEndingStatus = AnswerStatus | 'not answered';

export interface FindingEnding extends KeptFinding {
  readonly phase: string;
  /** What the last later visit that answered it said, or that none did. */
  readonly ending: FindingEndingStatus;
}

function endingOf(id: string, later: readonly Visit[]): FindingEndingStatus {
  for (const visit of [...later].reverse()) {
    const answer = visit.review.answers.find(each => each.id === id);
    if (answer !== undefined) return answer.status;
  }
  return 'not answered';
}

/**
 * Each finding kept on a visit whose review did not approve, once, with how a
 * later visit to the same phase answered it.
 */
export function findingEndings(conn: Conn, runId: RunId): FindingEnding[] {
  const endings: FindingEnding[] = [];
  for (const [phase, kept] of read(conn, runId).visits) {
    const listed = new Set<string>();
    kept.forEach((visit, index) => {
      if (visit.review.approved) return;
      for (const finding of visit.review.findings) {
        if (listed.has(finding.id)) continue;
        listed.add(finding.id);
        endings.push({
          ...finding,
          phase,
          ending: endingOf(finding.id, kept.slice(index + 1)),
        });
      }
    });
  }
  return endings;
}
