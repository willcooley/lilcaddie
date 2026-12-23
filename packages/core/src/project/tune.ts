import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {z} from 'zod';

import {
  ENV,
  LilCaddieError,
  canonicalJson,
  envFlag,
  errorChain,
  isInside,
  lf,
  nowIso,
  sha256,
  stripBom,
  toPosix,
  truncate,
  walkFiles,
  type RunId,
} from '@lilcaddie/shared';

import {tokensUsed} from '../activity/usage.js';
import type {FrozenCase} from '../engine/cases.js';
import {assertHuman} from '../engine/context.js';
import {advanceEvaluations, gateHistory} from '../engine/history.js';
import {copyRepository, restartHistory} from '../orchestrator/git_copy.js';
import type {RunStatus} from '../store/schema.js';
import {openStore} from '../store/store.js';
import {roundCount, roundTime} from './drive.js';
import {PROJECT_DIR} from './locate.js';
import {loadProject} from './project.js';
import {replayRun} from './replay.js';
import {
  DEFINITION_PATHS,
  assertLoadedAgreed,
  assertStillAsLoaded,
  type AgreementOptions,
} from './trust.js';

export const CANDIDATE_FOLDERS = ['loops', 'skills'] as const;
export const MAX_CANDIDATE_FILES = 1;
export const MAX_CANDIDATE_LINES = 40;
export const DEFAULT_MEASURE_ROUNDS = 4;
export const MAX_MEASURE_ROUNDS = 20;
const MAX_CANDIDATE_ENTRIES = 200;
const MAX_FAILURE_CHARS = 1_200;
const REMOVE_RETRIES = 5;
export const COPY_PREFIX = 'lilcaddie-replay-copy-';
export const STALE_COPY_HOURS = 24;
const HOUR_MS = 3_600_000;
const MAX_COPIES_SWEPT = 200;
const LOOPS_FOLDER = 'loops/';
const APPROVAL_GATE = 'approval';

export const TUNE_AREA = 'tune';
export const TUNE_CANDIDATE_DIR = 'candidate';
export const TUNE_RESULTS_FILE = 'results.json';

const tuneResultsSchema = z.looseObject({
  pass: z.boolean(),
  candidateDigest: z.string().min(1),
  definitions: z.string().min(1),
});
export type TuneResults = Readonly<z.infer<typeof tuneResultsSchema>>;

export function parseTuneResults(text: string): TuneResults | null {
  try {
    const parsed = tuneResultsSchema.safeParse(JSON.parse(stripBom(text)));
    return parsed.success ? parsed.data : null;
  } catch {
    // Not JSON: not a record of a measurement.
    return null;
  }
}

export interface CandidateChange {
  readonly path: string;
  readonly added: number;
  readonly removed: number;
}

export interface Candidate {
  readonly digest: string;
  readonly changes: readonly CandidateChange[];
}

export interface MeasureOptions extends AgreementOptions {
  readonly command: string;
  readonly candidate?: string | undefined;
  readonly rounds?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly include?: readonly string[] | undefined;
  readonly prepare?: ((copy: string) => void) | undefined;
}

export interface MeasuredGate {
  readonly phase: string;
  readonly gate: string;
  readonly failures: number;
  readonly lastFailure: string | null;
}

export interface CaseMeasure {
  readonly case: RunId;
  readonly loop: string;
  readonly commit: string;
  readonly status: RunStatus;
  readonly completed: boolean;
  readonly rounds: number;
  readonly evaluations: number;
  readonly failedEvaluations: number;
  readonly score: number;
  readonly tokens: number | null;
  readonly gates: readonly MeasuredGate[];
  readonly approvalsLeftOut: number;
  readonly agentFailed: string | null;
  readonly candidate: Candidate;
  readonly definitions: string;
  readonly output: string;
}

export const NO_CANDIDATE: Candidate = {
  digest: sha256(canonicalJson({})),
  changes: [],
};

function refused(message: string, hint: string, cause?: unknown): never {
  throw new LilCaddieError(message, {code: 'E_INVALID_INPUT', hint, cause});
}

const loopTextSchema = z.looseObject({
  phases: z.array(z.looseObject({})),
});

function withoutInstructions(text: string, label: string): string {
  let json: unknown;
  try {
    json = JSON.parse(stripBom(text));
  } catch (cause) {
    refused(
      `${label} is not JSON, so it is not a loop.`,
      'A candidate rewords the "instructions" of a phase and leaves the file a loop.',
      cause
    );
  }
  const loop = loopTextSchema.safeParse(json);
  if (!loop.success) {
    refused(
      `${label} is not a loop: it has no list of phases.`,
      'A candidate rewords the "instructions" of a phase and leaves everything else as it is.'
    );
  }
  return canonicalJson({
    ...loop.data,
    phases: loop.data.phases.map(phase => ({...phase, instructions: ''})),
  });
}

function linesChanged(
  before: string,
  after: string
): {readonly added: number; readonly removed: number} {
  const left = new Map<string, number>();
  for (const line of lf(before).split('\n')) {
    left.set(line, (left.get(line) ?? 0) + 1);
  }
  let added = 0;
  for (const line of lf(after).split('\n')) {
    const known = left.get(line) ?? 0;
    if (known === 0) added += 1;
    else left.set(line, known - 1);
  }
  let removed = 0;
  for (const count of left.values()) removed += count;
  return {added, removed};
}

export function readCandidate(root: string, directory: string): Candidate {
  const definitions = path.join(root, PROJECT_DIR);
  const files = fs.existsSync(directory) ? walkFiles(directory) : [];
  if (files.length > MAX_CANDIDATE_ENTRIES) {
    refused(
      `${directory} holds ${files.length} files, which is not one change.`,
      `A candidate is a copy of the one file under ${PROJECT_DIR}/ it rewords, at the same path below the candidate folder.`
    );
  }
  const hashes: Record<string, string> = {};
  const changes: CandidateChange[] = [];
  for (const file of files) {
    const relative = toPosix(file);
    const label = `The candidate's ${relative}`;
    if (!CANDIDATE_FOLDERS.some(folder => relative.startsWith(`${folder}/`))) {
      refused(
        `${label} is not text an agent is shown. A candidate may hold files under ${CANDIDATE_FOLDERS.join('/ and ')}/ only.`,
        'Gates, commands, configuration and templates decide what passes: they are a person’s to change, and never part of a candidate.'
      );
    }
    const target = path.join(definitions, relative);
    const before = isInside(definitions, target) ? readText(target) : null;
    if (before === null) {
      refused(
        `${label} has no file of that name under ${PROJECT_DIR}/ to change.`,
        `A candidate rewords text that is there; it adds no file. Copy ${PROJECT_DIR}/<path> to the same path below the candidate folder and change the copy.`
      );
    }
    const after = readText(path.join(directory, file));
    if (after === null) {
      refused(`${label} cannot be read.`, 'Write it again as UTF-8 text.');
    }
    if (sha256(lf(before)) === sha256(lf(after))) continue;
    if (
      relative.startsWith(LOOPS_FOLDER) &&
      withoutInstructions(before, `${PROJECT_DIR}/${relative}`) !==
        withoutInstructions(after, label)
    ) {
      refused(
        `${label} changes more than the "instructions" of its phases.`,
        'In a loop only the instructions are text. Its gates, outputs, policy and order are how the work is judged: put them back exactly as they are.'
      );
    }
    hashes[relative] = sha256(lf(after));
    changes.push({path: relative, ...linesChanged(before, after)});
  }
  if (changes.length > MAX_CANDIDATE_FILES) {
    refused(
      `The candidate changes ${changes.length} files (${changes.map(change => change.path).join(', ')}), and a candidate is one change.`,
      'Keep the one change you expect most from and put the other files back as they are: two changes measured together cannot be told apart.'
    );
  }
  const lines = changes.reduce(
    (sum, change) => sum + change.added + change.removed,
    0
  );
  if (lines > MAX_CANDIDATE_LINES) {
    refused(
      `The candidate adds or removes ${lines} lines, and a candidate may change at most ${MAX_CANDIDATE_LINES}.`,
      'Change one rule, not the whole text: a rewrite drifts toward short, general wording and loses what earlier runs taught.'
    );
  }
  return {digest: sha256(canonicalJson(hashes)), changes};
}

function readText(file: string): string | null {
  try {
    return fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : null;
  } catch {
    // Not there, or not readable: the caller says which file.
    return null;
  }
}

export function copyDefinitions(root: string, copy: string): void {
  for (const relative of DEFINITION_PATHS) {
    const to = path.join(copy, relative);
    fs.rmSync(to, {recursive: true, force: true});
    const from = path.join(root, relative);
    if (fs.existsSync(from)) fs.cpSync(from, to, {recursive: true});
  }
}

function overlayCandidate(
  copy: string,
  candidateDir: string | undefined,
  candidate: Candidate
): void {
  if (candidateDir === undefined) return;
  for (const change of candidate.changes) {
    fs.copyFileSync(
      path.join(candidateDir, change.path),
      path.join(copy, PROJECT_DIR, change.path)
    );
  }
}

export function applyCandidate(root: string, directory: string): Candidate {
  assertHuman('put a tuned candidate in place');
  const candidate = readCandidate(root, directory);
  for (const change of candidate.changes) {
    fs.copyFileSync(
      path.join(directory, change.path),
      path.join(root, PROJECT_DIR, change.path)
    );
  }
  return candidate;
}

export function measureScore(
  completed: boolean,
  failedEvaluations: number
): number {
  return completed ? 1 / (1 + failedEvaluations) : 0;
}

interface Judged {
  readonly evaluations: number;
  readonly failedEvaluations: number;
  readonly gates: readonly MeasuredGate[];
  readonly tokens: number | null;
}

function readJudged(storeFile: string, runId: RunId): Judged {
  const store = openStore(storeFile);
  try {
    const advances = advanceEvaluations(store.db, runId);
    const judged = new Set<number>();
    const failed = new Set<number>();
    const gates = new Map<string, MeasuredGate>();
    for (const result of gateHistory(store.db, runId)) {
      if (!advances.has(result.eventSeq)) continue;
      judged.add(result.eventSeq);
      const key = `${result.phase}\n${result.gate}`;
      const known = gates.get(key) ?? {
        phase: result.phase,
        gate: result.gate,
        failures: 0,
        lastFailure: null,
      };
      if (result.pass || !result.enforced) {
        gates.set(key, known);
        continue;
      }
      failed.add(result.eventSeq);
      gates.set(key, {
        ...known,
        failures: known.failures + 1,
        lastFailure: truncate(result.message, MAX_FAILURE_CHARS),
      });
    }
    const tokens = tokensUsed(store.db, runId);
    return {
      evaluations: judged.size,
      failedEvaluations: failed.size,
      gates: [...gates.values()],
      tokens: tokens > 0 ? tokens : null,
    };
  } finally {
    store.close();
  }
}

const loopGatesSchema = z.looseObject({
  phases: z.array(
    z.looseObject({
      gates: z.array(z.looseObject({type: z.string().optional()})).optional(),
    })
  ),
});

// Nobody is there to approve in a copy, so a run would stop at the first approval and never be scored.
function leaveOutApprovals(copy: string): number {
  const directory = path.join(copy, PROJECT_DIR, 'loops');
  let left = 0;
  for (const file of fs.existsSync(directory) ? walkFiles(directory) : []) {
    if (!file.endsWith('.json')) continue;
    const absolute = path.join(directory, file);
    const text = readText(absolute);
    if (text === null) continue;
    let json: unknown;
    try {
      json = JSON.parse(stripBom(text));
    } catch {
      // Not a loop that loads: loading the copy says so.
      continue;
    }
    const loop = loopGatesSchema.safeParse(json);
    if (!loop.success) continue;
    let here = 0;
    const phases = loop.data.phases.map(phase => {
      if (phase.gates === undefined) return phase;
      const kept = phase.gates.filter(gate => gate.type !== APPROVAL_GATE);
      here += phase.gates.length - kept.length;
      return {...phase, gates: kept};
    });
    if (here === 0) continue;
    left += here;
    fs.writeFileSync(
      absolute,
      `${JSON.stringify({...loop.data, phases}, null, 2)}\n`
    );
  }
  return left;
}

// A replay that is killed cannot remove its copy, so each one starts by removing those long abandoned.
function sweepStaleCopies(): void {
  const before = Date.parse(nowIso()) - STALE_COPY_HOURS * HOUR_MS;
  let names: string[];
  try {
    names = fs.readdirSync(os.tmpdir());
  } catch {
    // The temporary folder cannot be listed: nothing to sweep.
    return;
  }
  const copies = names
    .filter(name => name.startsWith(COPY_PREFIX))
    .slice(0, MAX_COPIES_SWEPT);
  for (const name of copies) {
    const directory = path.join(os.tmpdir(), name);
    try {
      if (fs.statSync(directory).mtimeMs >= before) continue;
      fs.rmSync(directory, {recursive: true, force: true});
    } catch {
      // In use, or gone already: left for a later replay.
    }
  }
}

export async function measureCase(
  start: string,
  frozen: FrozenCase,
  options: MeasureOptions
): Promise<CaseMeasure> {
  if (envFlag(ENV.driver)) {
    refused(
      'Nothing was measured: this process was itself started to do a run’s work, and that work is not measuring another.',
      'Do the work of the current phase (`lilcaddie status` says what it is) and stop.'
    );
  }
  if (options.command.trim() === '') {
    refused(
      'Nothing was measured: no command was given to do the work.',
      'Name what starts the agent, e.g. claude -p "Run lilcaddie status and do what it says."'
    );
  }
  const rounds = roundCount(
    options.rounds,
    DEFAULT_MEASURE_ROUNDS,
    MAX_MEASURE_ROUNDS
  );
  const timeoutMs = roundTime(options.timeoutMs);
  const project = loadProject(start);
  if (options.requireTrust === true) assertLoadedAgreed(project);
  if (!project.loops.has(frozen.loop)) {
    throw new LilCaddieError(
      `This project has no loop "${frozen.loop}", which the case was a run of.`,
      {
        code: 'E_NOT_FOUND',
        hint: `Loops here: ${[...project.loops.keys()].sort().join(', ') || 'none'}.`,
      }
    );
  }
  const {commit} = frozen;
  if (commit === null) {
    refused(
      `Case ${frozen.run} records no commit, so its work cannot be done again from where it began.`,
      'Measure with cases frozen from runs that began in a git working tree.'
    );
  }
  const candidate =
    options.candidate === undefined
      ? NO_CANDIDATE
      : readCandidate(project.root, options.candidate);
  if (options.candidate !== undefined && candidate.changes.length === 0) {
    refused(
      `Nothing was measured: ${options.candidate} holds no file that differs from ${PROJECT_DIR}/, so there is no candidate to measure.`,
      `Name the candidate's folder: it holds a copy of the one file under ${PROJECT_DIR}/ it rewords, at the same path. Leave --candidate out to measure the text as it stands.`
    );
  }
  const definitions = project.definitions.digest;

  sweepStaleCopies();
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), COPY_PREFIX));
  try {
    const copy = path.join(scratch, 'copy');
    copyRepository(project.root, copy, {
      at: commit,
      include: options.include,
    });
    copyDefinitions(project.root, copy);
    assertStillAsLoaded(project, copy);
    overlayCandidate(copy, options.candidate, candidate);
    const approvalsLeftOut = leaveOutApprovals(copy);
    options.prepare?.(copy);
    restartHistory(
      copy,
      'Where this case began, under the definitions it is measured with'
    );
    const copied = loadProject(copy);
    if (
      path.resolve(copied.root) !== path.resolve(copy) ||
      !isInside(copy, copied.storeFile)
    ) {
      refused(
        `Nothing was measured: the copy's record would be kept at ${copied.storeFile}, outside the copy.`,
        `Unset ${ENV.db} and ${ENV.root}: each measurement keeps a record of its own and throws it away.`
      );
    }
    const done = await replayRun(copied, copied.storeFile, frozen, {
      command: options.command,
      rounds,
      timeoutMs,
      marks: {[ENV.gate]: '', [ENV.db]: '', [ENV.root]: ''},
    });
    const judged = readJudged(copied.storeFile, done.run);
    const completed = done.status === 'completed';
    const {failed} = done;
    return {
      case: frozen.run,
      loop: frozen.loop,
      commit,
      status: done.status,
      completed,
      rounds: done.rounds,
      score: measureScore(completed, judged.failedEvaluations),
      ...judged,
      approvalsLeftOut,
      agentFailed:
        completed || failed === null
          ? null
          : failed.timedOut
            ? `The command did not end within its time in round ${failed.round}.`
            : `The command exited ${failed.code} in round ${failed.round}.`,
      candidate,
      definitions,
      output: done.output,
    };
  } finally {
    try {
      fs.rmSync(scratch, {
        recursive: true,
        force: true,
        maxRetries: REMOVE_RETRIES,
      });
    } catch (error) {
      // A copy left behind in the temporary folder costs disk, not correctness.
      process.emitWarning(
        `lilcaddie could not remove ${scratch}: ${errorChain(error)}`
      );
    }
  }
}
