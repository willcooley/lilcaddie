import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {ENV, agentEnvMarker, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {parseLoop} from '../loop/definition.js';
import {openProject} from '../project/project.js';
import {openRecord} from '../project/record.js';
import {describeStatus} from './describe.js';
import {callerAgent, fitsRole} from './roles.js';

allowLongTests();

let root: string;

const SHIP = {
  name: 'ship',
  phases: [
    {id: 'build', gates: [{type: 'evidence', kind: 'built'}]},
    {
      id: 'review',
      instructions: 'Read the diff as a reviewer.',
      by: 'reviewer',
      apartFrom: ['build'],
      gates: [{type: 'evidence', kind: 'reviewed'}],
      outputs: {verdict: {type: 'string', description: 'pass or fail'}},
    },
  ],
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-roles-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

async function as<T>(
  actor: string,
  agent: string | null,
  work: (engine: ReturnType<typeof openProject>['engine']) => T | Promise<T>
): Promise<T> {
  if (agent === null) vi.stubEnv(ENV.agent, undefined);
  else vi.stubEnv(ENV.agent, agent);
  const session = openProject(root, {actor});
  try {
    return await work(session.engine);
  } finally {
    session.close();
  }
}

async function refusal(work: () => unknown): Promise<unknown> {
  try {
    await work();
  } catch (error) {
    return error;
  }
  return null;
}

function eventsOf(
  kind: string
): ReadonlyArray<{payload: unknown; actor: string}> {
  const record = openRecord(root);
  try {
    return record.queryLedger({kind}).events;
  } finally {
    record.close();
  }
}

describe('who a caller is', () => {
  it('is the name its session was given, else its harness, and nobody for a person', () => {
    expect(callerAgent('cli:chris')).toBeNull();
    expect(callerAgent('mcp:claude-code')).toBe('claude');
    expect(callerAgent('hook:codex')).toBe('codex');
    vi.stubEnv('CLAUDECODE', '1');
    expect(callerAgent('cli:chris')).toBe('claude');
    vi.stubEnv(ENV.agent, 'claude:reviewer');
    expect(callerAgent('cli:chris')).toBe('claude:reviewer');
    expect(callerAgent('mcp:claude-code')).toBe('claude:reviewer');
  });

  it('is an agent in a harness that marks its processes, whichever harness it is', () => {
    for (const [variable, agent] of [
      ['CURSOR_AGENT', 'cursor'],
      ['CLINE_TASK_ID', 'cline'],
      ['COPILOT_AGENT_SESSION_ID', 'copilot'],
      ['AI_AGENT', 'agent'],
      ['AGENT', 'agent'],
    ] as const) {
      clearLilCaddieEnv();
      vi.stubEnv(variable, 'set');
      expect(callerAgent('cli:chris')).toBe(agent);
      expect(agentEnvMarker()).toBe(variable);
    }
  });

  it('fits a role that is its whole name or one part of it', () => {
    expect(fitsRole('codex', 'codex')).toBe(true);
    expect(fitsRole('claude:reviewer', 'reviewer')).toBe(true);
    expect(fitsRole('claude:reviewer', 'claude')).toBe(true);
    expect(fitsRole('claude:reviewer', 'claude:reviewer')).toBe(true);
    expect(fitsRole('claude:reviewer', 'review')).toBe(false);
    expect(fitsRole('claude', 'reviewer')).toBe(false);
  });
});

describe('a phase that is for one agent', () => {
  it('refuses another agent its advance, evidence, outputs and decisions, and records and spends nothing', async () => {
    writeFixture(root, '.lilcaddie/loops/ship.json', SHIP);
    const run = await as('mcp:claude-code', 'claude:builder', async engine => {
      const started = engine.startRun('ship', {goal: 'Ship it'});
      engine.addEvidence({kind: 'built', summary: 'Built.'});
      expect((await engine.advance()).outcome).toBe('advanced');
      return started.id;
    });

    await as('mcp:claude-code', 'claude:builder', async engine => {
      const before = engine.getRun(run);
      for (const attempt of [
        () => engine.advance(),
        () => engine.addEvidence({kind: 'reviewed', summary: 'Looks fine.'}),
        () => {
          engine.setOutput('verdict', 'pass');
        },
        () =>
          engine.recordDecision({
            question: 'Is the build good enough to ship?',
            chosen: 'yes',
            rationale: 'It built.',
            reversibility: 'two-way',
            confidence: 0.9,
          }),
      ]) {
        const error = await refusal(attempt);
        expect(isLilCaddieError(error, 'E_NOT_YOURS')).toBe(true);
        expect(String(error)).toContain('is for the agent "reviewer"');
      }
      const after = engine.getRun(run);
      expect(after.iteration).toBe(before.iteration);
      expect(after.attempt).toBe(before.attempt);
      expect(after.phaseIndex).toBe(1);

      const text = describeStatus(engine.status());
      expect(text).toContain('## This phase is not yours');
      expect(text).not.toContain('Read the diff as a reviewer.');
      expect(text).not.toContain('Do the work for this phase.');
      expect(text).toContain('Do none of this phase’s work');
    });
    expect(eventsOf('evidence.added')).toHaveLength(1);
    expect(eventsOf('decision.recorded')).toEqual([]);

    await as('mcp:codex-cli', 'codex:reviewer', async engine => {
      const text = describeStatus(engine.status());
      expect(text).toContain('This phase is for the agent `reviewer`.');
      expect(text).toContain('Read the diff as a reviewer.');
      engine.addEvidence({kind: 'reviewed', summary: 'Read it.'});
      engine.setOutput('verdict', 'pass');
      expect((await engine.advance()).outcome).toBe('completed');
    });
  });

  it('does not hold a person at a terminal', async () => {
    writeFixture(root, '.lilcaddie/loops/ship.json', SHIP);
    await as('cli:chris', null, async engine => {
      engine.startRun('ship', {goal: 'Ship it'});
      engine.addEvidence({kind: 'built', summary: 'Built.'});
      expect((await engine.advance()).outcome).toBe('advanced');
      engine.addEvidence({kind: 'reviewed', summary: 'Read it.'});
      engine.setOutput('verdict', 'pass');
      expect((await engine.advance()).outcome).toBe('completed');
    });
    expect(eventsOf('phase.passed')).toEqual([]);
  });
});

describe('a phase done apart from another', () => {
  const APART = {
    name: 'apart',
    phases: [
      {id: 'build', gates: [{type: 'evidence', kind: 'built'}]},
      {
        id: 'review',
        apartFrom: ['build'],
        gates: [{type: 'evidence', kind: 'reviewed'}],
      },
    ],
  };

  it('refuses the agent that passed the other phase, and takes any other', async () => {
    writeFixture(root, '.lilcaddie/loops/apart.json', APART);
    await as('mcp:claude-code', null, async engine => {
      engine.startRun('apart', {goal: 'Ship it'});
      engine.addEvidence({kind: 'built', summary: 'Built.'});
      expect((await engine.advance()).outcome).toBe('advanced');

      const error = await refusal(() =>
        engine.addEvidence({kind: 'reviewed', summary: 'My own work is fine.'})
      );
      expect(isLilCaddieError(error, 'E_NOT_YOURS')).toBe(true);
      expect(String(error)).toContain(
        'is for another agent than the one that did "build"'
      );
      expect(engine.status().turn).toMatchObject({
        yours: false,
        agent: 'claude',
      });
    });
    expect(eventsOf('phase.passed')).toMatchObject([
      {payload: {phase: 'build', agent: 'claude'}, actor: 'mcp:claude-code'},
    ]);

    await as('mcp:claude-code', 'claude:reviewer', async engine => {
      engine.addEvidence({kind: 'reviewed', summary: 'Read it.'});
      expect((await engine.advance()).outcome).toBe('completed');
    });
  });

  it('records who passed a phase only where a later phase asks', async () => {
    writeFixture(root, '.lilcaddie/loops/plain.json', {
      name: 'plain',
      phases: [
        {id: 'build', gates: [{type: 'evidence', kind: 'built'}]},
        {id: 'check', gates: [{type: 'evidence', kind: 'checked'}]},
      ],
    });
    await as('mcp:claude-code', null, async engine => {
      engine.startRun('plain', {goal: 'Ship it'});
      engine.addEvidence({kind: 'built', summary: 'Built.'});
      expect((await engine.advance()).outcome).toBe('advanced');
      expect(engine.status().turn).toEqual({yours: true, agent: 'claude'});
    });
    expect(eventsOf('phase.passed')).toEqual([]);
  });
});

describe('a loop that says who a phase is for', () => {
  const loop = (phase: Record<string, unknown>): unknown => ({
    name: 'ship',
    phases: [{id: 'build'}, {id: 'review', ...phase}],
  });

  it('is refused a phase apart from itself or from a phase it does not have', () => {
    for (const apartFrom of [['review'], ['deploy']]) {
      const error = (() => {
        try {
          return parseLoop(loop({apartFrom}), 'ship.json');
        } catch (thrown) {
          return thrown;
        }
      })();
      expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
      expect(String(error)).toContain('apart from');
    }
  });

  it('is refused a role that is not a name, and hashes as before without one', () => {
    for (const by of ['Reviewer', 'the reviewer', '']) {
      expect(() => parseLoop(loop({by}), 'ship.json')).toThrow();
    }
    const plain = parseLoop(loop({}), 'ship.json');
    expect(plain.phases[1]?.by).toBeUndefined();
    expect(parseLoop(loop({by: 'reviewer'}), 'ship.json').hash).not.toBe(
      plain.hash
    );
  });
});
