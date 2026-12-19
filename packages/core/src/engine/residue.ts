import {and, asc, count, eq, gt, isNotNull, sql} from 'drizzle-orm';
import {z} from 'zod';

import {oneLine, type RunId} from '@lilcaddie/shared';

import {
  evidence,
  gateResults,
  waivers,
  type EvidenceMethod,
  type WaiverScope,
} from '../store/schema.js';
import type {Conn} from '../store/store.js';

/**
 * The checks' residue: what the gates of a run let through without confirming
 * it. A waiver that set a finding aside, and a caveat on a piece of evidence.
 * It is given in answer to a review that states how it was made, so that the
 * reviewer's judgment is on the record before the reviewer is shown it.
 */

/** The kind of evidence a code review is recorded as. */
export const REVIEW_KIND = 'review';

/** The most entries one answer lists; the total is always given. */
export const MAX_RESIDUE_ENTRIES = 50;

/** The most gate results of one run read to find the waivers it used. */
const MAX_GATE_RESULTS_READ = 5_000;

/** The caveat every record made by the session that wrote the work carries. */
export const AUTHOR_CAVEAT =
  'It was made by the session that wrote the work, not by a separate one.';

export type ResidueEntry =
  | {
      readonly type: 'waiver';
      readonly id: string;
      readonly gate: string;
      readonly scope: WaiverScope;
      readonly reason: string;
    }
  | {
      readonly type: 'caveat';
      readonly kind: string;
      readonly caveat: string;
    };

export interface Residue {
  /** At most MAX_RESIDUE_ENTRIES of them: waivers first, then caveats, oldest first. */
  readonly entries: readonly ResidueEntry[];
  /** How many there are in all. */
  readonly total: number;
}

/** The caveat a record of this method carries, or null when it carries none. */
export function caveatOf(method: EvidenceMethod | undefined): string | null {
  return method === 'author' ? AUTHOR_CAVEAT : null;
}

const usedSchema = z.object({waivers: z.array(z.string()).optional()});

/** The ids of the waivers a gate result's stored evidence names; none where the evidence was cut or names none. */
export function waiverIdsIn(evidence: string): string[] {
  let stored: unknown;
  try {
    stored = JSON.parse(evidence);
  } catch {
    // Evidence that was cut to length is no longer JSON, and names no waiver that can be read.
    return [];
  }
  const parsed = usedSchema.safeParse(stored);
  return parsed.success ? (parsed.data.waivers ?? []) : [];
}

/** The ids of the waivers any judging of this run set a finding aside under. */
function waiversUsed(conn: Conn, runId: RunId): string[] {
  const rows = conn
    .select({evidence: gateResults.evidence})
    .from(gateResults)
    .where(eq(gateResults.runId, runId))
    .orderBy(asc(gateResults.id))
    .limit(MAX_GATE_RESULTS_READ)
    .all();
  const used = new Set<string>();
  for (const row of rows) {
    for (const id of waiverIdsIn(row.evidence)) used.add(id);
  }
  return [...used];
}

/** What the checks of a run let through: the waivers they used, and the caveats on its evidence. */
export function checksResidue(conn: Conn, runId: RunId): Residue {
  const waived = waiversUsed(conn, runId)
    .flatMap(id => {
      const waiver = conn
        .select({
          id: waivers.id,
          gate: waivers.gate,
          scope: waivers.scope,
          reason: waivers.reason,
          seq: waivers.eventSeq,
        })
        .from(waivers)
        .where(sql`${waivers.id} = ${id}`)
        .get();
      return waiver === undefined ? [] : [waiver];
    })
    .sort((a, b) => a.seq - b.seq);
  const withCaveat = and(eq(evidence.runId, runId), isNotNull(evidence.weak));
  const caveats =
    conn.select({n: count()}).from(evidence).where(withCaveat).get()?.n ?? 0;
  const entries: ResidueEntry[] = waived
    .slice(0, MAX_RESIDUE_ENTRIES)
    .map(({seq: _seq, ...waiver}) => ({type: 'waiver', ...waiver}));
  const room = MAX_RESIDUE_ENTRIES - entries.length;
  if (room > 0 && caveats > 0) {
    const rows = conn
      .select({kind: evidence.kind, weak: evidence.weak})
      .from(evidence)
      .where(withCaveat)
      .orderBy(asc(evidence.id))
      .limit(room)
      .all();
    for (const row of rows) {
      if (row.weak === null) continue;
      entries.push({type: 'caveat', kind: row.kind, caveat: row.weak});
    }
  }
  return {entries, total: waived.length + caveats};
}

/**
 * Whether the residue has already answered a record in this visit to the
 * phase: an earlier review that stated its method, recorded since the phase
 * was entered. It is the one ordering lilcaddie can state; what else a session
 * read, it does not know.
 */
export function residueShownThisVisit(
  conn: Conn,
  runId: RunId,
  enteredSeq: number
): boolean {
  return (
    conn
      .select({id: evidence.id})
      .from(evidence)
      .where(
        and(
          eq(evidence.runId, runId),
          eq(evidence.kind, REVIEW_KIND),
          isNotNull(evidence.method),
          gt(evidence.eventSeq, enteredSeq)
        )
      )
      .limit(1)
      .get() !== undefined
  );
}

/**
 * The residue as the lines an answer prints; none for a record that was given
 * no residue. A waiver's reason is an agent's text and these lines reach a
 * person's terminal, so every stored value goes through `oneLine`, which
 * drops control characters and keeps an entry to its line.
 */
export function residueLines(residue: Residue | null): string[] {
  if (residue === null) return [];
  if (residue.total === 0) {
    return [
      'The checks set nothing aside in this run, and no evidence recorded before this carries a caveat.',
    ];
  }
  const more = residue.total - residue.entries.length;
  return [
    `What the checks let through in this run (${residue.total}):`,
    ...residue.entries.map(entry =>
      entry.type === 'waiver'
        ? `- waiver ${oneLine(entry.id)} on gate "${oneLine(entry.gate)}" (${entry.scope}): ${oneLine(entry.reason)}`
        : `- caveat on "${oneLine(entry.kind)}" evidence: ${oneLine(entry.caveat)}`
    ),
    ...(more > 0 ? [`… and ${more} more.`] : []),
    'Give this list to whoever made the review. If an entry changes a finding, have the review corrected and record it again.',
  ];
}

/** How a record was made, in words a report or an answer can print. */
export function madeBy(method: EvidenceMethod): string {
  return method === 'author'
    ? 'made by the session that wrote the work'
    : 'made by a separate session';
}

/** What recording a piece of evidence is answered with, as lines: the tool and the command print the same. */
export function evidenceAddedLines(
  kind: string,
  added: {
    readonly id: number;
    readonly method: EvidenceMethod | null;
    readonly residue: Residue | null;
  }
): string[] {
  if (added.method === null)
    return [`Recorded "${kind}" evidence #${added.id}.`];
  const first = `Recorded "${kind}" evidence #${added.id}, ${madeBy(added.method)}.`;
  return [
    added.method === 'author'
      ? `${first} It carries a caveat wherever it is shown, and a gate may refuse it.`
      : first,
    ...residueLines(added.residue),
  ];
}
