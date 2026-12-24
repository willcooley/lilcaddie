import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

import {couldNotStart, neverRan, notRun, tail} from './commands.mjs';
import {workFolder} from './work.mjs';

export const PERF_FILE = 'perf.json';
export const BASELINE_FILE = 'baseline.json';
export const RESULTS_FILE = 'results.json';
export const CASES_FOLDER = 'cases';
export const TARGET = 'target';
export const CANDIDATE = 'candidate';

const PERF_KEYS = new Set([
  '$schema',
  'target',
  'candidate',
  'verify',
  'bench',
]);
const PLACEHOLDER = '{impl}';
const CASES_LINE = /^\s*CASES:\s*(\d+)\s*$/gim;
const VERIFY_TIMEOUT_MS = 10 * 60 * 1000;
const BENCH_TIMEOUT_MS = 2 * 60 * 1000;

const sha256 = text =>
  crypto
    .createHash('sha256')
    .update(text.replaceAll('\r\n', '\n'))
    .digest('hex');

export function numberOption(gate, key, fallback) {
  const value = gate?.options?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export const unjudged = (message, evidence) => ({
  pass: false,
  evaluated: false,
  message,
  ...(evidence === undefined ? {} : {evidence}),
});

export const shownMs = ms => `${ms.toFixed(0)} ms`;

export function fileSha256(file) {
  try {
    return sha256(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function pathOf(context, folder, value, key) {
  if (typeof value !== 'string' || value.trim() === '') {
    return {
      problem: `"${key}" must be a file's path, relative to the repository root`,
    };
  }
  const file = path.resolve(context.root, value);
  const rel = path.relative(context.root, file);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
    return {problem: `"${key}" (${value}) is outside the repository`};
  }
  const posix = rel.split(path.sep).join('/');
  if (posix.startsWith('.lilcaddie/') || posix.startsWith(`${folder.rel}/`)) {
    return {
      problem: `"${key}" (${posix}) is one of lilcaddie's own files or this run's; name a source file of the application`,
    };
  }
  return {file, rel: posix};
}

function commandOf(value, key, example) {
  if (typeof value !== 'string' || value.trim() === '') {
    return {problem: `"${key}" must be a command, e.g. "${example}"`};
  }
  if (!value.includes(PLACEHOLDER)) {
    return {
      problem: `"${key}" does not name ${PLACEHOLDER}, the file of the implementation it is run on, so it could not tell the original from the candidate`,
    };
  }
  return {command: value.trim()};
}

export function readPerf(context, gate) {
  const folder = workFolder(context, gate);
  if (!folder.ok) return folder;
  const rel = `${folder.rel}/${PERF_FILE}`;
  let text;
  try {
    text = fs
      .readFileSync(path.join(folder.dir, PERF_FILE), 'utf8')
      .replace(/^﻿/, '');
  } catch {
    return {ok: false, message: `${rel} does not exist. Write it.`};
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      message: `${rel} is not JSON (${error instanceof Error ? error.message : String(error)}). Correct it.`,
    };
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      message: `${rel} must be an object: {"target": "<file>", "candidate": "<file>", "verify": "<command>", "bench": "<command>"}.`,
    };
  }
  const problems = [];
  const unknown = Object.keys(raw).filter(key => !PERF_KEYS.has(key));
  if (unknown.length > 0) {
    problems.push(
      `it has ${unknown.map(key => `"${key}"`).join(', ')}, which it does not take (it has target, candidate, verify and bench)`
    );
  }
  const target = pathOf(context, folder, raw.target, 'target');
  if (target.problem !== undefined) {
    problems.push(target.problem);
  } else if (
    !fs.existsSync(target.file) ||
    !fs.statSync(target.file).isFile()
  ) {
    problems.push(`"target" (${target.rel}) is not a file that exists`);
  }
  const candidate = pathOf(context, folder, raw.candidate, 'candidate');
  if (candidate.problem !== undefined) {
    problems.push(candidate.problem);
  } else if (candidate.rel === target.rel) {
    problems.push(
      '"candidate" is the same file as "target". The candidate is written beside the original, which stays as it is until a candidate has won'
    );
  }
  const verify = commandOf(
    raw.verify,
    'verify',
    `node ${folder.rel}/reference/verify.mjs ${PLACEHOLDER}`
  );
  if (verify.problem !== undefined) problems.push(verify.problem);
  const bench = commandOf(
    raw.bench,
    'bench',
    `node ${folder.rel}/reference/bench.mjs ${PLACEHOLDER}`
  );
  if (bench.problem !== undefined) problems.push(bench.problem);
  if (problems.length > 0) {
    return {ok: false, message: `${rel}: ${problems.join('; ')}. Correct it.`};
  }
  return {
    ok: true,
    folder,
    rel,
    sha256: sha256(text),
    target: {file: target.file, rel: target.rel},
    candidate: {file: candidate.file, rel: candidate.rel},
    verify: verify.command,
    bench: bench.command,
  };
}

export const commandFor = (command, rel) =>
  command.replaceAll(PLACEHOLDER, rel);

export function readRecord(folder, ...parts) {
  try {
    const value = JSON.parse(
      fs.readFileSync(path.join(folder.dir, ...parts), 'utf8')
    );
    return value !== null && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

export function writeRecord(folder, parts, body) {
  const file = path.join(folder.dir, ...parts);
  folder.wrote(file);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
}

export function readBaseline(perf) {
  const where = `${perf.folder.rel}/proof/${BASELINE_FILE}`;
  const baseline = readRecord(perf.folder, 'proof', BASELINE_FILE);
  if (
    baseline === null ||
    typeof baseline.perfSha256 !== 'string' ||
    typeof baseline.targetSha256 !== 'string'
  ) {
    return {
      ok: false,
      message: `${where} is missing or unreadable, so nothing records the original the candidate is set against. lilcaddie writes that file in the reference phase; it must not be removed or edited. Stop and tell the user.`,
    };
  }
  if (baseline.perfSha256 !== perf.sha256) {
    return {
      ok: false,
      message: `${perf.rel} is not the definition the original was verified with: it changed after ${where} was recorded. A result against other commands proves nothing. Stop and tell the user.`,
    };
  }
  const original = `${perf.folder.rel}/proof/original${path.extname(perf.target.file)}`;
  return {ok: true, baseline, where, original};
}

export function countFiles(directory) {
  if (!fs.existsSync(directory)) return 0;
  return fs
    .readdirSync(directory, {withFileTypes: true})
    .reduce(
      (count, entry) =>
        count +
        (entry.isDirectory()
          ? countFiles(path.join(directory, entry.name))
          : 1),
      0
    );
}

export async function verify(context, perf, rel, gate) {
  const command = commandFor(perf.verify, rel);
  const result = await context.exec(command, {
    timeoutMs: numberOption(gate, 'timeoutMs', VERIFY_TIMEOUT_MS),
  });
  const base = {command, code: result.code, timedOut: result.timedOut};
  if (couldNotStart(result)) {
    return {
      ok: false,
      unjudged: true,
      evidence: base,
      message: `\`${command}\` could not start (exit ${result.code}). That says nothing about ${rel}. Correct the "verify" command in ${perf.rel} if this phase may still change it; otherwise stop and tell the user.\n${tail(result.output, 5)}`,
    };
  }
  if (neverRan(result)) return {ok: false, outcome: notRun(command, result)};
  if (result.timedOut) {
    return {
      ok: false,
      evidence: base,
      message: `\`${command}\` did not finish in time. Find what hangs: an implementation that never returns on some input is wrong.\n${tail(result.output, 20)}`,
    };
  }
  if (result.code !== 0) {
    return {
      ok: false,
      evidence: base,
      message: `\`${command}\` failed (exit ${result.code}): ${rel} does not agree with the reference. Fix ${rel}, not the reference.\n${tail(result.output, 40)}`,
    };
  }
  const last = [...result.output.matchAll(CASES_LINE)].at(-1);
  const cases = last === undefined ? null : Number(last[1]);
  const minCases = numberOption(gate, 'minCases', 100);
  if (cases === null) {
    return {
      ok: false,
      evidence: base,
      message: `\`${command}\` passed but printed no line "CASES: <number>", so nothing says how many distinct inputs it compared. The verify script prints that line last, counting distinct inputs and not loop iterations.`,
    };
  }
  if (cases < minCases) {
    return {
      ok: false,
      evidence: {...base, cases},
      message: `\`${command}\` compared ${cases} distinct input(s) and at least ${minCases} must be compared. Agreement on a few inputs proves little.`,
    };
  }
  return {ok: true, command, cases, evidence: {...base, cases}};
}

export async function timed(context, perf, rel, gate) {
  const command = commandFor(perf.bench, rel);
  const began = performance.now();
  const result = await context.exec(command, {
    timeoutMs: numberOption(gate, 'benchTimeoutMs', BENCH_TIMEOUT_MS),
  });
  const ms = performance.now() - began;
  if (couldNotStart(result)) {
    return {
      ok: false,
      unjudged: true,
      message: `\`${command}\` could not start (exit ${result.code}).\n${tail(result.output, 5)}`,
    };
  }
  if (neverRan(result)) return {ok: false, outcome: notRun(command, result)};
  if (result.timedOut) {
    return {
      ok: false,
      message: `\`${command}\` did not finish in time.\n${tail(result.output, 10)}`,
    };
  }
  if (result.code !== 0) {
    return {
      ok: false,
      message: `\`${command}\` failed (exit ${result.code}).\n${tail(result.output, 20)}`,
    };
  }
  return {ok: true, command, ms};
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function shuffled(items) {
  const order = [...items];
  for (let at = order.length - 1; at > 0; at--) {
    const other = Math.floor(Math.random() * (at + 1));
    [order[at], order[other]] = [order[other], order[at]];
  }
  return order;
}
