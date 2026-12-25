import * as path from 'node:path';

import {LilCaddieError, nowIso} from '@lilcaddie/shared';

import {blocks, execCommandHere} from '../loop/gates.js';
import {
  addScratchWorktree,
  branchCommit,
  changedOnBranch,
  createBranch,
  gitHere,
  headCommit,
  mergeInto,
  notFoldersIn,
  removeScratchWorktree,
  resetScratch,
} from '../orchestrator/worktree.js';
import {type WorkStatus} from '../store/schema.js';
import {
  assertOutsideAgentAndSandbox,
  judgeFolder,
  type FolderVerdict,
} from './ci.js';
import {
  MAX_LANDING_CANDIDATES,
  holdingCandidates,
  landingJudgementLimit,
} from './landing_plan.js';
import {runPreparation} from './prepare.js';
import {loadProject} from './project.js';
import {
  DEFINITION_FOLDERS,
  assertLoadedAgreed,
  definitionsUnlikeBase,
  isDefinitionPath,
  type HashedDefinitions,
} from './trust.js';

export interface LandingJudgement {
  /** Which judgement of the landing this is, from 1. The first is the base alone. */
  readonly count: number;
  /** The candidates combined on the base for it, in order. */
  readonly candidates: readonly string[];
  readonly pass: boolean;
}

export interface LandingOptions {
  readonly base: string;
  readonly loop: string;
  readonly candidates: readonly string[];
  /** A command run once in the project's folder of the place the landing works in, before anything is judged. */
  readonly prepare?: string | undefined;
  readonly onJudged?: ((judgement: LandingJudgement) => void) | undefined;
}

const LANDED_OUTCOMES = [
  'landed',
  'conflicts',
  'fails-gates',
  'not-judged',
] as const;

export interface LandedCandidate {
  readonly name: string;
  readonly outcome: (typeof LANDED_OUTCOMES)[number];
  /** The gates that failed in the judgement that left it out. */
  readonly failed: readonly string[];
}

const LANDING_OUTCOMES = [
  'landed',
  'some-landed',
  'none-landed',
  'base-fails',
  'prepare-failed',
] as const;

export interface Landing {
  readonly outcome: (typeof LANDING_OUTCOMES)[number];
  readonly base: string;
  /** The landing branch, or null when none was made. */
  readonly branch: string | null;
  readonly commit: string | null;
  readonly candidates: readonly LandedCandidate[];
  /** The gates that failed on the base alone. */
  readonly failed: readonly string[];
  readonly judged: number;
  readonly limit: number;
  readonly ms: number;
  /** The scratch folder, when it could not be removed. Absent when it is gone. */
  readonly leftover?: string;
}

function refuse(message: string, hint: string): never {
  throw new LilCaddieError(message, {code: 'E_INVALID_INPUT', hint});
}

/** The length of an instant down to its seconds: `2026-01-02T03:04:05`. */
const INSTANT_TO_SECONDS_CHARS = 19;
const MAX_NAMED_FILES = 5;

function landingBranchName(startedAt: string): string {
  const stamp = startedAt
    .slice(0, INSTANT_TO_SECONDS_CHARS)
    .replace(/[-:]/g, '')
    .replace('T', '-');
  return `landing/${stamp}`;
}

function failedGates(verdict: FolderVerdict): string[] {
  return verdict.judged
    .filter(entry => blocks(entry.result))
    .map(entry => entry.result.gate);
}

/**
 * The definitions of the base that are not the ones loaded, and first what it
 * has where a folder of them belongs and is none: a link there leads to files
 * that a branch can change under another name. Null where git could not say.
 */
function unlikeBase(
  root: string,
  base: string,
  baseCommit: string,
  definitions: HashedDefinitions
): string[] | null {
  const notFolders = notFoldersIn(root, baseCommit, DEFINITION_FOLDERS);
  const changed = definitionsUnlikeBase(root, base, definitions);
  return notFolders === null || changed === null
    ? null
    : [...new Set([...notFolders, ...changed])];
}

/** The project's folder in a worktree of its repository. */
function projectFolderIn(root: string, worktree: string): string {
  const fromTop = gitHere(root, ['rev-parse', '--show-prefix']);
  if (fromTop === null) {
    throw new LilCaddieError(
      'Nothing was landed. git could not say where in its repository this project is.',
      {
        code: 'E_LILCADDIE',
        hint: 'Run `git rev-parse --show-prefix` in the project to see what git says, then land again.',
      }
    );
  }
  return path.join(worktree, fromTop.replace(/\r?\n$/, ''));
}

interface Checked {
  readonly root: string;
  readonly baseCommit: string;
  readonly commits: ReadonlyMap<string, string>;
}

function checkedBranches(
  root: string,
  definitions: HashedDefinitions,
  options: LandingOptions
): Checked {
  const baseCommit = branchCommit(root, options.base);
  if (baseCommit === null) {
    refuse(
      `"${options.base}" is not a branch of this repository.`,
      'Name the branch to land on as --onto, e.g. --onto main. `git branch` lists the branches here.'
    );
  }
  const commits = new Map<string, string>();
  for (const name of options.candidates) {
    const commit = branchCommit(root, name);
    if (commit === null) {
      refuse(
        `"${name}" is not a branch of this repository.`,
        '`git branch` lists the branches here. Finished work comes back as sandbox/<work id> or work/<work id>.'
      );
    }
    commits.set(name, commit);
  }
  const changed = unlikeBase(root, options.base, baseCommit, definitions);
  if (changed === null || changed.length > 0) {
    refuse(
      `This checkout's loops and gates are not the ones "${options.base}" has${changed === null ? ', or could not be compared with them' : `: ${changed.slice(0, MAX_NAMED_FILES).join(', ')}`}.`,
      `A landing judges with the gates the base defines. Run it from a checkout of "${options.base}", or commit the definitions there first.`
    );
  }
  const altering = options.candidates.filter(name => {
    const differing = changedOnBranch(
      root,
      baseCommit,
      commits.get(name) ?? ''
    );
    return differing === null || differing.some(isDefinitionPath);
  });
  if (altering.length > 0) {
    refuse(
      `Nothing was landed: ${altering.join(', ')} ${altering.length === 1 ? 'changes' : 'change'} the loops or gates that would judge the landing.`,
      'A person reads such a change and merges it themself; then land the rest.'
    );
  }
  return {root, baseCommit, commits};
}

/**
 * Combines finished branches on a base in a scratch worktree, judges the
 * combination with the gates of one loop as this checkout defines them, and
 * leaves a new branch `landing/<time>` holding the candidates that pass
 * together. It prepares and judges in the project's own folder of that
 * worktree. It never moves the base, a candidate, or the checkout it is run in.
 * For a person: it writes a branch and runs gates on branches' say-so.
 */
export async function landBranches(
  start: string,
  options: LandingOptions
): Promise<Landing> {
  const hint =
    'A landing merges branches and writes a new one, on the machine the repository is on. Say which branches are ready and end your turn; the person runs `lilcaddie land` themself.';
  assertOutsideAgentAndSandbox('land branches', {agent: hint, sandbox: hint});
  const names = options.candidates;
  if (names.length === 0 || names.length > MAX_LANDING_CANDIDATES) {
    refuse(
      `${names.length} branches were named, and a landing takes 1 to ${MAX_LANDING_CANDIDATES}.`,
      `Land them in batches of ${MAX_LANDING_CANDIDATES}, each on the branch the last one left.`
    );
  }
  if (new Set(names).size !== names.length) {
    refuse('A branch is named twice.', 'Name each branch to land once.');
  }
  const project = loadProject(start);
  const loop = project.loops.get(options.loop);
  if (loop === undefined) {
    throw new LilCaddieError(`There is no loop "${options.loop}".`, {
      code: 'E_NOT_FOUND',
      hint: `Loops here: ${[...project.loops.keys()].sort().join(', ') || 'none'}.`,
    });
  }
  assertLoadedAgreed(project);
  const {definitions} = project;
  const {root, baseCommit, commits} = checkedBranches(
    project.root,
    definitions,
    options
  );
  const startedAt = nowIso();
  const branch = landingBranchName(startedAt);
  if (branchCommit(root, branch) !== null) {
    refuse(
      `There is already a branch "${branch}".`,
      'It is a landing made in this same second. Run the command again, or delete that branch first if it is not wanted.'
    );
  }
  const scratch = addScratchWorktree(root, baseCommit);
  if (!scratch.ok) {
    throw new LilCaddieError(`Nothing was landed. ${scratch.problem}`, {
      code: 'E_LILCADDIE',
      hint: '`git worktree list` shows the worktrees here; `git worktree prune` clears ones whose folders are gone.',
    });
  }

  let judged = 0;
  const outcomes = new Map<string, LandedCandidate>();
  const result = (
    outcome: Landing['outcome'],
    commit: string | null,
    failed: readonly string[] = []
  ): Landing => ({
    outcome,
    base: options.base,
    branch: commit === null ? null : branch,
    commit,
    candidates: names.map(
      name => outcomes.get(name) ?? {name, outcome: 'not-judged', failed: []}
    ),
    failed,
    judged,
    limit: landingJudgementLimit(names.length),
    ms: Date.parse(nowIso()) - Date.parse(startedAt),
  });
  const told = (candidates: readonly string[], pass: boolean): boolean => {
    judged += 1;
    options.onJudged?.({count: judged, candidates, pass});
    return pass;
  };
  const leftOut = (
    name: string,
    outcome: LandedCandidate['outcome'],
    failed: readonly string[] = []
  ): void => {
    outcomes.set(name, {name, outcome, failed});
  };
  const merge = (name: string): boolean => {
    const merged = mergeInto(
      scratch.path,
      commits.get(name) ?? '',
      `Land ${name}`
    );
    if (merged.outcome === 'failed') {
      throw new LilCaddieError(`Nothing was landed. ${merged.problem}`, {
        code: 'E_LILCADDIE',
        hint: 'A merge commit needs a name and an email: `git config user.name` and `git config user.email` say what git has.',
      });
    }
    return merged.outcome === 'merged';
  };

  const work = async (): Promise<Landing> => {
    const folder = projectFolderIn(root, scratch.path);
    if (options.prepare !== undefined) {
      const prepared = await execCommandHere(folder, options.prepare);
      if (prepared.code !== 0) return result('prepare-failed', null);
    } else if (project.preparation.setup.length > 0) {
      const prepared = await runPreparation(folder, project.preparation);
      if (!prepared.ready) return result('prepare-failed', null);
    }
    const base = await judgeFolder(loop, folder, definitions);
    if (!told([], base.pass)) {
      return result('base-fails', null, failedGates(base));
    }

    const combinable = names.filter(name => {
      if (merge(name)) return true;
      leftOut(name, 'conflicts');
      return false;
    });
    const last: {passed: string | null} = {passed: null};
    const found = await holdingCandidates(
      combinable,
      async (holding, suspects) => {
        const combination = [...holding, ...suspects];
        const [only, ...others] = suspects;
        const alone = others.length === 0 ? only : undefined;
        if (!resetScratch(scratch.path, baseCommit)) {
          throw new LilCaddieError(
            'Nothing was landed. The place the landing works in could not be put back on the base.',
            {
              code: 'E_LILCADDIE',
              hint: 'Run the landing again; it starts in a new place.',
            }
          );
        }
        if (!combination.every(merge)) {
          if (alone !== undefined) leftOut(alone, 'conflicts');
          return told(combination, false);
        }
        const verdict = await judgeFolder(loop, folder, definitions);
        if (verdict.pass) last.passed = headCommit(scratch.path);
        else if (alone !== undefined) {
          leftOut(alone, 'fails-gates', failedGates(verdict));
        }
        return told(combination, verdict.pass);
      }
    );
    for (const name of found.holding) leftOut(name, 'landed');
    if (found.holding.length === 0) return result('none-landed', null);
    const landed = last.passed;
    if (landed === null) {
      throw new LilCaddieError(
        'The candidates that hold passed together, but the commit that was judged could not be read.',
        {
          code: 'E_LILCADDIE',
          hint: 'Nothing was landed. Run the landing again; it starts in a new place.',
        }
      );
    }
    if (!createBranch(root, branch, landed)) {
      throw new LilCaddieError(
        `The candidates that hold passed together, but the branch "${branch}" could not be made.`,
        {
          code: 'E_LILCADDIE',
          hint: `The commit that was judged is ${landed}: \`git branch <name> ${landed}\` makes a branch of it.`,
        }
      );
    }
    return result(
      found.holding.length === names.length ? 'landed' : 'some-landed',
      landed
    );
  };

  let landing: Landing;
  try {
    landing = await work();
  } catch (error) {
    removeScratchWorktree(root, scratch.path);
    throw error;
  }
  return removeScratchWorktree(root, scratch.path)
    ? landing
    : {...landing, leftover: scratch.path};
}

const WORK_BRANCH_PREFIXES = ['sandbox/', 'work/'] as const;

/**
 * The branches of finished work to land: for each piece marked done, in the
 * order given, the branch a completed run brought back (`sandbox/<id>`) or,
 * failing that, the one a person worked on (`work/<id>`).
 */
export function finishedWorkBranches(
  root: string,
  work: ReadonlyArray<{readonly id: string; readonly status: WorkStatus}>
): string[] {
  const branches: string[] = [];
  for (const item of work) {
    if (branches.length === MAX_LANDING_CANDIDATES) break;
    if (item.status !== 'done') continue;
    const branch = WORK_BRANCH_PREFIXES.map(
      prefix => `${prefix}${item.id}`
    ).find(name => branchCommit(root, name) !== null);
    if (branch !== undefined) branches.push(branch);
  }
  return branches;
}
