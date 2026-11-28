import {describe, expect, it} from 'vitest';

import {errorChain, isLooprigError} from '@looprig/shared';

import {parseLoop, type Loop} from '../loop/definition.js';
import {
  DEFAULT_MAX_HOPS,
  evaluateCondition,
  parseOrchestrator,
  selectRoute,
  stateFingerprint,
  type RoutingFacts,
} from './routes.js';

const loops = new Map<string, Loop>(
  ['triage', 'bugfix', 'feature'].map(name => [
    name,
    parseLoop({name, phases: [{id: 'work'}]}, 'test'),
  ])
);

function parse(routes: unknown, extra: Record<string, unknown> = {}) {
  return parseOrchestrator({routes, ...extra}, loops, 'orchestrator.json');
}

function rejection(input: unknown): string {
  let caught: unknown;
  try {
    parseOrchestrator(input, loops, 'orchestrator.json');
  } catch (error) {
    caught = error;
  }
  expect(isLooprigError(caught, 'E_INVALID_DEFINITION')).toBe(true);
  return errorChain(caught);
}

function facts(overrides: Partial<RoutingFacts> = {}): RoutingFacts {
  return {
    runs: [],
    outputs: {},
    artifacts: {},
    worktree: 'tree-1',
    files: () => [],
    gate: () => Promise.resolve(false),
    ...overrides,
  };
}

/** Parses one condition by wrapping it in a route, then evaluates it. */
async function holds(when: unknown, given: Partial<RoutingFacts> = {}) {
  const [route] = parse([{id: 'r', when, to: '$done'}]).routes;
  return evaluateCondition(route!.when, facts(given));
}

describe('parseOrchestrator', () => {
  it('defaults a missing condition to always, and the hop budget', () => {
    const orchestrator = parse([{id: 'start', to: 'triage'}]);
    expect(orchestrator.routes[0]).toMatchObject({when: true, to: 'triage'});
    expect(orchestrator.maxHops).toBe(DEFAULT_MAX_HOPS);
    expect(orchestrator.hash).toMatch(/^[0-9a-f]{16}$/);
  });

  it('hashes the rules, so a changed route is a different orchestrator', () => {
    const a = parse([{id: 'start', to: 'triage'}]);
    const b = parse([{id: 'start', to: 'bugfix'}]);
    expect(a.hash).not.toBe(b.hash);
    expect(parse([{id: 'start', to: 'triage'}]).hash).toBe(a.hash);
  });

  it('rejects a route to a loop that does not exist, listing the real ones', () => {
    const message = rejection({routes: [{id: 'start', to: 'deploy'}]});
    expect(message).toMatch(/goes to unknown loop "deploy"/);
    expect(message).toMatch(/bugfix, feature, triage/);
  });

  it('rejects a condition on a loop that does not exist, however deep', () => {
    // A typo here would otherwise be a condition that is silently never true.
    const message = rejection({
      routes: [
        {
          id: 'start',
          when: {all: [{not: {any: [{run: 'traige'}]}}]},
          to: 'triage',
        },
      ],
    });
    expect(message).toMatch(/condition on unknown loop "traige"/);
  });

  it('rejects duplicate route ids, empty routes and unknown keys', () => {
    expect(
      rejection({
        routes: [
          {id: 'a', to: '$done'},
          {id: 'a', to: '$halt'},
        ],
      })
    ).toMatch(/two routes share the id "a"/);
    rejection({routes: []});
    rejection({});
    rejection({routes: [{id: 'a', to: '$done', wen: true}]});
    rejection({routes: [{id: 'a', when: {outptu: 'kind'}, to: '$done'}]});
  });

  it('rejects ambiguous conditions rather than guessing which test wins', () => {
    rejection({
      routes: [
        {
          id: 'a',
          when: {output: 'kind', equals: 'bug', in: ['x']},
          to: '$done',
        },
      ],
    });
    rejection({
      routes: [
        {
          id: 'a',
          when: {run: 'triage', status: 'failed', atLeast: 2},
          to: '$done',
        },
      ],
    });
  });

  it('only allows gates that read the repository in a route', () => {
    parse([
      {id: 'a', when: {gate: {type: 'command', run: 'npm test'}}, to: '$done'},
    ]);
    rejection({
      routes: [
        {
          id: 'a',
          when: {gate: {type: 'evidence', kind: 'reproduction'}},
          to: '$done',
        },
      ],
    });
  });

  it('rejects a hop budget outside its bounds', () => {
    rejection({routes: [{id: 'a', to: '$done'}], maxHops: 0});
    rejection({routes: [{id: 'a', to: '$done'}], maxHops: 10_000});
  });
});

describe('evaluateCondition', () => {
  it('output: compares a recorded value without coercing it', async () => {
    const given = {outputs: {'triage.kind': 'bug', count: 0, flag: false}};
    expect(await holds({output: 'triage.kind', equals: 'bug'}, given)).toEqual({
      value: true,
      why: 'output triage.kind="bug"',
    });
    expect(
      (await holds({output: 'triage.kind', equals: 'feature'}, given)).value
    ).toBe(false);
    expect(
      (await holds({output: 'triage.kind', in: ['bug', 'chore']}, given)).value
    ).toBe(true);
    // 0 and false are values, not absence; "0" is not 0.
    expect((await holds({output: 'count'}, given)).value).toBe(true);
    expect((await holds({output: 'count', equals: 0}, given)).value).toBe(true);
    expect((await holds({output: 'count', equals: '0'}, given)).value).toBe(
      false
    );
    expect((await holds({output: 'flag', equals: false}, given)).value).toBe(
      true
    );
  });

  it('output: an unset output equals nothing, not even null', async () => {
    expect(await holds({output: 'kind', equals: null})).toEqual({
      value: false,
      why: 'output kind=unset',
    });
    expect((await holds({output: 'kind', exists: false})).value).toBe(true);
    expect((await holds({output: 'constructor'})).value).toBe(false);
  });

  it('artifact: only an unedited render counts as present', async () => {
    const report = (valid: boolean) => ({
      artifacts: {'run-report': {sha256: 'abc', valid}},
    });
    expect(await holds({artifact: 'run-report'}, report(true))).toEqual({
      value: true,
      why: 'artifact run-report present',
    });
    expect(await holds({artifact: 'run-report'}, report(false))).toEqual({
      value: false,
      why: 'artifact run-report edited',
    });
    expect((await holds({artifact: 'run-report'})).why).toBe(
      'artifact run-report absent'
    );
    expect((await holds({artifact: 'run-report', exists: false})).value).toBe(
      true
    );
  });

  it('file: asks for the declared glob', async () => {
    const asked: string[] = [];
    const given = {
      files: (glob: string) => {
        asked.push(glob);
        return ['docs/adr/0001.md'];
      },
    };
    expect(await holds({file: 'docs/adr/*.md'}, given)).toEqual({
      value: true,
      why: 'file docs/adr/*.md ×1',
    });
    expect(asked).toEqual(['docs/adr/*.md']);
    expect((await holds({file: 'x', exists: false})).value).toBe(true);
  });

  it('run: reads the latest run of the named loop', async () => {
    const given = {
      runs: [
        {loop: 'bugfix', status: 'failed' as const},
        {loop: 'triage', status: 'completed' as const},
        {loop: 'bugfix', status: 'completed' as const},
      ],
    };
    expect(await holds({run: 'bugfix', status: 'completed'}, given)).toEqual({
      value: true,
      why: 'run bugfix completed ×2',
    });
    expect((await holds({run: 'bugfix', status: 'failed'}, given)).value).toBe(
      false
    );
    expect(
      (await holds({run: 'bugfix', status: ['failed', 'completed']}, given))
        .value
    ).toBe(true);
    expect((await holds({run: 'bugfix', atLeast: 2}, given)).value).toBe(true);
    expect((await holds({run: 'bugfix', atLeast: 3}, given)).value).toBe(false);
    expect((await holds({run: 'feature'}, given)).value).toBe(false);
    expect((await holds({run: 'feature', exists: false}, given)).value).toBe(
      true
    );
    expect((await holds({run: 'feature', status: 'failed'}, given)).why).toBe(
      'run feature never'
    );
  });

  it('last: reads only the most recent run of any loop', async () => {
    const given = {
      runs: [
        {loop: 'bugfix', status: 'failed' as const},
        {loop: 'triage', status: 'completed' as const},
      ],
    };
    expect((await holds({last: 'triage'}, given)).value).toBe(true);
    expect((await holds({last: 'bugfix'}, given)).value).toBe(false);
    expect((await holds({last: 'triage', status: 'failed'}, given)).value).toBe(
      false
    );
    expect((await holds({last: 'triage'})).why).toBe('last none');
  });

  it('gate: uses the result, and can require failure', async () => {
    const passing = {gate: () => Promise.resolve(true)};
    const gate = {type: 'command', run: 'npm test'};
    expect((await holds({gate}, passing)).value).toBe(true);
    expect((await holds({gate, pass: false}, passing)).value).toBe(false);
    expect((await holds({gate, pass: false})).value).toBe(true);
  });

  it('combinators short-circuit, so later gates do not run needlessly', async () => {
    let gateRuns = 0;
    const given = {
      outputs: {kind: 'bug'},
      gate: () => {
        gateRuns++;
        return Promise.resolve(true);
      },
    };
    const gate = {gate: {type: 'command', run: 'npm test'}};
    expect((await holds({any: [{output: 'kind'}, gate]}, given)).value).toBe(
      true
    );
    expect((await holds({all: [{output: 'missing'}, gate]}, given)).value).toBe(
      false
    );
    expect(gateRuns).toBe(0);
    expect((await holds({all: [{output: 'kind'}, gate]}, given)).value).toBe(
      true
    );
    expect(gateRuns).toBe(1);
  });

  it('explains nested conditions', async () => {
    const result = await holds(
      {all: [{not: {run: 'bugfix'}}, {output: 'kind', equals: 'bug'}]},
      {outputs: {kind: 'bug'}}
    );
    expect(result).toEqual({
      value: true,
      why: 'all(not(run bugfix never) & output kind="bug")',
    });
  });
});

describe('selectRoute', () => {
  const orchestrator = parse([
    {id: 'triage', when: {not: {run: 'triage'}}, to: 'triage'},
    {id: 'bug', when: {output: 'kind', equals: 'bug'}, to: 'bugfix'},
    {id: 'feature', when: {output: 'kind', equals: 'feature'}, to: 'feature'},
  ]);

  it('takes the first match and stops evaluating', async () => {
    const {route, traces} = await selectRoute(orchestrator, facts());
    expect(route?.id).toBe('triage');
    expect(traces).toEqual([
      {
        route: 'triage',
        to: 'triage',
        matched: true,
        why: 'not(run triage never)',
      },
    ]);
  });

  it('records every route it considered before the match', async () => {
    const {route, traces} = await selectRoute(
      orchestrator,
      facts({
        runs: [{loop: 'triage', status: 'completed'}],
        outputs: {kind: 'feature'},
      })
    );
    expect(route?.id).toBe('feature');
    expect(traces.map(t => [t.route, t.matched])).toEqual([
      ['triage', false],
      ['bug', false],
      ['feature', true],
    ]);
  });

  it('returns no route when nothing matches', async () => {
    const {route, traces} = await selectRoute(
      orchestrator,
      facts({runs: [{loop: 'triage', status: 'completed'}]})
    );
    expect(route).toBeNull();
    expect(traces).toHaveLength(3);
  });

  it('is deterministic: the same facts select the same route', async () => {
    const given = facts({
      runs: [{loop: 'triage', status: 'completed'}],
      outputs: {kind: 'bug'},
    });
    const first = await selectRoute(orchestrator, given);
    const second = await selectRoute(orchestrator, given);
    expect(second).toEqual(first);
  });
});

describe('stateFingerprint', () => {
  it('ignores run history, which always changes', () => {
    expect(stateFingerprint(facts())).toBe(
      stateFingerprint(facts({runs: [{loop: 'bugfix', status: 'failed'}]}))
    );
  });

  it('changes with outputs, the working tree, and artifact validity', () => {
    const base = stateFingerprint(facts());
    expect(stateFingerprint(facts({outputs: {kind: 'bug'}}))).not.toBe(base);
    expect(stateFingerprint(facts({worktree: 'tree-2'}))).not.toBe(base);
    const report = (valid: boolean) =>
      stateFingerprint(facts({artifacts: {r: {sha256: 'abc', valid}}}));
    expect(report(true)).not.toBe(base);
    expect(report(true)).not.toBe(report(false));
  });
});
