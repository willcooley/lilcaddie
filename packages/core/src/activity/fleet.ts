import {and, desc, inArray, lt} from 'drizzle-orm';

import {LilCaddieError, MINUTE_MS, nowIso, type RunId} from '@lilcaddie/shared';

import {defaultAgentName} from '../agent/identity.js';
import {activity} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  promptRecordSchema,
  readRecord,
  tokenReadingSchema,
} from './session_records.js';

const MAX_FLEET_RECORDS = 10_000;
const FLEET_PAGE = 500;
export const MAX_FLEET_SESSIONS = 50;
const HOOK_ACTOR = /^hook:(.+)$/;
/** How long after it was last heard from a session still counts as working here. */
export const SESSION_QUIET_MINUTES = 30;

export interface FleetSession {
  readonly session: string;
  readonly harness: string;
  /** The name it went by, as last recorded; its harness's where none was. */
  readonly agent: string;
  readonly firstAt: string;
  readonly lastAt: string;
  readonly prompts: number;
  readonly tokens: number;
  readonly runId: RunId | null;
}

export interface Fleet {
  readonly sessions: readonly FleetSession[];
  readonly truncated: boolean;
}

export function fleetSessions(conn: Conn, since: string): Fleet {
  const start = Date.parse(since);
  if (Number.isNaN(start)) {
    throw new LilCaddieError(`"${since}" is not an instant.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Give an ISO 8601 instant, such as 2026-11-30T12:00:00.000Z.',
    });
  }
  const found = new Map<string, FleetSession>();
  let read = 0;
  let before: number | undefined;
  let truncated = false;
  let reachedStart = false;
  while (!reachedStart) {
    const page = conn
      .select({
        id: activity.id,
        name: activity.name,
        actor: activity.actor,
        args: activity.args,
        runId: activity.runId,
        createdAt: activity.createdAt,
      })
      .from(activity)
      .where(
        and(
          inArray(activity.name, [PROMPT_ACTIVITY, TOKENS_ACTIVITY]),
          before === undefined ? undefined : lt(activity.id, before)
        )
      )
      .orderBy(desc(activity.id))
      .limit(FLEET_PAGE)
      .all();
    for (const row of page) {
      if (Date.parse(row.createdAt) <= start) {
        reachedStart = true;
        break;
      }
      const prompt =
        row.name === PROMPT_ACTIVITY
          ? readRecord(promptRecordSchema, row.args)
          : null;
      const reading =
        row.name === TOKENS_ACTIVITY
          ? readRecord(tokenReadingSchema, row.args)
          : null;
      const session = (prompt?.session ?? reading?.session ?? '').trim();
      if (session === '') continue;
      const harness = HOOK_ACTOR.exec(row.actor)?.[1] ?? row.actor;
      const key = `${harness}\n${session}`;
      const known = found.get(key);
      if (known === undefined && found.size >= MAX_FLEET_SESSIONS) {
        truncated = true;
        continue;
      }
      found.set(key, {
        session,
        harness,
        agent:
          known?.agent ??
          prompt?.agent ??
          reading?.agent ??
          defaultAgentName(harness),
        firstAt: row.createdAt,
        lastAt: known?.lastAt ?? row.createdAt,
        prompts: (known?.prompts ?? 0) + (prompt === null ? 0 : 1),
        tokens: (known?.tokens ?? 0) + (reading?.delta ?? 0),
        runId: known === undefined ? row.runId : known.runId,
      });
    }
    read += page.length;
    before = page.at(-1)?.id;
    if (page.length < FLEET_PAGE || before === undefined) break;
    if (read >= MAX_FLEET_RECORDS) {
      truncated = !reachedStart;
      break;
    }
  }
  return {
    sessions: [...found.values()].sort((a, b) =>
      b.lastAt.localeCompare(a.lastAt)
    ),
    truncated,
  };
}

/** Other sessions heard from lately in this repository, whatever name they go by. */
export function otherSessionsHeardLately(
  conn: Conn,
  session: string
): FleetSession[] {
  const since = new Date(
    Date.parse(nowIso()) - SESSION_QUIET_MINUTES * MINUTE_MS
  ).toISOString();
  return fleetSessions(conn, since).sessions.filter(
    other => other.session !== session.trim()
  );
}

/** Those of the sessions given that go by this name. */
export function sharingName(
  sessions: readonly FleetSession[],
  agent: string
): FleetSession[] {
  return sessions.filter(other => other.agent === agent);
}

/**
 * Other sessions heard from lately that go by this name. Reservations, messages, roles and claims are
 * held by name, so such a session shares them with this one.
 */
export function sessionsSharingName(
  conn: Conn,
  agent: string,
  session: string
): FleetSession[] {
  return sharingName(otherSessionsHeardLately(conn, session), agent);
}
