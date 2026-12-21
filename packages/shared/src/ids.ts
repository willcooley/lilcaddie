import {randomBytes} from 'node:crypto';

import {LilCaddieError} from './errors.js';

declare const brand: unique symbol;

export type Brand<T, B extends string> = T & {readonly [brand]: B};

export type RunId = Brand<string, 'RunId'>;
export type DecisionId = Brand<string, 'DecisionId'>;
export type MemoryId = Brand<string, 'MemoryId'>;
export type WorkId = Brand<string, 'WorkId'>;
export type WaiverId = Brand<string, 'WaiverId'>;
export type SignoffId = Brand<string, 'SignoffId'>;

const PREFIX = {
  run: 'r',
  decision: 'd',
  memory: 'm',
  work: 'w',
  waiver: 'v',
  signoff: 's',
} as const;
type IdKind = keyof typeof PREFIX;

interface IdTypes {
  run: RunId;
  decision: DecisionId;
  memory: MemoryId;
  work: WorkId;
  waiver: WaiverId;
  signoff: SignoffId;
}

const ID_PATTERN = /^[rdmwvs]_[a-z0-9]{8,32}$/;

export function newId<K extends IdKind>(kind: K): IdTypes[K] {
  const id = `${PREFIX[kind]}_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
  return id as IdTypes[K];
}

export function parseId<K extends IdKind>(kind: K, raw: unknown): IdTypes[K] {
  if (
    typeof raw !== 'string' ||
    !ID_PATTERN.test(raw) ||
    !raw.startsWith(`${PREFIX[kind]}_`)
  ) {
    throw new LilCaddieError(`"${String(raw)}" is not a valid ${kind} id.`, {
      code: 'E_INVALID_INPUT',
      hint: `${kind} ids look like ${PREFIX[kind]}_mf3k2a1b9c (see \`lilcaddie status\`).`,
    });
  }
  return raw as IdTypes[K];
}

export function isIdOf(kind: IdKind, raw: string): boolean {
  return ID_PATTERN.test(raw) && raw.startsWith(`${PREFIX[kind]}_`);
}
