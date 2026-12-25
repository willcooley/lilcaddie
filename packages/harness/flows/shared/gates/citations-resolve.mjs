import * as fs from 'node:fs';
import * as path from 'node:path';

import {couldNotStart, neverRan, notRun, tail} from './lib/commands.mjs';
import {notApplicableOutcome, readDoc, withoutCode} from './lib/work.mjs';

const MAX_PATH = 200;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_NAMED = 20;
/** Paths in one git command, so that the command fits the line a Windows shell takes. */
const BATCH = 15;
const A_MINUTE = 60 * 1000;
const CODE_SPAN = /`([^`\r\n]+)`/g;
// A path, then lines: `a/b.ts:40`, `a/b.ts:40-52`, `a/b.ts:4, 9`, `a/b.ts:40:7`.
const CITATION =
  /^([^\s:*?"<>|]+):(\d+(?:[-–]\d+)?(?:, ?\d+(?:[-–]\d+)?)*)(?::\d+)?$/;
const HAS_EXTENSION = /[^/]\.[A-Za-z0-9]+$/;
const SAFE_PATH = /^[A-Za-z0-9_@+.,=()[\]/-]+$/;
// `registry.local`, `ghcr.io`: labels joined by dots, the last one letters.
const HOST_NAME = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const NOT_A_REPOSITORY = /not a git repository/i;
const MAX_SAID = 200;

/** The distinct citations of a text that name a file inside the repository. */
function citationsIn(text) {
  const found = new Map();
  for (const [, span] of withoutCode(text).matchAll(CODE_SPAN)) {
    const match = CITATION.exec(span.trim());
    if (match === null) continue;
    const file = path.posix.normalize(match[1].replaceAll('\\', '/'));
    if (file.length > MAX_PATH || /^(?:\/|~|\.\.(?:\/|$))/.test(file)) continue;
    const lines = match[2].split(/[-–,]/).map(Number);
    found.set(span.trim(), {written: `\`${span.trim()}\``, file, lines});
  }
  return [...found.values()];
}

/** How many lines the file has; null when it is not a file here, undefined when it is too large to read. */
function lineCount(root, file) {
  const full = path.join(root, file);
  const stat = fs.statSync(full, {throwIfNoEntry: false});
  if (stat === undefined || !stat.isFile()) return null;
  if (stat.size > MAX_FILE_BYTES) return undefined;
  const lines = fs.readFileSync(full, 'utf8').split('\n');
  return lines.at(-1) === '' ? lines.length - 1 : lines.length;
}

const holds = (count, lines) =>
  lines.every(line => line >= 1 && (count === undefined || line <= count));

/**
 * The paths git lists for these files, or why git gave no answer: a problem,
 * or the gate's outcome where git was never asked. Outside a git repository
 * there is nothing to list, which is an answer.
 */
async function gitPaths(context, command, files, pathspec) {
  const paths = [];
  for (let at = 0; at < files.length; at += BATCH) {
    const named = files
      .slice(at, at + BATCH)
      .map(pathspec)
      .join(' ');
    const line = `git -c core.quotepath=off ${command} -- ${named}`;
    const result = await context.exec(line, {timeoutMs: A_MINUTE});
    if (result.timedOut) return {problem: 'git took longer than a minute'};
    if (couldNotStart(result)) return {problem: 'git could not be run'};
    if (neverRan(result)) return {outcome: notRun(line, result)};
    if (result.code === 0) {
      paths.push(...result.output.split(/\r?\n/));
    } else if (!NOT_A_REPOSITORY.test(result.output)) {
      return {
        problem: `git failed (${tail(result.output, 1).slice(0, MAX_SAID)})`,
      };
    }
  }
  return {paths: paths.map(line => line.trim()).filter(line => line !== '')};
}

const anyChar = file => file.replaceAll(/[[\]]/g, '?');
const endsWithPath = (known, file) =>
  known === file || known.endsWith(`/${file}`);

/** Whether the path begins with a host name that is no folder here: an address, not a file of this repository. */
function namesAHost(root, file) {
  const [first] = file.split('/');
  return HOST_NAME.test(first) && !fs.existsSync(path.join(root, first));
}

function unjudged(doc, files, problem) {
  const more =
    files.length > MAX_NAMED ? `, and ${files.length - MAX_NAMED} more` : '';
  return {
    pass: false,
    evaluated: false,
    message: `${doc.rel} cites ${files.length} file(s) that are not here under the path it gives (${files.slice(0, MAX_NAMED).join(', ')}${more}), and ${problem} when asked to look for them. For code that has since been removed, write the path with no line; otherwise make sure git answers in this repository, then try again.`,
  };
}

export default async (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const doc = readDoc(context, gate, String(gate.options?.doc));
  if (!doc.ok) return {pass: false, message: doc.message};

  const citations = citationsIn(doc.text);
  const problems = [];
  const notChecked = [];
  const absent = [];
  for (const citation of citations) {
    const count = lineCount(context.root, citation.file);
    if (count === null) absent.push(citation);
    else if (!holds(count, citation.lines)) {
      problems.push(`${citation.written}: ${citation.file} has ${count} lines`);
    }
  }

  const wanted = [
    ...new Set(
      absent.map(({file}) => file).filter(file => SAFE_PATH.test(file))
    ),
  ];
  const pathspec = file => `"${anyChar(file)}" "*/${anyChar(file)}"`;
  const now = await gitPaths(
    context,
    'ls-files --cached --others --exclude-standard',
    wanted,
    pathspec
  );
  if (now.outcome !== undefined) return now.outcome;
  if (now.problem !== undefined) return unjudged(doc, wanted, now.problem);
  const listed = now.paths;
  const unlisted = wanted.filter(
    file => !listed.some(known => endsWithPath(known, file))
  );
  const before = await gitPaths(
    context,
    'log --all --no-renames --diff-filter=A --format= --name-only',
    unlisted,
    pathspec
  );
  if (before.outcome !== undefined) return before.outcome;
  if (before.problem !== undefined) {
    return unjudged(doc, unlisted, before.problem);
  }
  const added = before.paths;

  for (const citation of absent) {
    const {file, lines, written} = citation;
    const here = listed
      .filter(known => endsWithPath(known, file))
      .map(known => ({known, count: lineCount(context.root, known)}))
      .filter(({count}) => count !== null);
    if (here.length > 0) {
      if (!here.some(({count}) => holds(count, lines))) {
        problems.push(
          `${written}: ${here[0].known} has ${here[0].count} lines`
        );
      }
    } else if (
      !SAFE_PATH.test(file) ||
      !file.includes('/') ||
      !HAS_EXTENSION.test(file) ||
      namesAHost(context.root, file) ||
      [...listed, ...added].some(known => endsWithPath(known, file))
    ) {
      notChecked.push(written);
    } else {
      problems.push(
        `${written}: this repository has no such file, now or in its history`
      );
    }
  }

  const evidence = {
    cited: citations.length,
    notChecked: notChecked.slice(0, MAX_NAMED),
    problems: problems.slice(0, MAX_NAMED),
  };
  if (problems.length > 0) {
    const more =
      problems.length > MAX_NAMED
        ? `; and ${problems.length - MAX_NAMED} more`
        : '';
    return {
      pass: false,
      message: `${doc.rel} has ${problems.length} citation(s) whose file or line is not there: ${evidence.problems.join('; ')}${more}. Open each file and cite the line as it is now, with the path from the repository root; for code that has since been removed, write the path with no line. If what was written about it does not hold either, correct that too.`,
      evidence,
    };
  }
  return {
    pass: true,
    message: `${doc.rel} cites ${citations.length} place(s) in files, and each file and line is there${notChecked.length === 0 ? '' : `, apart from ${notChecked.length} that could not be checked (a file since deleted, or one this repository does not name)`}. Whether a line says what is claimed of it is not checked.`,
    evidence,
  };
};
