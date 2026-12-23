import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

import {neverRan, notRun} from './commands.mjs';
import {workFolder} from './work.mjs';

export const PLAN_FILE = 'tune.json';
export const BASELINE_FILE = 'baseline.json';
export const RESULTS_FILE = 'results.json';
export const CANDIDATE_DIR = 'candidate';
export const BASELINE = 'baseline';
export const CANDIDATE = 'candidate';

const AGENT_FILE = 'agent-command.txt';
const CASES_DIR = '.lilcaddie/cases';
const DEFINITIONS_DIR = '.lilcaddie';
const REPLAY_SCHEMA = 'lilcaddie.tune-replay/1';
const CASE_FORMAT = 'lilcaddie.case/';
const RUN_ID = /^r_[a-z0-9]{8,32}$/;
const PLAN_KEYS = new Set(['$schema', 'cases']);
const CASE_KEYS = new Set(['case', 'holdout']);
const MAX_CASES = 12;
const DEFAULT_MIN_CASES = 3;
const DEFAULT_TIMES = 3;
const MAX_TIMES = 10;
const DEFAULT_ROUNDS = 2;
const DEFAULT_AT_ONCE = 2;
const MAX_AT_ONCE = 4;
const DEFAULT_ROUND_TIMEOUT_MS = 15 * 60 * 1000;
const REPLAY_TIMEOUT_MS = 60 * 60 * 1000;
const REPLAY_SLACK_MS = 5 * 60 * 1000;
const NOT_FOUND_CODES = new Set([127, 9009]);
const MEASURED_CODES = new Set([0, 2]);
const MAX_CANDIDATE_FILES = 200;
const MAX_ROUNDS = 20;
const MAX_INCLUDED = 32;
const INCLUDED_PATH = /^[A-Za-z0-9._][A-Za-z0-9._/-]*$/;
const EPSILON = 1e-9;

const sha256 = text =>
  crypto
    .createHash('sha256')
    .update(text.replaceAll('\r\n', '\n'))
    .digest('hex');

export function tail(output, lines) {
  return output.trimEnd().split(/\r?\n/).slice(-lines).join('\n');
}

export const shown = score => score.toFixed(2);

export const reaches = (score, bar) => score + EPSILON >= bar;

export function numberOption(gate, key, fallback) {
  const value = gate?.options?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function wholeOption(gate, key, fallback, most) {
  const value = numberOption(gate, key, fallback);
  return Number.isInteger(value) && value >= 1 && value <= most
    ? value
    : fallback;
}

export function replayCommands(gate) {
  const text = key =>
    typeof gate?.options?.[key] === 'string' ? gate.options[key].trim() : '';
  const lilcaddie = text('lilcaddie');
  const agent = text('agent');
  const missing = [
    lilcaddie === ''
      ? 'options.lilcaddie (how lilcaddie is run from a shell here)'
      : null,
    agent === ''
      ? 'options.agent (the command that starts the agent whose text is being tuned)'
      : null,
  ].filter(part => part !== null);
  if (missing.length > 0) {
    return {
      ok: false,
      message: `This gate is missing ${missing.join(' and ')}. A person must set it in the loop file under .lilcaddie/loops/. Stop and tell the user.`,
    };
  }
  const include = gate?.options?.include ?? [];
  if (
    !Array.isArray(include) ||
    include.length > MAX_INCLUDED ||
    include.some(each => typeof each !== 'string' || !INCLUDED_PATH.test(each))
  ) {
    return {
      ok: false,
      message: `This gate's options.include must be a list of at most ${MAX_INCLUDED} paths inside the repository, such as ["node_modules"]: what git ignores and each copy still needs. A person must correct it in the loop file under .lilcaddie/loops/. Stop and tell the user.`,
    };
  }
  return {
    ok: true,
    lilcaddie,
    agent: agent.replaceAll('{lilcaddie}', lilcaddie),
    include,
  };
}

function readJson(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    return value !== null && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function caseProblems(context, entry, index, seen) {
  const at = `cases[${index}]`;
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
    return {problems: [`${at} is not an object`]};
  }
  const problems = [];
  const unknown = Object.keys(entry).filter(key => !CASE_KEYS.has(key));
  if (unknown.length > 0) {
    problems.push(
      `${at} has ${unknown.map(key => `"${key}"`).join(', ')}, which a case does not have (it has case and holdout)`
    );
  }
  if (entry.holdout !== undefined && typeof entry.holdout !== 'boolean') {
    problems.push(`${at}: "holdout" is true or false`);
  }
  if (typeof entry.case !== 'string' || !RUN_ID.test(entry.case)) {
    problems.push(
      `${at} needs a "case": the id of a run that \`lilcaddie case freeze\` has kept, e.g. "r_mx81xifbe91e8b"`
    );
    return {problems};
  }
  if (seen.has(entry.case)) {
    problems.push(`${at} repeats the case ${entry.case}`);
    return {problems};
  }
  seen.add(entry.case);
  const rel = `${CASES_DIR}/${entry.case}.json`;
  const file = path.join(context.root, rel);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    problems.push(
      `${at}: ${rel} does not exist. A case is kept with \`lilcaddie case freeze ${entry.case}\``
    );
    return {problems};
  }
  const frozen = readJson(file);
  if (
    frozen === null ||
    typeof frozen.format !== 'string' ||
    !frozen.format.startsWith(CASE_FORMAT) ||
    typeof frozen.loop !== 'string'
  ) {
    problems.push(
      `${at}: ${rel} is not a case \`lilcaddie case freeze\` wrote`
    );
    return {problems};
  }
  if (typeof frozen.commit !== 'string' || frozen.commit === '') {
    problems.push(
      `${at}: ${rel} records no commit, so its work cannot be done again from where it began`
    );
  }
  return {
    problems,
    found: {
      id: entry.case,
      holdout: entry.holdout === true,
      loop: frozen.loop,
      goal: typeof frozen.goal === 'string' ? frozen.goal : null,
      text,
    },
  };
}

export function readPlan(context, gate) {
  const folder = workFolder(context, gate);
  if (!folder.ok) return folder;
  const rel = `${folder.rel}/${PLAN_FILE}`;
  let text;
  try {
    text = fs
      .readFileSync(path.join(folder.dir, PLAN_FILE), 'utf8')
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
      message: `${rel} must be an object: {"cases": [{"case": "<run id>"}, {"case": "<run id>", "holdout": true}]}.`,
    };
  }
  const problems = [];
  const unknown = Object.keys(raw).filter(key => !PLAN_KEYS.has(key));
  if (unknown.length > 0) {
    problems.push(
      `it has ${unknown.map(key => `"${key}"`).join(', ')}, which it does not have (it has cases)`
    );
  }
  const minCases = numberOption(gate, 'minCases', DEFAULT_MIN_CASES);
  const minHoldout = numberOption(gate, 'minHoldout', 1);
  const listed = Array.isArray(raw.cases) ? raw.cases : [];
  const cases = [];
  if (!Array.isArray(raw.cases)) {
    problems.push('"cases" must be a list of cases');
  } else {
    if (listed.length < minCases) {
      problems.push(
        `it has ${listed.length} case(s) and needs at least ${minCases}: a score over fewer says little`
      );
    }
    if (listed.length > MAX_CASES) {
      problems.push(
        `it has ${listed.length} cases and may have at most ${MAX_CASES}: an agent does every one of them several times for the baseline and again for every candidate`
      );
    }
    const seen = new Set();
    listed.slice(0, MAX_CASES).forEach((entry, index) => {
      const checked = caseProblems(context, entry, index, seen);
      problems.push(...checked.problems);
      if (checked.found !== undefined) cases.push(checked.found);
    });
    if (problems.length === 0) {
      const held = cases.filter(each => each.holdout).length;
      if (held < minHoldout) {
        problems.push(
          `${held} case(s) are marked "holdout": true and at least ${minHoldout} must be. Held-out cases show whether the text got better, or was only written to the cases`
        );
      }
      if (held === cases.length) {
        problems.push(
          'every case is held out, so nothing would show what goes wrong. Leave "holdout" off most of them'
        );
      }
    }
  }
  if (problems.length > 0) {
    return {ok: false, message: `${rel}: ${problems.join('; ')}. Correct it.`};
  }
  return {
    ok: true,
    folder,
    rel,
    sha256: sha256([text, ...cases.map(each => each.text)].join('\n')),
    cases: cases.map(({text: _text, ...each}) => each),
  };
}

export function settingsProblem(settings) {
  const needed = settings.rounds * settings.roundTimeoutMs + REPLAY_SLACK_MS;
  if (needed <= REPLAY_TIMEOUT_MS) return null;
  const minutes = ms => Math.round(ms / 60_000);
  return `This gate gives a replay ${settings.rounds} round(s) of up to ${minutes(settings.roundTimeoutMs)} minutes each, and one replay may take at most ${minutes(REPLAY_TIMEOUT_MS)} minutes with ${minutes(REPLAY_SLACK_MS)} kept for making and judging the copy. A replay stopped part-way leaves its copy behind and measures nothing. A person must lower options.rounds or options.roundTimeoutMs in the loop file under .lilcaddie/loops/. Stop and tell the user.`;
}

export function measureSettings(gate) {
  return {
    times: wholeOption(gate, 'times', DEFAULT_TIMES, MAX_TIMES),
    rounds: wholeOption(gate, 'rounds', DEFAULT_ROUNDS, MAX_ROUNDS),
    atOnce: wholeOption(gate, 'atOnce', DEFAULT_AT_ONCE, MAX_AT_ONCE),
    roundTimeoutMs: wholeOption(
      gate,
      'roundTimeoutMs',
      DEFAULT_ROUND_TIMEOUT_MS,
      REPLAY_TIMEOUT_MS
    ),
  };
}

function filesUnder(directory, prefix = '') {
  let entries;
  try {
    entries = fs.readdirSync(directory, {withFileTypes: true});
  } catch {
    return [];
  }
  return entries
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap(entry => {
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      return entry.isDirectory()
        ? filesUnder(path.join(directory, entry.name), relative)
        : [relative];
    })
    .slice(0, MAX_CANDIDATE_FILES);
}

export function readCandidateFolder(context, plan) {
  const dir = path.join(plan.folder.dir, CANDIDATE_DIR);
  const rel = `${plan.folder.rel}/${CANDIDATE_DIR}`;
  const hash = crypto.createHash('sha256');
  const changed = [];
  for (const relative of filesUnder(dir)) {
    const text = fs
      .readFileSync(path.join(dir, relative), 'utf8')
      .replaceAll('\r\n', '\n');
    hash.update(`${relative}\n${text}\n`);
    let now = null;
    try {
      now = fs
        .readFileSync(
          path.join(context.root, DEFINITIONS_DIR, relative),
          'utf8'
        )
        .replaceAll('\r\n', '\n');
    } catch {
      now = null;
    }
    if (now !== text) changed.push(relative);
  }
  return {dir, rel, sha256: hash.digest('hex'), changed};
}

async function eachLimited(items, limit, work) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const at = next++;
      results[at] = await work(items[at]);
    }
  };
  await Promise.all(
    Array.from({length: Math.min(limit, items.length)}, worker)
  );
  return results;
}

const REPLAY_START = /\{\s*"schema":\s*"lilcaddie\.tune-replay\/1"/;
const MAX_END_TRIES = 50;

function documentIn(output) {
  const from = output.search(REPLAY_START);
  if (from === -1) return null;
  let to = output.lastIndexOf('}');
  for (let tries = 0; tries < MAX_END_TRIES && to > from; tries++) {
    try {
      return JSON.parse(output.slice(from, to + 1));
    } catch {
      // Something printed after the document ends in a brace too: try the one before.
      to = output.lastIndexOf('}', to - 1);
    }
  }
  return null;
}

function replayIn(output) {
  const parsed = documentIn(output);
  return parsed !== null &&
    typeof parsed === 'object' &&
    parsed.schema === REPLAY_SCHEMA &&
    typeof parsed.score === 'number' &&
    typeof parsed.completed === 'boolean' &&
    typeof parsed.failedEvaluations === 'number' &&
    typeof parsed.definitions === 'string' &&
    typeof parsed.candidate?.digest === 'string' &&
    Array.isArray(parsed.candidate?.changes) &&
    Array.isArray(parsed.gates)
    ? parsed
    : null;
}

export async function measureAll(context, plan, spec) {
  const dir = path.join(plan.folder.dir, 'runs', spec.role);
  plan.folder.wrote(dir);
  fs.rmSync(dir, {recursive: true, force: true});
  fs.mkdirSync(dir, {recursive: true});
  const {times, rounds, atOnce, roundTimeoutMs} = spec.settings;
  const candidate =
    spec.candidate === null
      ? ''
      : ` --candidate "${path.relative(context.root, spec.candidate).split(path.sep).join('/')}"`;
  const wanted = plan.cases.flatMap(each =>
    Array.from({length: times}, (_, index) => ({...each, n: index + 1}))
  );
  let notFound = null;
  let outcome = null;
  let problem = null;
  let unmeasured = null;
  let otherDefinitions = false;
  const included = spec.commands.include
    .map(each => ` --include "${each}"`)
    .join('');
  // A file keeps the agent command's quoting, which a shell would take apart.
  fs.writeFileSync(path.join(dir, AGENT_FILE), `${spec.commands.agent}\n`);
  const commandFile = path
    .relative(context.root, path.join(dir, AGENT_FILE))
    .split(path.sep)
    .join('/');

  const one = async replay => {
    if (
      outcome !== null ||
      notFound !== null ||
      problem !== null ||
      unmeasured !== null ||
      otherDefinitions
    ) {
      return null;
    }
    const line = `${spec.commands.lilcaddie} tune replay ${replay.id}${candidate}${included} --rounds ${rounds} --timeout-ms ${roundTimeoutMs} --json --command-file "${commandFile}"`;
    const result = await context.exec(line, {
      timeoutMs: Math.min(
        REPLAY_TIMEOUT_MS,
        rounds * roundTimeoutMs + REPLAY_SLACK_MS
      ),
    });
    if (neverRan(result)) {
      outcome = notRun(line, result);
      return null;
    }
    if (NOT_FOUND_CODES.has(result.code)) {
      notFound = `\`${line}\` could not start (exit ${result.code}).\n${tail(result.output, 5)}`;
      return null;
    }
    const measured = MEASURED_CODES.has(result.code)
      ? replayIn(result.output)
      : null;
    if (measured === null) {
      problem = result.timedOut
        ? `Doing case ${replay.id} again did not end in time.`
        : `Doing case ${replay.id} again did not give a measurement (exit ${result.code}):\n${tail(result.output, 12)}`;
      return null;
    }
    if (typeof measured.agentFailed === 'string') {
      const said =
        typeof measured.output?.text === 'string'
          ? `\n${tail(measured.output.text, 8)}`
          : '';
      unmeasured = `Doing case ${replay.id} again measured nothing: ${measured.agentFailed}${said}`;
      return null;
    }
    if (
      typeof spec.definitions === 'string' &&
      measured.definitions !== spec.definitions
    ) {
      otherDefinitions = true;
      return null;
    }
    const kept = {
      id: replay.id,
      holdout: replay.holdout,
      n: replay.n,
      score: measured.score,
      completed: measured.completed,
      status: measured.status,
      rounds: measured.rounds,
      evaluations: measured.evaluations,
      failedEvaluations: measured.failedEvaluations,
      tokens: typeof measured.tokens === 'number' ? measured.tokens : null,
      gates: measured.gates,
    };
    fs.writeFileSync(
      path.join(dir, `${replay.id}-${replay.n}.json`),
      `${JSON.stringify(kept, null, 2)}\n`
    );
    return {
      ...kept,
      definitions: measured.definitions,
      candidate: measured.candidate,
    };
  };

  const [first, ...rest] = wanted;
  const replays = first === undefined ? [] : [await one(first)];
  replays.push(...(await eachLimited(rest, atOnce, one)));
  const measured = replays.filter(replay => replay !== null);
  return {
    replays: measured,
    outcome,
    notFound,
    problem,
    unmeasured,
    otherDefinitions,
    definitions: measured[0]?.definitions ?? null,
    candidate: measured[0]?.candidate ?? null,
  };
}

const mean = scores =>
  scores.length === 0
    ? null
    : scores.reduce((sum, score) => sum + score, 0) / scores.length;

export function summary(plan, replays) {
  const scores = {};
  const spread = {};
  for (const each of plan.cases) {
    const own = replays
      .filter(replay => replay.id === each.id)
      .map(replay => replay.score);
    scores[each.id] = mean(own) ?? 0;
    spread[each.id] =
      own.length === 0 ? [0, 0] : [Math.min(...own), Math.max(...own)];
  }
  const held = plan.cases.filter(each => each.holdout).map(each => each.id);
  const read = replays
    .map(replay => replay.tokens)
    .filter(tokens => tokens !== null);
  return {
    count: plan.cases.length,
    replays: replays.length,
    completed: replays.filter(replay => replay.completed).length,
    all: mean(plan.cases.map(each => scores[each.id])) ?? 0,
    heldCount: held.length,
    held: mean(held.map(id => scores[id])) ?? 0,
    tokens: mean(read),
    tokenReadings: read.length,
    scores,
    spread,
  };
}

export function forgetHeldOut(plan, role) {
  const dir = path.join(plan.folder.dir, 'runs', role);
  const held = plan.cases.filter(each => each.holdout).map(each => each.id);
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (held.some(id => name.startsWith(`${id}-`))) {
      fs.rmSync(path.join(dir, name), {force: true});
    }
  }
}

export function readRecord(folder, ...parts) {
  return readJson(path.join(folder.dir, ...parts));
}

export function writeRecord(folder, parts, body) {
  const file = path.join(folder.dir, ...parts);
  folder.wrote(file);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
}

export function readBaseline(plan) {
  const where = `${plan.folder.rel}/proof/${BASELINE_FILE}`;
  const baseline = readRecord(plan.folder, 'proof', BASELINE_FILE);
  if (
    baseline === null ||
    typeof baseline.all !== 'number' ||
    typeof baseline.held !== 'number' ||
    typeof baseline.definitions !== 'string' ||
    baseline.scores === null ||
    typeof baseline.scores !== 'object'
  ) {
    return {
      ok: false,
      message: `${where} is missing or unreadable, so there is no score to beat. lilcaddie writes that file in the baseline phase; it must not be removed or edited. Stop and tell the user.`,
    };
  }
  if (baseline.planSha256 !== plan.sha256) {
    return {
      ok: false,
      message: `${plan.rel}, or a case it names, is not what the baseline was measured on: it changed after ${where} was recorded. A score against other cases proves nothing. Stop and tell the user.`,
    };
  }
  return {ok: true, baseline};
}
