import * as fs from 'node:fs';
import * as path from 'node:path';

import {neverRan, notRun, tail} from './lib/commands.mjs';
import {commandOf, notJudged, viewPullRequest} from './lib/pull-request.mjs';
import {notApplicableOutcome} from './lib/work.mjs';

const VIEW = 'gh pr view --json number,url,state,baseRefName,headRefOid';
const STATUS = 'git status --porcelain';
const MERGE_HEAD = 'git rev-parse -q --verify MERGE_HEAD';
const CONTAINED = 'git merge-base --is-ancestor FETCH_HEAD HEAD';
const REF = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const UNMERGED = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);
const OURS = /^<{7}( |$)/m;
const THEIRS = /^>{7}( |$)/m;
const MAX_NAMED = 10;
const MAX_FILES_READ = 5000;
const MAX_FILE_BYTES = 2_000_000;
const SHOWN_LINES = 15;

const named = files =>
  files.length > MAX_NAMED
    ? `${files.slice(0, MAX_NAMED).join(', ')} and ${files.length - MAX_NAMED} more`
    : files.join(', ');

function marked(root, files) {
  return files.slice(0, MAX_FILES_READ).filter(file => {
    const full = path.join(root, file);
    try {
      if (fs.statSync(full).size > MAX_FILE_BYTES) return false;
      const text = fs.readFileSync(full, 'utf8');
      return OURS.test(text) && THEIRS.test(text);
    } catch {
      // Removed since, or a folder: nothing in it to read.
      return false;
    }
  });
}

export default async (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const options = gate.options ?? {};
  const remote = options.remote ?? 'origin';
  if (typeof remote !== 'string' || !REF.test(remote)) {
    return {
      pass: false,
      message: `This gate's "remote" option is ${JSON.stringify(remote)}, which cannot name a git remote. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }

  const status = await context.exec(STATUS);
  if (neverRan(status)) return notRun(STATUS, status);
  if (status.code !== 0) {
    return notJudged(
      `Could not judge the branch: \`git status\` failed (exit ${status.code}). This gate needs a git working tree. Tell the user. It last printed:\n${tail(status.output, SHOWN_LINES)}`
    );
  }
  const unmerged = status.output
    .split(/\r?\n/)
    .filter(line => UNMERGED.has(line.slice(0, 2)))
    .map(line => line.slice(3).trim());
  if (unmerged.length > 0) {
    return {
      pass: false,
      message: `${unmerged.length} file(s) still hold an unresolved conflict: ${named(unmerged)}. Resolve each one from what both sides meant, \`git add\` it, and commit the merge.`,
      evidence: {unmerged},
    };
  }
  const merging = await context.exec(MERGE_HEAD);
  if (neverRan(merging)) return notRun(MERGE_HEAD, merging);
  if (merging.code === 0) {
    return {
      pass: false,
      message:
        'A merge is still in progress: every conflict is resolved, and the merge is not committed. Commit it, and advance again.',
    };
  }
  const changed = context.changes();
  const leftovers = changed === null ? [] : marked(context.root, changed);
  if (leftovers.length > 0) {
    return {
      pass: false,
      message: `${leftovers.length} file(s) changed in this phase still hold conflict markers (\`<<<<<<<\` and \`>>>>>>>\`): ${named(leftovers)}. A conflict was committed unresolved. Resolve it properly and commit.`,
      evidence: {markers: leftovers},
    };
  }

  const viewed = await viewPullRequest(context, commandOf(options.view, VIEW));
  if (!viewed.ok) return viewed.outcome;
  const {found, pullRequest, called} = viewed;
  if (found.state !== 'OPEN') {
    return {
      pass: false,
      message: `${called} is ${found.state === 'MERGED' ? 'merged' : 'closed'}: there is nothing left to bring up to date. Tell the user.`,
      evidence: {pullRequest},
    };
  }
  const base = found.baseRefName;
  if (typeof base !== 'string' || !REF.test(base)) {
    return notJudged(
      `Could not judge the branch: the base branch of pull request #${pullRequest.number} came back as ${JSON.stringify(base)}, which this gate cannot use. Tell the user.`,
      {pullRequest}
    );
  }
  const fetch = `git fetch ${remote} ${base}`;
  const fetched = await context.exec(fetch);
  if (neverRan(fetched)) return notRun(fetch, fetched);
  if (fetched.code !== 0) {
    return notJudged(
      `Could not judge the branch: \`${fetch}\` failed (exit ${fetched.code}), so the base branch as it is now could not be read. Tell the user. It last printed:\n${tail(fetched.output, SHOWN_LINES)}`,
      {pullRequest, base}
    );
  }
  const contained = await context.exec(CONTAINED);
  if (neverRan(contained)) return notRun(CONTAINED, contained);
  const evidence = {pullRequest, base, remote};
  if (contained.code === 1) {
    return {
      pass: false,
      message: `This branch does not hold the latest commit of ${remote}/${base}, the base of pull request #${pullRequest.number}. Merge it in (\`git merge FETCH_HEAD\`), resolve what conflicts, commit, and advance again.`,
      evidence,
    };
  }
  if (contained.code !== 0) {
    return notJudged(
      `Could not judge the branch: \`${CONTAINED}\` failed (exit ${contained.code}). Tell the user. It last printed:\n${tail(contained.output, SHOWN_LINES)}`,
      evidence
    );
  }
  return {
    pass: true,
    message: `This branch holds the latest commit of ${remote}/${base}, with no conflict left in it and no merge in progress.`,
    evidence,
  };
};
