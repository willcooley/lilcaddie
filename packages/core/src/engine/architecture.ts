import * as fs from 'node:fs';
import * as path from 'node:path';

import {and, desc, eq, gt, notLike, sql} from 'drizzle-orm';
import {z} from 'zod';

import {LilCaddieError, PROJECT_DIR, isInside, sha256} from '@lilcaddie/shared';

import {adviceFor} from '../architecture/advice.js';
import {filesOf, partWith, type SourceFile} from '../architecture/graph.js';
import {parsePart, type PartRef} from '../architecture/parts.js';
import {
  architectureView,
  closestTo,
  type ApprovedNotes,
  type ArchitectureAnswer,
  type ViewInput,
} from '../architecture/view.js';
import {codeMapStats} from '../codemap/codemap.js';
import {standardsRecordSchema} from '../standards/record.js';
import {events, gateResults, indexedFiles} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import type {EngineContext} from './context.js';
import {approvedNotes, countMapProposals} from './map_proposals.js';
import {
  fingerprintOf,
  lastRuleCheck,
  projectRules,
  readSource,
  type IndexedSource,
} from './rule_check.js';
import {INDEX_COMMAND} from './wording.js';

const MAX_MEASURED_BYTES = 1024 * 1024;
/** As many as the code map indexes. */
const MAX_KEPT_LENGTHS = 50_000;
const NEWLINE = 0x0a;

/** The lengths of files in lines, by the hash of their content. */
const keptLengths = new Map<string, number>();

function keepLength(hash: string, lines: number): void {
  if (keptLengths.size >= MAX_KEPT_LENGTHS) {
    const [oldest] = keptLengths.keys();
    if (oldest !== undefined) keptLengths.delete(oldest);
  }
  keptLengths.set(hash, lines);
}

function linesIn(bytes: Buffer): number {
  let lines = 0;
  let from = 0;
  for (;;) {
    const at = bytes.indexOf(NEWLINE, from);
    if (at === -1) break;
    lines += 1;
    from = at + 1;
  }
  return from < bytes.length ? lines + 1 : lines;
}

/** How many lines a file has on disk, or null where it cannot be measured. */
function lengthOf(root: string, file: SourceFile): number | null {
  const kept = keptLengths.get(file.sha256);
  if (kept !== undefined) return kept;
  const absolute = path.join(root, file.path);
  let bytes: Buffer;
  try {
    // Not followed where it is a link: a link could lead out of the repository.
    const stat = fs.lstatSync(absolute);
    if (!stat.isFile() || stat.size > MAX_MEASURED_BYTES) return null;
    bytes = fs.readFileSync(absolute);
  } catch {
    // Gone or locked since it was indexed: the caller then does not say that no file is too long.
    return null;
  }
  const lines = linesIn(bytes);
  if (sha256(bytes) === file.sha256) keepLength(file.sha256, lines);
  return lines;
}

/** The lengths of the files of a part that could be too long for the advice. */
function measureLengths(
  root: string,
  {graph}: IndexedSource,
  part: PartRef,
  features: ApprovedNotes['features']
): ViewInput['lengths'] {
  // A file has at most as many lines as bytes, so one whose size is no concern is not read.
  const sizes = new Map([...graph.files].map(([file, {size}]) => [file, size]));
  const candidates = adviceFor(graph, part, sizes, features).advice.flatMap(
    ({check, part: id}) => {
      const source = graph.files.get(partWith(id).name);
      return check === 'long-file' && source !== undefined ? [source] : [];
    }
  );
  const lines = new Map<string, number>();
  const insideRoot = new Map<string, boolean>();
  for (const source of candidates) {
    const folder = path.dirname(path.join(root, source.path));
    const inside =
      insideRoot.get(folder) ?? (folder === root || isInside(root, folder));
    insideRoot.set(folder, inside);
    const length = inside ? lengthOf(root, source) : null;
    if (length !== null) lines.set(source.path, length);
  }
  return {lines, complete: lines.size === candidates.length};
}

/** Whether the index has seen the application's source change after an event. A file that went leaves only a count, which may be of another file. */
function sourceChangedAfter(conn: Conn, seq: number): boolean {
  const changed = conn
    .select({path: indexedFiles.path})
    .from(indexedFiles)
    .where(
      and(
        gt(indexedFiles.eventSeq, seq),
        notLike(indexedFiles.path, `${PROJECT_DIR}/%`)
      )
    )
    .limit(1)
    .get();
  if (changed !== undefined) return true;
  const removed = conn
    .select({seq: events.seq})
    .from(events)
    .where(
      and(
        eq(events.kind, 'index.refreshed'),
        gt(events.seq, seq),
        sql`json_extract(${events.payload}, '$.removed') > 0`
      )
    )
    .limit(1)
    .get();
  return removed !== undefined;
}

const enforcedSchema = z.object({
  standards: standardsRecordSchema.required({results: true}),
});

/** The result of each control in the newest judging of a standards gate that checked them, passed or failed, in any run. */
export function lastStandardsJudging(conn: Conn): ViewInput['judging'] {
  // Evidence that was cut to size is no longer JSON.
  const stage = sql`CASE WHEN instr(${gateResults.evidence}, '"standards"') > 0 AND json_valid(${gateResults.evidence}) THEN json_extract(${gateResults.evidence}, '$.standards.stage') END`;
  const last = conn
    .select({evidence: gateResults.evidence, seq: gateResults.eventSeq})
    .from(gateResults)
    .where(sql`${stage} = 'enforce'`)
    .orderBy(desc(gateResults.id))
    .limit(1)
    .get();
  if (last === undefined) return null;
  const found = enforcedSchema.safeParse(JSON.parse(last.evidence));
  if (!found.success) {
    throw new LilCaddieError(
      'What the last standards gate found cannot be read from the record.',
      {
        code: 'E_INVARIANT',
        hint: 'A newer lilcaddie may have written it: use that one. The next judging of a standards gate also replaces it.',
      }
    );
  }
  return {
    results: new Map(
      found.data.standards.results.map(({control, status}) => [control, status])
    ),
    outdated: sourceChangedAfter(conn, last.seq),
  };
}

interface RecordedInputs extends Pick<
  ViewInput,
  'indexedAt' | 'notes' | 'waiting' | 'check' | 'judging'
> {
  readonly source: IndexedSource;
}

function readRecord(conn: Conn): RecordedInputs | null {
  const source = readSource(conn);
  if (source === null) return null;
  const check = lastRuleCheck(conn);
  return {
    source,
    indexedAt: codeMapStats(conn).refreshedAt,
    notes: approvedNotes(conn, source.graph),
    waiting: countMapProposals(conn),
    check:
      check === null
        ? null
        : {...check, outdated: check.source !== fingerprintOf(source.graph)},
    judging: lastStandardsJudging(conn),
  };
}

/** The architecture of one part, or of the application where none is named. It runs nothing and records nothing. */
export function architectureOf(
  ctx: EngineContext,
  asked = ''
): ArchitectureAnswer {
  const part = parsePart(asked);
  // One transaction, so that everything shown is of the same moment.
  const record = ctx.store.db.transaction(readRecord);
  if (record === null) return {state: 'unindexed', command: INDEX_COMMAND};
  const {source, ...rest} = record;
  const {graph, profile} = source;
  const {features} = rest.notes;
  const missing = (): ArchitectureAnswer => ({
    state: 'missing',
    asked,
    closest: closestTo(asked, graph, features),
  });
  if (part === null || filesOf(graph, part, features) === null) {
    return missing();
  }
  return (
    architectureView({
      ...rest,
      graph,
      profile,
      part,
      application: profile?.name ?? path.basename(ctx.root),
      rules: projectRules(ctx),
      lengths: measureLengths(ctx.root, source, part, features),
    }) ?? missing()
  );
}
