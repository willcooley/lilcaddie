import * as fs from 'node:fs';
import * as path from 'node:path';

import {CLAIM_TRAILER} from '@lilcaddie/core';
import {LilCaddieError, isInside, type RunId} from '@lilcaddie/shared';

import {gitIn} from './commands.js';

const STEP = 'prepare-commit-msg';
const KEPT_STEP = `${STEP}.before-lilcaddie`;
const STEP_MARK = '# lilcaddie-claim-step';
const MAX_MESSAGE_BYTES = 1024 * 1024;
const EXECUTABLE = 0o755;

export interface InstalledClaimStep {
  readonly hook: string;
  readonly kept: boolean;
}

export interface RemovedClaimStep {
  readonly removed: boolean;
  readonly restored: boolean;
}

interface GitFolders {
  readonly gitFolder: string;
  readonly hooks: string;
}

function gitFolders(root: string): GitFolders | null {
  const folder = gitIn(root, ['rev-parse', '--git-common-dir']);
  const hooks = gitIn(root, ['rev-parse', '--git-path', 'hooks']);
  if (!folder.ok || !hooks.ok) return null;
  return {
    gitFolder: path.resolve(root, folder.stdout.trim()),
    hooks: path.resolve(root, hooks.stdout.trim()),
  };
}

function requireGitFolders(root: string): GitFolders {
  const folders = gitFolders(root);
  if (folders !== null) return folders;
  throw new LilCaddieError(`${root} is not in a git repository.`, {
    code: 'E_INVALID_INPUT',
    hint: 'Run this inside the repository whose commits should name their runs. Nothing was written.',
  });
}

function claimLine(command: string): string {
  return `${command} claim add "$1" >/dev/null 2>&1 || true`;
}

function stepText(command: string): string {
  return [
    '#!/bin/sh',
    `${STEP_MARK}: names the live lilcaddie run in each commit's message.`,
    '# Written by `lilcaddie claim on`; `lilcaddie claim off` takes it out.',
    `before="$(dirname "$0")/${KEPT_STEP}"`,
    'if [ -x "$before" ]; then',
    '  "$before" "$@" || exit $?',
    'fi',
    claimLine(command),
    'exit 0',
    '',
  ].join('\n');
}

function isOwnStep(file: string): boolean {
  try {
    return fs.readFileSync(file, 'utf8').includes(STEP_MARK);
  } catch {
    // No step there, or not readable: not lilcaddie's.
    return false;
  }
}

export function installClaimStep(
  root: string,
  command: string
): InstalledClaimStep {
  const {gitFolder, hooks} = requireGitFolders(root);
  if (!isInside(gitFolder, hooks)) {
    throw new LilCaddieError(
      `This repository keeps its git hooks in ${hooks}, outside its git folder, so lilcaddie writes nothing there. Add this line to that folder's ${STEP} yourself: ${claimLine(command)}`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A hooks folder in the working tree is shared through the branch, and lilcaddie’s step carries a path of this machine. Nothing was written.',
      }
    );
  }
  const hook = path.join(hooks, STEP);
  const kept = path.join(hooks, KEPT_STEP);
  fs.mkdirSync(hooks, {recursive: true});
  if (fs.existsSync(hook) && !isOwnStep(hook)) {
    if (fs.existsSync(kept)) {
      throw new LilCaddieError(
        `${hook} is not lilcaddie’s, and a step is already kept as ${kept}.`,
        {
          code: 'E_INVALID_INPUT',
          hint: `Decide which of the two is the repository’s own ${STEP}, delete or move the other, then run \`lilcaddie claim on\` again. Nothing was written.`,
        }
      );
    }
    fs.renameSync(hook, kept);
    try {
      fs.writeFileSync(hook, stepText(command), {mode: EXECUTABLE});
    } catch (error) {
      // The repository's own step goes back where it was before the failure is passed on.
      fs.renameSync(kept, hook);
      throw error;
    }
    return {hook, kept: true};
  }
  fs.writeFileSync(hook, stepText(command), {mode: EXECUTABLE});
  return {hook, kept: fs.existsSync(kept)};
}

export function uninstallClaimStep(root: string): RemovedClaimStep {
  const {hooks} = requireGitFolders(root);
  const hook = path.join(hooks, STEP);
  const kept = path.join(hooks, KEPT_STEP);
  if (!isOwnStep(hook)) return {removed: false, restored: false};
  fs.rmSync(hook);
  if (!fs.existsSync(kept)) return {removed: true, restored: false};
  fs.renameSync(kept, hook);
  return {removed: true, restored: true};
}

function readMessage(gitFolder: string, file: string): string | null {
  if (!isInside(gitFolder, file)) return null;
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > MAX_MESSAGE_BYTES) return null;
  return fs.readFileSync(file, 'utf8');
}

export function addClaim(root: string, file: string, runId: RunId): boolean {
  const line = `${CLAIM_TRAILER}: ${runId}`;
  try {
    const folders = gitFolders(root);
    const message =
      folders === null
        ? null
        : readMessage(folders.gitFolder, path.resolve(root, file));
    if (message === null) return false;
    if (message.split(/\r?\n/).some(written => written.trimEnd() === line)) {
      return false;
    }
    return gitIn(root, [
      'interpret-trailers',
      '--in-place',
      '--if-exists',
      'addIfDifferent',
      '--trailer',
      line,
      path.resolve(root, file),
    ]).ok;
  } catch {
    // A commit is never held up by its claim: no line is added.
    return false;
  }
}
