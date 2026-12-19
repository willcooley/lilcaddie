import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, errorMessage, isLilCaddieError, newId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import {type GateRegistry} from '../loop/gates.js';
import {appendEvent, queryEvents} from '../store/ledger.js';
import {runs} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';
import {
  createSigningKey,
  enrollApprover,
  loadApprovers,
  loadSigner,
} from './signing.js';

allowLongTests();

const REASON = 'The marker is quoted in a test fixture.';
const NOON = '2026-01-10T12:00:00.000Z';
const ONE_O_CLOCK = '2026-01-10T13:00:00.000Z';
const PULL_REQUEST = 'https://github.com/acme/widgets/pull/7';
const COMMIT_A = 'a'.repeat(40);
const COMMIT_B = 'b'.repeat(40);
const LEDGER_HEAD = 'c'.repeat(64);

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-run-evidence-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, NOON);
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const NO_TODO = {
  id: 'no-todo',
  type: 'grep',
  path: 'src/**',
  pattern: 'TODO',
  absent: true,
};

const CHANGE = {
  name: 'change',
  phases: [
    {
      id: 'build',
      gates: [NO_TODO, {id: 'has-readme', type: 'file', path: 'README.md'}],
    },
    {id: 'review', gates: [{id: 'signed-off', type: 'approval'}]},
    {id: 'ship'},
  ],
};

const SCAN = {
  name: 'scan',
  phases: [{id: 'check', gates: [{id: 'scan', type: 'custom', name: 'scan'}]}],
};

const GATES: GateRegistry = {
  scan: () => ({
    pass: false,
    evaluated: false,
    message: 'The scanner is not installed.',
  }),
};

function engineWith(actor: string, change: unknown = CHANGE): Engine {
  const loops = [parseLoop(change, 'test'), parseLoop(SCAN, 'test')];
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>(loops.map(loop => [loop.name, loop])),
    gates: GATES,
    actor,
  });
}

const agent = (): Engine => engineWith('mcp:claude');
const person = (): Engine => engineWith('cli:ada');

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

/** Makes the folder a repository with one commit that holds a README, and gives that commit's name. */
function repository(): string {
  git('init', '-q', '-b', 'main');
  write('.gitignore', '.lilcaddie/state/\n');
  write('README.md', '# Read me\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  return git('rev-parse', 'HEAD');
}

function commit(message: string): string {
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
}

/** The code of the error an action throws; what it said where it is not one of lilcaddie's; nothing where it threw none. */
function codeOf(act: () => unknown): string | undefined {
  const error = thrownBy(act);
  if (error === undefined) return undefined;
  return isLilCaddieError(error) ? error.code : errorMessage(error);
}

const judgings = (): ReadonlyArray<Readonly<Record<string, unknown>>> =>
  queryEvents(store.db, {kind: 'gates.evaluated', limit: 50}).events.map(
    event => event.payload
  );

const events = (): number => queryEvents(store.db, {limit: 500}).events.length;

/** A run of `change` that has passed `build` and waits in `review`. */
async function inReview(engine: Engine): Promise<ReturnType<Engine['getRun']>> {
  write('README.md', '# Read me\n');
  const run = engine.startRun('change', {goal: 'Change it'});
  const moved = await engine.advance();
  if (moved.run.phase !== 'review') throw new Error(moved.outcome);
  return engine.getRun(run.id);
}

const POSTED = {
  pullRequest: 7,
  url: PULL_REQUEST,
  commentId: 101,
  replaced: false,
  judgedCommit: COMMIT_A,
  headCommit: COMMIT_B,
  ledgerHead: LEDGER_HEAD,
};

describe('judging a run’s gates', () => {
  it('keeps in the record the commit the working tree was at (AC-27)', async () => {
    // Arrange
    const head = repository();
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});

    // Act
    await engine.checkGates();

    // Assert
    expect(judgings().at(-1)).toMatchObject({phase: 'build', head});
  });

  it('keeps that the working tree held no change that was not committed (AC-28)', async () => {
    // Arrange
    repository();
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});

    // Act
    await engine.checkGates();

    // Assert
    expect(judgings().at(-1)).toMatchObject({dirty: false});
  });

  it('keeps that the working tree held a change that was not committed (AC-28)', async () => {
    // Arrange
    const head = repository();
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    write('src/new.ts', 'export const added = 1;\n');

    // Act
    await engine.advance();

    // Assert
    expect(judgings().at(-1)).toMatchObject({head, dirty: true});
  });

  it('keeps the commit of each judging, so a later one names the later commit (AC-27)', async () => {
    // Arrange
    const first = repository();
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    await engine.checkGates();
    write('src/new.ts', 'export const added = 1;\n');
    const second = commit('second');

    // Act
    await engine.checkGates();

    // Assert
    expect(judgings().map(judging => judging['head'])).toEqual([first, second]);
  });

  it('keeps the commit and the state of the tree as not known where there is no repository (AC-27, AC-28)', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});

    // Act
    await engine.checkGates();

    // Assert
    expect(judgings().at(-1)).toMatchObject({head: null, dirty: null});
  });
});

describe('a run’s evidence, which run', () => {
  it('is refused where the record holds no run, saying there is no run to report, and nothing is kept (AC-21)', () => {
    // Arrange
    const engine = agent();

    // Act
    const refusal = thrownBy(() => engine.runEvidence());

    // Assert
    expect(isLilCaddieError(refusal) ? refusal.code : null).toBe('E_NOT_FOUND');
    expect(errorMessage(refusal)).toContain('no run to report');
    expect(events()).toBe(0);
  });

  it('is of the run named', () => {
    // Arrange
    const engine = agent();
    const first = engine.startRun('change', {goal: 'First'});
    person().abort(first.id, 'Stopped to start again.');
    vi.stubEnv(ENV.now, ONE_O_CLOCK);
    engine.startRun('change', {goal: 'Second'});

    // Act
    const evidence = engine.runEvidence(first.id);

    // Assert
    expect(evidence.run.id).toBe(first.id);
  });

  it('is of the run being worked on when none is named', () => {
    // Arrange
    const engine = agent();
    const first = engine.startRun('change', {goal: 'First'});
    person().abort(first.id, 'Stopped to start again.');
    vi.stubEnv(ENV.now, ONE_O_CLOCK);
    const second = engine.startRun('change', {goal: 'Second'});

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.run.id).toBe(second.id);
  });

  it('is of the newest run when none is named and none is being worked on', () => {
    // Arrange
    const engine = agent();
    const first = engine.startRun('change', {goal: 'First'});
    person().abort(first.id, 'Stopped to start again.');
    vi.stubEnv(ENV.now, ONE_O_CLOCK);
    const second = engine.startRun('change', {goal: 'Second'});
    person().abort(second.id, 'Stopped as well.');
    person().resetCursor();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.run.id).toBe(second.id);
  });

  it('is refused for a run the record does not hold', () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    const missing = newId('run');

    // Act
    const code = codeOf(() => engine.runEvidence(missing));

    // Assert
    expect(code).toBe('E_NOT_FOUND');
  });
});

describe('a run’s evidence, its gates', () => {
  it('names each gate judged with its last result, passed or failed (AC-2)', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    write('src/a.ts', '// TODO a\n');
    await engine.checkGates();
    write('README.md', '# Read me\n');
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(
      evidence.gates
        .map(gate => [gate.phase, gate.gate, gate.result])
        .sort((a, b) => String(a[1]).localeCompare(String(b[1])))
    ).toEqual([
      ['build', 'has-readme', 'passed'],
      ['build', 'no-todo', 'failed'],
    ]);
  });

  it('names a gate that could not be judged as such, with what it said (AC-2)', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('scan', {goal: 'Scan it'});
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.gates).toEqual([
      {
        phase: 'check',
        gate: 'scan',
        result: 'could not be judged',
        message: 'The scanner is not installed.',
        judged: {head: null, dirty: null},
      },
    ]);
  });

  it('names no gate for a run whose gates were never judged', () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.gates).toEqual([]);
  });

  it('names the gates of every phase judged, each once', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    await engine.checkGates();
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(
      evidence.gates
        .map(gate => `${gate.phase}/${gate.gate}: ${gate.result}`)
        .sort()
    ).toEqual([
      'build/has-readme: passed',
      'build/no-todo: passed',
      'review/signed-off: failed',
    ]);
  });

  it('names for each gate the commit it was last judged at, an earlier phase’s gates at an earlier commit', async () => {
    // Arrange
    const built = repository();
    const engine = agent();
    await inReview(engine);
    write('src/after.ts', 'export const after = 1;\n');
    const reviewed = commit('after the build');
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(
      evidence.gates
        .map(gate => `${gate.gate}: ${gate.judged.head ?? 'not known'}`)
        .sort()
    ).toEqual([
      `has-readme: ${built}`,
      `no-todo: ${built}`,
      `signed-off: ${reviewed}`,
    ]);
    expect(evidence.judged).toEqual({head: reviewed, dirty: false});
  });
});

describe('a run’s evidence, the judged commit', () => {
  it('is the commit of the last judging, not a later commit (AC-3)', async () => {
    // Arrange
    const judged = repository();
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    await engine.checkGates();
    write('src/new.ts', 'export const added = 1;\n');
    commit('later');

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.judged).toEqual({head: judged, dirty: false});
  });

  it('says the last judging was of a tree with changes that were not committed (AC-30)', async () => {
    // Arrange
    const judged = repository();
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    write('src/new.ts', 'export const added = 1;\n');
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.judged).toEqual({head: judged, dirty: true});
  });

  it('is not known where the last judging has no commit in the record (AC-29)', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.judged).toEqual({head: null, dirty: null});
  });

  it('is not known for a judging recorded before commits were kept (AC-29)', async () => {
    // Arrange
    repository();
    const engine = agent();
    const run = engine.startRun('change', {goal: 'Change it'});
    await engine.checkGates();
    store.write(tx =>
      appendEvent(tx, {
        runId: run.id,
        kind: 'gates.evaluated',
        actor: 'mcp:claude',
        payload: {loop: 'change', phase: 'build', pins: {}, results: []},
      })
    );

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.judged).toEqual({head: null, dirty: null});
  });

  it('is not known for a run whose gates were never judged (AC-29)', () => {
    // Arrange
    repository();
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.judged).toEqual({head: null, dirty: null});
  });
});

describe('a run’s evidence, its waivers', () => {
  const ONE_FINDING = {
    gate: 'no-todo',
    scope: 'finding',
    rule: 'TODO',
    file: 'src/a.ts',
    text: '// TODO a',
    reason: REASON,
  } as const;

  it('lists a waiver in force that a gate used: what it covers, its reason, who recorded it, who confirmed it (AC-4)', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    write('README.md', '# Read me\n');
    write('src/a.ts', '// TODO a\n');
    const waiver = engine.recordWaiver(ONE_FINDING);
    await engine.checkGates();
    person().settleWaiver(waiver.id, 'confirm');

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.waivers).toEqual([
      {
        id: waiver.id,
        gate: 'no-todo',
        covers: 'finding src/a.ts: // TODO a (rule TODO)',
        reason: REASON,
        by: 'mcp:claude',
        confirmedBy: 'cli:ada',
      },
    ]);
    expect(evidence.waiversNotInForce).toBe(0);
  });

  it('does not list a waiver that still awaits a person, and counts it (AC-4)', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    write('README.md', '# Read me\n');
    write('src/a.ts', '// TODO a\n');
    engine.recordWaiver(ONE_FINDING);
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.waivers).toEqual([]);
    expect(evidence.waiversNotInForce).toBe(1);
  });

  it('does not list a waiver a person refused after a gate used it, and counts it (AC-4)', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    write('README.md', '# Read me\n');
    write('src/a.ts', '// TODO a\n');
    const waiver = engine.recordWaiver(ONE_FINDING);
    await engine.checkGates();
    person().settleWaiver(waiver.id, 'refuse');

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.waivers).toEqual([]);
    expect(evidence.waiversNotInForce).toBe(1);
  });

  it('does not list a waiver in force that no gate of the run used (AC-4)', async () => {
    // Arrange
    const engine = agent();
    person().recordHumanWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/elsewhere.ts',
      reason: REASON,
    });
    engine.startRun('change', {goal: 'Change it'});
    write('README.md', '# Read me\n');
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.waivers).toEqual([]);
    expect(evidence.waiversNotInForce).toBe(0);
  });
});

describe('a run’s evidence, its approvals', () => {
  it('names who gave each approval, with its phase and when (AC-5)', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);
    person().approveRun(run.id, {by: 'Ada Lovelace'});

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.approvals).toEqual([
      {phase: 'review', by: 'Ada Lovelace', at: NOON, key: null},
    ]);
  });

  it('names no approval for a run that has received none (AC-5)', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.approvals).toEqual([]);
  });

  it('says an approval is still waited for, naming the phase (AC-6)', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.approvalAwaited).toBe('review');
  });

  it('says no approval is waited for once it has been given (AC-6)', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);
    person().approveRun(run.id, {by: 'Ada Lovelace'});

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.approvalAwaited).toBeNull();
  });

  it('says no approval is waited for in a phase that asks for none (AC-6)', () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.approvalAwaited).toBeNull();
  });

  it('says an approval is waited for again in a phase the run was sent back to, though it was approved there before (AC-6)', async () => {
    // Arrange
    const sentBack = {
      name: 'change',
      phases: [
        {id: 'review', gates: [{id: 'signed-off', type: 'approval'}]},
        {
          id: 'check',
          gates: [{id: 'has-readme', type: 'file', path: 'README.md'}],
          onFail: {retry: 0, then: {goto: 'review'}},
        },
      ],
    };
    const engine = engineWith('mcp:claude', sentBack);
    const run = engine.startRun('change', {goal: 'Change it'});
    engineWith('cli:ada', sentBack).approveRun(run.id, {by: 'Ada Lovelace'});
    await engine.advance();
    const back = await engine.advance();
    if (back.run.phase !== 'review') throw new Error(back.outcome);

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.approvalAwaited).toBe('review');
    expect(evidence.approvals.map(approval => approval.by)).toEqual([
      'Ada Lovelace',
    ]);
  });

  it('says no approval is waited for in a run that was aborted while it waited for one (AC-6)', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);
    person().abort(run.id, 'Stopped before it was approved.');

    // Act
    const evidence = engine.runEvidence(run.id);

    // Assert
    expect(evidence.run.status).toBe('aborted');
    expect(evidence.approvalAwaited).toBeNull();
  });

  it('says no approval is waited for where the loop is no longer as the run pinned it, so what its phase asks for cannot be read (AC-6)', async () => {
    // Arrange
    const run = await inReview(agent());
    const changed = engineWith('mcp:claude', {
      ...CHANGE,
      phases: [...CHANGE.phases, {id: 'tidy'}],
    });

    // Act
    const evidence = changed.runEvidence(run.id);

    // Assert
    expect(evidence.run.phase).toBe('review');
    expect(evidence.approvalAwaited).toBeNull();
  });
});

describe('a run’s evidence, an approval a key signed', () => {
  const definitions = (): string => path.join(root, '.lilcaddie');

  /** A person at this machine whose approvals their key signs; `enrolled` is whether the project knows that key by a name. */
  function signingPerson(enrolled: boolean): {engine: Engine; keyId: string} {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    const created = createSigningKey();
    if (enrolled) {
      enrollApprover(definitions(), {
        name: 'ada-laptop',
        publicKey: created.publicKey,
      });
    }
    vi.stubEnv(ENV.now, ONE_O_CLOCK);
    const loops = [parseLoop(CHANGE, 'test'), parseLoop(SCAN, 'test')];
    const engine = new Engine({
      store,
      root,
      loops: new Map<string, Loop>(loops.map(loop => [loop.name, loop])),
      gates: GATES,
      actor: 'cli:ada',
      signer: () => loadSigner(),
      approvers: enrolled ? loadApprovers(definitions()) : [],
    });
    return {engine, keyId: created.keyId};
  }

  it('names the key that signed an approval by the name it is enrolled under (AC-5)', async () => {
    // Arrange
    const run = await inReview(agent());
    const {engine} = signingPerson(true);
    engine.approveRun(run.id, {by: 'Ada Lovelace'});

    // Act
    const evidence = engine.runEvidence(run.id);

    // Assert
    expect(evidence.approvals).toEqual([
      {phase: 'review', by: 'Ada Lovelace', at: ONE_O_CLOCK, key: 'ada-laptop'},
    ]);
  });

  it('names a key that signed and is not enrolled by the key’s own id (AC-5)', async () => {
    // Arrange
    const run = await inReview(agent());
    const {engine, keyId} = signingPerson(false);
    engine.approveRun(run.id, {by: 'Ada Lovelace'});

    // Act
    const evidence = engine.runEvidence(run.id);

    // Assert
    expect(evidence.approvals.map(approval => approval.key)).toEqual([keyId]);
  });
});

describe('a run’s evidence, lists longer than it gives', () => {
  /** A file with the marker for each number, and a waiver in force for that file. */
  function waivedFiles(count: number): void {
    for (let index = 0; index < count; index++) {
      write(`src/waived-${index}.ts`, '// TODO later\n');
      person().recordHumanWaiver({
        gate: 'no-todo',
        scope: 'file',
        file: `src/waived-${index}.ts`,
        reason: REASON,
      });
    }
  }

  it('lists 200 waivers in force and says none was left out, where the gates used exactly 200 (AC-4)', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    write('README.md', '# Read me\n');
    waivedFiles(200);
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.waivers).toHaveLength(200);
    expect(evidence.waiversLeftOut).toBe(0);
    expect(evidence.waiversNotInForce).toBe(0);
  });

  it('lists 200 waivers in force and says one was left out, where the gates used 201 (AC-4)', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});
    write('README.md', '# Read me\n');
    waivedFiles(201);
    await engine.checkGates();

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.waivers).toHaveLength(200);
    expect(evidence.waiversLeftOut).toBe(1);
    expect(evidence.waiversNotInForce).toBe(0);
  });

  it('says no approval was left out where it lists every approval of the run (AC-5)', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);
    person().approveRun(run.id, {by: 'Ada Lovelace'});

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.approvals).toHaveLength(1);
    expect(evidence.approvalsLeftOut).toBe(0);
  });

  it('lists the 200 oldest approvals and says one was left out, where the run received 201 (AC-5)', async () => {
    // Arrange
    // The folder is not a repository, so git can say nothing of it. With no git on the PATH the engine
    // gets that answer without starting git for each approval.
    vi.stubEnv('PATH', '');
    const signedOff = {
      name: 'change',
      phases: Array.from({length: 201}, (_, index) => ({
        id: `sign-${index}`,
        gates: [{id: 'signed-off', type: 'approval'}],
      })),
    };
    const engine = engineWith('mcp:claude', signedOff);
    const approver = engineWith('cli:ada', signedOff);
    const run = engine.startRun('change', {goal: 'Change it'});
    for (let index = 0; index < 201; index++) {
      approver.approveRun(run.id, {by: `Approver ${index}`});
      await engine.advance();
    }

    // Act
    const evidence = engine.runEvidence(run.id);

    // Assert
    expect(evidence.approvals).toHaveLength(200);
    expect(evidence.approvals.at(0)?.by).toBe('Approver 0');
    expect(evidence.approvals.at(-1)?.by).toBe('Approver 199');
    expect(evidence.approvalsLeftOut).toBe(1);
  });
});

describe('a run’s evidence, the phases not passed', () => {
  it('lists every phase of the loop for a run still in its first (AC-7)', () => {
    // Arrange
    const engine = agent();
    engine.startRun('change', {goal: 'Change it'});

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.phasesNotPassed).toEqual(['build', 'review', 'ship']);
  });

  it('leaves out a phase the run has passed (AC-7)', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.phasesNotPassed).toEqual(['review', 'ship']);
  });

  it('lists none for a completed run (AC-7)', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);
    person().approveRun(run.id, {by: 'Ada Lovelace'});
    await engine.advance();
    const last = await engine.advance();
    if (last.run.status !== 'completed') throw new Error(last.run.status);

    // Act
    const evidence = engine.runEvidence(run.id);

    // Assert
    expect(evidence.phasesNotPassed).toEqual([]);
  });

  it('says the phases are not known where the loop is no longer as the run pinned it (AC-7)', () => {
    // Arrange
    const run = agent().startRun('change', {goal: 'Change it'});
    const changed = engineWith('mcp:claude', {
      name: 'change',
      phases: [{id: 'build'}, {id: 'review'}, {id: 'ship'}, {id: 'tidy'}],
    });

    // Act
    const evidence = changed.runEvidence(run.id);

    // Assert
    expect(evidence.phasesNotPassed).toBeNull();
  });
});

describe('a run’s evidence, the ledger', () => {
  it('gives the head of the ledger at that moment, and writes nothing (AC-8)', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    const head = engine.ledgerTip();
    if (head === null) throw new Error('The ledger is empty.');

    // Act
    const evidence = engine.runEvidence();

    // Assert
    expect(evidence.ledger).toEqual({seq: head.seq, hash: head.hash});
    expect(engine.ledgerTip()).toEqual(head);
  });
});

describe('a run’s evidence, a record that is damaged', () => {
  it('is refused for a run whose record holds no event, saying what to run next', () => {
    // Arrange: the row of a run, copied into a record whose ledger is empty.
    const run = agent().startRun('change', {goal: 'Change it'});
    const empty = openStore(path.join(root, 'empty', 'lilcaddie.db'));
    let refusal: unknown;
    try {
      empty.write(tx => tx.insert(runs).values(agent().getRun(run.id)).run());
      const loops = [parseLoop(CHANGE, 'test')];
      const engine = new Engine({
        store: empty,
        root,
        loops: new Map<string, Loop>(loops.map(loop => [loop.name, loop])),
        actor: 'mcp:claude',
      });

      // Act
      refusal = thrownBy(() => engine.runEvidence(run.id));
    } finally {
      empty.close();
    }

    // Assert
    expect(isLilCaddieError(refusal) ? refusal.code : null).toBe('E_INVARIANT');
    expect(isLilCaddieError(refusal) ? refusal.hint : '').toContain(
      'lilcaddie ledger verify'
    );
  });
});

describe('recording that evidence was posted', () => {
  it('keeps one event for the run, naming the pull request with the judged commit (AC-23)', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);

    // Act
    engine.recordPrComment(run.id, POSTED);

    // Assert
    const kept = queryEvents(store.db, {kind: 'pr.commented', limit: 10});
    expect(
      kept.events.map(event => ({run: event.runId, payload: event.payload}))
    ).toEqual([{run: run.id, payload: POSTED}]);
  });

  it('keeps a judged commit that is not known as such (AC-23)', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);

    // Act
    engine.recordPrComment(run.id, {...POSTED, judgedCommit: null});

    // Assert
    const kept = queryEvents(store.db, {kind: 'pr.commented', limit: 10});
    expect(kept.events.map(event => event.payload['judgedCommit'])).toEqual([
      null,
    ]);
  });

  it('leaves the run’s phase, its attempts and its gate results unchanged (AC-25)', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);
    await engine.checkGates();
    const before = {
      run: engine.getRun(run.id),
      results: engine.gateHistory(run.id),
    };

    // Act
    engine.recordPrComment(run.id, POSTED);

    // Assert
    expect({
      run: engine.getRun(run.id),
      results: engine.gateHistory(run.id),
    }).toEqual(before);
    expect(before.run.phase).toBe('review');
  });

  it('adds exactly one event to the ledger (AC-25)', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);
    const before = events();

    // Act
    engine.recordPrComment(run.id, POSTED);

    // Assert
    expect(events()).toBe(before + 1);
  });

  it('is refused with a field it does not know, and nothing is kept', async () => {
    // Arrange
    const engine = agent();
    const run = await inReview(engine);
    const before = events();
    const withMore = {...POSTED, status: 'success'};

    // Act
    const code = codeOf(() => engine.recordPrComment(run.id, withMore));

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
    expect(events()).toBe(before);
  });

  it('is refused for a run the record does not hold, and nothing is kept', async () => {
    // Arrange
    const engine = agent();
    await inReview(engine);
    const before = events();
    const missing = newId('run');

    // Act
    const code = codeOf(() => engine.recordPrComment(missing, POSTED));

    // Assert
    expect(code).toBe('E_NOT_FOUND');
    expect(events()).toBe(before);
  });
});
