import {eq} from 'drizzle-orm';

import {
  LilCaddieError,
  nowIso,
  truncate,
  withoutSecrets,
} from '@lilcaddie/shared';

import {appendEvent} from '../store/ledger.js';
import {checkoutClaims, type CheckoutClaimRow} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

export const CHECKOUT_CLAIM_MINUTES = 30;
export const CHECKOUT_RENEW_MINUTES = 5;

const CHECKOUT = 'checkout';
const MAX_SESSION_CHARS = 200;
const MAX_NOTE_CHARS = 500;

export interface CheckoutClaim {
  readonly session: string;
  readonly harness: string;
  readonly claimedAt: string;
  readonly renewedAt: string;
  readonly expires: string;
}

export interface CheckoutAnswer {
  readonly yours: boolean;
  readonly holder: CheckoutClaim;
}

function expiryOf(row: CheckoutClaimRow): string {
  return new Date(
    Date.parse(row.renewedAt) + CHECKOUT_CLAIM_MINUTES * 60_000
  ).toISOString();
}

function toClaim(row: CheckoutClaimRow): CheckoutClaim {
  return {
    session: row.session,
    harness: row.harness,
    claimedAt: row.claimedAt,
    renewedAt: row.renewedAt,
    expires: expiryOf(row),
  };
}

function rowOf(conn: Conn): CheckoutClaimRow | null {
  return (
    conn
      .select()
      .from(checkoutClaims)
      .where(eq(checkoutClaims.id, CHECKOUT))
      .get() ?? null
  );
}

function holds(row: CheckoutClaimRow, now: string): boolean {
  return Date.parse(expiryOf(row)) > Date.parse(now);
}

export function checkoutHolder(conn: Conn): CheckoutClaim | null {
  const row = rowOf(conn);
  return row !== null && holds(row, nowIso()) ? toClaim(row) : null;
}

export function claimCheckout(
  tx: Tx,
  context: {
    readonly actor: string;
    readonly session: string;
    readonly harness: string;
  }
): CheckoutAnswer {
  const session = context.session.trim();
  if (session === '' || session.length > MAX_SESSION_CHARS) {
    throw new LilCaddieError(
      'A checkout is claimed for a session, and this one has no usable name.',
      {
        code: 'E_INVALID_INPUT',
        hint: `Give the session id its harness reports, at most ${MAX_SESSION_CHARS} characters.`,
      }
    );
  }
  const now = nowIso();
  const row = rowOf(tx);
  if (row !== null && holds(row, now)) {
    if (row.session !== session) return {yours: false, holder: toClaim(row)};
    const sinceKept = Date.parse(now) - Date.parse(row.renewedAt);
    if (sinceKept < CHECKOUT_RENEW_MINUTES * 60_000) {
      return {yours: true, holder: toClaim(row)};
    }
    const kept = appendEvent(tx, {
      kind: 'checkout.renewed',
      actor: context.actor,
      payload: {session},
    });
    tx.update(checkoutClaims)
      .set({renewedAt: now, eventSeq: kept.seq})
      .where(eq(checkoutClaims.id, CHECKOUT))
      .run();
    return {yours: true, holder: toClaim({...row, renewedAt: now})};
  }
  if (row !== null) {
    appendEvent(tx, {
      kind: 'checkout.released',
      actor: context.actor,
      payload: {session: row.session, note: 'The claim ran out.'},
    });
    tx.delete(checkoutClaims).where(eq(checkoutClaims.id, CHECKOUT)).run();
  }
  const claimed = appendEvent(tx, {
    kind: 'checkout.claimed',
    actor: context.actor,
    payload: {session, harness: context.harness},
  });
  const fresh: CheckoutClaimRow = {
    id: CHECKOUT,
    session,
    harness: context.harness,
    claimedAt: now,
    renewedAt: now,
    eventSeq: claimed.seq,
  };
  tx.insert(checkoutClaims).values(fresh).run();
  return {yours: true, holder: toClaim(fresh)};
}

export function releaseCheckout(
  tx: Tx,
  context: {readonly actor: string; readonly note?: string | undefined}
): CheckoutClaim | null {
  const row = rowOf(tx);
  if (row === null) return null;
  const ranOut = !holds(row, nowIso());
  let note: string | null = ranOut ? 'The claim ran out.' : null;
  if (!ranOut && context.note !== undefined) {
    note = truncate(withoutSecrets(context.note), MAX_NOTE_CHARS);
  }
  appendEvent(tx, {
    kind: 'checkout.released',
    actor: context.actor,
    payload: {session: row.session, note},
  });
  tx.delete(checkoutClaims).where(eq(checkoutClaims.id, CHECKOUT)).run();
  return ranOut ? null : toClaim(row);
}
