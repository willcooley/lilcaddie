import {jsonAnswer, shown} from './lib/answers.mjs';
import {neverRan} from './lib/commands.mjs';
import {
  commandOf,
  notJudged,
  unreadable,
  viewPullRequest,
} from './lib/pull-request.mjs';
import {notApplicableOutcome} from './lib/work.mjs';

const VIEW =
  'gh pr view --json number,url,state,isDraft,mergeable,reviewDecision,headRefOid';
const CHECKS = 'gh pr checks --json name,bucket,link';
const MAX_WAIT_MINUTES = 30;
const MINUTE_MS = 60_000;
const LOOK_EVERY_MS = 30_000;
const MAX_LOOKS = 60;
const MAX_CHECKS_READ = 500;
const MAX_CHECKS_NAMED = 10;
const MAX_NAME_CHARS = 200;
const MAX_LINK_CHARS = 200;
const NO_CHECKS = /no checks reported/i;
const PASSED = new Set(['pass']);
const SKIPPED = new Set(['skipping']);
const FAILED = new Set(['fail', 'cancel']);

function sleep(ms) {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

function sorted(list) {
  const counts = {passed: 0, failed: 0, unfinished: 0, skipped: 0};
  const failed = [];
  const unfinished = [];
  for (const entry of list.slice(0, MAX_CHECKS_READ)) {
    const item = typeof entry === 'object' && entry !== null ? entry : {};
    const bucket = typeof item.bucket === 'string' ? item.bucket : '';
    const named = {
      name: shown(item.name ?? 'a check with no name', MAX_NAME_CHARS),
      link: shown(item.link ?? '', MAX_LINK_CHARS),
    };
    if (PASSED.has(bucket)) counts.passed++;
    else if (SKIPPED.has(bucket)) counts.skipped++;
    else if (FAILED.has(bucket)) {
      counts.failed++;
      failed.push(named);
    } else {
      counts.unfinished++;
      unfinished.push(named);
    }
  }
  return {counts, failed, unfinished};
}

function named(checks, withLinks) {
  const first = checks
    .slice(0, MAX_CHECKS_NAMED)
    .map(check =>
      withLinks && check.link !== ''
        ? `${check.name} (${check.link})`
        : check.name
    )
    .join(', ');
  const rest = checks.length - MAX_CHECKS_NAMED;
  return rest > 0 ? `${first}, and ${rest} more` : first;
}

async function readChecks(context, command) {
  const result = await context.exec(command);
  if (neverRan(result)) {
    return {ok: false, outcome: unreadable(command, result)};
  }
  if (NO_CHECKS.test(result.output)) return {ok: true, list: []};
  const answer = jsonAnswer(result.output);
  if (!answer.found || !Array.isArray(answer.value)) {
    return {ok: false, outcome: unreadable(command, result)};
  }
  return {ok: true, list: answer.value};
}

export default async (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const options = gate.options ?? {};
  const waitMinutes = options.waitMinutes ?? 0;
  if (
    !Number.isInteger(waitMinutes) ||
    waitMinutes < 0 ||
    waitMinutes > MAX_WAIT_MINUTES
  ) {
    return {
      pass: false,
      message: `This gate's "waitMinutes" option is ${JSON.stringify(waitMinutes)}; it takes a whole number of minutes from 0 to ${MAX_WAIT_MINUTES}. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  const lookEveryMs =
    Number.isInteger(options.intervalMs) && options.intervalMs > 0
      ? options.intervalMs
      : LOOK_EVERY_MS;
  const viewCommand = commandOf(options.view, VIEW);
  const checksCommand = commandOf(options.checks, CHECKS);

  const viewed = await viewPullRequest(context, viewCommand);
  if (!viewed.ok) return viewed.outcome;
  const {found, pullRequest, called} = viewed;
  if (found.state === 'MERGED') {
    return {
      pass: true,
      message: `${called} is merged.`,
      evidence: {pullRequest},
    };
  }
  if (found.state !== 'OPEN') {
    return {
      pass: false,
      message: `${called} was closed without being merged. Tell the user: reopening it or opening another is theirs to decide.`,
      evidence: {pullRequest},
    };
  }
  if (found.isDraft === true && options.allowDraft === false) {
    return {
      pass: false,
      message: `${called} is a draft, and this loop does not take a draft as ready. Mark it ready for review if that is yours to do; otherwise tell the user.`,
      evidence: {pullRequest},
    };
  }

  let read = await readChecks(context, checksCommand);
  if (!read.ok) return read.outcome;
  let checks = sorted(read.list);
  const looks =
    waitMinutes === 0
      ? 0
      : Math.min(MAX_LOOKS, Math.ceil((waitMinutes * MINUTE_MS) / lookEveryMs));
  for (
    let look = 0;
    look < looks && checks.counts.failed === 0 && checks.counts.unfinished > 0;
    look++
  ) {
    await sleep(lookEveryMs);
    read = await readChecks(context, checksCommand);
    if (!read.ok) return read.outcome;
    checks = sorted(read.list);
  }
  const evidence = {pullRequest, checks: checks.counts};
  if (checks.counts.failed > 0) {
    return {
      pass: false,
      message: `${checks.counts.failed} check(s) failed on pull request #${pullRequest.number}: ${named(checks.failed, true)}. Read each one's log at its address, fix the cause in the code, push, and advance again.`,
      evidence,
    };
  }
  if (checks.counts.unfinished > 0) {
    return {
      pass: false,
      message: `${checks.counts.unfinished} check(s) on pull request #${pullRequest.number} are still running: ${named(checks.unfinished, false)}. Nothing is wrong yet. Advance again when they have finished.`,
      evidence,
    };
  }
  if (read.list.length === 0 && options.requireChecks === true) {
    return {
      pass: false,
      message: `${called} has no checks: no check ran on it, and this loop requires at least one. Tell the user; a code host runs checks only where they are set up.`,
      evidence,
    };
  }
  if (
    found.reviewDecision === 'CHANGES_REQUESTED' &&
    options.changesRequested !== 'allow'
  ) {
    return {
      pass: false,
      message: `A reviewer asked for changes on pull request #${pullRequest.number}. Read the review with \`gh pr view --comments\`, make the changes or answer each point, push, and advance again.`,
      evidence,
    };
  }
  if (options.requireApproval === true && found.reviewDecision !== 'APPROVED') {
    return notJudged(
      `${called} waits for a reviewer: this loop requires an approving review and none has been given. Nothing in the code is wrong. Tell the user.`,
      evidence
    );
  }
  if (found.mergeable === 'CONFLICTING') {
    return {
      pass: false,
      message: `${called} conflicts with its base branch. Bring the branch up to date with its base, resolve the conflicts, push, and advance again.`,
      evidence,
    };
  }
  const ran =
    read.list.length === 0
      ? 'no checks ran on it'
      : `${checks.counts.passed} check(s) passed${checks.counts.skipped > 0 ? ` and ${checks.counts.skipped} were skipped` : ''}`;
  const reviewed =
    found.reviewDecision === 'CHANGES_REQUESTED'
      ? 'a reviewer who asked for changes has yet to look again'
      : 'no reviewer asks for changes';
  return {
    pass: true,
    message: `${called} is ready: ${ran}, ${reviewed}, and it has no conflict.`,
    evidence,
  };
};
