import {z} from 'zod';

import {errorChain, type RunId} from '@lilcaddie/shared';

import {
  MAX_RANGE_COMMITS,
  claimsIn,
  readRecord,
} from '../orchestrator/git_record.js';
import {
  MAX_BUNDLE_BYTES,
  parseBundle,
  verifyBundle,
  type RunBundle,
} from './bundle.js';
import {type EngineContext} from './context.js';

const CLAIM_OUTCOMES = ['verified', 'missing', 'invalid', 'unnamed'] as const;
export type ClaimOutcome = (typeof CLAIM_OUTCOMES)[number];

export interface Claim {
  readonly commit: string;
  readonly run: RunId;
  readonly outcome: ClaimOutcome;
  readonly reason: string | null;
}

export interface ClaimsReport {
  readonly claims: readonly Claim[];
  readonly unclaimed: number;
}

type JudgedRecord =
  | {readonly outcome: 'missing'}
  | {readonly outcome: 'invalid'; readonly reason: string}
  | {readonly outcome: 'holds'; readonly names: ReadonlySet<string>};

const BYTES_PER_MEGABYTE = 1024 * 1024;

const attachedSchema = z.object({commits: z.array(z.string())});

const MAX_REASON_CHARS = 500;

/** A reason is partly words of the record, which anyone may have written. */
function invalid(reason: string): JudgedRecord {
  const plain = reason.replace(/\p{Cc}/gu, ' ');
  return {
    outcome: 'invalid',
    reason:
      plain.length > MAX_REASON_CHARS
        ? `${plain.slice(0, MAX_REASON_CHARS)}…`
        : plain,
  };
}

function namedCommits(bundle: RunBundle): ReadonlySet<string> {
  const attached = bundle.events.findLast(
    event => event.kind === 'run.attached'
  );
  const payload = attachedSchema.safeParse(attached?.payload);
  return new Set(payload.success ? payload.data.commits : []);
}

function judgeRecord(ctx: EngineContext, run: RunId): JudgedRecord {
  const read = readRecord(ctx.root, run, MAX_BUNDLE_BYTES);
  if (read.found === 'missing') return {outcome: 'missing'};
  if (read.found === 'too-large') {
    return invalid(
      `The record is larger than ${MAX_BUNDLE_BYTES / BYTES_PER_MEGABYTE} megabytes.`
    );
  }
  let bundle: RunBundle;
  try {
    bundle = parseBundle(read.text);
  } catch (error) {
    return invalid(errorChain(error));
  }
  if (bundle.run.id !== run) {
    return invalid(
      `The record is of run ${bundle.run.id}, not of the run claimed.`
    );
  }
  const verdict = verifyBundle(bundle, ctx.approvers);
  if (!verdict.ok) return invalid(verdict.problems.join(' '));
  if (!verdict.completed) {
    return invalid(`The run is ${bundle.run.status}, not completed.`);
  }
  if (verdict.unsigned > 0) {
    return invalid(
      verdict.unsigned === 1
        ? '1 action of a person in the record is signed by no approver this repository enrolls.'
        : `${verdict.unsigned} actions of a person in the record are signed by no approver this repository enrolls.`
    );
  }
  return {outcome: 'holds', names: namedCommits(bundle)};
}

function claimOf(commit: string, run: RunId, judged: JudgedRecord): Claim {
  if (judged.outcome === 'missing') {
    return {commit, run, outcome: 'missing', reason: null};
  }
  if (judged.outcome === 'invalid') {
    return {commit, run, outcome: 'invalid', reason: judged.reason};
  }
  return {
    commit,
    run,
    outcome: judged.names.has(commit) ? 'verified' : 'unnamed',
    reason: null,
  };
}

export function verifyClaims(ctx: EngineContext, range: string): ClaimsReport {
  const commits = claimsIn(ctx.root, range, MAX_RANGE_COMMITS);
  const judged = new Map<RunId, JudgedRecord>();
  const judge = (run: RunId): JudgedRecord => {
    const known = judged.get(run);
    if (known !== undefined) return known;
    const fresh = judgeRecord(ctx, run);
    judged.set(run, fresh);
    return fresh;
  };
  return {
    claims: commits.flatMap(entry =>
      entry.runs.map(run => claimOf(entry.commit, run, judge(run)))
    ),
    unclaimed: commits.filter(entry => entry.runs.length === 0).length,
  };
}
