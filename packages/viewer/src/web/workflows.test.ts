import {describe, expect, it} from 'vitest';

import type {RunView, StateView, WorkflowView} from '../api.js';
import {filterEntries, inboxOf, workflowEntries} from './workflows.js';

function workflow(name: string, description = ''): WorkflowView {
  return {name, description, phases: []};
}

function run(
  id: string,
  loop: string,
  status: string,
  goal: string | null = null
): RunView {
  return {
    id,
    loop,
    goal,
    status,
    live: status === 'active' || status === 'paused' || status === 'escalated',
    phase: 'work',
    phaseIndex: 0,
    attempt: 0,
    iteration: 0,
    harness: null,
    reason: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    endedAt: null,
    phases: [],
    loopChanged: false,
    tokens: null,
    questions: 0,
    questionsWaiting: 0,
  };
}

function state(
  workflows: readonly WorkflowView[],
  runs: readonly RunView[]
): StateView {
  return {
    acting: {enabled: false, passphrase: false, trust: null},
    project: 'demo',
    now: '2026-11-29T12:00:00.000Z',
    head: 1,
    cursor: {status: 'idle', epoch: 1, hops: 0, runId: null, reason: null},
    workflows: [...workflows],
    runs: [...runs],
    mapProposals: 0,
    requests: [],
    waiting: [],
    recent: [],
  };
}

const names = (entries: ReturnType<typeof workflowEntries>): string[] =>
  entries.map(entry => `${entry.workflow.name}:${entry.standing}`);

describe('the inbox', () => {
  it('counts exactly what it lists: waiting decisions, held runs, stopped runs', () => {
    const view = state(
      [
        workflow('bugfix'),
        workflow('review'),
        workflow('debt'),
        workflow('ok'),
      ],
      [
        run('r_1', 'bugfix', 'active'),
        run('r_2', 'review', 'escalated'),
        run('r_3', 'debt', 'aborted'),
        run('r_4', 'ok', 'completed'),
      ]
    );
    const withDecision: StateView = {
      ...view,
      waiting: [
        {
          id: 'd_1',
          runId: 'r_1',
          loop: 'bugfix',
          question: 'Drop the table?',
          chosen: 'Drop it',
          rule: 'one-way door',
          createdAt: '2026-11-28T10:00:00.000Z',
        },
      ],
    };

    const inbox = inboxOf(withDecision, workflowEntries(withDecision));

    expect(inbox.held.map(found => found.loop)).toEqual(['review']);
    expect(inbox.stopped.map(found => found.loop)).toEqual(['debt']);
    expect(inbox.count).toBe(3);
  });

  it('counts all the texts for the map as one thing to do', () => {
    // Arrange
    const view = {...state([], []), mapProposals: 25};

    // Act
    const inbox = inboxOf(view, []);

    // Assert
    expect(inbox.count).toBe(1);
  });

  it('counts each request once, and all the drafted lessons as one thing to do', () => {
    // Arrange
    const request = (
      kind: StateView['requests'][number]['kind'],
      id: string
    ): StateView['requests'][number] => ({
      kind,
      id,
      runId: null,
      question: 'Do it?',
      why: 'It is time.',
      accept: `lilcaddie approve ${id}`,
      refuse: `lilcaddie reject ${id}`,
      createdAt: '2026-11-29T12:00:00.000Z',
    });
    const view = {
      ...state([], []),
      requests: [
        request('retirement', 'd_1'),
        request('waiver', 'v_1'),
        request('lesson', 'd_2'),
        request('lesson', 'd_3'),
      ],
    };

    // Act
    const inbox = inboxOf(view, []);

    // Assert
    expect(inbox.count).toBe(3);
  });

  it('is empty when nothing is waiting', () => {
    const view = state([workflow('ok')], [run('r_4', 'ok', 'completed')]);
    expect(inboxOf(view, workflowEntries(view)).count).toBe(0);
  });
});

describe('workflowEntries', () => {
  it('lists every workflow, run or not, with what is happening first', () => {
    const entries = workflowEntries(
      state(
        [
          workflow('never'),
          workflow('done'),
          workflow('broken'),
          workflow('held'),
          workflow('busy'),
        ],
        [
          run('r_1', 'done', 'completed'),
          run('r_2', 'broken', 'failed'),
          run('r_3', 'held', 'escalated'),
          run('r_4', 'busy', 'active'),
        ]
      )
    );
    expect(names(entries)).toEqual([
      'busy:running',
      'held:waiting',
      'broken:stopped',
      'done:completed',
      'never:idle',
    ]);
  });

  it('judges a workflow by its live run, not by a newer one that has ended', () => {
    const [entry] = workflowEntries(
      state(
        [workflow('fix')],
        [run('r_new', 'fix', 'aborted'), run('r_old', 'fix', 'paused')]
      )
    );
    expect(entry?.standing).toBe('waiting');
    expect(entry?.runs.map(found => found.id)).toEqual(['r_new', 'r_old']);
  });

  it('treats an aborted run as stopped, like a failed one', () => {
    expect(
      names(
        workflowEntries(state([workflow('a')], [run('r_1', 'a', 'aborted')]))
      )
    ).toEqual(['a:stopped']);
  });
});

describe('filterEntries', () => {
  const entries = workflowEntries(
    state(
      [
        workflow('bugfix', 'Reproduce, fix, verify.'),
        workflow('security-review', 'Scope, scan and fix findings.'),
        workflow('migration', 'Move a schema without downtime.'),
      ],
      [
        run('r_abc', 'bugfix', 'active', 'Login fails after reset'),
        run('r_def', 'security-review', 'escalated', 'Audit session tokens'),
      ]
    )
  );
  const found = (
    query: string,
    standing: Parameters<typeof filterEntries>[2]
  ) =>
    filterEntries(entries, query, standing).map(entry => entry.workflow.name);

  it('with no search and no filter, keeps everything', () => {
    expect(found('', null)).toHaveLength(3);
  });

  it('searches names, descriptions, goals and run ids, ignoring case', () => {
    expect(found('MIGR', null)).toEqual(['migration']);
    expect(found('downtime', null)).toEqual(['migration']);
    expect(found('session tokens', null)).toEqual(['security-review']);
    expect(found('r_abc', null)).toEqual(['bugfix']);
  });

  it('needs every word of the search to appear, in any order', () => {
    expect(found('fix reproduce', null)).toEqual(['bugfix']);
    expect(found('fix zebra', null)).toEqual([]);
  });

  it('filters by how a workflow stands, alone or with a search', () => {
    expect(found('', 'idle')).toEqual(['migration']);
    expect(found('', 'waiting')).toEqual(['security-review']);
    expect(found('fix', 'running')).toEqual(['bugfix']);
    expect(found('fix', 'idle')).toEqual([]);
  });
});
