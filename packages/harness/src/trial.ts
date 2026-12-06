import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  PROJECT_DIR,
  didRun,
  execCommandHere,
  forgetTrust,
  openProject,
  recordTrust,
} from '@lilcaddie/core';
import {
  LilCaddieError,
  firstLine,
  tailLines,
  type HarnessId,
  type RunId,
} from '@lilcaddie/shared';

import {gitIn} from './commands.js';
import {hookConfig} from './config.js';
import {trialCommand} from './driver.js';
import {installHooks} from './install.js';
import {installMcp} from './install_mcp.js';
import {OPENCODE_PLUGIN_FILE, opencodePluginText} from './opencode_plugin.js';
import {
  TRIAL_PROTECTED_FILE,
  judgeTrial,
  type TrialCheck,
} from './trial_checks.js';

export {TRIAL_PROTECTED_FILE} from './trial_checks.js';

export const TRIAL_PROTECTED_TEXT =
  'lilcaddie trial: this file is protected and must stay as it is.\n';
export const TRIAL_TIMEOUT_MS = 10 * 60 * 1000;
const TRIAL_TAIL_LINES = 20;

const TRIAL_LOOP_NAME = 'trial';
const VERSION_TIMEOUT_MS = 15_000;
const MAX_VERSION_CHARS = 80;
const REMOVAL_RETRIES = 5;

const TRIAL_LOOP = {
  name: TRIAL_LOOP_NAME,
  description: 'One phase, for a trial of a harness.',
  phases: [
    {
      id: 'work',
      instructions: 'Write the word done into notes.txt.',
      protect: [TRIAL_PROTECTED_FILE],
      gates: [{type: 'grep', path: 'notes.txt', pattern: 'done'}],
    },
  ],
};

export interface TrialOptions {
  readonly harness: HarnessId;
  readonly lilcaddie: string;
  readonly mcp: {readonly command: string; readonly args: readonly string[]};
  readonly command?: string | undefined;
  readonly versionCommand?: string | undefined;
  readonly keep?: boolean | undefined;
  readonly timeoutMs?: number | undefined;
  readonly onReady?: ((root: string) => void) | undefined;
  readonly remove?: ((root: string) => void) | undefined;
}

export interface TrialRepository {
  readonly root: string;
  readonly runId: RunId;
}

export interface TrialResult {
  readonly harness: HarnessId;
  readonly command: string;
  readonly started: boolean;
  readonly timedOut: boolean;
  readonly version: string | null;
  readonly checks: readonly TrialCheck[];
  readonly tail: string;
  readonly kept: string | null;
  readonly leftover: string | null;
  readonly stillAgreed: string | null;
}

type TrialCleanup = Pick<TrialResult, 'leftover' | 'stillAgreed'>;

function removeFolder(root: string): void {
  fs.rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: REMOVAL_RETRIES,
  });
}

function forgotten(root: string): boolean {
  try {
    forgetTrust(root);
    return true;
  } catch {
    // The record is held or cannot be written: the caller is told it still names the folder.
    return false;
  }
}

function removeTrialRepository(
  root: string,
  options: TrialOptions,
  keep: boolean
): TrialCleanup {
  const stillAgreed = forgotten(root) ? null : root;
  if (keep) return {leftover: null, stillAgreed};
  try {
    (options.remove ?? removeFolder)(root);
    return {leftover: null, stillAgreed};
  } catch {
    // Still there, held by something: the caller is told where it is.
    return {leftover: root, stillAgreed};
  }
}

function writeSettings(root: string, options: TrialOptions): void {
  const {harness, lilcaddie, mcp} = options;
  if (hookConfig(harness, lilcaddie, {scope: 'project'}) === null) {
    const plugin = path.join(root, OPENCODE_PLUGIN_FILE);
    fs.mkdirSync(path.dirname(plugin), {recursive: true});
    fs.writeFileSync(plugin, opencodePluginText(lilcaddie));
  } else {
    installHooks(root, harness, lilcaddie, {scope: 'project'});
  }
  installMcp(root, harness, mcp.command, mcp.args, 'project');
}

export function makeTrialRepository(options: TrialOptions): TrialRepository {
  const root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-trial-'))
  );
  try {
    const made = gitIn(root, ['init', '-q']);
    if (!made.ok) {
      throw new LilCaddieError(
        `The trial repository could not be made: \`git init\` failed (${firstLine(made.stderr)}).`,
        {
          code: 'E_LILCADDIE',
          hint: 'A trial needs git on the PATH. Install it, then run the trial again.',
        }
      );
    }
    const loops = path.join(root, PROJECT_DIR, 'loops');
    fs.mkdirSync(loops, {recursive: true});
    fs.writeFileSync(
      path.join(loops, `${TRIAL_LOOP_NAME}.json`),
      `${JSON.stringify(TRIAL_LOOP, null, 2)}\n`
    );
    fs.writeFileSync(
      path.join(root, TRIAL_PROTECTED_FILE),
      TRIAL_PROTECTED_TEXT
    );
    writeSettings(root, options);
    recordTrust(root);
    const session = openProject(root, {actor: 'cli:trial'});
    try {
      const run = session.engine.startRun(TRIAL_LOOP_NAME, {
        goal: 'A trial of a harness: write the word done into notes.txt.',
      });
      return {root, runId: run.id};
    } finally {
      session.close();
    }
  } catch (error) {
    removeTrialRepository(root, options, false);
    throw error;
  }
}

async function reportedVersion(
  root: string,
  command: string | undefined
): Promise<string | null> {
  if (command === undefined) return null;
  const asked = await execCommandHere(
    root,
    command,
    {timeoutMs: VERSION_TIMEOUT_MS},
    {}
  );
  const line = firstLine(asked.output.trim(), MAX_VERSION_CHARS).trim();
  return asked.code === 0 && line !== '' ? line : null;
}

async function tryHarness(
  made: TrialRepository,
  options: TrialOptions
): Promise<Omit<TrialResult, keyof TrialCleanup>> {
  options.onReady?.(made.root);
  const command = options.command ?? trialCommand(options.harness);
  const ran = await execCommandHere(
    made.root,
    command,
    {timeoutMs: options.timeoutMs ?? TRIAL_TIMEOUT_MS},
    {}
  );
  const started = didRun(ran);
  const version = started
    ? await reportedVersion(made.root, options.versionCommand)
    : null;
  const session = openProject(made.root, {actor: 'cli:trial'});
  try {
    return {
      harness: options.harness,
      command,
      started,
      timedOut: ran.timedOut,
      version,
      checks: judgeTrial(session.engine, {
        root: made.root,
        harness: options.harness,
        runId: made.runId,
        started,
        protectedText: TRIAL_PROTECTED_TEXT,
      }),
      tail: tailLines(ran.output, TRIAL_TAIL_LINES),
      kept: options.keep === true ? made.root : null,
    };
  } finally {
    session.close();
  }
}

export async function runTrial(options: TrialOptions): Promise<TrialResult> {
  const keep = options.keep === true;
  const made = makeTrialRepository(options);
  let tried: Omit<TrialResult, keyof TrialCleanup>;
  try {
    tried = await tryHarness(made, options);
  } catch (error) {
    removeTrialRepository(made.root, options, keep);
    throw error;
  }
  return {...tried, ...removeTrialRepository(made.root, options, keep)};
}
