import * as path from 'node:path';

import {and, desc, eq, gt, notLike, sql} from 'drizzle-orm';
import {z} from 'zod';

import {LilCaddieError, PROJECT_DIR} from '@lilcaddie/shared';

import {adviceFor} from '../architecture/advice.js';
import {filesOf, partWith} from '../architecture/graph.js';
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
import {approvedNotes, countMapProposals, ruleTexts} from './map_proposals.js';
import {
  checkFingerprint,
  lastRuleCheck,
  lengthsOf,
  projectRules,
  readSource,
  type IndexedSource,
} from './rule_check.js';
import {INDEX_COMMAND} from './wording.js';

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
  const lines = lengthsOf(root, candidates);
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
function lastStandardsJudging(conn: Conn): ViewInput['judging'] {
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
  'indexedAt' | 'notes' | 'waiting' | 'judging' | 'rules'
> {
  readonly source: IndexedSource;
  readonly check: ReturnType<typeof lastRuleCheck>;
}

function readRecord(
  conn: Conn,
  root: string,
  rules: ViewInput['rules']
): RecordedInputs | null {
  const source = readSource(conn, root);
  if (source === null) return null;
  return {
    source,
    rules,
    indexedAt: codeMapStats(conn).refreshedAt,
    notes: approvedNotes(conn, source.graph, ruleTexts(root, rules)),
    waiting: countMapProposals(conn),
    check: lastRuleCheck(conn),
    judging: lastStandardsJudging(conn),
  };
}

/**
 * The architecture of one part, or of the application where none is named. It
 * records nothing and runs nothing of the project's. Where the project has
 * rule packs, it asks git whether the record of approvals is tracked.
 */
export function architectureOf(
  ctx: EngineContext,
  asked = ''
): ArchitectureAnswer {
  const part = parsePart(asked);
  // Before the transaction opens, which would otherwise wait for git.
  const rules = projectRules(ctx);
  // One transaction, so that all it reads from the record is of the same moment.
  const record = ctx.store.db.transaction(tx =>
    readRecord(tx, ctx.root, rules)
  );
  if (record === null) return {state: 'unindexed', command: INDEX_COMMAND};
  const {source, check, ...rest} = record;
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
      check:
        check === null
          ? null
          : {
              ...check,
              outdated:
                check.source !== checkFingerprint(ctx.root, source, rest.rules),
            },
      graph,
      profile,
      part,
      application: profile?.name ?? path.basename(ctx.root),
      lengths: measureLengths(ctx.root, source, part, features),
    }) ?? missing()
  );
}
