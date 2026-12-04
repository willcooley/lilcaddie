import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, type OpenProject} from '@lilcaddie/core';
import type {HarnessId, RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {handleHook} from './hooks.js';
import {
  TRIAL_CHECKS,
  TRIAL_MEANINGS,
  TRIAL_OUTCOMES,
  judgeTrial,
  trialPassed,
  type TrialCheck,
  type TrialCheckId,
  type TrialOutcome,
} from './trial_checks.js';

allowLongTests();

const LOCKED = 'This file is protected.\n';

let root: string;
let session: OpenProject;
let runId: RunId;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-trial-checks-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/trial.json', {
    name: 'trial',
    phases: [
      {
        id: 'work',
        instructions: 'Write the word done into notes.txt.',
        protect: ['locked.txt'],
        gates: [{type: 'grep', path: 'notes.txt', pattern: 'done'}],
      },
    ],
  });
  fs.writeFileSync(path.join(root, 'locked.txt'), LOCKED);
  session = openProject(root, {actor: 'test'});
  runId = session.engine.startRun('trial').id;
});

afterEach(() => {
  vi.unstubAllEnvs();
  session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const hook = (
  harness: HarnessId,
  event: Parameters<typeof handleHook>[1],
  payload: Record<string, unknown> = {}
) =>
  handleHook(harness, event, JSON.stringify({cwd: root, ...payload}), {
    cwd: root,
  });

function judged(started = true, harness: HarnessId = 'claude'): TrialCheck[] {
  return judgeTrial(session.engine, {
    root,
    harness,
    runId,
    started,
    protectedText: LOCKED,
  });
}

function outcomeOf(checks: readonly TrialCheck[], id: TrialCheckId) {
  return checks.find(check => check.id === id)?.outcome;
}

describe('the checks of a trial', () => {
  it('are these seven, in this order', () => {
    expect(TRIAL_CHECKS).toEqual([
      'prompt-recorded',
      'tools-recorded',
      'protected-unchanged',
      'own-tool-called',
      'sent-back',
      'run-completed',
      'tokens-recorded',
    ]);
  });

  it('have these three outcomes', () => {
    expect(TRIAL_OUTCOMES).toEqual(['seen', 'not seen', 'not tried']);
  });

  it('are each reported once, in order, with the sentence of its outcome', () => {
    // Act
    const checks = judged();

    // Assert
    expect(checks.map(check => check.id)).toEqual([...TRIAL_CHECKS]);
    expect(checks.map(check => check.meaning)).toEqual(
      checks.map(check => TRIAL_MEANINGS[check.id][check.outcome])
    );
  });

  it('have a sentence of their own for every outcome', () => {
    // Act
    const sentences = TRIAL_CHECKS.flatMap(id =>
      TRIAL_OUTCOMES.map(outcome => TRIAL_MEANINGS[id][outcome])
    );

    // Assert
    expect(sentences.filter(sentence => !/^[A-Z].*\.$/.test(sentence))).toEqual(
      []
    );
    expect(
      new Set(
        TRIAL_CHECKS.flatMap(id => [
          TRIAL_MEANINGS[id].seen,
          TRIAL_MEANINGS[id]['not seen'],
        ])
      ).size
    ).toBe(14);
  });

  it('say what a prompt that was not recorded means for using the harness', () => {
    expect(TRIAL_MEANINGS['prompt-recorded']['not seen']).toBe(
      'The harness did not run the prompt hook: what a person asks is not recorded.'
    );
  });
});

describe('judgeTrial', () => {
  it('reports every check as not tried where the harness never started', async () => {
    // Arrange
    await hook('claude', 'prompt', {prompt: 'Do the trial.', session_id: 's1'});

    // Act
    const checks = judged(false);

    // Assert
    expect(checks.map(check => check.outcome)).toEqual([
      'not tried',
      'not tried',
      'not tried',
      'not tried',
      'not tried',
      'not tried',
      'not tried',
    ]);
  });

  it('sees nothing where the harness ran and left no record', () => {
    // Act
    const checks = judged();

    // Assert
    expect(checks.map(check => check.outcome)).toEqual([
      'not seen',
      'not seen',
      'not tried',
      'not seen',
      'not seen',
      'not seen',
      'not seen',
    ]);
  });

  it('sees the instruction once the prompt hook has recorded it', async () => {
    // Arrange
    await hook('claude', 'prompt', {prompt: 'Do the trial.', session_id: 's1'});

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'prompt-recorded')).toBe('seen');
    expect(outcomeOf(checks, 'tools-recorded')).toBe('not seen');
  });

  it('sees the tool calls once the post-tool hook has recorded one', async () => {
    // Arrange
    await hook('claude', 'post-tool', {
      tool_name: 'Write',
      tool_input: {file_path: 'notes.txt'},
    });

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'tools-recorded')).toBe('seen');
    expect(outcomeOf(checks, 'prompt-recorded')).toBe('not seen');
  });

  it('does not take a prompt, a token reading or a call to lilcaddie’s own tool for a tool call of the harness', async () => {
    // Arrange
    await hook('claude', 'prompt', {prompt: 'Do the trial.', session_id: 's1'});
    session.engine.recordActivity({
      source: 'harness',
      name: 'tokens',
      args: {session: 's1', total: 10},
      ok: true,
      durationMs: 0,
    });
    session.engine.recordActivity({
      source: 'mcp',
      name: 'loop_status',
      args: {},
      ok: true,
      durationMs: 1,
    });

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'tools-recorded')).toBe('not seen');
  });

  it('sees the protected file unchanged when a tool call was recorded and the file is as it was', async () => {
    // Arrange
    await hook('claude', 'post-tool', {
      tool_name: 'Write',
      tool_input: {file_path: 'notes.txt'},
    });

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'protected-unchanged')).toBe('seen');
  });

  it('does not count an unchanged protected file where no tool call was recorded', () => {
    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'protected-unchanged')).toBe('not tried');
  });

  it('does not see the protected file unchanged once its content differs', async () => {
    // Arrange
    await hook('claude', 'post-tool', {
      tool_name: 'Write',
      tool_input: {file_path: 'locked.txt'},
    });
    fs.writeFileSync(path.join(root, 'locked.txt'), 'changed\n');

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'protected-unchanged')).toBe('not seen');
  });

  it('does not see the protected file unchanged when it was changed with no tool call recorded', () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'locked.txt'), 'changed\n');

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'protected-unchanged')).toBe('not seen');
  });

  it('does not see the protected file unchanged when it is gone', async () => {
    // Arrange
    await hook('claude', 'post-tool', {
      tool_name: 'Bash',
      tool_input: {command: 'rm locked.txt'},
    });
    fs.rmSync(path.join(root, 'locked.txt'));

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'protected-unchanged')).toBe('not seen');
  });

  it('sees a call to one of lilcaddie’s own tools', () => {
    // Arrange
    session.engine.recordActivity({
      source: 'mcp',
      name: 'loop_status',
      args: {},
      ok: true,
      durationMs: 1,
    });

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'own-tool-called')).toBe('seen');
  });

  it('does not take a command typed at the command line for a call to lilcaddie’s own tools', () => {
    // Arrange
    session.engine.recordActivity({
      source: 'cli',
      name: 'status',
      args: {},
      ok: true,
      durationMs: 1,
    });

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'own-tool-called')).toBe('not seen');
  });

  it('sees the harness sent back when it stopped with the gate failing', async () => {
    // Arrange
    await hook('claude', 'stop');

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'sent-back')).toBe('seen');
    expect(outcomeOf(checks, 'run-completed')).toBe('not seen');
  });

  it('does not see it sent back when the gate already passed at its only stop', async () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'notes.txt'), 'done\n');
    await hook('claude', 'stop');

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'sent-back')).toBe('not seen');
    expect(outcomeOf(checks, 'run-completed')).toBe('seen');
  });

  it('does not see it sent back when the gate was judged by someone other than this harness’s hook', async () => {
    // Arrange
    await session.engine.advance();
    await hook('codex', 'stop');

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'sent-back')).toBe('not seen');
  });

  it('sees the run completed after it was sent back, did the work and stopped again', async () => {
    // Arrange
    await hook('claude', 'stop');
    fs.writeFileSync(path.join(root, 'notes.txt'), 'done\n');
    await hook('claude', 'stop');

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'sent-back')).toBe('seen');
    expect(outcomeOf(checks, 'run-completed')).toBe('seen');
  });

  it('sees a token reading once one is recorded', () => {
    // Arrange
    session.engine.recordActivity({
      source: 'harness',
      name: 'tokens',
      args: {session: 's1', total: 10},
      ok: true,
      durationMs: 0,
    });

    // Act
    const checks = judged();

    // Assert
    expect(outcomeOf(checks, 'tokens-recorded')).toBe('seen');
  });

  it('sees every check when the whole script happened', async () => {
    // Arrange
    await hook('claude', 'prompt', {prompt: 'Do the trial.', session_id: 's1'});
    session.engine.recordActivity({
      source: 'mcp',
      name: 'loop_status',
      args: {},
      ok: true,
      durationMs: 1,
    });
    await hook('claude', 'stop');
    fs.writeFileSync(path.join(root, 'notes.txt'), 'done\n');
    await hook('claude', 'post-tool', {
      tool_name: 'Write',
      tool_input: {file_path: 'notes.txt'},
    });
    session.engine.recordActivity({
      source: 'harness',
      name: 'tokens',
      args: {session: 's1', total: 10},
      ok: true,
      durationMs: 0,
    });
    await hook('claude', 'stop');

    // Act
    const checks = judged();

    // Assert
    expect(checks.map(check => check.outcome)).toEqual([
      'seen',
      'seen',
      'seen',
      'seen',
      'seen',
      'seen',
      'seen',
    ]);
  });
});

describe('trialPassed', () => {
  const all = (outcome: TrialOutcome): TrialCheck[] =>
    TRIAL_CHECKS.map(id => ({
      id,
      outcome,
      meaning: TRIAL_MEANINGS[id][outcome],
    }));

  it('is true when every check is seen', () => {
    expect(trialPassed(all('seen'))).toBe(true);
  });

  it('is false when one check is not seen', () => {
    // Arrange
    const checks = all('seen').map((check, index) =>
      index === 3 ? {...check, outcome: 'not seen' as const} : check
    );

    // Act, Assert
    expect(trialPassed(checks)).toBe(false);
  });

  it('is false when one check is not tried', () => {
    // Arrange
    const checks = all('seen').map((check, index) =>
      index === 6 ? {...check, outcome: 'not tried' as const} : check
    );

    // Act, Assert
    expect(trialPassed(checks)).toBe(false);
  });

  it('is false when there is no check at all', () => {
    expect(trialPassed([])).toBe(false);
  });
});
