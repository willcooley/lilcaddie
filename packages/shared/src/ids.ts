import {randomBytes} from 'node:crypto';

import {LooprigError} from './errors.js';

declare const brand: unique symbol;

/** A nominal type: a string that has been validated as a specific kind of id. */
export type Brand<T, B extends string> = T & {readonly [brand]: B};

export type RunId = Brand<string, 'RunId'>;
export type DecisionId = Brand<string, 'DecisionId'>;
export type MemoryId = Brand<string, 'MemoryId'>;

const PREFIX = {run: 'r', decision: 'd', memory: 'm'} as const;
type IdKind = keyof typeof PREFIX;

interface IdTypes {
  run: RunId;
  decision: DecisionId;
  memory: MemoryId;
}

const ID_PATTERN = /^[rdm]_[a-z0-9]{8,32}$/;

/** Mints a sortable, collision-resistant id: `<prefix>_<time36><random hex>`. */
export function newId<K extends IdKind>(kind: K): IdTypes[K] {
  const id = `${PREFIX[kind]}_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
  return id as IdTypes[K];
}

/** Validates untrusted input (CLI args, MCP arguments) as an id of `kind`. */
export function parseId<K extends IdKind>(kind: K, raw: unknown): IdTypes[K] {
  if (
    typeof raw !== 'string' ||
    !ID_PATTERN.test(raw) ||
    !raw.startsWith(`${PREFIX[kind]}_`)
  ) {
    throw new LooprigError(`"${String(raw)}" is not a valid ${kind} id.`, {
      code: 'E_INVALID_INPUT',
      hint: `${kind} ids look like ${PREFIX[kind]}_mf3k2a1b9c (see \`looprig status\` or \`looprig runs\`).`,
    });
  }
  return raw as IdTypes[K];
}

export function isIdOf(kind: IdKind, raw: string): boolean {
  return ID_PATTERN.test(raw) && raw.startsWith(`${PREFIX[kind]}_`);
}
