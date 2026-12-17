import * as path from 'node:path';

import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  inArray,
  ne,
  or,
  sql,
} from 'drizzle-orm';

import {
  HOUR_MS,
  MINUTE_MS,
  LilCaddieError,
  nowIso,
  oneLine,
  type RunId,
} from '@lilcaddie/shared';

import {fleetSessions} from '../activity/fleet.js';
import {PROTECT_GATE_ID} from '../loop/definition.js';
import {LIVE_STATUSES, activity, gateResults, runs} from '../store/schema.js';
import {listWork} from '../work/work.js';
import {checkoutHolder} from '../work/checkout.js';
import {liveReservations} from '../work/reservations.js';
import type {EngineContext} from './context.js';

export const DEFAULT_REPORT_HOURS = 24;
export const MAX_REPORT_HOURS = 24 * 28;
const MAX_RUNS_LISTED = 15;
const MAX_ROWS = 5_000;
const MAX_LISTED = 5;
const MAX_TEXT_CHARS = 160;

const REPEATED_FAILURES = 3;
const REPEATED_IN_RUNS = 2;
const NEVER_FAILED_IN_RUNS = 5;
const LONG_WAIT_HOURS = 4;
const REPEATED_REFUSALS = 3;

export interface ReportRun {
  readonly id: RunId;
  readonly loop: string;
  readonly goal: string | null;
  readonly status: string;
  readonly phase: string;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly minutes: number;
  readonly evaluations: number;
  readonly reason: string | null;
}

export interface ReportCheck {
  readonly phase: string;
  readonly gate: string;
  readonly failures: number;
  readonly runs: number;
  readonly lastMessage: string;
}

export interface ReportQuietCheck {
  readonly loop: string;
  readonly phase: string;
  readonly gate: string;
  readonly judged: number;
  readonly runs: number;
}

export interface ReportHarness {
  readonly harness: string;
  readonly sessions: number;
  readonly prompts: number;
  readonly tokens: number;
  readonly lastAt: string;
}

export interface ReportRefusal {
  readonly name: string;
  readonly code: string | null;
  readonly count: number;
  readonly lastMessage: string;
}

export interface InsightsReport {
  readonly project: string;
  readonly generatedAt: string;
  readonly since: string;
  readonly hours: number;
  readonly runs: readonly ReportRun[];
  readonly runsMore: number;
  readonly byStatus: Readonly<Record<string, number>>;
  readonly checks: readonly ReportCheck[];
  readonly neverFailed: readonly ReportQuietCheck[];
  readonly neverFailedMore: number;
  readonly harnesses: readonly ReportHarness[];
  readonly refusals: readonly ReportRefusal[];
  readonly queue: {
    readonly proposed: number;
    readonly ready: number;
    readonly claimed: number;
  };
  readonly checkoutHeldBy: string | null;
  readonly reservations: number;
  readonly worthALook: readonly string[];
  readonly truncated: boolean;
}

function line(text: string): string {
  const flat = oneLine(text);
  return flat.length <= MAX_TEXT_CHARS
    ? flat
    : `${flat.slice(0, MAX_TEXT_CHARS - 1)}…`;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function checkedHours(hours: number, purpose: string): number {
  if (!Number.isInteger(hours) || hours < 1 || hours > MAX_REPORT_HOURS) {
    throw new LilCaddieError(`${hours} is not a number of hours ${purpose}.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give a whole number from 1 to ${MAX_REPORT_HOURS}.`,
    });
  }
  return hours;
}

export function insightsReport(
  ctx: EngineContext,
  options: {readonly hours?: number | undefined} = {}
): InsightsReport {
  const hours = checkedHours(
    options.hours ?? DEFAULT_REPORT_HOURS,
    'to report on'
  );
  const {db} = ctx.store;
  const generatedAt = nowIso();
  const now = Date.parse(generatedAt);
  const since = new Date(now - hours * HOUR_MS).toISOString();
  let truncated = false;

  const recent = db
    .select()
    .from(runs)
    .where(
      or(gt(runs.updatedAt, since), inArray(runs.status, [...LIVE_STATUSES]))
    )
    .orderBy(desc(runs.startedAt))
    .limit(MAX_ROWS)
    .all();
  truncated ||= recent.length === MAX_ROWS;
  const byStatus: Record<string, number> = {};
  for (const run of recent) {
    byStatus[run.status] = (byStatus[run.status] ?? 0) + 1;
  }
  const listed: ReportRun[] = recent.slice(0, MAX_RUNS_LISTED).map(run => ({
    id: run.id,
    loop: run.loop,
    goal: run.goal === null ? null : line(run.goal),
    status: run.status,
    phase: run.phase,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    minutes: Math.max(
      0,
      Math.round(
        ((run.endedAt === null ? now : Date.parse(run.endedAt)) -
          Date.parse(run.startedAt)) /
          MINUTE_MS
      )
    ),
    evaluations: run.iteration,
    reason: run.reason === null ? null : line(run.reason),
  }));

  const failed = db
    .select({
      runId: gateResults.runId,
      phase: gateResults.phase,
      gate: gateResults.gate,
      message: gateResults.message,
    })
    .from(gateResults)
    .where(
      and(
        gt(gateResults.createdAt, since),
        eq(gateResults.pass, false),
        eq(gateResults.enforced, true)
      )
    )
    .orderBy(desc(gateResults.id))
    .limit(MAX_ROWS)
    .all();
  truncated ||= failed.length === MAX_ROWS;
  const checks = new Map<
    string,
    {
      phase: string;
      gate: string;
      failures: number;
      runs: Set<string>;
      lastMessage: string;
    }
  >();
  for (const row of failed) {
    const key = `${row.phase}\n${row.gate}`;
    const known = checks.get(key);
    if (known === undefined) {
      checks.set(key, {
        phase: row.phase,
        gate: row.gate,
        failures: 1,
        runs: new Set([row.runId]),
        lastMessage: line(row.message),
      });
    } else {
      known.failures += 1;
      known.runs.add(row.runId);
    }
  }
  const allChecks: ReportCheck[] = [...checks.values()]
    .map(check => ({
      phase: check.phase,
      gate: check.gate,
      failures: check.failures,
      runs: check.runs.size,
      lastMessage: check.lastMessage,
    }))
    .sort((a, b) =>
      a.failures === b.failures
        ? a.gate.localeCompare(b.gate)
        : b.failures - a.failures
    );

  const judgedRuns = countDistinct(gateResults.runId);
  const neverFailed = db
    .select({
      loop: runs.loop,
      phase: gateResults.phase,
      gate: gateResults.gate,
      judged: count(),
      runs: judgedRuns,
    })
    .from(gateResults)
    .innerJoin(runs, eq(runs.id, gateResults.runId))
    .where(
      and(
        gt(gateResults.createdAt, since),
        eq(gateResults.enforced, true),
        ne(gateResults.gate, PROTECT_GATE_ID)
      )
    )
    .groupBy(runs.loop, gateResults.phase, gateResults.gate)
    .having(
      and(
        eq(sql`min(${gateResults.pass})`, 1),
        sql`${judgedRuns} >= ${NEVER_FAILED_IN_RUNS}`
      )
    )
    .orderBy(desc(judgedRuns), runs.loop, gateResults.phase, gateResults.gate)
    .limit(MAX_ROWS)
    .all();

  const fleet = fleetSessions(db, since);
  truncated ||= fleet.truncated;
  const byHarness = new Map<string, ReportHarness>();
  for (const session of fleet.sessions) {
    const known = byHarness.get(session.harness);
    byHarness.set(session.harness, {
      harness: session.harness,
      sessions: (known?.sessions ?? 0) + 1,
      prompts: (known?.prompts ?? 0) + session.prompts,
      tokens: (known?.tokens ?? 0) + session.tokens,
      lastAt: known?.lastAt ?? session.lastAt,
    });
  }

  const errors = db
    .select({
      name: activity.name,
      code: activity.errorCode,
      message: activity.errorMessage,
    })
    .from(activity)
    .where(and(gt(activity.createdAt, since), eq(activity.ok, false)))
    .orderBy(desc(activity.id))
    .limit(MAX_ROWS)
    .all();
  truncated ||= errors.length === MAX_ROWS;
  const refusals = new Map<string, ReportRefusal>();
  for (const row of errors) {
    const key = `${row.name}\n${row.code ?? ''}`;
    const known = refusals.get(key);
    refusals.set(key, {
      name: row.name,
      code: row.code,
      count: (known?.count ?? 0) + 1,
      lastMessage: known?.lastMessage ?? line(row.message ?? ''),
    });
  }
  const allRefusals = [...refusals.values()].sort((a, b) =>
    a.count === b.count ? a.name.localeCompare(b.name) : b.count - a.count
  );

  const work = listWork(db, {show: 'live'});
  const queue = {
    proposed: work.filter(item => item.status === 'proposed').length,
    ready: work.filter(item => item.ready).length,
    claimed: work.filter(item => item.status === 'claimed').length,
  };
  const holder = checkoutHolder(db);
  const reservations = liveReservations(db).length;

  const worthALook: string[] = [];
  for (const run of recent) {
    const untouched = Math.floor((now - Date.parse(run.updatedAt)) / HOUR_MS);
    if (untouched < LONG_WAIT_HOURS) continue;
    if (run.status === 'escalated' || run.status === 'paused') {
      worthALook.push(
        `Run ${run.id} (${run.loop}) has waited on you for ${plural(untouched, 'hour')}: \`lilcaddie status\` says what it needs.`
      );
    } else if (run.status === 'active') {
      worthALook.push(
        `Run ${run.id} (${run.loop}) is active, and nothing has moved it for ${plural(untouched, 'hour')}: nobody may be working on it. Take it up again (\`lilcaddie status\`), or end it with \`lilcaddie abort\`.`
      );
    }
  }
  for (const check of allChecks) {
    if (check.failures >= REPEATED_FAILURES && check.runs >= REPEATED_IN_RUNS) {
      worthALook.push(
        `The check "${line(check.gate)}" of phase "${check.phase}" failed ${check.failures} times across ${plural(check.runs, 'run')}: the instructions for that phase, or the check itself, may want another look (\`lilcaddie tune report\`).`
      );
    }
  }
  for (const refusal of allRefusals) {
    if (refusal.count < REPEATED_REFUSALS) continue;
    if (refusal.code === 'E_NOT_YOURS') {
      worthALook.push(
        `Agents were refused a phase that was not theirs ${refusal.count} times (${refusal.name}): check each session is started under the name its phase asks for.`
      );
    } else if (refusal.code === 'E_LEASED') {
      worthALook.push(
        `Agents were refused files or work another holds ${refusal.count} times (${refusal.name}): \`lilcaddie files\` and \`lilcaddie work list\` say who holds what.`
      );
    } else if (refusal.code === 'E_STALE_SERVER') {
      worthALook.push(
        `A session’s lilcaddie server was older than the lilcaddie on disk ${refusal.count} times (${refusal.name}): reconnect it in that harness, or start a new session.`
      );
    } else if (refusal.code === 'E_UNTRUSTED') {
      worthALook.push(
        `Calls were refused ${refusal.count} times because what this repository defines changed since you agreed to it (${refusal.name}): read the change, then \`lilcaddie trust\`.`
      );
    } else if (refusal.code === 'E_DRIFT') {
      worthALook.push(
        `Calls were refused ${refusal.count} times because what judges a run changed under it (${refusal.name}): put it back, or \`lilcaddie repin\`.`
      );
    }
  }
  const fromIssues = work.filter(
    item => item.status === 'proposed' && item.external !== null
  ).length;
  const byAgents = queue.proposed - fromIssues;
  if (byAgents > 0) {
    worthALook.push(
      `${plural(byAgents, 'piece')} of work an agent proposed ${byAgents === 1 ? 'waits' : 'wait'} for you to accept: \`lilcaddie work list\`.`
    );
  }
  if (fromIssues > 0) {
    worthALook.push(
      `${plural(fromIssues, 'piece')} of work taken in from issues ${fromIssues === 1 ? 'waits' : 'wait'} for you to accept: \`lilcaddie work list\`.`
    );
  }
  const uncounted = [...byHarness.values()].filter(
    harness => harness.tokens === 0
  );
  if (uncounted.length > 0 && byHarness.size > uncounted.length) {
    worthALook.push(
      `Tokens were not counted for ${uncounted.map(harness => harness.harness).join(', ')}: the figures below are not the whole of what was used.`
    );
  }

  return {
    project: path.basename(ctx.root),
    generatedAt,
    since,
    hours,
    runs: listed,
    runsMore: Math.max(0, recent.length - MAX_RUNS_LISTED),
    byStatus,
    checks: allChecks.slice(0, MAX_LISTED),
    neverFailed: neverFailed.slice(0, MAX_LISTED),
    neverFailedMore: Math.max(0, neverFailed.length - MAX_LISTED),
    harnesses: [...byHarness.values()].slice(0, MAX_LISTED),
    refusals: allRefusals.slice(0, MAX_LISTED),
    queue,
    checkoutHeldBy: holder === null ? null : line(holder.session),
    reservations,
    worthALook,
    truncated,
  };
}

function spanWords(minutes: number): string {
  if (minutes < 60) return plural(minutes, 'minute');
  const whole = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? plural(whole, 'hour') : `${whole} h ${rest} min`;
}

function cell(text: string): string {
  return text.replaceAll('|', '\\|');
}

export function describeReport(report: InsightsReport): string {
  const lines: string[] = [
    `# lilcaddie report: ${cell(report.project)}`,
    '',
    `The last ${plural(report.hours, 'hour')}, to ${report.generatedAt}. Counted from the record; nothing here is a model's opinion.`,
    '',
  ];

  lines.push('## Worth a look', '');
  if (report.worthALook.length === 0) {
    lines.push('Nothing stands out.', '');
  } else {
    for (const item of report.worthALook) lines.push(`- ${item}`);
    lines.push('');
  }

  const total = report.runs.length + report.runsMore;
  lines.push('## Runs', '');
  if (total === 0) {
    lines.push('No run was started or changed.', '');
  } else {
    const statuses = Object.entries(report.byStatus)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([status, count]) => `${count} ${status}`)
      .join(', ');
    lines.push(`${plural(total, 'run')}: ${statuses}.`, '');
    lines.push(
      '| Run | Workflow | Stands | Took | Judged | What for |',
      '| --- | --- | --- | --- | --- | --- |'
    );
    for (const run of report.runs) {
      const stands =
        run.endedAt === null ? `${run.status}, in ${run.phase}` : run.status;
      lines.push(
        `| \`${run.id}\` | ${cell(run.loop)} | ${cell(stands)} | ${spanWords(run.minutes)} | ${run.evaluations}× | ${cell(run.goal ?? '')} |`
      );
    }
    if (report.runsMore > 0) {
      lines.push('', `And ${report.runsMore} more, not listed.`);
    }
    lines.push('');
  }

  lines.push('## Checks that failed', '');
  if (report.checks.length === 0) {
    lines.push('None.', '');
  } else {
    lines.push(
      '| Check | Phase | Failed | In | It last said |',
      '| --- | --- | --- | --- | --- |'
    );
    for (const check of report.checks) {
      lines.push(
        `| ${cell(line(check.gate))} | ${cell(check.phase)} | ${check.failures}× | ${plural(check.runs, 'run')} | ${cell(check.lastMessage)} |`
      );
    }
    lines.push('');
  }

  if (report.neverFailed.length > 0) {
    lines.push(
      '## Checks that never failed',
      '',
      `Judged in ${NEVER_FAILED_IN_RUNS} runs or more in this span and passed every time. Such a check may be guarding something that has not gone wrong, or may catch nothing; a pass also counts where a check said it did not apply.`,
      '',
      '| Check | Workflow | Phase | Judged | In |',
      '| --- | --- | --- | --- | --- |'
    );
    for (const check of report.neverFailed) {
      lines.push(
        `| ${cell(line(check.gate))} | ${cell(check.loop)} | ${cell(check.phase)} | ${check.judged}× | ${plural(check.runs, 'run')} |`
      );
    }
    if (report.neverFailedMore > 0) {
      lines.push('', `And ${report.neverFailedMore} more, not listed.`);
    }
    lines.push('');
  }

  lines.push('## Who worked', '');
  if (report.harnesses.length === 0) {
    lines.push(
      'No session was heard from. A session is seen once its harness’s hooks have recorded a prompt here.',
      ''
    );
  } else {
    lines.push(
      '| Harness | Sessions | Prompts | Tokens | Last heard from |',
      '| --- | --- | --- | --- | --- |'
    );
    for (const harness of report.harnesses) {
      lines.push(
        `| ${cell(harness.harness)} | ${harness.sessions} | ${harness.prompts} | ${harness.tokens === 0 ? 'not counted' : String(harness.tokens)} | ${harness.lastAt} |`
      );
    }
    lines.push('');
  }

  lines.push('## Calls that were refused or failed', '');
  if (report.refusals.length === 0) {
    lines.push('None.', '');
  } else {
    lines.push(
      '| Tool or command | Code | Times | It last said |',
      '| --- | --- | --- | --- |'
    );
    for (const refusal of report.refusals) {
      lines.push(
        `| ${cell(refusal.name)} | ${refusal.code ?? ''} | ${refusal.count} | ${cell(refusal.lastMessage)} |`
      );
    }
    lines.push('');
  }

  lines.push(
    '## The queue and the checkout',
    '',
    `- Work: ${report.queue.ready} ready to take, ${report.queue.claimed} claimed, ${report.queue.proposed} proposed and waiting for you.`,
    `- The checkout is ${report.checkoutHeldBy === null ? 'held by nobody' : `held by session ${cell(report.checkoutHeldBy)}`}, and ${plural(report.reservations, 'file reservation is', 'file reservations are')} live.`,
    ''
  );
  if (report.truncated) {
    lines.push(
      'There was more in this span than one report reads, so some counts are low. Ask for fewer hours.',
      ''
    );
  }
  return lines.join('\n').trimEnd() + '\n';
}
