/**
 * Regressions found by running real scenarios against the built binaries:
 * a project on disk, driven the way a developer and an agent would drive it.
 * Each test names the behaviour that was wrong.
 */
import {sql} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, errorChain, isLooprigError, type ErrorCode} from '@looprig/shared';
import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {parseArtifactTemplate, renderArtifact} from './artifact/artifact.js';
import {describeStatus} from './engine/describe.js';
import {execCommand} from './loop/gates.js';
import {decideAfterGates, DEFAULT_POLICY} from './loop/policy.js';
import {recallMemories} from './memory/memory.js';
import {loadProject, openProject, type OpenProject} from './project/project.js';
import {openRecord} from './project/record.js';
import {queryActivity} from './activity/activity.js';
import {queryEvents} from './store/ledger.js';
import {openStore} from './store/store.js';

// The scenarios run gates' shell commands and git.
allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-scenario-'));
  clearLooprigEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  // Fails on Windows if anything left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

/** Opens the project; closed again after the test. */
function project(): OpenProject {
  const session = openProject(root, {actor: 'test'});
  sessions.push(session);
  return session;
}

/** Runs `action`, returning the error's code and full message. */
async function failure(
  action: () => unknown
): Promise<{code?: ErrorCode | undefined; message: string}> {
  try {
    await action();
  } catch (error) {
    return {
      code: isLooprigError(error) ? error.code : undefined,
      message: errorChain(error),
    };
  }
  return {message: ''};
}

const BOM = '\uFEFF';
const evidenceLoop = (name: string, artifacts: readonly string[] = []) => ({
  name,
  phases: [{id: 'work', artifacts, gates: [{type: 'evidence', kind: 'done'}]}],
});

describe('definition files as Windows editors write them', () => {
  it('loads a loop, a config and a template that start with a byte-order mark', () => {
    const loopJson = JSON.stringify(evidenceLoop('bom', ['rep']), null, 2);
    write('.looprig/loops/bom.json', BOM + loopJson.replace(/\n/g, '\r\n'));
    write('.looprig/config.json', `${BOM}{"policy": {"retry": 1}}`);
    write(
      '.looprig/orchestrator.json',
      `${BOM}{"routes": [{"id": "go", "to": "bom"}]}`
    );
    write(
      '.looprig/artifacts/rep.json',
      `${BOM}{"output": "out/rep.md", "template": "rep.md"}`
    );
    write('.looprig/artifacts/rep.md', `${BOM}# {{run.goal}}\r\n`);
    const {engine} = project();
    expect(engine.loopNames()).toEqual(['bom']);
    engine.startRun('bom', {goal: 'g'});
    engine.renderArtifact('rep');
    // The mark is not part of the template, and line endings are LF.
    expect(fs.readFileSync(path.join(root, 'out/rep.md'), 'utf8')).toBe(
      '# g\n'
    );
  });
});

describe('an approval gate', () => {
  const release = {
    name: 'release',
    phases: [
      {
        id: 'ship',
        gates: [{type: 'approval'}, {type: 'file', path: 'CHANGELOG.md'}],
      },
    ],
  };

  it('hands the run to a human instead of spending the retry budget', async () => {
    write('.looprig/loops/release.json', release);
    write('CHANGELOG.md', 'notes');
    const {engine} = project();
    const run = engine.startRun('release');
    const waiting = await engine.advance();
    expect(waiting.outcome).toBe('escalated');
    // Waiting for a person is not a failed attempt at the work.
    expect(engine.getRun(run.id).attempt).toBe(0);
    expect(engine.getRun(run.id).status).toBe('escalated');
    // Asking again evaluates nothing and spends nothing.
    expect((await engine.advance()).outcome).toBe('not-active');
    expect(engine.getRun(run.id).iteration).toBe(1);
    engine.approveRun();
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('still asks for a retry while work the agent can do is failing', async () => {
    write('.looprig/loops/release.json', release);
    const {engine} = project();
    const run = engine.startRun('release');
    expect((await engine.advance()).outcome).toBe('retry');
    expect(engine.getRun(run.id).attempt).toBe(1);
  });

  it('is shown as satisfied once approved, before the gates are evaluated again', async () => {
    write('.looprig/loops/release.json', release);
    write('CHANGELOG.md', 'notes');
    const {engine} = project();
    engine.startRun('release');
    await engine.advance();
    expect(describeStatus(engine.status())).toContain('needs human approval');
    engine.approveRun(undefined, {by: 'Ada'});
    const view = engine.status();
    expect(view.lastResults.find(r => r.gate === 'approval')).toMatchObject({
      pass: true,
      message: 'Approved by Ada.',
    });
    expect(describeStatus(view)).not.toContain('Why you are not done yet');
  });

  it('is decided by the policy before the budget or the retry allowance', () => {
    const decision = decideAfterGates({
      allPass: false,
      awaitingApproval: true,
      pendingApprovals: 0,
      attempt: 99,
      iteration: 99,
      hasNextPhase: true,
      policy: DEFAULT_POLICY,
    });
    expect(decision).toMatchObject({action: 'escalate', rule: 'gate.approval'});
  });
});

describe('artifact output paths', () => {
  const template = (output: string) =>
    parseArtifactTemplate({name: 'report', output, body: 'x\n'}, 'test');

  it('refuses to write over the store, the definitions or anything in .git', async () => {
    for (const output of [
      '.looprig/state/looprig.db',
      '.looprig/loops/a.json',
      '.looprig/artifacts/report.md',
      '.looprig/config.json',
      '.looprig/orchestrator.json',
      '.git/config',
      '.GIT/hooks/pre-commit',
      '.LOOPRIG/State/looprig.db',
      'docs/../.git/config',
    ]) {
      const result = await failure(() =>
        renderArtifact(root, template(output), {})
      );
      expect(result.code, output).toBe('E_INVALID_INPUT');
      expect(result.message, output).toMatch(/looprig or git depends on/);
    }
  });

  it('refuses a path that names a directory', async () => {
    const result = await failure(() =>
      renderArtifact(root, template('docs/'), {})
    );
    expect(result.code).toBe('E_INVALID_INPUT');
  });

  it('allows reports inside the project directory and files that only look reserved', () => {
    for (const output of [
      '.looprig/reports/r1.md',
      'docs/.git-notes.md',
      '.github/report.md',
      'state/looprig.db.md',
    ]) {
      expect(renderArtifact(root, template(output), {}).path).toBe(output);
    }
  });

  it('a rendered artifact cannot destroy the store it is recorded in', async () => {
    write('.looprig/loops/a.json', evidenceLoop('a'));
    write('.looprig/artifacts/evil.json', {
      output: '.looprig/state/looprig.db',
      template: 'evil.md',
    });
    write('.looprig/artifacts/evil.md', 'not a database\n');
    const {engine} = project();
    engine.startRun('a');
    expect((await failure(() => engine.renderArtifact('evil'))).code).toBe(
      'E_INVALID_INPUT'
    );
    expect(engine.verifyLedger().ok).toBe(true);
    expect(engine.status().run?.loop).toBe('a');
  });

  it('refuses two artifacts that write to the same path', async () => {
    write('.looprig/loops/a.json', evidenceLoop('a'));
    for (const name of ['one', 'two']) {
      write(`.looprig/artifacts/${name}.json`, {
        output: 'docs/report.md',
        template: `${name}.md`,
      });
      write(`.looprig/artifacts/${name}.md`, `${name}\n`);
    }
    const result = await failure(() => loadProject(root));
    expect(result.code).toBe('E_INVALID_DEFINITION');
    expect(result.message).toMatch(
      /two\.json: writes to "docs\/report\.md", which \.looprig\/artifacts\/one\.json already writes to/
    );
  });
});

describe('an artifact checked out with CRLF line endings', () => {
  it('is still unedited: the artifact gate passes and verify agrees', async () => {
    write('.looprig/loops/a.json', {
      name: 'a',
      phases: [
        {
          id: 'work',
          artifacts: ['report'],
          gates: [
            {type: 'artifact', name: 'report'},
            {type: 'evidence', kind: 'done'},
          ],
        },
      ],
    });
    write('.looprig/artifacts/report.json', {
      output: 'docs/report.md',
      template: 'report.md',
    });
    write('.looprig/artifacts/report.md', '# {{run.goal}}\nline two\n');
    const {engine} = project();
    engine.startRun('a', {goal: 'g'});
    engine.renderArtifact('report');
    const file = path.join(root, 'docs/report.md');
    // What git does on Windows with core.autocrlf=true.
    fs.writeFileSync(
      file,
      fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n')
    );
    expect(engine.verifyArtifacts()).toMatchObject([
      {ok: true, onDisk: 'match'},
    ]);
    const results = await engine.checkGates();
    expect(results.find(r => r.gate === 'artifact:report')?.pass).toBe(true);
    // A real edit is still caught.
    fs.appendFileSync(file, 'hand edit\r\n');
    expect(engine.verifyArtifacts()).toMatchObject([
      {ok: false, onDisk: 'modified'},
    ]);
  });
});

describe('messages that sent people the wrong way', () => {
  it('an output outside its allowed values is not told to "pass a string"', async () => {
    write('.looprig/loops/triage.json', {
      name: 'triage',
      phases: [{id: 'classify', outputs: {kind: {enum: ['bug', 'feature']}}}],
    });
    const {engine} = project();
    engine.startRun('triage');
    const wrongValue = await failure(() => {
      engine.setOutput('kind', 'chore');
    });
    expect(wrongValue.message).toMatch(/must be one of "bug", "feature"/);
    expect(wrongValue.message).not.toMatch(/looks like one/);
    const wrongType = await failure(() => {
      engine.setOutput('kind', 3);
    });
    expect(wrongType.message).toMatch(/Pass a string, not/);
  });

  it('a gate whose cwd does not exist says so, instead of blaming the shell', async () => {
    const result = await failure(() =>
      execCommand(root, 'echo hi', {cwd: 'nope/dir'})
    );
    expect(result.code).toBe('E_INVALID_INPUT');
    expect(result.message).toMatch(/"nope\/dir" does not exist/);
  });

  it('a finished run under a finished cursor says to reset, not to route', async () => {
    write('.looprig/loops/a.json', evidenceLoop('a'));
    write('.looprig/orchestrator.json', {
      routes: [
        {id: 'done', when: {run: 'a', status: 'completed'}, to: '$done'},
        {id: 'go', to: 'a'},
      ],
    });
    const {engine} = project();
    await engine.route();
    engine.addEvidence({kind: 'done', summary: 'ok'});
    await engine.advance();
    expect(describeStatus(engine.status())).toMatch(/Call loop_route/);
    await engine.route();
    const text = describeStatus(engine.status());
    expect(text).toMatch(/The cursor is done: .* A human resets it/);
    expect(text).not.toMatch(/Call loop_route/);
  });
});

describe('the store', () => {
  it('names the file and what to do when the path cannot be opened', async () => {
    // A directory where the store file should be.
    const result = await failure(() => openStore(root));
    expect(result.code).toBe('E_STORE');
    expect(result.message).toContain(root);
    expect(result.message).toContain(ENV.db);
  });

  it('explains a read-only store instead of quoting SQLite', async () => {
    const file = path.join(root, 'state', 'looprig.db');
    openStore(file).close();
    fs.chmodSync(file, 0o444);
    const store = openStore(file);
    try {
      const result = await failure(() =>
        store.write(tx => tx.run(sql`CREATE TABLE scratch (x)`))
      );
      // The superuser may write a read-only file; everyone else may not.
      if (process.getuid?.() !== 0) {
        expect(result.code).toBe('E_STORE');
        expect(result.message).toMatch(/is read-only/);
        expect(result.message).toContain(file);
      }
    } finally {
      store.close();
      fs.chmodSync(file, 0o644);
    }
  });

  it('refuses a page size or position that is not a whole number', async () => {
    const store = openStore(path.join(root, 'state', 'looprig.db'));
    try {
      for (const action of [
        () => queryEvents(store.db, {limit: Number.NaN}),
        () => queryEvents(store.db, {after: Number.NaN}),
        () => queryEvents(store.db, {limit: 1.5}),
        () => queryActivity(store.db, {limit: Number.NaN}),
        () => queryActivity(store.db, {before: Number.NaN}),
        () => recallMemories(store.db, {limit: Number.NaN}),
      ]) {
        expect((await failure(action)).code).toBe('E_INVALID_INPUT');
      }
    } finally {
      store.close();
    }
  });
});

describe('the record', () => {
  it('can be read while a definition is broken', async () => {
    write('.looprig/loops/a.json', evidenceLoop('a'));
    const session = openProject(root, {actor: 'test'});
    session.engine.startRun('a');
    session.close();
    fs.writeFileSync(path.join(root, '.looprig/loops/a.json'), '{ broken');
    expect((await failure(() => loadProject(root))).code).toBe(
      'E_INVALID_DEFINITION'
    );
    const record = openRecord(root);
    try {
      expect(record.verifyLedger().ok).toBe(true);
      expect(
        record.queryLedger({kind: 'run.started'}).events.map(e => e.kind)
      ).toEqual(['run.started']);
      expect(record.activity()).toEqual([]);
      expect(record.activitySummary()).toEqual([]);
    } finally {
      record.close();
    }
  });

  it('needs a project, like everything else', async () => {
    expect((await failure(() => openRecord(root))).code).toBe(
      'E_NOT_INITIALIZED'
    );
  });
});
