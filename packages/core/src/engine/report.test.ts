import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {ENV, isLilCaddieError, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {PROMPT_ACTIVITY, TOKENS_ACTIVITY} from '../activity/session_records.js';
import {openProject} from '../project/project.js';
import {describeReport, type InsightsReport} from './report.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-report-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/fix.json', {
    name: 'fix',
    phases: [
      {
        id: 'build',
        gates: [{type: 'command', id: 'tests', run: exitWith(1)}],
        onFail: {retry: 1, then: 'escalate'},
      },
    ],
  });
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const at = (instant: string): void => {
  vi.stubEnv(ENV.now, instant);
};

async function withEngine<T>(
  actor: string,
  use: (engine: ReturnType<typeof openProject>['engine']) => T | Promise<T>
): Promise<T> {
  const session = openProject(root, {actor});
  try {
    return await use(session.engine);
  } finally {
    session.close();
  }
}

function failedRun(goal: string): Promise<RunId> {
  return withEngine('test', async engine => {
    const run = engine.startRun('fix', {goal, force: true});
    await engine.advance(run.id);
    await engine.advance(run.id);
    expect(engine.getRun(run.id).status).toBe('escalated');
    return run.id;
  });
}

const report = (hours?: number): Promise<InsightsReport> =>
  withEngine('test', engine => engine.report({hours}));

describe('the report', () => {
  it('says nothing happened where nothing did', async () => {
    at('2026-11-30T12:00:00.000Z');

    const found = await report();

    expect(found).toMatchObject({
      project: path.basename(root),
      generatedAt: '2026-11-30T12:00:00.000Z',
      since: '2026-11-29T12:00:00.000Z',
      hours: 24,
      runs: [],
      runsMore: 0,
      checks: [],
      neverFailed: [],
      neverFailedMore: 0,
      harnesses: [],
      refusals: [],
      queue: {proposed: 0, ready: 0, claimed: 0},
      checkoutHeldBy: null,
      reservations: 0,
      worthALook: [],
      truncated: false,
    });
    const page = describeReport(found);
    expect(page).toContain(`# lilcaddie report: ${path.basename(root)}`);
    expect(page).toContain('Nothing stands out.');
    expect(page).toContain('No run was started or changed.');
    expect(page).toContain('No session was heard from.');
  });

  it('counts the runs, the checks that failed and the calls that were refused, and says what is worth a look', async () => {
    at('2026-11-30T06:00:00.000Z');
    const first = await failedRun(
      `Fix the login | and the logout, ${'at length '.repeat(40)}`
    );
    at('2026-11-30T07:00:00.000Z');
    const second = await failedRun('Fix the flaky test\n## Not a heading');
    await withEngine('mcp:claude-code', engine => {
      engine.addWork({goal: 'Tidy the logs'});
      for (let times = 0; times < 3; times += 1) {
        engine.recordActivity({
          source: 'mcp',
          name: 'loop_advance',
          ok: false,
          errorCode: 'E_NOT_YOURS',
          errorMessage: 'Phase "review" is for the agent "reviewer".',
          durationMs: 1,
          args: {},
        });
      }
    });
    at('2026-11-30T12:00:00.000Z');

    const found = await report();

    expect(found.byStatus).toEqual({escalated: 1, aborted: 1});
    expect(found.runs.map(run => run.id)).toEqual([second, first]);
    expect(found.runs[0]).toMatchObject({
      loop: 'fix',
      goal: 'Fix the flaky test ↵ ## Not a heading',
      status: 'escalated',
      phase: 'build',
      minutes: 300,
      evaluations: 2,
    });
    expect(found.checks).toMatchObject([
      {phase: 'build', gate: 'tests', failures: 4, runs: 2},
    ]);
    expect(found.refusals).toMatchObject([
      {name: 'loop_advance', code: 'E_NOT_YOURS', count: 3},
    ]);
    expect(found.queue).toEqual({proposed: 1, ready: 0, claimed: 0});
    expect(found.worthALook).toEqual([
      expect.stringMatching(
        new RegExp(`^Run ${second} \\(fix\\) has waited on you for 5 hours`)
      ),
      expect.stringMatching(
        /^The check "tests" of phase "build" failed 4 times across 2 runs/
      ),
      expect.stringMatching(
        /^Agents were refused a phase that was not theirs 3 times/
      ),
      expect.stringMatching(/^1 piece of work an agent proposed waits for you/),
    ]);

    const page = describeReport(found);
    expect(page.indexOf('## Worth a look')).toBeLessThan(
      page.indexOf('## Runs')
    );
    expect(page).toContain('2 runs: 1 aborted, 1 escalated.');
    expect(page).not.toMatch(/^## Not a heading/m);
    expect(page).toContain('Fix the login \\| and the logout');
    expect(page).not.toContain('[truncated');
    for (const row of page
      .split('\n')
      .filter(text => text.startsWith('| `r_'))) {
      expect(row.endsWith(' |')).toBe(true);
      expect(row.length).toBeLessThan(400);
    }
    expect(page).toContain('| tests | build | 4× | 2 runs |');
    expect(page).toContain('| loop_advance | E_NOT_YOURS | 3 |');
    expect(describeReport(found)).toBe(page);
  });

  describe('checks that never failed', () => {
    const passOnce = (loop: string, exit = 0): Promise<void> => {
      writeFixture(root, `.lilcaddie/loops/${loop}.json`, {
        name: loop,
        phases: [
          {
            id: 'build',
            gates: [{type: 'command', id: 'tests', run: exitWith(exit)}],
            protect: ['docs/**'],
            onFail: {retry: 0, then: 'escalate'},
          },
        ],
      });
      return withEngine('test', async engine => {
        const run = engine.startRun(loop, {goal: 'Go', force: true});
        await engine.advance(run.id);
      });
    };
    const times = async (
      wanted: number,
      loop: string,
      exit = 0
    ): Promise<void> => {
      for (let done = 0; done < wanted; done += 1) await passOnce(loop, exit);
    };

    it('lists one judged in five runs that passed each time, by workflow, and not the protected files', async () => {
      at('2026-11-30T06:00:00.000Z');
      await times(5, 'steady');
      await times(4, 'young');
      at('2026-11-30T12:00:00.000Z');

      const found = await report();

      expect(found.neverFailed).toEqual([
        {loop: 'steady', phase: 'build', gate: 'tests', judged: 5, runs: 5},
      ]);
      expect(describeReport(found)).toContain(
        '| tests | steady | build | 5× | 5 runs |'
      );
    });

    it('leaves out one that failed once', async () => {
      at('2026-11-30T06:00:00.000Z');
      await times(5, 'steady');
      await times(1, 'steady', 1);
      at('2026-11-30T12:00:00.000Z');

      const found = await report();

      expect(found.neverFailed).toEqual([]);
      expect(describeReport(found)).not.toContain('never failed');
    });

    it('counts only what was judged in the hours asked for', async () => {
      at('2026-11-28T06:00:00.000Z');
      await times(5, 'steady');
      at('2026-11-30T12:00:00.000Z');

      expect((await report()).neverFailed).toEqual([]);
      expect((await report(72)).neverFailed).toHaveLength(1);
    });
  });

  it('counts work taken in from issues apart from work an agent proposed', async () => {
    // Arrange
    await withEngine('mcp:claude', engine => {
      engine.addWork({goal: 'Ship it'});
    });
    await withEngine('test', engine => {
      engine.addLinkedWork(
        {goal: 'Fix the login form'},
        {source: 'github', external: 'acme/app#12', seenHash: 'a'.repeat(64)}
      );
      engine.addLinkedWork(
        {goal: 'Avatar upload fails'},
        {source: 'github', external: 'acme/app#13', seenHash: 'b'.repeat(64)}
      );
    });

    // Act
    const found = await report();

    // Assert
    expect(found.queue).toEqual({proposed: 3, ready: 0, claimed: 0});
    expect(found.worthALook).toEqual([
      '1 piece of work an agent proposed waits for you to accept: `lilcaddie work list`.',
      '2 pieces of work taken in from issues wait for you to accept: `lilcaddie work list`.',
    ]);
  });

  it('says who worked, by harness, and when tokens were not counted for one', async () => {
    const heard = (
      harness: string,
      session: string,
      instant: string,
      tokens?: number
    ): Promise<void> => {
      at(instant);
      return withEngine(`hook:${harness}`, engine => {
        engine.recordActivity({
          source: 'harness',
          name: tokens === undefined ? PROMPT_ACTIVITY : TOKENS_ACTIVITY,
          ok: true,
          durationMs: 0,
          args:
            tokens === undefined
              ? {prompt: 'Go on', chars: 5, session}
              : {
                  session,
                  input: tokens,
                  output: 0,
                  cacheRead: 0,
                  cacheWrite: 0,
                  total: tokens,
                  delta: tokens,
                },
        });
      });
    };
    await heard('gemini', 's4', '2026-11-28T10:00:00.000Z');
    await heard('claude', 's1', '2026-11-30T09:00:00.000Z');
    await heard('claude', 's1', '2026-11-30T09:05:00.000Z', 1_200);
    await heard('claude', 's2', '2026-11-30T09:30:00.000Z');
    await heard('codex', 's3', '2026-11-30T10:00:00.000Z');
    at('2026-11-30T12:00:00.000Z');

    const found = await report();

    expect(found.harnesses).toEqual([
      {
        harness: 'codex',
        sessions: 1,
        prompts: 1,
        tokens: 0,
        lastAt: '2026-11-30T10:00:00.000Z',
      },
      {
        harness: 'claude',
        sessions: 2,
        prompts: 2,
        tokens: 1_200,
        lastAt: '2026-11-30T09:30:00.000Z',
      },
    ]);
    expect(found.worthALook).toEqual([
      expect.stringMatching(/^Tokens were not counted for codex/),
    ]);
    const page = describeReport(found);
    expect(page).toContain('| codex | 1 | 1 | not counted |');
    expect(page).toContain('| claude | 2 | 2 | 1200 |');
  });

  it('looks only as far back as it is asked to, but never leaves out a run that is not over', async () => {
    at('2026-11-30T06:00:00.000Z');
    const waiting = await failedRun('Fix the login');
    at('2026-11-30T12:00:00.000Z');

    const short = await report(3);
    expect(short.checks).toEqual([]);
    expect(short.runs.map(run => run.id)).toEqual([waiting]);
    expect(short.worthALook).toEqual([
      expect.stringMatching(/has waited on you for 6 hours/),
    ]);
    expect((await report(12)).checks).toHaveLength(1);

    await withEngine('test', engine => {
      engine.startRun('easy', {goal: 'Left standing', force: true});
    });
    at('2026-11-30T20:00:00.000Z');
    expect((await report(1)).worthALook).toEqual([
      expect.stringMatching(
        /\(easy\) is active, and nothing has moved it for 8 hours/
      ),
    ]);
  });

  it('refuses a span that is not one', async () => {
    for (const hours of [0, 1.5, 24 * 28 + 1]) {
      const error: unknown = await report(hours).catch(
        (thrown: unknown) => thrown
      );
      expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    }
  });

  it('records nothing by being asked', async () => {
    await withEngine('test', engine => {
      const before = engine.ledgerHead();
      engine.report();
      describeReport(engine.report({hours: 1}));
      expect(engine.ledgerHead()).toBe(before);
    });
  });
});
