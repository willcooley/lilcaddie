import {jsonAnswer, shown} from './lib/answers.mjs';
import {couldNotStart, tail} from './lib/commands.mjs';
import {notApplicable} from './lib/work.mjs';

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
const UNREADABLE_LINES = 15;
const NO_PULL_REQUEST = /no pull requests? found/i;
const NO_CHECKS = /no checks reported/i;
const NOT_SIGNED_IN = /gh auth login|not logged in|authentication required/i;
const PASSED = new Set(['pass']);
const SKIPPED = new Set(['skipping']);
const FAILED = new Set(['fail', 'cancel']);

function commandOf(option, fallback) {
  const given =
    typeof option === 'object' && option !== null ? option.command : undefined;
  return typeof given === 'string' && given.trim() !== ''
    ? given.trim()
    : fallback;
}

function programOf(command) {
  return command.split(/\s+/)[0] ?? command;
}

function notJudged(message, evidence) {
  return {pass: false, evaluated: false, message, evidence};
}

function unreadable(command, result) {
  if (couldNotStart(result)) {
    return notJudged(
      `Could not judge the pull request: \`${programOf(command)}\` is not installed, or not on the PATH (\`${command}\` could not start). Ask the user to install it; lilcaddie does not install tools.`
    );
  }
  if (NOT_SIGNED_IN.test(result.output)) {
    return notJudged(
      `Could not judge the pull request: \`${programOf(command)}\` is not signed in to the code host. A person must sign in; tell the user.`
    );
  }
  return notJudged(
    `Could not judge the pull request: \`${command}\` gave an answer this gate cannot read (exit ${result.code}). Tell the user. It last printed:\n${tail(result.output, UNREADABLE_LINES)}`
  );
}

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
  if (NO_CHECKS.test(result.output)) return {ok: true, list: []};
  const answer = jsonAnswer(result.output);
  if (!answer.found || !Array.isArray(answer.value)) {
    return {ok: false, outcome: unreadable(command, result)};
  }
  return {ok: true, list: answer.value};
}

export default async (context, gate) => {
  const skip = notApplicable(context, gate);
  if (skip !== null) return {pass: true, message: skip};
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

  const viewed = await context.exec(viewCommand);
  if (NO_PULL_REQUEST.test(viewed.output)) {
    return {
      pass: false,
      message:
        'This branch has no pull request. Push the branch and open one, if that is yours to do in this loop; otherwise tell the user it is waiting to be opened.',
    };
  }
  const answer = jsonAnswer(viewed.output);
  const found = answer.found ? answer.value : null;
  if (
    typeof found !== 'object' ||
    found === null ||
    Array.isArray(found) ||
    typeof found.number !== 'number' ||
    typeof found.url !== 'string' ||
    typeof found.state !== 'string'
  ) {
    return unreadable(viewCommand, viewed);
  }
  const pullRequest = {
    number: found.number,
    url: shown(found.url, MAX_LINK_CHARS),
    head: typeof found.headRefOid === 'string' ? found.headRefOid : null,
  };
  const called = `Pull request #${pullRequest.number} (${pullRequest.url})`;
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
  if (found.reviewDecision === 'CHANGES_REQUESTED') {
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
  return {
    pass: true,
    message: `${called} is ready: ${ran}, no reviewer asks for changes, and it has no conflict.`,
    evidence,
  };
};
