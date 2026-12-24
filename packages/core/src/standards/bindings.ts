import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  LilCaddieError,
  errorChain,
  isLilCaddieError,
  removeTree,
} from '@lilcaddie/shared';

import {runGit} from '../orchestrator/git_copy.js';
import {
  CASES_DIR,
  THIS_FOLDER,
  judgeCommand,
  type CheckRuntime,
  type CheckVerdict,
} from './checks.js';
import {judgeGrep, memoryFiles} from './grep.js';
import type {ReadDocument} from './project.js';
import type {Signoff} from './record.js';
import type {
  Binding,
  BoundConcept,
  CommandCheck,
  FileSet,
  Library,
} from './schema.js';

const SAMPLE_PREFIX = 'sample-';
type Sample = BoundConcept['samples']['good'][number];

/** How one concept's check did on its samples. */
export interface ConceptTrial {
  readonly concept: string;
  /** The check passed every good sample and failed every bad one. */
  readonly tells: boolean;
  /** The check was not run: a command is run only once a person approved the binding. */
  readonly untried: boolean;
  readonly problems: readonly string[];
}

export interface BindingTrial {
  readonly framework: string;
  readonly concepts: readonly ConceptTrial[];
  /** Problems with the binding as a whole: names the library does not know. */
  readonly problems: readonly string[];
}

/** Whether a binding passes its own trial: every concept tells good from bad, and nothing else is wrong. */
export function trialPasses(
  trial: BindingTrial,
  allowUntried: boolean
): boolean {
  return (
    trial.problems.length === 0 &&
    trial.concepts.every(
      one =>
        one.problems.length === 0 &&
        (one.tells || (allowUntried && one.untried))
    )
  );
}

function grepTrial(
  concept: string,
  bound: BoundConcept,
  fileSets: Readonly<Record<string, FileSet>>
): ConceptTrial {
  if (bound.check.type !== 'grep') {
    return {concept, tells: false, untried: true, problems: []};
  }
  const check = bound.check;
  const problems: string[] = [];
  for (const sample of bound.samples.good) {
    const verdict = judgeGrep(check, memoryFiles([sample]), fileSets);
    if (verdict.status !== 'pass')
      problems.push(
        `It fails the good sample ${sample.path}: ${verdict.detail}`
      );
  }
  for (const sample of bound.samples.bad) {
    const verdict = judgeGrep(check, memoryFiles([sample]), fileSets);
    if (verdict.status !== 'fail')
      problems.push(
        `It does not fail the bad sample ${sample.path}: ${verdict.detail}`
      );
  }
  return {concept, tells: problems.length === 0, untried: false, problems};
}

/** What a command check needs to be tried on its samples. */
type TrialRuntime = Pick<CheckRuntime, 'exec' | 'root' | 'signal'>;

/**
 * Judges a command check on one sample, in a folder of its own under `.lilcaddie/state`: only a folder of the
 * repository is there for a machine that runs the commands of a sandbox. The folder is a git repository too,
 * since scanners leave out what git ignores, as it does `.lilcaddie`.
 */
async function judgeSample(
  check: CommandCheck,
  sample: Sample,
  runtime: TrialRuntime
): Promise<CheckVerdict> {
  const parent = path.join(runtime.root, CASES_DIR);
  fs.mkdirSync(parent, {recursive: true});
  const folder = fs.mkdtempSync(path.join(parent, SAMPLE_PREFIX));
  try {
    const made = runGit(folder, ['init', '--quiet', '--template=']);
    if (!made.ok) {
      throw new LilCaddieError(
        `git could not make a repository for the sample: ${made.err}`,
        {
          code: 'E_STORE',
          hint: 'Check that git runs in this repository, then judge the gate again.',
        }
      );
    }
    const file = path.join(folder, sample.path);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, sample.content);
    return await judgeCommand(
      check,
      runtime,
      THIS_FOLDER,
      `${CASES_DIR}/${path.basename(folder)}`
    );
  } finally {
    removeTree(folder);
  }
}

async function commandTrial(
  concept: string,
  bound: BoundConcept,
  runtime: TrialRuntime
): Promise<ConceptTrial> {
  if (bound.check.type !== 'command')
    return {concept, tells: false, untried: true, problems: []};
  const check = bound.check;
  const problems: string[] = [];
  for (const [kind, samples] of [
    ['good', bound.samples.good],
    ['bad', bound.samples.bad],
  ] as const) {
    for (const sample of samples) {
      try {
        const verdict = await judgeSample(check, sample, runtime);
        if (verdict.status === 'unjudged')
          problems.push(
            `On the ${kind} sample ${sample.path} it could not be judged: ${verdict.detail}`
          );
        else if ((verdict.status === 'pass') !== (kind === 'good')) {
          problems.push(
            `It ${kind === 'good' ? 'fails the good' : 'does not fail the bad'} sample ${sample.path}: ${verdict.detail}`
          );
        }
      } catch (error) {
        if (isLilCaddieError(error, 'E_UNTRUSTED')) throw error;
        problems.push(
          `The ${kind} sample ${sample.path} could not be tried: ${errorChain(error)}`
        );
      }
    }
  }
  return {concept, tells: problems.length === 0, untried: false, problems};
}

/**
 * Tries each of a binding's checks on its own samples: a check that does not pass every good sample and fail every
 * bad one cannot tell them apart and is refused. Grep checks are tried always. A command check is run only when a
 * runtime is given, which the caller does only for a binding a person has approved as it stands: before that,
 * its command is an agent's, and lilcaddie does not run it.
 */
export async function tryBinding(
  library: Library,
  binding: Binding,
  options: {
    readonly runtime?: TrialRuntime | undefined;
  }
): Promise<BindingTrial> {
  const problems: string[] = [];
  const concepts = new Set(library.concepts.map(one => one.id));
  const endpoints = new Set(library.interfaces.endpoints.map(one => one.id));
  for (const name of Object.keys(binding.concepts)) {
    if (!concepts.has(name))
      problems.push(
        `The binding maps "${name}", which is not a concept the library defines.`
      );
  }
  for (const name of Object.keys(binding.endpoints)) {
    if (!endpoints.has(name))
      problems.push(
        `The binding says how to send "${name}", which is not an endpoint the library defines.`
      );
  }
  const fileSets = {...library.fileSets, ...binding.fileSets};
  const trials: ConceptTrial[] = [];
  for (const [concept, bound] of Object.entries(binding.concepts).sort(
    ([a], [b]) => a.localeCompare(b)
  )) {
    if (bound.check.type === 'grep') {
      trials.push(grepTrial(concept, bound, fileSets));
    } else if (options.runtime !== undefined) {
      trials.push(await commandTrial(concept, bound, options.runtime));
    } else {
      trials.push({concept, tells: false, untried: true, problems: []});
    }
  }
  return {framework: binding.framework, concepts: trials, problems};
}

/** The binding to check by: the one approved file whose hash a person signed, if exactly one is. */
export function approvedBinding(
  documents: ReadonlyArray<ReadDocument<Binding>>,
  signoffs: readonly Signoff[]
):
  | {readonly binding: Binding; readonly path: string; readonly hash: string}
  | {readonly binding: null; readonly why: string} {
  const approved = documents.flatMap(document =>
    document.ok &&
    signoffs.some(
      one =>
        one.kind === 'approve' &&
        one.subject === document.path &&
        one.hash === document.hash
    )
      ? [document]
      : []
  );
  if (approved.length === 1 && approved[0] !== undefined) {
    return {
      binding: approved[0].value,
      path: approved[0].path,
      hash: approved[0].hash,
    };
  }
  if (approved.length > 1) {
    return {
      binding: null,
      why: `more than one binding is approved (${approved.map(one => one.path).join(', ')}): keep one in .lilcaddie/standards/bindings.`,
    };
  }
  if (documents.length === 0) {
    return {
      binding: null,
      why: 'the project has no binding yet. The bind flow drafts one (`lilcaddie start bind --goal "<the framework>"`).',
    };
  }
  const waiting = documents.map(one => one.path).join(', ');
  return {
    binding: null,
    why: `no binding is approved as it now stands (${waiting}). A person reads it and runs \`lilcaddie standards approve <file>\` in their own terminal; a binding that changed since needs approving again.`,
  };
}
