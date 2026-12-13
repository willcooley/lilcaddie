import {z} from 'zod';

import {assertNever, compileGlob, type GlobMatcher} from '@lilcaddie/shared';

import {WAIVER_SCOPES, type WaiverScope} from '../store/schema.js';
import type {Gate, GateOf} from './definition.js';

export {WAIVER_SCOPES, type WaiverScope};

/** The longest rule, file, line text or path a finding or a waiver carries. */
export const MAX_WAIVER_FIELD_CHARS = 500;

/** One thing a gate found: the rule it broke, the file, and the line as the gate shows it. */
export const findingSchema = z.object({
  rule: z.string().min(1).max(MAX_WAIVER_FIELD_CHARS),
  file: z.string().min(1).max(MAX_WAIVER_FIELD_CHARS),
  line: z.number().int().positive().optional(),
  text: z.string().max(MAX_WAIVER_FIELD_CHARS),
});
export type Finding = z.infer<typeof findingSchema>;

/** The part of a waiver that decides what it covers. */
export interface WaiverMatch {
  readonly id: string;
  readonly gate: string;
  readonly scope: WaiverScope;
  readonly rule: string | null;
  readonly file: string | null;
  readonly text: string | null;
  readonly path: string | null;
}

/**
 * Whether the waiver covers this finding of this gate. A one-finding waiver
 * follows the line's text, not its number. What a waiver names is trimmed
 * when it is recorded, and a finding's text is a line cut at a length, which
 * can end in a space: the finding is compared trimmed, or a waiver copied
 * from the gate's own message would cover nothing.
 */
export function covers(
  waiver: WaiverMatch,
  gate: string,
  finding: Finding,
  compile: (glob: string) => GlobMatcher = compileGlob
): boolean {
  if (waiver.gate !== gate) return false;
  switch (waiver.scope) {
    case 'finding':
      return (
        waiver.rule === finding.rule.trim() &&
        waiver.file === finding.file.trim() &&
        waiver.text === finding.text.trim()
      );
    case 'file':
      return waiver.file === finding.file.trim();
    case 'path':
      return waiver.path !== null && compile(waiver.path).test(finding.file);
    case 'everywhere':
      return true;
    default:
      return assertNever(waiver.scope, 'waiver scope');
  }
}

export interface WaivedFinding {
  readonly finding: Finding;
  /** The id of the narrowest waiver that covers it. */
  readonly waiver: string;
}

export interface SetAside {
  /** The findings no waiver covers. */
  readonly left: readonly Finding[];
  readonly waived: readonly WaivedFinding[];
}

/** Splits a gate's findings into those a waiver covers and those left, each covered one counted to its narrowest waiver. */
export function setAside(
  findings: readonly Finding[],
  gate: string,
  waivers: readonly WaiverMatch[]
): SetAside {
  const narrowestFirst = [...waivers].sort(
    (a, b) => WAIVER_SCOPES.indexOf(a.scope) - WAIVER_SCOPES.indexOf(b.scope)
  );
  // A pattern is compiled once for a judging, not once for each finding.
  const compiled = new Map<string, GlobMatcher>();
  const compile = (glob: string): GlobMatcher => {
    const matcher = compiled.get(glob) ?? compileGlob(glob);
    compiled.set(glob, matcher);
    return matcher;
  };
  const left: Finding[] = [];
  const waived: WaivedFinding[] = [];
  for (const finding of findings) {
    const waiver = narrowestFirst.find(candidate =>
      covers(candidate, gate, finding, compile)
    );
    if (waiver === undefined) left.push(finding);
    else waived.push({finding, waiver: waiver.id});
  }
  return {left, waived};
}

/** Whether a gate reports its findings one by one, so that a waiver can name one. */
export function isWaivable(gate: Gate): gate is GateOf<'grep'> {
  return gate.type === 'grep' && gate.absent;
}
