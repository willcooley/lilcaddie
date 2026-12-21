import {
  and,
  asc,
  eq,
  getTableColumns,
  getTableName,
  gt,
  inArray,
  or,
  sql,
} from 'drizzle-orm';
import type {AnySQLiteColumn, SQLiteTable} from 'drizzle-orm/sqlite-core';
import {z} from 'zod';

import {LilCaddieError, canonicalJson} from '@lilcaddie/shared';

import {parsePayload, type EventKind} from '../store/ledger.js';
import {
  EVIDENCE_METHODS,
  EVIDENCE_SOURCES,
  SIGNOFF_KINDS,
  WAIVER_SCOPES,
  WAIVER_STATES,
  approvals,
  breakGlass,
  events,
  evidence,
  gateResults,
  outputs,
  standardSignoffs,
  waivers,
  type SignoffState,
} from '../store/schema.js';
import type {Conn} from '../store/store.js';

/**
 * What the rows of seven tables should hold, worked out from the ledger's
 * events alone, and where the stored rows differ. The store is only read.
 */

/** The tables whose rows are rebuilt, by the names the store gives them. */
export const REBUILT_TABLES = [
  'evidence',
  'outputs',
  'approvals',
  'waivers',
  'gate_results',
  'break_glass',
  'standard_signoffs',
] as const;
export type RebuiltTable = (typeof REBUILT_TABLES)[number];

/** How many events, and how many stored rows, are read at a time. */
const PAGE = 1_000;

/** The most differing rows one comparison lists; the total is always given. */
const MAX_DIFFERENCES_LISTED = 50;

/** An event as a row is rebuilt from it. */
interface StatedEvent {
  readonly seq: number;
  readonly runId: string | null;
  readonly kind: string;
  readonly actor: string;
  readonly createdAt: string;
  readonly payload: unknown;
}

type Fields = Readonly<Record<string, unknown>>;

/** A row as its events state it. Its fields are named as the table's row type names them. */
interface RebuiltRow {
  /** The event that wrote the row. */
  readonly eventSeq: number;
  readonly fields: Fields;
}

type Rebuildable = SQLiteTable & {
  readonly id: AnySQLiteColumn;
  readonly eventSeq: AnySQLiteColumn;
};

interface Amendment {
  readonly kinds: readonly EventKind[];
  /** The `id` of the row a later event changes, and what it changes in it. */
  readonly amend: (event: StatedEvent) => {
    readonly id: string;
    readonly fields: Fields;
  };
}

interface TableSpec {
  readonly table: Rebuildable;
  /** The kind of event that writes rows of the table. */
  readonly kind: EventKind;
  /** The columns no event carries, as the store names them. */
  readonly notComparable: readonly string[];
  /** The rows one event writes, in the order it writes them. */
  readonly rebuild: (event: StatedEvent) => readonly Fields[];
  readonly amendedBy?: Amendment;
}

/** The column every row keeps its event in: how a row is matched, so never a field that differs on its own. */
type Link = 'eventSeq';

/**
 * States how a table is rebuilt. Every column must be accounted for: given by
 * the store (`given`), carried by no event (`unstated`), or returned by
 * `rebuild`; leaving one out does not compile.
 */
function tableSpec<
  T extends Rebuildable,
  G extends keyof T['$inferSelect'],
  U extends keyof T['$inferSelect'],
>(spec: {
  readonly table: T;
  readonly kind: EventKind;
  readonly given: readonly G[];
  readonly unstated: readonly U[];
  readonly rebuild: (
    event: StatedEvent
  ) => ReadonlyArray<
    Readonly<Record<Exclude<keyof T['$inferSelect'], G | U | Link>, unknown>>
  >;
  readonly amendedBy?: Amendment;
}): TableSpec {
  return {
    table: spec.table,
    kind: spec.kind,
    notComparable: spec.unstated.map(field =>
      columnName(spec.table, String(field))
    ),
    rebuild: spec.rebuild,
    ...(spec.amendedBy === undefined ? {} : {amendedBy: spec.amendedBy}),
  };
}

function columnName(table: SQLiteTable, field: string): string {
  const columns: Readonly<Record<string, AnySQLiteColumn | undefined>> =
    getTableColumns(table);
  const column = columns[field];
  if (column === undefined) {
    throw new LilCaddieError(`A rebuilt row names a field "${field}".`, {
      code: 'E_INVARIANT',
      hint: 'Its table has no such column. This is a fault in lilcaddie: report it.',
    });
  }
  return column.name;
}

/** The refusal of an event whose payload does not state what its rows are rebuilt from. */
function notStated(
  event: Pick<StatedEvent, 'seq' | 'kind'>,
  missing: string,
  cause: unknown
): LilCaddieError {
  return new LilCaddieError(
    `Event #${event.seq} (${event.kind}) does not state what its rows are rebuilt from: ${missing}.`,
    {
      code: 'E_STORE',
      hint: 'No row can be compared with it. Run `lilcaddie ledger verify` to see whether the ledger was edited.',
      cause,
    }
  );
}

/** Reads what an event states, refusing one that does not state what its kind always does. */
function stated<T>(schema: z.ZodType<T>, event: StatedEvent): T {
  const parsed = schema.safeParse(event.payload);
  if (parsed.success) return parsed.data;
  const fields = parsed.error.issues
    .map(issue => issue.path.join('.') || 'payload')
    .join(', ');
  throw notStated(event, fields, parsed.error);
}

/** The stored payload of an event, refusing one that is not JSON. */
function storedPayload(
  event: Pick<StatedEvent, 'seq' | 'kind'> & {readonly payload: string}
): unknown {
  try {
    return parsePayload(event.payload);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw notStated(event, 'its payload is not JSON', error);
  }
}

const evidenceAddedSchema = z.object({
  phase: z.string(),
  kind: z.string(),
  summary: z.string(),
  data: z.string().nullable(),
  // A record that states no source is kept with the column's own default.
  source: z
    .enum(EVIDENCE_SOURCES)
    .default(z.enum(EVIDENCE_SOURCES).parse(evidence.source.default)),
  command: z.string().nullable().default(null),
  exitCode: z.number().int().nullable().default(null),
  fingerprint: z.string().nullable().default(null),
  weak: z.string().nullable().default(null),
  method: z.enum(EVIDENCE_METHODS).nullable().default(null),
  residueShown: z.number().int().nullable().default(null),
  afterResidue: z.boolean().nullable().default(null),
});

const outputSetSchema = z.object({
  loop: z.string(),
  phase: z.string(),
  key: z.string(),
  value: z.unknown(),
});

const approvalGrantedSchema = z.object({
  phase: z.string(),
  note: z.string().nullable(),
  by: z.string(),
});

const waiverRecordedSchema = z.object({
  id: z.string(),
  gate: z.string(),
  scope: z.enum(WAIVER_SCOPES),
  rule: z.string().nullable(),
  file: z.string().nullable(),
  text: z.string().nullable(),
  path: z.string().nullable(),
  reason: z.string(),
  agent: z.boolean(),
  state: z.enum(WAIVER_STATES),
});

const waiverSettledSchema = z.object({
  id: z.string(),
  to: z.enum(WAIVER_STATES),
});

const gatesEvaluatedSchema = z.object({
  phase: z.string(),
  results: z.array(
    z.object({
      gate: z.string(),
      pass: z.boolean(),
      evaluated: z.boolean(),
      enforced: z.boolean(),
    })
  ),
});

const breakGlassSchema = z.object({
  reason: z.string(),
  by: z.string(),
  paths: z.array(z.string()),
  expiresAt: z.string(),
});

const signoffSchema = z.object({
  id: z.string(),
  kind: z.enum(SIGNOFF_KINDS),
  subject: z.string(),
  hash: z.string().nullable(),
  reason: z.string(),
});

const signoffRevokedSchema = z.object({id: z.string()});

const SPECS: Readonly<Record<RebuiltTable, TableSpec>> = {
  evidence: tableSpec({
    table: evidence,
    kind: 'evidence.added',
    given: ['id'],
    unstated: [],
    rebuild: event => [
      {
        runId: event.runId,
        ...stated(evidenceAddedSchema, event),
        createdAt: event.createdAt,
      },
    ],
  }),
  outputs: tableSpec({
    table: outputs,
    kind: 'output.set',
    given: ['id'],
    unstated: [],
    rebuild: event => {
      const set = stated(outputSetSchema, event);
      return [
        {
          runId: event.runId,
          loop: set.loop,
          phase: set.phase,
          key: set.key,
          value: canonicalJson(set.value),
          createdAt: event.createdAt,
        },
      ];
    },
  }),
  approvals: tableSpec({
    table: approvals,
    kind: 'approval.granted',
    given: ['id'],
    unstated: [],
    rebuild: event => [
      {
        runId: event.runId,
        ...stated(approvalGrantedSchema, event),
        // No approval names a target, so a row that holds one differs.
        target: null,
        createdAt: event.createdAt,
      },
    ],
  }),
  waivers: tableSpec({
    table: waivers,
    kind: 'waiver.recorded',
    given: [],
    unstated: [],
    rebuild: event => [
      {
        ...stated(waiverRecordedSchema, event),
        by: event.actor,
        runId: event.runId,
        settledBy: null,
        settledAt: null,
        createdAt: event.createdAt,
      },
    ],
    amendedBy: {
      kinds: ['waiver.confirmed', 'waiver.refused', 'waiver.revoked'],
      amend: event => {
        const settled = stated(waiverSettledSchema, event);
        return {
          id: settled.id,
          fields: {
            state: settled.to,
            settledBy: event.actor,
            settledAt: event.createdAt,
          },
        };
      },
    },
  }),
  gate_results: tableSpec({
    table: gateResults,
    kind: 'gates.evaluated',
    given: ['id'],
    unstated: ['attempt', 'message', 'evidence'],
    rebuild: event => {
      const judged = stated(gatesEvaluatedSchema, event);
      return judged.results.map(result => ({
        runId: event.runId,
        phase: judged.phase,
        ...result,
        createdAt: event.createdAt,
      }));
    },
  }),
  break_glass: tableSpec({
    table: breakGlass,
    kind: 'invariant.break-glass',
    given: ['id'],
    unstated: [],
    rebuild: event => {
      const broken = stated(breakGlassSchema, event);
      return [
        {
          runId: event.runId,
          reason: broken.reason,
          by: broken.by,
          paths: canonicalJson(broken.paths),
          expiresAt: broken.expiresAt,
          createdAt: event.createdAt,
        },
      ];
    },
  }),
  standard_signoffs: tableSpec({
    table: standardSignoffs,
    kind: 'standards.signed',
    given: [],
    unstated: [],
    rebuild: event => [
      {
        ...stated(signoffSchema, event),
        runId: event.runId,
        by: event.actor,
        state: 'in-force' satisfies SignoffState,
        revokedBy: null,
        revokedAt: null,
        createdAt: event.createdAt,
      },
    ],
    amendedBy: {
      kinds: ['standards.revoked'],
      amend: event => ({
        id: stated(signoffRevokedSchema, event).id,
        fields: {
          state: 'revoked' satisfies SignoffState,
          revokedBy: event.actor,
          revokedAt: event.createdAt,
        },
      }),
    },
  }),
};

/** One page of the events of these kinds after `after`, oldest first, each read once. */
function eventsAfter(
  conn: Conn,
  kinds: readonly EventKind[],
  after: number,
  ofRows?: readonly string[]
): StatedEvent[] {
  return conn
    .select({
      seq: events.seq,
      runId: events.runId,
      kind: events.kind,
      actor: events.actor,
      createdAt: events.createdAt,
      payload: events.payload,
    })
    .from(events)
    .where(
      and(
        inArray(events.kind, [...kinds]),
        gt(events.seq, after),
        ofRows === undefined
          ? undefined
          : inArray(sql`json_extract(${events.payload}, '$.id')`, [...ofRows])
      )
    )
    .orderBy(asc(events.seq))
    .limit(PAGE)
    .all()
    .map(row => ({...row, payload: storedPayload(row)}));
}

/** The id a row's event gives it, where the event and not the store gives it one. */
function rebuiltId(row: RebuiltRow): string | undefined {
  const id = row.fields['id'];
  return typeof id === 'string' ? id : undefined;
}

/** The rows as the later events that change them leave them. */
function amended(
  conn: Conn,
  amendment: Amendment,
  rows: readonly RebuiltRow[]
): RebuiltRow[] {
  const byId = new Map<string, RebuiltRow>();
  for (const row of rows) {
    const id = rebuiltId(row);
    if (id !== undefined) byId.set(id, row);
  }
  let after = 0;
  for (;;) {
    const page = eventsAfter(conn, amendment.kinds, after, [...byId.keys()]);
    for (const event of page) {
      const change = amendment.amend(event);
      const row = byId.get(change.id);
      if (row !== undefined) {
        byId.set(change.id, {
          eventSeq: row.eventSeq,
          fields: {...row.fields, ...change.fields},
        });
      }
    }
    const last = page.at(-1);
    if (page.length < PAGE || last === undefined) break;
    after = last.seq;
  }
  return rows.map(row => {
    const id = rebuiltId(row);
    return (id === undefined ? undefined : byId.get(id)) ?? row;
  });
}

/**
 * The rows a table should hold, from the events alone: one page of rows for
 * each page of the events that write them, in the order they were written.
 */
function* rebuildRows(
  conn: Conn,
  table: RebuiltTable
): Generator<readonly RebuiltRow[], void> {
  const spec = SPECS[table];
  let after = 0;
  for (;;) {
    const page = eventsAfter(conn, [spec.kind], after);
    const rows = page.flatMap(event =>
      spec.rebuild(event).map(fields => ({eventSeq: event.seq, fields}))
    );
    yield spec.amendedBy === undefined
      ? rows
      : amended(conn, spec.amendedBy, rows);
    const last = page.at(-1);
    if (page.length < PAGE || last === undefined) return;
    after = last.seq;
  }
}

interface StoredRow {
  readonly id: number | string;
  readonly eventSeq: number;
  readonly fields: Fields;
}

const storedKeySchema = z.object({
  id: z.union([z.number(), z.string()]),
  eventSeq: z.number().int(),
});

/** The key a stored row is paged and matched by, refusing a row that does not hold one. */
function storedKey(
  table: Rebuildable,
  fields: Fields
): z.infer<typeof storedKeySchema> {
  const key = storedKeySchema.safeParse(fields);
  if (key.success) return key.data;
  throw new LilCaddieError(
    `A stored row of ${getTableName(table)} has no readable id or ${columnName(table, 'eventSeq' satisfies Link)}.`,
    {
      code: 'E_STORE',
      hint: 'The store was edited outside lilcaddie, so no row of the table can be compared with its events. Run `lilcaddie ledger verify` to see whether the ledger was edited too.',
      cause: key.error,
    }
  );
}

/** The stored rows of a table, in the order of the events that wrote them, read a page at a time. */
function* storedRows(conn: Conn, table: Rebuildable): Generator<StoredRow> {
  let last: StoredRow | undefined;
  for (;;) {
    const page: Fields[] = conn
      .select()
      .from(table)
      .where(
        last === undefined
          ? undefined
          : or(
              gt(table.eventSeq, last.eventSeq),
              and(eq(table.eventSeq, last.eventSeq), gt(table.id, last.id))
            )
      )
      .orderBy(asc(table.eventSeq), asc(table.id))
      .limit(PAGE)
      .all();
    for (const fields of page) {
      last = {...storedKey(table, fields), fields};
      yield last;
    }
    if (page.length < PAGE) return;
  }
}

function* each<T>(pages: Iterable<readonly T[]>): Generator<T> {
  for (const page of pages) yield* page;
}

/**
 * A stored row that does not hold what its events state, or a row its events
 * state that is not stored.
 */
export type RowDifference =
  | {
      readonly stored: true;
      readonly id: number | string;
      /** The columns that differ, as the store names them. */
      readonly fields: readonly string[];
    }
  | {
      readonly stored: false;
      /** The event that states the row. */
      readonly eventSeq: number;
      /** Null where the store, not the event, gives a row its id. */
      readonly id: string | null;
    };

interface TableComparison {
  readonly table: RebuiltTable;
  /** How many rows were compared: every stored row, and every row the events state with no stored row. */
  readonly compared: number;
  /** How many of them differ. */
  readonly differing: number;
  /** At most MAX_DIFFERENCES_LISTED of them, oldest first. */
  readonly differences: readonly RowDifference[];
  /** The columns left out because no event carries them; the table is "not comparable" in these. */
  readonly notComparable: readonly string[];
}

/**
 * Compares every stored row of a table with the row its events state. A
 * stored row whose event states no such row differs in the column that names
 * the event; a row the events state that is not stored differs as a whole.
 */
export function rowDifferences(
  conn: Conn,
  table: RebuiltTable
): TableComparison {
  const spec = SPECS[table];
  const link = columnName(spec.table, 'eventSeq' satisfies Link);
  const rebuilt = each(rebuildRows(conn, table));
  let next = rebuilt.next();
  const differences: RowDifference[] = [];
  let compared = 0;
  let differing = 0;
  const differs = (difference: RowDifference): void => {
    differing++;
    if (differences.length < MAX_DIFFERENCES_LISTED) {
      differences.push(difference);
    }
  };
  const notStored = (row: RebuiltRow): void => {
    compared++;
    differs({
      stored: false,
      eventSeq: row.eventSeq,
      id: rebuiltId(row) ?? null,
    });
  };
  for (const stored of storedRows(conn, spec.table)) {
    while (!next.done && next.value.eventSeq < stored.eventSeq) {
      notStored(next.value);
      next = rebuilt.next();
    }
    compared++;
    let fields: string[];
    if (next.done || next.value.eventSeq !== stored.eventSeq) {
      fields = [link];
    } else {
      fields = Object.entries(next.value.fields)
        .filter(([field, value]) => stored.fields[field] !== value)
        .map(([field]) => columnName(spec.table, field));
      next = rebuilt.next();
    }
    if (fields.length > 0) differs({stored: true, id: stored.id, fields});
  }
  for (; !next.done; next = rebuilt.next()) notStored(next.value);
  return {
    table,
    compared,
    differing,
    differences,
    notComparable: spec.notComparable,
  };
}
