import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {ENV, isLilCaddieError, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '../project/project.js';
import {openRecord} from '../project/record.js';
import {MAX_FLEET_SESSIONS} from './fleet.js';
import {PROMPT_ACTIVITY, TOKENS_ACTIVITY} from './session_records.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-fleet-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function heard(
  harness: string,
  session: string | null,
  at: string,
  what: {readonly prompt: string} | {readonly delta: number}
): void {
  vi.stubEnv(ENV.now, at);
  const project = openProject(root, {actor: `hook:${harness}`});
  try {
    project.engine.recordActivity({
      source: 'harness',
      name: 'prompt' in what ? PROMPT_ACTIVITY : TOKENS_ACTIVITY,
      ok: true,
      durationMs: 0,
      args:
        'prompt' in what
          ? {prompt: what.prompt, chars: what.prompt.length, session}
          : {
              session,
              input: what.delta,
              output: 0,
              cacheRead: 0,
              cacheWrite: 0,
              total: what.delta,
              delta: what.delta,
            },
    });
  } finally {
    project.close();
  }
}

function fleet(
  since: string
): ReturnType<ReturnType<typeof openRecord>['fleet']> {
  const record = openRecord(root);
  try {
    return record.fleet(since);
  } finally {
    record.close();
  }
}

describe('the sessions that share a name', () => {
  it('are the others heard from in the last half hour under it, by the name each recorded', () => {
    heard('claude', 'quiet', '2026-11-30T08:00:00.000Z', {prompt: 'Long ago'});
    heard('claude', 'mine', '2026-11-30T09:00:00.000Z', {prompt: 'Me'});
    heard('claude', 'other', '2026-11-30T09:10:00.000Z', {prompt: 'Also me'});
    heard('codex', 'codex', '2026-11-30T09:10:00.000Z', {prompt: 'Not me'});
    vi.stubEnv(ENV.now, '2026-11-30T09:12:00.000Z');
    const project = openProject(root, {actor: 'hook:claude'});
    try {
      project.engine.recordActivity({
        source: 'harness',
        name: PROMPT_ACTIVITY,
        ok: true,
        durationMs: 0,
        args: {prompt: 'x', chars: 1, session: 'named', agent: 'reviewer'},
      });
      const sharing = (agent: string, session: string): string[] =>
        project.engine
          .sessionsSharingName(agent, session)
          .map(one => one.session);

      expect(sharing('claude', 'mine')).toEqual(['other']);
      expect(sharing('reviewer', 'mine')).toEqual(['named']);
      expect(sharing('claude', 'other')).toEqual(['mine']);
    } finally {
      project.close();
    }
  });
});

describe('the sessions heard from lately', () => {
  it('is one line per session of each harness, the latest first, with what each used', () => {
    heard('claude', 's1', '2026-11-30T09:00:00.000Z', {prompt: 'Fix it'});
    heard('claude', 's1', '2026-11-30T09:05:00.000Z', {delta: 1_000});
    heard('codex', 's1', '2026-11-30T09:10:00.000Z', {prompt: 'Review it'});
    heard('claude', 's1', '2026-11-30T09:20:00.000Z', {delta: 500});
    heard('claude', 's1', '2026-11-30T09:21:00.000Z', {prompt: 'And this'});

    expect(fleet('2026-11-30T00:00:00.000Z')).toEqual({
      truncated: false,
      sessions: [
        {
          session: 's1',
          harness: 'claude',
          agent: 'claude',
          firstAt: '2026-11-30T09:00:00.000Z',
          lastAt: '2026-11-30T09:21:00.000Z',
          prompts: 2,
          tokens: 1_500,
          runId: null,
        },
        {
          session: 's1',
          harness: 'codex',
          agent: 'codex',
          firstAt: '2026-11-30T09:10:00.000Z',
          lastAt: '2026-11-30T09:10:00.000Z',
          prompts: 1,
          tokens: 0,
          runId: null,
        },
      ],
    });
  });

  it('counts nothing at or before the instant asked from, and nobody for a session with no name', () => {
    heard('claude', 'old', '2026-11-29T09:00:00.000Z', {delta: 9_000});
    heard('claude', 'new', '2026-11-30T09:00:00.000Z', {delta: 10});
    heard('claude', null, '2026-11-30T09:01:00.000Z', {prompt: 'Unnamed'});

    const {sessions} = fleet('2026-11-29T09:00:00.000Z');
    expect(sessions.map(session => session.session)).toEqual(['new']);
  });

  it('names the run that was live when the session was last heard from', () => {
    vi.stubEnv(ENV.now, '2026-11-30T08:00:00.000Z');
    const project = openProject(root, {actor: 'test'});
    let run: RunId;
    try {
      run = project.engine.startRun('idle', {goal: 'Wait'}).id;
    } finally {
      project.close();
    }
    heard('claude', 's1', '2026-11-30T09:00:00.000Z', {delta: 10});

    expect(fleet('2026-11-30T00:00:00.000Z').sessions[0]?.runId).toBe(run);
  });

  it('names at most fifty sessions and says there were more', () => {
    for (let index = 0; index <= MAX_FLEET_SESSIONS; index += 1) {
      const minute = String(index).padStart(2, '0');
      heard('claude', `s${index}`, `2026-11-30T09:${minute}:00.000Z`, {
        delta: 1,
      });
    }
    const answer = fleet('2026-11-30T00:00:00.000Z');
    expect(answer.sessions).toHaveLength(MAX_FLEET_SESSIONS);
    expect(answer.truncated).toBe(true);
    expect(answer.sessions.some(session => session.session === 's0')).toBe(
      false
    );
  });

  it('refuses an instant that is not one', () => {
    let thrown: unknown;
    try {
      fleet('yesterday');
    } catch (error) {
      thrown = error;
    }
    expect(isLilCaddieError(thrown, 'E_INVALID_INPUT')).toBe(true);
  });
});
