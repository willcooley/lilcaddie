import * as fs from 'node:fs';
import * as path from 'node:path';

import {covers} from './change-size.mjs';
import {
  couldNotStart,
  neverRan,
  notRun as neverJudged,
  tail,
} from './lib/commands.mjs';
import {reportPath} from './lib/reports.mjs';
import {
  CATEGORIES,
  REPORT_FORMATS,
  addedLines,
  nonBlankLines,
  readToolReport,
  scanText,
} from './lib/slop.mjs';

const DEFAULT_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
];
const DEFAULT_MIN_LINES = 20;
const MAX_FILES = 300;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_REPORT_BYTES = 20 * 1024 * 1024;
const MAX_NAMED = 15;
const MAX_RECORDED = 50;
const A_MINUTE = 60 * 1000;
const HALF_AN_HOUR = 30 * A_MINUTE;
const SAFE_NAME = /^[A-Za-z0-9_@+.,=()[\]\/ -]+$/;
const SAFE_BASE = /^[A-Za-z0-9_.\/~^-]+$/;
const TRUNCATED = '[earlier output truncated]';
const UNTRACKED = 'git ls-files --others --exclude-standard';

const strings = (value, fallback) =>
  Array.isArray(value)
    ? value.filter(item => typeof item === 'string')
    : fallback;

const posix = file => file.replaceAll('\\', '/');

function unjudged(message, evidence) {
  return {pass: false, evaluated: false, message, evidence};
}

async function linesAdded(context, file, text, untracked, base) {
  const every = nonBlankLines(text);
  if (untracked.has(file)) return {lines: every, whole: false};
  if (!SAFE_NAME.test(file)) return {lines: every, whole: true};
  const command = `git diff --unified=0 --no-color --no-ext-diff ${base} -- "${file}"`;
  const diff = await context.exec(command, {timeoutMs: A_MINUTE});
  if (neverRan(diff)) return {outcome: neverJudged(command, diff)};
  if (diff.timedOut || diff.code !== 0) return null;
  const added = new Set(addedLines(diff.output));
  if (added.size === 0 || diff.output.includes(TRUNCATED)) {
    return {lines: every, whole: true};
  }
  return {lines: every.filter(line => added.has(line)), whole: false};
}

async function runTool(context, tool, timeoutMs) {
  const name = String(tool?.name ?? 'tool');
  const command = typeof tool?.command === 'string' ? tool.command.trim() : '';
  const format = String(tool?.format ?? name);
  if (command === '') return {name, notRun: true};
  if (!Object.hasOwn(REPORT_FORMATS, format)) {
    return {
      name,
      problem: `${name}: its "format" is ${JSON.stringify(format)}, and this gate reads only ${Object.keys(REPORT_FORMATS).join(' and ')}. A person must fix it in the loop file`,
    };
  }
  let where = null;
  if (typeof tool.report === 'string' && tool.report.trim() !== '') {
    where = reportPath(context, tool.report);
    if (!where.ok) return {name, problem: `${name}: ${where.message}`};
    context.wrote?.(where.file);
    fs.rmSync(where.file, {force: true});
  }
  const result = await context.exec(command, {timeoutMs});
  const ran = {name, command, code: result.code, timedOut: result.timedOut};
  if (result.timedOut) {
    return {...ran, problem: `${name}: \`${command}\` did not finish in time`};
  }
  if (couldNotStart(result)) {
    return {
      ...ran,
      missing: true,
      problem: `${name} is not installed, or not on the PATH (\`${command}\` could not start). Ask the user to install it; lilcaddie does not install tools`,
    };
  }
  if (neverRan(result)) return {outcome: neverJudged(command, result)};
  let text = result.output;
  if (where !== null) {
    if (!fs.existsSync(where.file)) {
      return {
        ...ran,
        problem: `${name}: \`${command}\` exited ${result.code} and did not write ${where.rel}:\n${tail(result.output, 15)}`,
      };
    }
    if (fs.statSync(where.file).size > MAX_REPORT_BYTES) {
      return {...ran, problem: `${name}: ${where.rel} is too large to read`};
    }
    text = fs.readFileSync(where.file, 'utf8');
  } else if (text.includes(TRUNCATED)) {
    return {
      ...ran,
      problem: `${name}: its report is too long to read from what it prints. A person must have it write a file and name that file as "report" in the loop file`,
    };
  }
  const ranges = readToolReport(context.root, format, text);
  if (ranges === null) {
    return {
      ...ran,
      problem: `${name}: \`${command}\` exited ${result.code} and gave no ${format} JSON report this gate can read:\n${tail(result.output, 15)}`,
    };
  }
  if (
    ranges.length > 0 &&
    !ranges.some(range => fs.existsSync(path.join(context.root, range.file)))
  ) {
    return {
      ...ran,
      problem: `${name}: its report names ${ranges[0].file} and ${ranges.length - 1} other place(s), and none is a file in this repository, so nothing it found can be placed. A person must make the command name files from the repository root (for jscpd, add \`--absolute\`) in the loop file`,
    };
  }
  return {...ran, ranges, category: REPORT_FORMATS[format].category};
}

export default async (context, gate) => {
  const options = gate.options ?? {};
  const changed = context.changes();
  if (changed === null) {
    return unjudged(
      'What this phase changed cannot be told: this is not a git working tree, or how the tree stood when the phase began was not recorded. The share of slop is measured over the lines a phase adds. Run `git init` and commit, then start the work again.'
    );
  }
  const base = String(options.base ?? 'HEAD');
  if (!SAFE_BASE.test(base)) {
    return {
      pass: false,
      message: `This gate's "base" option is ${JSON.stringify(base)}, which is not a commit git can be asked about. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  const extensions = strings(options.extensions, DEFAULT_EXTENSIONS);
  const ignore = strings(options.ignore, []);
  const wanted = changed
    .map(posix)
    .filter(
      file =>
        extensions.some(extension => file.endsWith(extension)) &&
        !ignore.some(pattern => covers(pattern, file))
    )
    .sort();
  const files = wanted.slice(0, MAX_FILES);

  const listing = await context.exec(UNTRACKED, {timeoutMs: A_MINUTE});
  if (neverRan(listing)) return neverJudged(UNTRACKED, listing);
  if (listing.timedOut || listing.code !== 0) {
    return unjudged(
      `\`${UNTRACKED}\` exited ${listing.code}, so the lines this phase added cannot be told. This gate needs git on the PATH and a repository with at least one commit.\n${tail(listing.output, 10)}`
    );
  }
  const untracked = new Set(listing.output.split(/\r?\n/).map(posix));

  const added = new Map();
  const flagged = new Map();
  let whole = 0;
  let unread = 0;
  for (const file of files) {
    const full = path.join(context.root, file);
    if (!fs.existsSync(full)) continue;
    if (fs.statSync(full).size > MAX_FILE_BYTES) {
      unread++;
      continue;
    }
    const text = fs.readFileSync(full, 'utf8');
    const lines = await linesAdded(context, file, text, untracked, base);
    if (lines === null) {
      return unjudged(
        `git could not say what changed in ${file} since ${base}, so the lines this phase added cannot be told. A person must check the "base" option in the loop file.`
      );
    }
    if (lines.outcome !== undefined) return lines.outcome;
    if (lines.whole) whole++;
    added.set(file, new Set(lines.lines));
    const found = scanText(text);
    flagged.set(
      file,
      new Map([...found].filter(([line]) => added.get(file).has(line)))
    );
  }

  const timeoutMs = Number(options.timeoutMs ?? HALF_AN_HOUR);
  const tools = [];
  for (const tool of Array.isArray(options.tools) ? options.tools : []) {
    const ran = await runTool(context, tool, timeoutMs);
    if (ran.outcome !== undefined) return ran.outcome;
    tools.push(ran);
    for (const range of ran.ranges ?? []) {
      const lines = added.get(range.file);
      if (lines === undefined) continue;
      for (const line of lines) {
        if (line < range.start || line > range.end) continue;
        const current = flagged.get(range.file).get(line);
        if (
          current === undefined ||
          CATEGORIES.indexOf(ran.category) < CATEGORIES.indexOf(current)
        ) {
          flagged.get(range.file).set(line, ran.category);
        }
      }
    }
  }

  const total = [...added.values()].reduce((sum, set) => sum + set.size, 0);
  const findings = [...flagged].flatMap(([file, lines]) =>
    [...lines]
      .sort(([a], [b]) => a - b)
      .map(([line, category]) => ({file, line, category}))
  );
  const byCategory = Object.fromEntries(
    CATEGORIES.map(category => [
      category,
      findings.filter(finding => finding.category === category).length,
    ])
  );
  const percent =
    total === 0 ? 0 : Math.round((findings.length / total) * 1000) / 10;
  const notRun = tools.filter(tool => tool.notRun).map(tool => tool.name);
  const problems = tools.flatMap(tool => tool.problem ?? []);
  const missing = tools.filter(tool => tool.missing).map(tool => tool.name);
  const evidence = {
    percent,
    lines: total,
    flagged: findings.length,
    byCategory,
    files: added.size,
    wholeFiles: whole,
    notMeasured: wanted.length - files.length + unread,
    tools: tools
      .filter(tool => tool.command !== undefined)
      .map(({name, command, code, timedOut}) => ({
        name,
        command,
        code,
        timedOut,
      })),
    notRun,
    findings: findings.slice(0, MAX_RECORDED),
  };

  if (problems.length > 0) {
    return {
      pass: false,
      evaluated: missing.length < problems.length,
      message: `Slop could not be measured in full: ${problems.join(' | ')}`,
      evidence: {...evidence, missing},
    };
  }

  const counted = CATEGORIES.filter(category => byCategory[category] > 0)
    .map(category => `${byCategory[category]} ${category}`)
    .join(', ');
  const basis =
    (whole === 0
      ? ''
      : ` ${whole} file(s) had no difference from ${base} and were counted whole.`) +
    (notRun.length === 0
      ? ''
      : ` Not run, by the loop file's choice: ${notRun.join(', ')}.`);
  const measured = `${percent}% of the ${total} line(s) this phase added to ${added.size} file(s) are flagged${counted === '' ? '' : ` (${counted})`}.${basis}`;
  const minLines = Number(options.minLines ?? DEFAULT_MIN_LINES);
  const max = options.max === undefined ? null : Number(options.max);
  if (max === null || total < minLines || percent <= max) {
    const why =
      max === null
        ? ' No ceiling is set, so this is a measurement only.'
        : total < minLines
          ? ` Fewer than ${minLines} lines is too few to judge by a percentage.`
          : ` At most ${max}% is allowed.`;
    return {pass: true, message: `Slop: ${measured}${why}`, evidence};
  }
  const named = findings
    .slice(0, MAX_NAMED)
    .map(finding => `${finding.file}:${finding.line} ${finding.category}`)
    .join('; ');
  const more =
    findings.length > MAX_NAMED
      ? `; and ${findings.length - MAX_NAMED} more`
      : '';
  return {
    pass: false,
    message: `Slop: ${measured} At most ${max}% is allowed. Flagged: ${named}${more}. For each: delete a comment that restates the code or tells the story of the change, use the code that already exists in place of a copy, remove what nothing uses, and handle or remove a catch that does nothing. Where a flagged line is right as it is, leave it and say why in your report. Do not reword a line only to get past this gate.`,
    evidence,
  };
};
