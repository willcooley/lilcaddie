import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  ENV,
  LilCaddieError,
  MINUTE_MS,
  isInside,
  nowIso,
  oneLine,
  readEnv,
} from '@lilcaddie/shared';

import type {CheckoutPrepared} from '../engine/context.js';
import {execCommandHere, type ChildMarks} from '../loop/gates.js';
import {commandRunner} from '../loop/remote_exec.js';
import {ignoredPaths} from '../orchestrator/worktree.js';
import {appendEvent} from '../store/ledger.js';
import {openStore} from '../store/store.js';
import {resolveStoreFile} from './locate.js';
import {hasPreparation, loadProject, type Preparation} from './project.js';
import {trustProblem} from './trust.js';

const MIB = 1_048_576;
const MAX_COPIED_MIB = 1;
const LAST_LINES = 20;
const SECOND_MS = 1_000;

// A command works on the checkout it runs in, wherever this process's own record is kept.
const COMMAND_MARKS: ChildMarks = {
  [ENV.gate]: '1',
  [ENV.db]: '',
  [ENV.root]: '',
};

type PreparedCommand = CheckoutPrepared['commands'][number];
type NotCopied = CheckoutPrepared['notCopied'][number];

/** What preparing a checkout did. `lastLines` is for the person only and is never recorded. */
export interface Prepared extends CheckoutPrepared {
  readonly lastLines: readonly string[];
}

/** What running the preparation's commands did, before anything is copied or recorded. */
export interface CommandsRun {
  readonly ready: boolean;
  readonly commands: readonly PreparedCommand[];
  readonly failed: CheckoutPrepared['failed'];
  readonly timedOut: boolean;
  readonly lastLines: readonly string[];
}

function elapsedSeconds(from: string): number {
  return Math.max(
    0,
    Math.round((Date.parse(nowIso()) - Date.parse(from)) / SECOND_MS)
  );
}

function lastLinesOf(output: string): string[] {
  const lines = output.replaceAll('\r\n', '\n').split('\n');
  while (lines.length > 0 && lines.at(-1) === '') lines.pop();
  return lines.slice(-LAST_LINES);
}

/**
 * Runs the preparation's commands in `checkout`, one at a time in order,
 * under one limit for them all, stopping at the first that does not exit 0.
 */
export async function runPreparation(
  checkout: string,
  preparation: Preparation
): Promise<CommandsRun> {
  const deadline = Date.parse(nowIso()) + preparation.minutes * MINUTE_MS;
  const commands: PreparedCommand[] = [];
  for (const command of preparation.setup) {
    const started = nowIso();
    const ran = await execCommandHere(
      checkout,
      command,
      {timeoutMs: Math.max(1, deadline - Date.parse(nowIso()))},
      COMMAND_MARKS
    );
    const done = {command, code: ran.code, seconds: elapsedSeconds(started)};
    commands.push(done);
    if (ran.code !== 0) {
      return {
        ready: false,
        commands,
        failed: {command, code: ran.code},
        timedOut: ran.timedOut,
        lastLines: lastLinesOf(ran.output),
      };
    }
  }
  return {ready: true, commands, failed: null, timedOut: false, lastLines: []};
}

/** The path as git is asked about it: on Windows a backslash separates folders too. */
function gitPath(file: string): string {
  return path.sep === '\\' ? file.replaceAll('\\', '/') : file;
}

/**
 * Copies each named file that git ignores into the checkout; says which were
 * not copied, and why. A file reached through a link, at either end, is not
 * copied: it could be outside the repository, or land outside the checkout.
 */
function copyFiles(
  root: string,
  checkout: string,
  files: readonly string[]
): {copied: string[]; notCopied: NotCopied[]} {
  const copied: string[] = [];
  const notCopied: NotCopied[] = [];
  const ignored = ignoredPaths(root, files.map(gitPath));
  for (const file of files) {
    const from = path.join(root, file);
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(from);
    } catch {
      // Not there, or not readable: either way it is not copied.
      notCopied.push({path: file, why: 'missing'});
      continue;
    }
    if (
      stat.isSymbolicLink() ||
      !isInside(root, from) ||
      !isInside(checkout, path.join(checkout, file))
    ) {
      notCopied.push({path: file, why: 'link'});
    } else if (stat.isDirectory()) {
      notCopied.push({path: file, why: 'folder'});
    } else if (!stat.isFile()) {
      notCopied.push({path: file, why: 'missing'});
    } else if (!ignored.has(gitPath(file))) {
      notCopied.push({path: file, why: 'tracked'});
    } else if (stat.size > MAX_COPIED_MIB * MIB) {
      notCopied.push({path: file, why: 'too-large'});
    } else {
      const to = path.join(checkout, file);
      try {
        fs.mkdirSync(path.dirname(to), {recursive: true});
        fs.copyFileSync(from, to);
        copied.push(file);
      } catch {
        // It cannot be read, or cannot be written there: it is named, and the rest go on.
        notCopied.push({path: file, why: 'failed'});
      }
    }
  }
  return {copied, notCopied};
}

function record(
  checkout: string,
  prepared: CheckoutPrepared,
  actor: string
): void {
  const store = openStore(resolveStoreFile(checkout));
  try {
    store.write(tx =>
      appendEvent(tx, {kind: 'checkout.prepared', actor, payload: prepared})
    );
  } finally {
    store.close();
  }
}

/**
 * The refusal of a checkout whose preparation, loops or gates no person has
 * agreed to run. `message` says what was not done and why.
 */
export function untrustedPreparation(
  message: string,
  more = ''
): LilCaddieError {
  return new LilCaddieError(message, {
    code: 'E_UNTRUSTED',
    hint: `A person reads what its loops, gates and preparation would run, then runs \`lilcaddie trust\` in their own terminal.${more}`,
  });
}

/**
 * Makes a checkout lilcaddie has just made ready to work in, as the
 * repository at `root` states: copies the named ignored files, runs the
 * commands, and records the outcome in the checkout's own store, with no
 * command output and no file contents. Null where nothing is stated.
 */
export async function prepareCheckout(
  root: string,
  checkout: string,
  options: {readonly actor?: string | undefined} = {}
): Promise<Prepared | null> {
  if (commandRunner() !== undefined) {
    throw new LilCaddieError(
      'A checkout is prepared on the machine the repository is on, not from the sandbox.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Ask the person to make the checkout on their own machine. Nothing was run.',
      }
    );
  }
  const project = loadProject(root);
  const {preparation} = project;
  if (!hasPreparation(preparation)) return null;
  if (readEnv(ENV.db) !== undefined || readEnv(ENV.root) !== undefined) {
    throw new LilCaddieError(
      `Nothing was run to prepare the checkout: it keeps a record of its own, and ${ENV.db} or ${ENV.root} points every checkout at one record.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Unset ${ENV.db} and ${ENV.root}, then start it again.`,
      }
    );
  }
  const problem = trustProblem(project.root);
  if (problem !== null) {
    throw untrustedPreparation(
      `Nothing was run to prepare the checkout. ${problem}`
    );
  }
  const {copied, notCopied} = copyFiles(
    project.root,
    checkout,
    preparation.copy
  );
  const ran = await runPreparation(checkout, preparation);
  const prepared: CheckoutPrepared = {
    ready: ran.ready,
    commands: [...ran.commands],
    copied,
    notCopied,
    failed: ran.failed,
    timedOut: ran.timedOut,
  };
  record(checkout, prepared, options.actor ?? 'lilcaddie');
  return {...prepared, lastLines: ran.lastLines};
}

const NOT_COPIED_WHY: Readonly<Record<NotCopied['why'], string>> = {
  missing: 'it is not there',
  folder: 'it is a folder',
  link: 'it is a link',
  tracked: 'git does not ignore it',
  failed: 'it could not be read, or could not be written there',
  'too-large': `it is larger than ${MAX_COPIED_MIB} MiB`,
};

/**
 * Says what preparing a checkout did, one line each. The last lines of a
 * failed command's output are added only for a person at a terminal.
 */
export function describePrepared(
  prepared: Prepared,
  forPerson: boolean
): string[] {
  const lines = prepared.commands.map(
    ({command, code, seconds}) =>
      `${code === 0 ? 'Ran' : 'Failed'} \`${command}\` (${seconds}s)`
  );
  for (const {path: file, why} of prepared.notCopied) {
    lines.push(`Did not copy ${file}: ${NOT_COPIED_WHY[why]}.`);
  }
  if (prepared.failed !== null) {
    lines.push(
      prepared.timedOut
        ? `The checkout is not ready: \`${prepared.failed.command}\` timed out.`
        : `The checkout is not ready: \`${prepared.failed.command}\` exited with code ${prepared.failed.code}.`
    );
    if (forPerson && prepared.lastLines.length > 0) {
      lines.push(
        'Its last lines:',
        // A command's output may carry terminal control sequences; print none of them.
        ...prepared.lastLines.map(line => `  ${oneLine(line)}`)
      );
    }
  }
  return lines;
}
