import * as fs from 'node:fs';
import * as path from 'node:path';

import {compileGlob, nowIso} from '@lilcaddie/shared';

import {isQuickCheck, type Gate} from './definition.js';
import {
  MAX_REPORTED,
  MAX_WAIVABLE_FINDINGS,
  findingLine,
  grepFoundMessage,
  grepLines,
} from './gates.js';
import {setAside, type WaiverMatch} from './waivers.js';

/** How long one quick check may take before it is given up on. */
const QUICK_CHECK_DEADLINE_MS = 5_000;
/** The most changed files one round of quick checks reads. */
const MAX_QUICK_CHECK_FILES = 50;

export interface QuickFinding {
  /** The id of the gate that was run as a quick check. */
  readonly gate: string;
  /** What the gate says, or that it did not finish. */
  readonly message: string;
  /** The changed files the gate was given. */
  readonly files: readonly string[];
  readonly timedOut: boolean;
}

export interface QuickCheckReport {
  readonly findings: readonly QuickFinding[];
  /** How many changed files were not read, past the most it reads. */
  readonly leftOut: number;
}

export interface QuickCheckOptions {
  /** The time in milliseconds; the one clock where not given. */
  readonly now?: (() => number) | undefined;
  /** The waivers in force: a finding one covers is not reported. */
  readonly waivers?: readonly WaiverMatch[] | undefined;
}

function isFile(absolute: string): boolean {
  try {
    return fs.statSync(absolute).isFile();
  } catch {
    return false;
  }
}

/**
 * Runs the gates marked quick over the changed files each covers, and says what they found. It reads files and
 * writes nothing: a gate judged here is not recorded as judged, and is judged in full with the phase's others.
 */
export function runQuickChecks(
  root: string,
  gates: readonly Gate[],
  changed: readonly string[],
  options: QuickCheckOptions = {}
): QuickCheckReport {
  const now = options.now ?? (() => Date.parse(nowIso()));
  const waivers = options.waivers ?? [];
  const sorted = [...new Set(changed)].sort();
  const files = sorted
    .slice(0, MAX_QUICK_CHECK_FILES)
    .filter(file => isFile(path.join(root, file)));
  const leftOut = Math.max(0, sorted.length - MAX_QUICK_CHECK_FILES);
  const findings: QuickFinding[] = [];
  for (const gate of gates) {
    if (!isQuickCheck(gate)) continue;
    const globs = gate.path.map(glob => compileGlob(glob));
    const covered = files.filter(file => globs.some(glob => glob.test(file)));
    if (covered.length === 0) continue;
    const started = now();
    // With waivers every match is needed, so that one past the fiftieth is not hidden behind waived ones.
    const {findings: found, finished} = grepLines(
      root,
      gate,
      covered,
      () => now() - started <= QUICK_CHECK_DEADLINE_MS,
      waivers.length === 0 ? MAX_REPORTED : MAX_WAIVABLE_FINDINGS
    );
    const hits = setAside(found, gate.id, waivers)
      .left.slice(0, MAX_REPORTED)
      .map(findingLine);
    // A read cannot be stopped part way, so the clock is looked at once more when the last one is over.
    if (!finished || now() - started > QUICK_CHECK_DEADLINE_MS) {
      findings.push({
        gate: gate.id,
        message: `Quick check "${gate.id}" did not finish within ${QUICK_CHECK_DEADLINE_MS / 1000} seconds.`,
        files: covered,
        timedOut: true,
      });
    } else if (hits.length > 0) {
      findings.push({
        gate: gate.id,
        message: grepFoundMessage(gate, hits),
        files: covered,
        timedOut: false,
      });
    }
  }
  return {findings, leftOut};
}
