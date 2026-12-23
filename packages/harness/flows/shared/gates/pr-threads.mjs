import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {jsonAnswer, shown} from './lib/answers.mjs';
import {neverRan} from './lib/commands.mjs';
import {
  commandOf,
  notJudged,
  unreadable,
  viewPullRequest,
} from './lib/pull-request.mjs';
import {notApplicableOutcome, readDoc} from './lib/work.mjs';

const VIEW = 'gh pr view --json number,url,state';
const QUERY = fileURLToPath(
  new URL('./lib/pr-threads.graphql', import.meta.url)
);
const STAGES = ['listed', 'answered'];
const MAX_NAMED = 10;
const MAX_TEXT_CHARS = 200;

function threadsCommand(context, option, number) {
  const given = commandOf(option, '');
  if (given !== '') return given.replaceAll('{number}', String(number));
  const query = path.relative(context.root, QUERY).replaceAll('\\', '/');
  return `gh api graphql -F owner={owner} -F name={repo} -F number=${number} -F query=@"${query}"`;
}

const record = value =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value
    : {};

function loginOf(comments) {
  const [comment] = Array.isArray(record(comments).nodes)
    ? record(comments).nodes
    : [];
  const login = record(record(comment).author).login;
  return typeof login === 'string' ? login : null;
}

function threadOf(node) {
  const thread = record(node);
  const [opened] = Array.isArray(record(thread.opened).nodes)
    ? record(thread.opened).nodes
    : [];
  const url = record(opened).url;
  if (typeof url !== 'string' || url === '') return null;
  const where =
    typeof thread.path === 'string'
      ? `${shown(thread.path, MAX_TEXT_CHARS)}${typeof thread.line === 'number' ? `:${thread.line}` : ''}`
      : 'the pull request';
  return {
    url: shown(url, MAX_TEXT_CHARS),
    where,
    resolved: thread.isResolved === true,
    openedBy: loginOf(thread.opened),
    latestBy: loginOf(thread.latest),
  };
}

function read(output) {
  const answer = jsonAnswer(output);
  const data = record(record(answer.found ? answer.value : null).data);
  const viewer = record(data.viewer).login;
  const threads = record(
    record(record(data.repository).pullRequest).reviewThreads
  );
  if (typeof viewer !== 'string' || !Array.isArray(threads.nodes)) return null;
  return {
    viewer,
    more: record(threads.pageInfo).hasNextPage === true,
    threads: threads.nodes.map(threadOf).filter(thread => thread !== null),
  };
}

function named(threads) {
  const first = threads
    .slice(0, MAX_NAMED)
    .map(thread => `${thread.where} (${thread.url})`)
    .join(', ');
  const rest = threads.length - MAX_NAMED;
  return rest > 0 ? `${first}, and ${rest} more` : first;
}

export default async (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const options = gate.options ?? {};
  const stage = options.stage ?? 'listed';
  if (!STAGES.includes(stage)) {
    return {
      pass: false,
      message: `This gate's "stage" option is ${JSON.stringify(stage)}; it takes ${STAGES.map(name => `"${name}"`).join(' or ')}. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  const doc = readDoc(context, gate, String(options.doc ?? 'survey'));
  if (!doc.ok) return {pass: false, message: doc.message};

  const viewed = await viewPullRequest(context, commandOf(options.view, VIEW));
  if (!viewed.ok) return viewed.outcome;
  const {pullRequest, called} = viewed;
  const command = threadsCommand(context, options.threads, pullRequest.number);
  const asked = await context.exec(command);
  if (neverRan(asked)) return unreadable(command, asked);
  const found = read(asked.output);
  if (found === null) return unreadable(command, asked);
  if (found.more) {
    return notJudged(
      `${called} has more than 100 review threads, which is more than this gate reads. A person must see this one through; tell the user.`,
      {pullRequest}
    );
  }

  const listed = thread => doc.text.includes(thread.url);
  const open = found.threads.filter(thread => !thread.resolved);
  const unlisted = open.filter(thread => !listed(thread));
  if (stage === 'listed') {
    const evidence = {pullRequest, open: open.length, listed: open.length};
    if (unlisted.length > 0) {
      return {
        pass: false,
        message: `${doc.rel} leaves out ${unlisted.length} of the ${open.length} open review thread(s) on pull request #${pullRequest.number}: ${named(unlisted)}. List each one with its address, as the code host gives it.`,
        evidence: {...evidence, listed: open.length - unlisted.length},
      };
    }
    return {
      pass: true,
      message:
        open.length === 0
          ? `${called} has no open review thread.`
          : `${doc.rel} lists all ${open.length} open review thread(s) on pull request #${pullRequest.number}.`,
      evidence,
    };
  }

  const taken = found.threads.filter(listed);
  const waiting = taken.filter(
    thread => !thread.resolved && thread.latestBy !== found.viewer
  );
  const evidence = {
    pullRequest,
    listed: taken.length,
    answered: taken.length - waiting.length,
    arrivedSince: unlisted.length,
  };
  if (waiting.length > 0) {
    return {
      pass: false,
      message: `${waiting.length} of the ${taken.length} review thread(s) this run took on still wait for an answer on pull request #${pullRequest.number}: ${named(waiting)}. Post the approved reply on each one, and advance again.`,
      evidence,
    };
  }
  const since =
    unlisted.length > 0
      ? ` ${unlisted.length} open thread(s) arrived after this run took stock: ${named(unlisted)}. They are not part of this run; tell the user.`
      : '';
  return {
    pass: true,
    message: `All ${taken.length} review thread(s) this run took on are answered or resolved on pull request #${pullRequest.number}.${since}`,
    evidence,
  };
};
