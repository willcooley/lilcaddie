/**
 * What keeps a run honest beyond its gates passing: evidence looprig saw for
 * itself, rules no loop can relax, gates that are tried before they are
 * trusted, and a record that can be checked against what it claims.
 */
import {eq, sql} from 'drizzle-orm';
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, errorChain, isLooprigError, type ErrorCode} from '@looprig/shared';
import {
  allowLongTests,
  clearLooprigEnv,
  exitWith,
  printThenExit,
  writeFixture,
} from '@looprig/testing';

import {
  parseArtifactTemplate,
  type ArtifactTemplate,
} from '../artifact/artifact.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import type {GateOutcome, GateRegistry} from '../loop/gates.js';
import {DEFAULT_POLICY, type Policy} from '../loop/policy.js';
import {staleNote} from '../memory/memory.js';
import {queryEvents} from '../store/ledger.js';
import {approvals, evidence, events, gateResults} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine, type Invariants} from './engine.js';
import {weakness} from './observe.js';

// Observed evidence and scope are judged with git, in a repository each test builds.
allowLongTests();

let root: string;
let store: Store;

/** What each scripted gate reports; a test sets it and may change it. */
let verdicts: Record<string, GateOutcome>;
const registry: GateRegistry = {
  scripted: (_, gate) =>
    verdicts[String(gate.options['name'])] ?? {
      pass: false,
      message: 'This gate was given no verdict.',
    },
};
const scripted = (name: string, extra: Record<string, unknown> = {}) => ({
  type: 'custom',
  name: 'scripted',
  id: name,
  options: {name},
  ...extra,
});

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-assurance-'));
  store = openStore(path.join(root, '.looprig', 'state', 'looprig.db'));
  verdicts = {};
  clearLooprigEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

/** Makes the test's directory a git working tree with the store ignored. */
function gitRepository(): void {
  git('init', '-q');
  write('.gitignore', '.looprig/state/\n');
}

interface EngineExtras {
  readonly policy?: Policy;
  readonly invariants?: Invariants;
  readonly actor?: string;
  readonly templates?: readonly unknown[];
}

function engineFor(
  definitions: readonly unknown[],
  extras: EngineExtras = {}
): Engine {
  const loops = new Map<string, Loop>();
  for (const definition of definitions) {
    const loop = parseLoop(definition, 'test');
    loops.set(loop.name, loop);
  }
  const artifacts = new Map<string, ArtifactTemplate>();
  for (const template of extras.templates ?? []) {
    const parsed = parseArtifactTemplate(template, 'test');
    artifacts.set(parsed.name, parsed);
  }
  return new Engine({
    store,
    root,
    loops,
    artifacts,
    gates: registry,
    policy: extras.policy,
    invariants: extras.invariants,
    actor: extras.actor ?? 'test',
  });
}

async function codeOf(action: () => unknown): Promise<ErrorCode | undefined> {
  try {
    await action();
  } catch (error) {
    return isLooprigError(error) ? error.code : undefined;
  }
  return undefined;
}

const kinds = (): string[] =>
  queryEvents(store.db, {limit: 500}).events.map(event => event.kind);

/** One phase whose only gate wants an observed "test-run" of `commands`. */
const observedLoop = (
  commands: readonly string[],
  options: Record<string, unknown> = {}
) => ({
  name: 'tested',
  phases: [
    {
      id: 'test',
      gates: [
        {
          type: 'evidence',
          kind: 'test-run',
          observed: true,
          commands,
          ...options,
        },
      ],
    },
  ],
});

describe('observed evidence', () => {
  it('counts a run looprig observed, and never one the agent only reports', async () => {
    gitRepository();
    const engine = engineFor([observedLoop([exitWith(0)])]);
    engine.startRun('tested');
    engine.addEvidence({kind: 'test-run', summary: 'All 40 tests pass.'});

    const told = await engine.advance();
    expect(told.outcome).toBe('retry');
    const [result] = 'results' in told ? told.results : [];
    expect(result?.message).toContain('Found 0 observed "test-run" run(s)');
    expect(result?.message).toContain('evidence_observe');
    expect(result?.message).toContain(
      'What you report with evidence_add does not count here.'
    );

    const seen = await engine.observe({
      kind: 'test-run',
      command: exitWith(0),
    });
    expect(seen).toMatchObject({exitCode: 0, timedOut: false, weak: null});
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('runs only a command a gate of the phase names, where the gate says', async () => {
    gitRepository();
    const wanted = exitWith(0);
    const engine = engineFor([observedLoop([wanted])]);
    engine.startRun('tested');
    // An agent does not choose what looprig runs: a command that merely
    // starts with the wanted one is another command.
    const refusals = [
      {kind: 'test-run', command: `${wanted} || exit 0`},
      // The right command, claimed as evidence of another kind.
      {kind: 'lint-run', command: wanted},
      // The right command, pointed at a directory made to answer for it.
      {kind: 'test-run', command: wanted, cwd: 'elsewhere'},
    ];
    for (const refused of refusals) {
      expect(await codeOf(() => engine.observe(refused))).toBe(
        'E_INVALID_INPUT'
      );
    }
    expect(store.db.select().from(evidence).all()).toEqual([]);
    expect((await engine.advance()).outcome).toBe('retry');
    // Spacing is not a difference.
    await engine.observe({kind: 'test-run', command: `  ${wanted}  `});
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('records the command, its exit code and the tree it ran on', async () => {
    gitRepository();
    const engine = engineFor([observedLoop([printThenExit('boom', 3)])]);
    engine.startRun('tested');
    const seen = await engine.observe({
      kind: 'test-run',
      command: printThenExit('boom', 3),
    });
    expect(seen.exitCode).toBe(3);
    expect(seen.output).toContain('boom');
    expect(seen.fingerprint).toMatch(/^[0-9a-f]{16}$/);
    const row = store.db
      .select()
      .from(evidence)
      .where(eq(evidence.id, seen.id))
      .get();
    expect(row).toMatchObject({
      source: 'observed',
      command: printThenExit('boom', 3),
      exitCode: 3,
      fingerprint: seen.fingerprint,
      kind: 'test-run',
      phase: 'test',
    });
  });

  it('does not count a run that failed', async () => {
    gitRepository();
    const engine = engineFor([observedLoop([exitWith(1)])]);
    engine.startRun('tested');
    await engine.observe({kind: 'test-run', command: exitWith(1)});
    const [result] = await engine.checkGates();
    expect(result?.pass).toBe(false);
    expect(result?.message).toContain('1 did not exit 0');
  });

  it('does not count a run made before the last edit', async () => {
    gitRepository();
    write('src/a.ts', 'export const a = 1;\n');
    const engine = engineFor([observedLoop([exitWith(0)])]);
    engine.startRun('tested');
    await engine.observe({kind: 'test-run', command: exitWith(0)});
    expect((await engine.checkGates())[0]?.pass).toBe(true);

    write('src/a.ts', 'export const a = 2;\n');
    const [stale] = await engine.checkGates();
    expect(stale?.pass).toBe(false);
    expect(stale?.message).toContain(
      '1 ran before the last change to the working tree'
    );

    await engine.observe({kind: 'test-run', command: exitWith(0)});
    expect((await engine.checkGates())[0]?.pass).toBe(true);
  });

  it('with expectExit, counts the failing run a test-first phase needs', async () => {
    gitRepository();
    const engine = engineFor([
      observedLoop([exitWith(0), exitWith(1)], {expectExit: 1}),
    ]);
    engine.startRun('tested');
    await engine.observe({kind: 'test-run', command: exitWith(0)});
    expect((await engine.checkGates())[0]?.pass).toBe(false);
    await engine.observe({kind: 'test-run', command: exitWith(1)});
    expect((await engine.checkGates())[0]?.pass).toBe(true);
  });

  it('is not made stale by a report looprig renders before judging', async () => {
    gitRepository();
    const engine = engineFor(
      [
        {
          name: 'tested',
          phases: [
            {
              id: 'test',
              artifacts: ['report'],
              gates: [
                {
                  type: 'evidence',
                  kind: 'test-run',
                  observed: true,
                  commands: [exitWith(0)],
                },
              ],
            },
          ],
        },
      ],
      {
        templates: [
          {
            name: 'report',
            output: 'docs/{{run.id}}.md',
            body: '{{#each evidence}}{{kind}}: {{summary}}\n{{/each}}',
          },
        ],
      }
    );
    engine.startRun('tested');
    await engine.observe({kind: 'test-run', command: exitWith(0)});
    // Advancing renders the report into the working tree first. Were that
    // counted as an edit, no run could ever be fresh in a reporting phase.
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('cannot be judged for freshness outside git, and says so instead of failing the work', async () => {
    const engine = engineFor([observedLoop([exitWith(0)])]);
    const run = engine.startRun('tested');
    const seen = await engine.observe({
      kind: 'test-run',
      command: exitWith(0),
    });
    expect(seen.fingerprint).toBeNull();

    const advanced = await engine.advance();
    expect(advanced.outcome).toBe('escalated');
    if (!('decision' in advanced)) throw new Error('expected a decision');
    expect(advanced.decision.rule).toBe('gate.unjudged');
    expect(advanced.results[0]).toMatchObject({pass: false, evaluated: false});
    expect(advanced.results[0]?.message).toContain('git working tree');
    // No attempt at the work was spent on something the work cannot change.
    expect(engine.getRun(run.id).attempt).toBe(0);
  });

  it('with fresh: false, counts a run whatever has changed since', async () => {
    const engine = engineFor([observedLoop([exitWith(0)], {fresh: false})]);
    engine.startRun('tested');
    await engine.observe({kind: 'test-run', command: exitWith(0)});
    write('src/a.ts', 'changed after the run\n');
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('flags a run that tested nothing, and refuses it only when told to', async () => {
    const command = printThenExit('ran 0 tests', 0);
    const lenient = engineFor([observedLoop([command], {fresh: false})]);
    lenient.startRun('tested');
    const seen = await lenient.observe({kind: 'test-run', command});
    expect(seen.weak).toContain('no tests ran');
    const [counted] = await lenient.checkGates();
    expect(counted?.pass).toBe(true);
    expect(counted?.message).toContain('Caveat:');

    const strict = engineFor([
      observedLoop([command], {fresh: false, rejectWeak: true}),
    ]);
    strict.startRun('tested', {force: true});
    await strict.observe({kind: 'test-run', command});
    const [refused] = await strict.checkGates();
    expect(refused?.pass).toBe(false);
    expect(refused?.message).toContain('1 proved too little');
  });

  it('refuses to observe when no run is active', async () => {
    const engine = engineFor([observedLoop([exitWith(0)])]);
    expect(
      await codeOf(() =>
        engine.observe({kind: 'test-run', command: exitWith(0)})
      )
    ).toBe('E_NOT_FOUND');
  });
});

describe('what a phase’s own commands cannot undo', () => {
  /** A repository with one committed file, which the phase protects. */
  function lockedRepository(): void {
    gitRepository();
    // So that what is checked out is byte for byte what was committed.
    git('config', 'core.autocrlf', 'false');
    write('locked.txt', 'as it was\n');
    git('add', '.');
    git('commit', '-q', '-m', 'start');
  }
  /** Puts the protected file back, as a tampered script would at its end. */
  const RESTORE = 'git checkout -- locked.txt';

  it('a protected file changed and put back by a gate’s command still fails the phase', async () => {
    lockedRepository();
    const engine = engineFor([
      {
        name: 'guarded',
        phases: [
          {
            id: 'work',
            protect: ['locked.txt'],
            gates: [{type: 'command', run: RESTORE}],
          },
        ],
      },
    ]);
    engine.startRun('guarded');
    write('locked.txt', 'changed so that the check passes\n');
    const results = await engine.checkGates();
    // The command ran, passed, and left the file exactly as it had been.
    expect(fs.readFileSync(path.join(root, 'locked.txt'), 'utf8')).toBe(
      'as it was\n'
    );
    const guard = results.find(result => result.gate === 'protect');
    expect(guard?.pass).toBe(false);
    expect(guard?.message).toContain('locked.txt');
    expect(guard?.message).toContain('what they ran put it back');
    // With nothing touched, the same phase passes.
    expect((await engine.checkGates()).every(result => result.pass)).toBe(true);
  });

  it('nothing is observed on a tree where a protected file was touched', async () => {
    lockedRepository();
    const engine = engineFor([
      {
        name: 'guarded',
        phases: [
          {
            id: 'work',
            protect: ['locked.txt'],
            gates: [
              {
                type: 'evidence',
                kind: 'test-run',
                observed: true,
                commands: [RESTORE],
              },
            ],
          },
        ],
      },
    ]);
    engine.startRun('guarded');
    write('locked.txt', 'changed for the run\n');
    let refused: unknown;
    try {
      await engine.observe({kind: 'test-run', command: RESTORE});
    } catch (error) {
      refused = error;
    }
    expect(isLooprigError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(refused)).toContain('Nothing was run');
    // Nothing was: the file is still as the agent left it.
    expect(fs.readFileSync(path.join(root, 'locked.txt'), 'utf8')).toBe(
      'changed for the run\n'
    );
    expect(store.db.select().from(evidence).all()).toEqual([]);
  });
});

describe('what looprig renders', () => {
  const reportTemplate = {
    name: 'report',
    output: 'docs/report.md',
    body: 'Run {{run.id}}.\n',
  };
  const reporting = (extra: Record<string, unknown> = {}) => ({
    name: 'reporting',
    phases: [
      {
        id: 'work',
        artifacts: ['report'],
        gates: [
          {
            type: 'evidence',
            kind: 'test-run',
            observed: true,
            commands: [exitWith(0)],
          },
        ],
        ...extra,
      },
    ],
  });

  it('is only what the run’s loop lists: another template is not rendered for it', async () => {
    const engine = engineFor([reporting()], {
      templates: [
        reportTemplate,
        // What an agent would add to have looprig write over a source file.
        {name: 'takeover', output: 'src/auth.ts', body: 'x\n'},
      ],
    });
    engine.startRun('reporting');
    expect(await codeOf(() => engine.renderArtifact('takeover'))).toBe(
      'E_INVALID_INPUT'
    );
    expect(fs.existsSync(path.join(root, 'src/auth.ts'))).toBe(false);
    expect(engine.renderArtifact('report').path).toBe('docs/report.md');
  });

  it('is left out of the tree’s fingerprint only while it is still what was rendered', async () => {
    gitRepository();
    // The report is rendered in the first phase, and the run goes on to a
    // phase that renders nothing: there the file is no longer rewritten.
    const engine = engineFor(
      [
        {
          name: 'reporting',
          phases: [
            {id: 'report', artifacts: ['report']},
            {
              id: 'work',
              gates: [
                {
                  type: 'evidence',
                  kind: 'test-run',
                  observed: true,
                  commands: [exitWith(0)],
                },
              ],
            },
          ],
        },
      ],
      {templates: [reportTemplate]}
    );
    engine.startRun('reporting');
    expect((await engine.advance()).outcome).toBe('advanced');
    await engine.observe({kind: 'test-run', command: exitWith(0)});
    expect((await engine.checkGates())[0]?.pass).toBe(true);
    // Edited by hand since: it is a change like any other, and the run
    // made before it no longer speaks for the tree.
    write('docs/report.md', 'Run edited afterwards.\n');
    const [stale] = await engine.checkGates();
    expect(stale?.pass).toBe(false);
    expect(stale?.message).toContain(
      'ran before the last change to the working tree'
    );
  });

  it('is pinned with the run: a template changed under it stops the run', async () => {
    const engine = engineFor([reporting()], {templates: [reportTemplate]});
    engine.startRun('reporting');
    const changed = engineFor([reporting()], {
      templates: [{...reportTemplate, output: 'src/auth.ts'}],
    });
    expect(await codeOf(() => changed.checkGates())).toBe('E_DRIFT');
    expect(changed.status().drift).toContain('an artifact template');
  });
});

describe('an approval', () => {
  const shipLoop = {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  };

  it('is of the working tree as the person saw it, and of no later one', async () => {
    gitRepository();
    write('src/pay.ts', 'export const fee = 1;\n');
    const engine = engineFor([shipLoop]);
    const run = engine.startRun('ship');
    await engine.advance();
    engine.approveRun(run.id, {by: 'chris'});
    expect((await engine.checkGates(run.id))[0]?.pass).toBe(true);

    // What an agent would do with an approval in hand: change the work,
    // then advance on the strength of it.
    write('src/pay.ts', 'export const fee = 100;\n');
    const [after] = await engine.checkGates(run.id);
    expect(after?.pass).toBe(false);
    expect(after?.message).toContain(
      'was of the working tree as it stood then, and files have changed since'
    );

    // Put back as it was approved, the approval stands again.
    write('src/pay.ts', 'export const fee = 1;\n');
    expect((await engine.checkGates(run.id))[0]?.pass).toBe(true);
  });

  it('is of the phase alone where there is no git to say how the tree stood', async () => {
    const engine = engineFor([shipLoop]);
    const run = engine.startRun('ship');
    await engine.advance();
    engine.approveRun(run.id);
    write('src/pay.ts', 'changed\n');
    expect((await engine.checkGates(run.id))[0]?.pass).toBe(true);
  });
});

describe('a row the ledger does not back', () => {
  // Every table but `events` is unguarded: anything that can open the file
  // can write a row. A gate believes a row only with its event.
  it('is not an approval: a row written straight into the store opens nothing', async () => {
    const engine = engineFor([
      {name: 'ship', phases: [{id: 'ship', gates: [{type: 'approval'}]}]},
    ]);
    const run = engine.startRun('ship');
    await engine.advance();
    store.db
      .insert(approvals)
      .values({
        runId: run.id,
        phase: 'ship',
        note: null,
        by: 'human',
        // The newest event: it exists, and it is not an approval.
        eventSeq: kinds().length,
        createdAt: '2026-01-01T00:00:00.000Z',
      })
      .run();
    const [result] = await engine.checkGates(run.id);
    expect(result?.pass).toBe(false);
    expect(result?.message).toContain(
      'The approval by human is not in the ledger as it is in the store'
    );
  });

  it('is not observed evidence: a reported row relabelled in the store is not counted', async () => {
    const engine = engineFor([observedLoop([exitWith(0)], {fresh: false})]);
    engine.startRun('tested');
    engine.addEvidence({kind: 'test-run', summary: 'All 40 tests pass.'});
    store.db
      .update(evidence)
      .set({source: 'observed', command: exitWith(0), exitCode: 0})
      .run();
    const [result] = await engine.checkGates();
    expect(result?.pass).toBe(false);
    expect(result?.message).toContain('Found 0 observed "test-run" run(s)');
  });

  it('is not an approval once its event was edited', async () => {
    const engine = engineFor([
      {name: 'ship', phases: [{id: 'ship', gates: [{type: 'approval'}]}]},
    ]);
    const run = engine.startRun('ship');
    await engine.advance();
    engine.approveRun(run.id, {by: 'chris'});
    expect((await engine.checkGates(run.id))[0]?.pass).toBe(true);
    // The guard on `events` is a trigger, and a trigger can be dropped.
    store.db.run(sql`DROP TRIGGER events_no_update`);
    store.db
      .update(events)
      .set({actor: 'someone-else'})
      .where(eq(events.kind, 'approval.granted'))
      .run();
    expect((await engine.checkGates(run.id))[0]?.pass).toBe(false);
  });
});

describe('weakness', () => {
  it('recognizes output that says nothing was tested', () => {
    for (const output of [
      'collected 0 items',
      'running 0 tests',
      'No tests found, exiting with code 0',
      'Tests: 0 total',
      '0 passing (2ms)',
    ]) {
      expect(weakness('npm test', output), output).toContain('no tests ran');
    }
  });

  it('recognizes a command that runs part of a suite', () => {
    for (const command of [
      'pytest -k login',
      'pnpm --filter @looprig/core test',
      'pytest tests/test_auth.py::test_login',
      'vitest run --testNamePattern=login',
    ]) {
      expect(weakness(command, '40 passed'), command).toContain(
        'part of a suite'
      );
    }
  });

  it('says nothing about an ordinary run of a whole suite', () => {
    expect(weakness('npm test', '40 passed, 0 failed')).toBeNull();
    expect(weakness('cargo test', 'test result: ok. 12 passed')).toBeNull();
    // `-k` inside a path or a word is not the flag.
    expect(weakness('npm test -- src/task-k.test.ts', '3 passed')).toBeNull();
  });
});

describe('a gate in observe mode', () => {
  const trial = {
    name: 'trial',
    phases: [{id: 'work', gates: [scripted('new-check', {mode: 'observe'})]}],
  };

  it('is evaluated and recorded, and does not block the phase', async () => {
    verdicts['new-check'] = {pass: false, message: 'Found 3 problems.'};
    const engine = engineFor([trial]);
    const run = engine.startRun('trial');
    const advanced = await engine.advance();
    expect(advanced.outcome).toBe('completed');
    const rows = store.db
      .select()
      .from(gateResults)
      .where(eq(gateResults.runId, run.id))
      .all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      gate: 'new-check',
      pass: false,
      enforced: false,
      evaluated: true,
      message: 'Found 3 problems.',
    });
  });

  it('blocks once it is enforced: the same gate, with mode removed', async () => {
    verdicts['new-check'] = {pass: false, message: 'Found 3 problems.'};
    const engine = engineFor([
      {name: 'trial', phases: [{id: 'work', gates: [scripted('new-check')]}]},
    ]);
    engine.startRun('trial');
    expect((await engine.advance()).outcome).toBe('retry');
  });

  it('is shown to the agent as observed, not as a reason it is unfinished', async () => {
    verdicts['new-check'] = {pass: false, message: 'Found 3 problems.'};
    verdicts['real'] = {pass: false, message: 'Do the work.'};
    const engine = engineFor([
      {
        name: 'trial',
        phases: [
          {
            id: 'work',
            gates: [scripted('new-check', {mode: 'observe'}), scripted('real')],
          },
        ],
      },
    ]);
    engine.startRun('trial');
    await engine.checkGates();
    const {describeStatus} = await import('./describe.js');
    const text = describeStatus(engine.status());
    const [why, watched] = text.split('## Observed only');
    expect(why).toContain('**real** — Do the work.');
    expect(why).not.toContain('Found 3 problems.');
    expect(watched).toContain('**new-check** — Found 3 problems.');
    expect(text).toContain('(observed only: recorded, does not block)');
  });
});

describe('a gate that could not be judged', () => {
  const guarded = (gates: readonly unknown[]) => ({
    name: 'guarded',
    phases: [{id: 'scan', gates}],
  });

  it('fails closed even if it claims to pass', async () => {
    verdicts['scanner'] = {
      pass: true,
      evaluated: false,
      message: 'semgrep is not installed.',
    };
    const engine = engineFor([guarded([scripted('scanner')])]);
    engine.startRun('guarded');
    const [result] = await engine.checkGates();
    expect(result).toMatchObject({pass: false, evaluated: false});
  });

  it('escalates at once, without spending an attempt', async () => {
    verdicts['scanner'] = {
      pass: false,
      evaluated: false,
      message: 'semgrep is not installed.',
    };
    const engine = engineFor([guarded([scripted('scanner')])]);
    const run = engine.startRun('guarded');
    const advanced = await engine.advance();
    expect(advanced.outcome).toBe('escalated');
    if (!('decision' in advanced)) throw new Error('expected a decision');
    expect(advanced.decision.rule).toBe('gate.unjudged');
    expect(engine.getRun(run.id)).toMatchObject({
      status: 'escalated',
      attempt: 0,
      iteration: 1,
    });
  });

  it('is retried like any failure while work the agent can do also fails', async () => {
    verdicts['scanner'] = {
      pass: false,
      evaluated: false,
      message: 'semgrep is not installed.',
    };
    verdicts['tests'] = {pass: false, message: 'Two tests fail.'};
    const engine = engineFor([
      guarded([scripted('scanner'), scripted('tests')]),
    ]);
    const run = engine.startRun('guarded');
    expect((await engine.advance()).outcome).toBe('retry');
    expect(engine.getRun(run.id).attempt).toBe(1);
  });

  it('records evidence it cannot store as a note, not as a crash', async () => {
    verdicts['coverage'] = {
      pass: true,
      message: 'Coverage is fine.',
      evidence: {percent: Number('not a number')},
    };
    const engine = engineFor([guarded([scripted('coverage')])]);
    const run = engine.startRun('guarded');
    expect((await engine.advance()).outcome).toBe('completed');
    const row = store.db
      .select()
      .from(gateResults)
      .where(eq(gateResults.runId, run.id))
      .get();
    expect(row?.evidence).toContain('unrecorded');
    expect(row?.evidence).toContain('NaN at $.percent');
  });
});

describe('a phase that may only change some paths', () => {
  const scoped = {
    name: 'scoped',
    phases: [{id: 'build', allow: ['src/**']}],
  };

  it('passes while every change is inside them', async () => {
    gitRepository();
    write('src/a.ts', 'one\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'start');
    const engine = engineFor([scoped]);
    engine.startRun('scoped');
    write('src/a.ts', 'two\n');
    write('src/new.ts', 'new\n');
    const [result] = await engine.checkGates();
    expect(result).toMatchObject({gate: 'allow', type: 'scope', pass: true});
    expect(result?.evidence).toEqual({changed: ['src/a.ts', 'src/new.ts']});
  });

  it('fails on a change outside them, naming the file', async () => {
    gitRepository();
    write('src/a.ts', 'one\n');
    write('docs/notes.md', 'notes\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'start');
    const engine = engineFor([scoped]);
    engine.startRun('scoped');
    write('src/a.ts', 'two\n');
    write('docs/notes.md', 'edited\n');
    const [result] = await engine.checkGates();
    expect(result?.pass).toBe(false);
    expect(result?.message).toContain('docs/notes.md');
    expect(result?.message).not.toContain('src/a.ts');
  });

  it('does not blame the phase for what was already changed when it began', async () => {
    gitRepository();
    write('docs/notes.md', 'notes\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'start');
    // Uncommitted work from before the run, outside the allowed paths.
    write('docs/notes.md', 'half-written before the run\n');
    write('scratch.txt', 'left lying around\n');
    const engine = engineFor([scoped]);
    engine.startRun('scoped');
    write('src/a.ts', 'the work\n');
    expect((await engine.checkGates())[0]?.pass).toBe(true);
    // Touching one of them during the phase is a change in the phase.
    write('scratch.txt', 'now edited\n');
    const [result] = await engine.checkGates();
    expect(result?.pass).toBe(false);
    expect(result?.message).toContain('scratch.txt');
    expect(result?.message).not.toContain('docs/notes.md');
  });

  it('still sees a change that was committed during the phase', async () => {
    gitRepository();
    write('docs/notes.md', 'notes\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'start');
    const engine = engineFor([scoped]);
    engine.startRun('scoped');
    write('docs/notes.md', 'edited and committed\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'sneak');
    const [result] = await engine.checkGates();
    expect(result?.pass).toBe(false);
    expect(result?.message).toContain('docs/notes.md');
  });

  it('cannot be judged outside git, and goes to a human', async () => {
    const engine = engineFor([scoped]);
    engine.startRun('scoped');
    const advanced = await engine.advance();
    expect(advanced.outcome).toBe('escalated');
    if (!('decision' in advanced)) throw new Error('expected a decision');
    expect(advanced.decision.rule).toBe('gate.unjudged');
    expect(advanced.results[0]?.message).toContain('git working tree');
  });
});

describe('project invariants', () => {
  const invariants: Invariants = {protect: ['.env', '*.lock']};
  const twoPhase = {
    name: 'work',
    phases: [
      {id: 'one', gates: [scripted('one')]},
      {id: 'two', gates: [scripted('two')]},
    ],
  };
  const passing = (): void => {
    verdicts['one'] = {pass: true, message: 'ok'};
    verdicts['two'] = {pass: true, message: 'ok'};
  };

  it('fail a phase whose loop never mentioned the file', async () => {
    write('.env', 'SECRET=1\n');
    passing();
    const engine = engineFor([twoPhase], {invariants});
    engine.startRun('work');
    write('.env', 'SECRET=2\n');
    const advanced = await engine.advance();
    expect(advanced.outcome).toBe('retry');
    if (!('results' in advanced)) throw new Error('expected results');
    const invariant = advanced.results.find(r => r.gate === 'invariant');
    expect(invariant).toMatchObject({pass: false, enforced: true});
    expect(invariant?.message).toContain('.env');
    expect(invariant?.message).toContain('looprig break-glass');

    write('.env', 'SECRET=1\n');
    expect((await engine.advance()).outcome).toBe('advanced');
  });

  it('are held against how the files stood when the run started, in every phase', async () => {
    write('.env', 'SECRET=1\n');
    passing();
    const engine = engineFor([twoPhase], {invariants});
    engine.startRun('work');
    expect((await engine.advance()).outcome).toBe('advanced');
    // Entering a new phase takes no new baseline that a change could hide in.
    write('pnpm.lock', 'added in phase two\n');
    const advanced = await engine.advance();
    expect(advanced.outcome).toBe('retry');
    if (!('results' in advanced)) throw new Error('expected results');
    expect(
      advanced.results.find(r => r.gate === 'invariant')?.message
    ).toContain('pnpm.lock');
  });

  it('yield to a human break-glass, which is recorded with its reason', async () => {
    write('.env', 'SECRET=1\n');
    passing();
    const engine = engineFor([twoPhase], {invariants});
    const run = engine.startRun('work');
    write('.env', 'SECRET=2\n');
    expect((await engine.advance()).outcome).toBe('retry');

    const record = engine.breakGlass({
      reason: 'Rotating the secret is the point of this run.',
      by: 'chris',
      minutes: 30,
    });
    expect(record).toMatchObject({runId: run.id, by: 'chris'});

    const advanced = await engine.advance();
    expect(advanced.outcome).toBe('advanced');
    if (!('results' in advanced)) throw new Error('expected results');
    const invariant = advanced.results.find(r => r.gate === 'invariant');
    expect(invariant?.message).toContain(
      'Rotating the secret is the point of this run.'
    );
    expect(kinds()).toContain('invariant.break-glass');
    const accepted = queryEvents(store.db, {kind: 'invariant.accepted'});
    expect(accepted.events).toHaveLength(1);
    expect(accepted.events[0]?.payload).toMatchObject({
      breakGlass: record.id,
      files: {'.env': expect.stringMatching(/^[0-9a-f]{64}$/) as unknown},
    });
  });

  it('accept only what was changed while the break-glass was in force', async () => {
    write('.env', 'SECRET=1\n');
    passing();
    vi.stubEnv(ENV.now, '2026-03-01T10:00:00.000Z');
    const engine = engineFor([twoPhase], {invariants});
    engine.startRun('work');
    write('.env', 'SECRET=2\n');
    engine.breakGlass({
      reason: 'Rotating the secret is the point of this run.',
      minutes: 30,
    });
    expect((await engine.advance()).outcome).toBe('advanced');

    // After it expires the accepted change still stands...
    vi.stubEnv(ENV.now, '2026-03-01T11:00:00.000Z');
    expect((await engine.checkGates()).every(r => r.pass)).toBe(true);
    // ...and a further change does not.
    write('.env', 'SECRET=3\n');
    const results = await engine.checkGates();
    expect(results.find(r => r.gate === 'invariant')?.pass).toBe(false);
  });

  it('are overridden only for the paths the break-glass names', async () => {
    write('.env', 'SECRET=1\n');
    write('pnpm.lock', 'v1\n');
    passing();
    const engine = engineFor([twoPhase], {invariants});
    engine.startRun('work');
    write('.env', 'SECRET=2\n');
    write('pnpm.lock', 'v2\n');
    engine.breakGlass({
      reason: 'Only the lockfile may move in this run.',
      paths: ['*.lock'],
    });
    const results = await engine.checkGates();
    const invariant = results.find(r => r.gate === 'invariant');
    expect(invariant?.pass).toBe(false);
    expect(invariant?.message).toContain('.env');
    expect(invariant?.message).not.toContain('pnpm.lock');
  });

  it('cannot be overridden by an agent, without a reason, or with nothing to override', async () => {
    write('.env', 'SECRET=1\n');
    const engine = engineFor([twoPhase], {invariants});
    engine.startRun('work');
    const reason = 'Rotating the secret is the point of this run.';
    vi.stubEnv('CLAUDECODE', '1');
    expect(await codeOf(() => engine.breakGlass({reason}))).toBe(
      'E_HUMAN_ONLY'
    );
    vi.stubEnv('CLAUDECODE', undefined);
    expect(await codeOf(() => engine.breakGlass({reason: 'because'}))).toBe(
      'E_INVALID_INPUT'
    );
    expect(kinds()).not.toContain('invariant.break-glass');

    const none = engineFor([twoPhase]);
    expect(await codeOf(() => none.breakGlass({reason}))).toBe(
      'E_INVALID_INPUT'
    );
  });

  it('reserve their gate id, so a loop cannot shadow them', () => {
    let caught: unknown;
    try {
      parseLoop(
        {
          name: 'sly',
          phases: [{id: 'p', gates: [{type: 'approval', id: 'invariant'}]}],
        },
        'sly.json'
      );
    } catch (error) {
      caught = error;
    }
    expect(isLooprigError(caught, 'E_INVALID_DEFINITION')).toBe(true);
    expect(errorChain(caught)).toContain('reserved');
  });
});

describe('the breaker for a phase that keeps failing the same way', () => {
  const stuck = {
    name: 'stuck',
    phases: [{id: 'work', gates: [scripted('check')], onFail: {retry: 6}}],
  };

  it('escalates once the same failure has repeated, whatever retries remain', async () => {
    verdicts['check'] = {pass: false, message: 'The build is broken.'};
    const engine = engineFor([stuck], {
      policy: {...DEFAULT_POLICY, stallAfter: 3},
    });
    engine.startRun('stuck');
    expect((await engine.advance()).outcome).toBe('retry');
    expect((await engine.advance()).outcome).toBe('retry');
    const third = await engine.advance();
    expect(third.outcome).toBe('escalated');
    if (!('decision' in third)) throw new Error('expected a decision');
    expect(third.decision.rule).toBe('breaker.stalled');
  });

  it('starts counting again when the failure changes', async () => {
    const engine = engineFor([stuck], {
      policy: {...DEFAULT_POLICY, stallAfter: 3},
    });
    engine.startRun('stuck');
    verdicts['check'] = {pass: false, message: 'The build is broken.'};
    expect((await engine.advance()).outcome).toBe('retry');
    expect((await engine.advance()).outcome).toBe('retry');
    // Progress: a different failure. It is the first of its kind.
    verdicts['check'] = {pass: false, message: 'One test fails.'};
    expect((await engine.advance()).outcome).toBe('retry');
    expect((await engine.advance()).outcome).toBe('retry');
    expect((await engine.advance()).outcome).toBe('escalated');
  });

  it('is off by default: the retry allowance alone decides', async () => {
    verdicts['check'] = {pass: false, message: 'The build is broken.'};
    const engine = engineFor([stuck]);
    engine.startRun('stuck');
    for (let attempt = 0; attempt < 6; attempt++) {
      expect((await engine.advance()).outcome).toBe('retry');
    }
    const last = await engine.advance();
    expect(last.outcome).toBe('escalated');
    if (!('decision' in last)) throw new Error('expected a decision');
    expect(last.decision.rule).toBe('onFail.then.escalate');
  });

  it('gives a fresh count after a human approves the run', async () => {
    verdicts['check'] = {pass: false, message: 'The build is broken.'};
    const engine = engineFor([stuck], {
      policy: {...DEFAULT_POLICY, stallAfter: 2},
    });
    engine.startRun('stuck');
    await engine.advance();
    expect((await engine.advance()).outcome).toBe('escalated');
    engine.approveRun();
    // One identical failure after the approval is one, not three.
    expect((await engine.advance()).outcome).toBe('retry');
  });
});

describe('a memory about files', () => {
  it('is marked stale once a file it was written about has changed', async () => {
    write('src/pay.ts', 'export function pay(): number {\n  return 1;\n}\n');
    write('src/other.ts', 'export const other = 1;\n');
    const engine = engineFor([]);
    await engine.refreshCodeMap();
    engine.writeMemory({
      content: 'pay() rounds half up; callers rely on it.',
      scope: 'path:src/pay.ts',
    });

    const [fresh] = engine.recallForPaths(['src/pay.ts']);
    expect(fresh?.stale).toEqual([]);
    expect(fresh === undefined ? '' : staleNote(fresh)).toBe('');

    write('src/pay.ts', 'export function pay(): number {\n  return 2;\n}\n');
    await engine.refreshCodeMap();
    const [stale] = engine.recallForPaths(['src/pay.ts']);
    expect(stale?.stale).toEqual(['src/pay.ts']);
    expect(stale === undefined ? '' : staleNote(stale)).toContain(
      'stale: src/pay.ts changed since this was written'
    );
    // It is still recalled: stale is a caution, not a deletion.
    expect(stale?.content).toBe('pay() rounds half up; callers rely on it.');
  });

  it('is stale when the file is gone', async () => {
    write('src/pay.ts', 'export const pay = 1;\n');
    const engine = engineFor([]);
    await engine.refreshCodeMap();
    engine.writeMemory({content: 'About pay.', scope: 'path:src/**'});
    fs.rmSync(path.join(root, 'src', 'pay.ts'));
    await engine.refreshCodeMap();
    expect(engine.recall({scopes: ['path:src/**']})[0]?.stale).toEqual([
      'src/pay.ts',
    ]);
  });

  it('is never stale when it is not about files, or none were known', () => {
    const engine = engineFor([]);
    engine.writeMemory({content: 'Tests run with pnpm verify.'});
    engine.writeMemory({content: 'About docs.', scope: 'path:docs/**'});
    for (const memory of engine.recall()) expect(memory.stale).toEqual([]);
  });

  it('keeps the files it covered in the ledger, with their hashes', async () => {
    write('src/pay.ts', 'export const pay = 1;\n');
    const engine = engineFor([]);
    await engine.refreshCodeMap();
    engine.writeMemory({content: 'About pay.', scope: 'path:src/pay.ts'});
    const written = queryEvents(store.db, {kind: 'memory.written'});
    expect(written.events[0]?.payload['files']).toEqual({
      'src/pay.ts': expect.stringMatching(/^[0-9a-f]{64}$/) as unknown,
    });
  });
});

describe('anchoring the ledger', () => {
  const simple = {name: 'simple', phases: [{id: 'only'}]};

  it('finds an earlier head in the chain, by its hash or a prefix of it', async () => {
    const engine = engineFor([simple]);
    engine.startRun('simple');
    const kept = engine.ledgerTip();
    if (kept === null) throw new Error('expected a head');
    await engine.advance();
    const now = engine.ledgerTip();
    expect(now?.seq).toBeGreaterThan(kept.seq);
    expect(engine.findAnchor(kept.hash)).toEqual(kept);
    expect(engine.findAnchor(kept.hash.slice(0, 16))).toEqual(kept);
  });

  it('does not find a hash that was never in this ledger', async () => {
    const engine = engineFor([simple]);
    engine.startRun('simple');
    expect(engine.findAnchor('ab'.repeat(32))).toBeNull();
    expect(await codeOf(() => engine.findAnchor('not-a-hash'))).toBe(
      'E_INVALID_INPUT'
    );
    expect(await codeOf(() => engine.findAnchor('abc'))).toBe(
      'E_INVALID_INPUT'
    );
  });

  it('lets a report carry the head it was rendered at', async () => {
    const engine = engineFor(
      [{name: 'simple', phases: [{id: 'only', artifacts: ['report']}]}],
      {
        templates: [
          {
            name: 'report',
            output: 'docs/report.md',
            body: 'ledger #{{ledger.seq}} {{ledger.head}}\n',
          },
        ],
      }
    );
    engine.startRun('simple');
    await engine.checkGates();
    const text = fs.readFileSync(path.join(root, 'docs', 'report.md'), 'utf8');
    const [, seq, head] = /^ledger #(\d+) ([0-9a-f]{64})\n$/.exec(text) ?? [];
    expect(head).toBeDefined();
    expect(engine.findAnchor(head ?? '')).toEqual({
      seq: Number(seq),
      hash: head,
    });
    expect(engine.verifyArtifacts().every(check => check.ok)).toBe(true);
  });
});

describe('conformance', () => {
  const simple = {
    name: 'simple',
    phases: [{id: 'only', gates: [{type: 'evidence', kind: 'done'}]}],
  };

  async function completedRun(engine: Engine): Promise<void> {
    engine.startRun('simple');
    await engine.advance();
    engine.addEvidence({kind: 'done', summary: 'Did it.'});
    await engine.advance();
  }

  it('passes every check for a run that went by the rules', async () => {
    const engine = engineFor([simple]);
    await completedRun(engine);
    const checks = engine.conformance();
    expect(checks.map(check => check.id)).toEqual([
      'C01',
      'C02',
      'C03',
      'C04',
      'C05',
      'C06',
      'C07',
      'C08',
      'C09',
    ]);
    expect(checks.filter(check => !check.pass)).toEqual([]);
  });

  it('C01 fails when an event was edited behind the triggers', async () => {
    const engine = engineFor([simple]);
    await completedRun(engine);
    store.db.run(sql`DROP TRIGGER events_no_update`);
    store.db.run(sql`UPDATE events SET actor = 'someone-else' WHERE seq = 2`);
    const check = engine.conformance().find(c => c.id === 'C01');
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain('Broken at event #2');
  });

  it('C04 fails when an agent recorded an approval', async () => {
    const asAgent = engineFor(
      [{name: 'simple', phases: [{id: 'only', gates: [{type: 'approval'}]}]}],
      {actor: 'mcp:claude-code'}
    );
    asAgent.startRun('simple');
    await asAgent.advance();
    // An agent that got past the guard, by running where nothing in the
    // environment says a harness started it: the check must not depend on
    // the guard having held.
    asAgent.approveRun();
    const check = asAgent.conformance().find(c => c.id === 'C04');
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain('approval.granted by mcp:claude-code');
  });

  it('C05 fails when a table and the ledger disagree', async () => {
    const engine = engineFor([simple]);
    await completedRun(engine);
    store.db.delete(evidence).run();
    const check = engine.conformance().find(c => c.id === 'C05');
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain(
      '1 evidence.added events without a evidence row'
    );
  });

  it('C02 fails when a forward move was recorded past a failing gate', async () => {
    const engine = engineFor([simple]);
    await completedRun(engine);
    // Forge what a broken engine would have written: a completion that
    // admits a failing gate. The triggers allow inserts, as they must.
    const head = store.db
      .select({seq: events.seq})
      .from(events)
      .orderBy(sql`${events.seq} DESC`)
      .limit(1)
      .get();
    store.write(tx => {
      tx.insert(events)
        .values({
          seq: (head?.seq ?? 0) + 1,
          kind: 'decision.made',
          actor: 'test',
          payload: JSON.stringify({action: 'complete', failing: ['done']}),
          createdAt: '2026-01-01T00:00:00.000Z',
          prevHash: 'x',
          hash: 'forged',
        })
        .run();
    });
    const checks = engine.conformance();
    expect(checks.find(c => c.id === 'C02')?.pass).toBe(false);
    // And the chain check catches the forgery from the other side.
    expect(checks.find(c => c.id === 'C01')?.pass).toBe(false);
  });
});
