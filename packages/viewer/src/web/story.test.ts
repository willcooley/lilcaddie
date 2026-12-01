import {describe, expect, it} from 'vitest';

import type {EventView, PhaseView, RunView} from '../api.js';
import {checksOf, phaseAt, runSentence} from './story.js';

function phase(id: string, over: Partial<PhaseView> = {}): PhaseView {
  return {
    id,
    title: id,
    instructions: '',
    state: 'ahead',
    gates: [],
    retries: 3,
    onFail: 'escalate',
    goto: null,
    enteredAt: null,
    leftAt: null,
    visits: 0,
    ...over,
  };
}

function run(over: Partial<RunView> = {}): RunView {
  return {
    id: 'r_mx0abc123456',
    loop: 'bugfix',
    goal: 'Login fails',
    status: 'active',
    live: true,
    phase: 'fix',
    phaseIndex: 1,
    attempt: 0,
    iteration: 0,
    harness: null,
    reason: null,
    startedAt: '2026-11-29T10:00:00.000Z',
    updatedAt: '2026-11-29T10:04:12.000Z',
    endedAt: null,
    phases: [
      phase('reproduce', {title: 'Reproduce'}),
      phase('fix', {title: 'Fix'}),
    ],
    loopChanged: false,
    tokens: null,
    questions: 0,
    questionsWaiting: 0,
    ...over,
  };
}

function ruling(seq: number, payload: unknown): EventView {
  return {
    seq,
    runId: 'r_mx0abc123456',
    loop: 'bugfix',
    kind: 'decision.made',
    actor: 'test',
    createdAt: `2026-11-29T10:0${seq}:00.000Z`,
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
  };
}

describe('runSentence', () => {
  it('says where a working run is, and how often its checks have failed', () => {
    expect(runSentence(run())).toBe('Working on “Fix”, phase 2 of 2.');
    expect(runSentence(run({attempt: 2}))).toBe(
      'Working on “Fix”, phase 2 of 2. Its checks have failed 2 times so far.'
    );
  });

  it('says a finished run finished, and how long it took', () => {
    expect(
      runSentence(
        run({status: 'completed', endedAt: '2026-11-29T10:21:34.000Z'})
      )
    ).toBe('Completed in 21m 34s. Every phase passed its checks.');
  });

  it('gives a held or stopped run its reason', () => {
    expect(
      runSentence(run({status: 'escalated', reason: 'Gates failed 4 times.'}))
    ).toBe('Waiting on you in “Fix”. Gates failed 4 times.');
    expect(
      runSentence(
        run({
          status: 'aborted',
          reason: 'Stopped by a person.',
          endedAt: '2026-11-29T10:00:45.000Z',
        })
      )
    ).toBe('Ended early in “Fix” after 45s. Stopped by a person.');
  });
});

describe('phaseAt', () => {
  const phases = [
    phase('reproduce', {enteredAt: '2026-11-29T10:00:00.000Z'}),
    phase('fix', {enteredAt: '2026-11-29T10:05:00.000Z'}),
    phase('report'),
  ];

  it('credits a moment to the last phase entered before it', () => {
    expect(phaseAt(phases, '2026-11-29T10:02:00.000Z')).toBe('reproduce');
    expect(phaseAt(phases, '2026-11-29T10:05:00.000Z')).toBe('fix');
    expect(phaseAt(phases, '2026-11-29T11:00:00.000Z')).toBe('fix');
  });

  it('credits a moment before the run began to no phase', () => {
    expect(phaseAt(phases, '2026-11-29T09:00:00.000Z')).toBeNull();
  });
});

describe('checksOf', () => {
  it('lists each check oldest first, with what failed and what lilcaddie did', () => {
    const checks = checksOf([
      ruling(3, {
        action: 'advance',
        phase: 'fix',
        reason: 'All exit gates passed.',
        failing: [],
      }),
      ruling(1, {
        action: 'retry',
        phase: 'fix',
        reason: 'Gates failed (attempt 1 of 4).',
        failing: ['command:npm test'],
      }),
    ]);
    expect(checks.map(check => check.seq)).toEqual([1, 3]);
    expect(checks[0]).toMatchObject({
      phase: 'fix',
      passed: false,
      failing: ['command:npm test'],
      outcome: 'The agent was sent back to try again.',
    });
    expect(checks[1]).toMatchObject({
      passed: true,
      outcome: 'The run moved on to the next phase.',
    });
  });

  it('leaves out other events, and a ruling whose payload does not parse', () => {
    expect(
      checksOf([
        {...ruling(1, {}), kind: 'gates.evaluated'},
        ruling(2, '{"action":"retry","phase":"fi'),
        ruling(3, {action: 'retry'}),
      ])
    ).toEqual([]);
  });

  it('names a ruling it was not told about, and does not guess at it', () => {
    expect(
      checksOf([
        ruling(1, {action: 'defer', phase: 'fix', reason: 'Later.'}),
      ])[0]?.outcome
    ).toBe('lilcaddie chose to defer.');
  });
});
