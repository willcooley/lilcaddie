import {asc, eq, inArray} from 'drizzle-orm';

import {
  LilCaddieError,
  compileGlob,
  globsOverlap,
  nowIso,
  toPosix,
  truncate,
  withoutSecrets,
} from '@lilcaddie/shared';

import {appendEvent} from '../store/ledger.js';
import {fileReservations, type FileReservationRow} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

export const RESERVATION_MINUTES = 60;
export const MAX_RESERVATION_MINUTES = 24 * 60;
export const MAX_RESERVED_GLOBS = 32;
export const MAX_RESERVATIONS = 200;
const MAX_GLOB_CHARS = 300;
const MAX_NOTE_CHARS = 500;

export interface FileReservation {
  readonly id: number;
  readonly glob: string;
  readonly agent: string;
  readonly note: string | null;
  readonly reservedAt: string;
  readonly expires: string;
}

function toReservation(row: FileReservationRow): FileReservation {
  return {
    id: row.id,
    glob: row.glob,
    agent: row.agent,
    note: row.note,
    reservedAt: row.reservedAt,
    expires: row.expires,
  };
}

export function liveReservations(conn: Conn): FileReservation[] {
  const now = Date.parse(nowIso());
  return conn
    .select()
    .from(fileReservations)
    .orderBy(asc(fileReservations.id))
    .all()
    .filter(row => Date.parse(row.expires) > now)
    .map(toReservation);
}

/** Whether one path could be covered by both globs; a glob that cannot be read counts as overlapping. */
function overlaps(first: string, second: string): boolean {
  try {
    return globsOverlap(first, second, {
      ignoreCase: process.platform === 'win32',
    });
  } catch {
    return true;
  }
}

function covers(glob: string, file: string): boolean {
  try {
    return compileGlob(glob, {
      ignoreCase: process.platform === 'win32',
    }).test(file);
  } catch {
    return false;
  }
}

export function reservedByOther(
  conn: Conn,
  file: string,
  agent: string
): FileReservation | null {
  const relative = toPosix(file).replace(/^\.\//, '');
  const first = liveReservations(conn).find(reservation =>
    covers(reservation.glob, relative)
  );
  return first === undefined || first.agent === agent ? null : first;
}

export interface ReserveInput {
  readonly globs: readonly string[];
  readonly minutes?: number | undefined;
  readonly note?: string | undefined;
}

function normalGlob(glob: string): string {
  return toPosix(glob.trim()).replace(/^\.\//, '');
}

function checkedGlobs(globs: readonly string[]): string[] {
  const wanted = [...new Set(globs.map(normalGlob))];
  if (wanted.length === 0 || wanted.length > MAX_RESERVED_GLOBS) {
    throw new LilCaddieError(
      `A reservation names 1 to ${MAX_RESERVED_GLOBS} globs; ${wanted.length} were given.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Name the files you are about to change, e.g. "src/billing/**".',
      }
    );
  }
  for (const glob of wanted) {
    const outside =
      glob === '' ||
      glob.length > MAX_GLOB_CHARS ||
      glob.startsWith('/') ||
      /^[a-zA-Z]:/.test(glob) ||
      glob.split('/').includes('..');
    if (outside) {
      throw new LilCaddieError(
        `"${glob}" is not a glob that can be reserved.`,
        {
          code: 'E_INVALID_INPUT',
          hint: `Give a path or glob inside the repository, relative to its root, at most ${MAX_GLOB_CHARS} characters: "src/billing/**", "README.md".`,
        }
      );
    }
    compileGlob(glob);
  }
  return wanted;
}

export function reserveFiles(
  tx: Tx,
  context: {readonly actor: string; readonly agent: string},
  input: ReserveInput
): FileReservation[] {
  const globs = checkedGlobs(input.globs);
  const minutes = input.minutes ?? RESERVATION_MINUTES;
  if (
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > MAX_RESERVATION_MINUTES
  ) {
    throw new LilCaddieError(`${minutes} is not a number of minutes to hold.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give a whole number from 1 to ${MAX_RESERVATION_MINUTES}.`,
    });
  }
  const now = nowIso();
  const stale = tx
    .select()
    .from(fileReservations)
    .all()
    .filter(row => Date.parse(row.expires) <= Date.parse(now));
  if (stale.length > 0) {
    appendEvent(tx, {
      kind: 'files.released',
      actor: context.actor,
      payload: {
        agent: null,
        globs: stale.map(row => row.glob),
        note: 'The reservations ran out.',
      },
    });
    tx.delete(fileReservations)
      .where(
        inArray(
          fileReservations.id,
          stale.map(row => row.id)
        )
      )
      .run();
  }
  const live = tx.select().from(fileReservations).all();
  let clash: {readonly glob: string; readonly held: FileReservationRow} | null =
    null;
  for (const row of live) {
    if (row.agent === context.agent) continue;
    const glob = globs.find(wanted => overlaps(wanted, row.glob));
    if (glob !== undefined) {
      clash = {glob, held: row};
      break;
    }
  }
  if (clash !== null) {
    const {glob, held: taken} = clash;
    const over = glob === taken.glob ? '' : `"${glob}" overlaps `;
    throw new LilCaddieError(
      `${over}"${taken.glob}", which is reserved by ${taken.agent} until ${taken.expires}. Nothing was reserved.`,
      {
        code: 'E_LEASED',
        hint: 'Work on other files, or ask that agent with agent_send. It runs out by itself; a person can end it with `lilcaddie files release`.',
      }
    );
  }
  const mine = live.filter(row => row.agent === context.agent);
  const fresh = globs.filter(glob => !mine.some(row => row.glob === glob));
  if (live.length + fresh.length > MAX_RESERVATIONS) {
    throw new LilCaddieError(
      `This record already holds ${live.length} reservations, and ${MAX_RESERVATIONS} is the most.`,
      {
        code: 'E_LEASED',
        hint: 'Release what is no longer being worked on, or reserve fewer, wider globs.',
      }
    );
  }
  const note =
    input.note === undefined || input.note.trim() === ''
      ? null
      : truncate(withoutSecrets(input.note), MAX_NOTE_CHARS);
  const expires = new Date(Date.parse(now) + minutes * 60_000).toISOString();
  const event = appendEvent(tx, {
    kind: 'files.reserved',
    actor: context.actor,
    payload: {agent: context.agent, globs, expires, note},
  });
  for (const glob of globs) {
    const kept = mine.find(row => row.glob === glob);
    if (kept === undefined) {
      tx.insert(fileReservations)
        .values({
          glob,
          agent: context.agent,
          note,
          reservedAt: now,
          expires,
          eventSeq: event.seq,
        })
        .run();
    } else {
      tx.update(fileReservations)
        .set({expires, note: note ?? kept.note, eventSeq: event.seq})
        .where(eq(fileReservations.id, kept.id))
        .run();
    }
  }
  return tx
    .select()
    .from(fileReservations)
    .orderBy(asc(fileReservations.id))
    .all()
    .filter(row => row.agent === context.agent && globs.includes(row.glob))
    .map(toReservation);
}

export function releaseFiles(
  tx: Tx,
  context: {
    readonly actor: string;
    readonly agent: string | null;
    readonly note?: string | undefined;
  },
  globs?: readonly string[]
): FileReservation[] {
  const wanted = globs?.map(normalGlob);
  const ended = tx
    .select()
    .from(fileReservations)
    .orderBy(asc(fileReservations.id))
    .all()
    .filter(
      row =>
        (context.agent === null || row.agent === context.agent) &&
        (wanted === undefined || wanted.includes(row.glob))
    );
  if (ended.length === 0) return [];
  appendEvent(tx, {
    kind: 'files.released',
    actor: context.actor,
    payload: {
      agent: context.agent,
      globs: ended.map(row => row.glob),
      note:
        context.note === undefined
          ? null
          : truncate(withoutSecrets(context.note), MAX_NOTE_CHARS),
    },
  });
  tx.delete(fileReservations)
    .where(
      inArray(
        fileReservations.id,
        ended.map(row => row.id)
      )
    )
    .run();
  return ended.map(toReservation);
}
