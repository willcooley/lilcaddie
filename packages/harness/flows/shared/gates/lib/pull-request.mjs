import {jsonAnswer, shown} from './answers.mjs';
import {couldNotStart, neverRan, notRun, tail} from './commands.mjs';

const MAX_LINK_CHARS = 200;
const UNREADABLE_LINES = 15;
const NO_PULL_REQUEST = /no pull requests? found/i;
const NOT_SIGNED_IN = /gh auth login|not logged in|authentication required/i;

export function commandOf(option, fallback) {
  const given =
    typeof option === 'object' && option !== null ? option.command : undefined;
  return typeof given === 'string' && given.trim() !== ''
    ? given.trim()
    : fallback;
}

function programOf(command) {
  return command.split(/\s+/)[0] ?? command;
}

export function notJudged(message, evidence) {
  return {pass: false, evaluated: false, message, evidence};
}

export function unreadable(command, result) {
  if (couldNotStart(result)) {
    return notJudged(
      `Could not judge the pull request: \`${programOf(command)}\` is not installed, or not on the PATH (\`${command}\` could not start). Ask the user to install it; lilcaddie does not install tools.`
    );
  }
  if (neverRan(result)) return notRun(command, result);
  if (NOT_SIGNED_IN.test(result.output)) {
    return notJudged(
      `Could not judge the pull request: \`${programOf(command)}\` is not signed in to the code host. A person must sign in; tell the user.`
    );
  }
  return notJudged(
    `Could not judge the pull request: \`${command}\` gave an answer this gate cannot read (exit ${result.code}). Tell the user. It last printed:\n${tail(result.output, UNREADABLE_LINES)}`
  );
}

export async function viewPullRequest(context, command) {
  const viewed = await context.exec(command);
  if (neverRan(viewed)) {
    return {ok: false, outcome: unreadable(command, viewed)};
  }
  if (NO_PULL_REQUEST.test(viewed.output)) {
    return {
      ok: false,
      outcome: {
        pass: false,
        message:
          'This branch has no pull request. Push the branch and open one, if that is yours to do in this loop; otherwise tell the user it is waiting to be opened.',
      },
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
    return {ok: false, outcome: unreadable(command, viewed)};
  }
  const pullRequest = {
    number: found.number,
    url: shown(found.url, MAX_LINK_CHARS),
    head: typeof found.headRefOid === 'string' ? found.headRefOid : null,
  };
  return {
    ok: true,
    found,
    pullRequest,
    called: `Pull request #${pullRequest.number} (${pullRequest.url})`,
  };
}
