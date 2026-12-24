import {LilCaddieError} from '@lilcaddie/shared';

import {compareText} from '../profile/profile.js';

export const PART_KINDS = [
  'app',
  'package',
  'module',
  'file',
  'feature',
] as const;
export type PartKind = (typeof PART_KINDS)[number];

export interface PartRef {
  readonly kind: PartKind;
  readonly name: string;
}

export const MAX_PART_CHARS = 1_000;
const MAX_CLOSEST = 5;
const APP_ID = 'app' satisfies PartKind;
const PAIR_CHARS = 2;

/** The part an id made by `formatPart` names, however long the id is. */
export function readPart(id: string): PartRef | null {
  if (id === '' || id === APP_ID) return {kind: APP_ID, name: ''};
  const colon = id.indexOf(':');
  const kind = PART_KINDS.find(known => known === id.slice(0, colon));
  const name = id.slice(colon + 1);
  if (colon === -1 || kind === undefined || kind === APP_ID || name === '') {
    return null;
  }
  return {kind, name};
}

/** The part that text from outside names, or null where it names no kind of part. */
export function parsePart(text: string): PartRef | null {
  if (text.length > MAX_PART_CHARS) {
    const limit = MAX_PART_CHARS.toLocaleString('en-US');
    throw new LilCaddieError(
      `The name of a part has at most ${limit} characters, and this one has ${text.length.toLocaleString('en-US')}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Name a part as "package:<folder>", "module:<folder>", "file:<path>" or "feature:<name>", or name none for the application.',
      }
    );
  }
  return readPart(text);
}

export function formatPart(part: PartRef): string {
  return part.kind === APP_ID ? APP_ID : `${part.kind}:${part.name}`;
}

function pairsOf(text: string): ReadonlySet<string> {
  // The slashes make the beginning and end of a name count, and of each folder in it.
  const bounded = `/${text.toLowerCase()}/`;
  const pairs = new Set<string>();
  for (let at = 0; at + PAIR_CHARS <= bounded.length; at++) {
    pairs.add(bounded.slice(at, at + PAIR_CHARS));
  }
  return pairs;
}

function likeness(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let shared = 0;
  for (const pair of b) if (a.has(pair)) shared++;
  return (2 * shared) / (a.size + b.size);
}

function lastWord(name: string): string {
  return name.slice(name.lastIndexOf('/') + 1);
}

/** Up to 5 ids of `known` whose names share the most neighbouring letters with `asked`. */
export function closestParts(
  asked: string,
  known: readonly string[]
): readonly string[] {
  const part = readPart(asked);
  const name = part?.name ?? asked;
  const whole = pairsOf(name);
  const last = pairsOf(lastWord(name));
  return known
    .map(id => {
      const candidate = readPart(id);
      const candidateName = candidate?.name ?? id;
      return {
        id,
        likeness:
          likeness(whole, pairsOf(candidateName)) +
          likeness(last, pairsOf(lastWord(candidateName))),
        sameKind: candidate?.kind === part?.kind,
      };
    })
    .sort((a, b) => {
      if (a.likeness !== b.likeness) return b.likeness - a.likeness;
      if (a.sameKind !== b.sameKind) return a.sameKind ? -1 : 1;
      return compareText(a.id, b.id);
    })
    .slice(0, MAX_CLOSEST)
    .map(({id}) => id);
}
