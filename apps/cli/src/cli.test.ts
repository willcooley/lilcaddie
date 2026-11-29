import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// Each test runs whole commands, and their gates run shell commands.
allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-'));
  clearLooprigEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Fails on Windows if any command left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

/** A two-phase loop: evidence, then human approval. */
function writeProject(): void {
  write('.looprig/loops/release.json', {
    name: 'release',
    description: 'Ship it.',
    phases: [
      {
        id: 'prepare',
        gates: [{type: 'evidence', kind: 'checked'}],
        outputs: {
          count: {type: 'number', required: false},
          ready: {type: 'boolean', required: false},
        },
      },
      {id: 'ship', gates: [{type: 'approval'}]},
    ],
  });
}

const idIn = (text: string, prefix: string) =>
  text.match(/[a-z]+_[a-z0-9]+/g)?.find(id => id.startsWith(`${prefix}_`)) ??
  '';

describe('help and usage', () => {
  it('lists every command with no arguments', async () => {
    const result = await looprig();
    expect(result.code).toBe(EXIT_OK);
    for (const name of ['init', 'status', 'approve', 'ledger verify']) {
      expect(result.out).toContain(name);
    }
    expect(result.out).toMatch(/Exit codes: 0 ok · 1 error · 2 not yet/);
  });

  it('shows one command’s usage with --help, without needing a project', async () => {
    const result = await looprig('approve', '--help');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/looprig approve \[<run-id>\|<decision-id>\]/);
  });

  it('rejects an unknown command and an unknown option', async () => {
    const unknown = await looprig('frobnicate');
    expect(unknown.code).toBe(EXIT_ERROR);
    expect(unknown.err).toMatch(/unknown command "frobnicate"/);

    writeProject();
    const option = await looprig('start', 'release', '--gaol', 'typo');
    expect(option.code).toBe(EXIT_ERROR);
    expect(option.err).toMatch(/usage: looprig start <loop>/);
    // The mistyped option did not start anything.
    expect((await looprig('status')).out).toMatch(/No loop is running/);
  });

  it('says how to begin when there is no project', async () => {
    const result = await looprig('status');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/No \.looprig directory found/);
  });
});

describe('init', () => {
  it('creates a project that works straight away', async () => {
    const created = await looprig('init');
    expect(created.code).toBe(EXIT_OK);
    expect(created.out).toMatch(/Next: looprig start example/);
    expect(
      fs.readFileSync(path.join(root, '.looprig/.gitignore'), 'utf8')
    ).toBe('state/\n');
    expect((await looprig('loops')).out).toMatch(/^example {2}\(work\)/);
    expect((await looprig('start', 'example')).code).toBe(EXIT_OK);
  });

  it('never overwrites an existing project', async () => {
    writeProject();
    const again = await looprig('init');
    expect(again.code).toBe(EXIT_OK);
    expect(again.out).toMatch(/already exists here\. Nothing was changed/);
    expect(fs.existsSync(path.join(root, '.looprig/loops/example.json'))).toBe(
      false
    );
  });
});

describe('a run from the command line', () => {
  it('start, check, record, advance: exit codes say whether it is done', async () => {
    writeProject();
    const started = await looprig('start', 'release', '--goal', 'Ship 1.0');
    expect(started.code).toBe(EXIT_OK);
    expect(started.out).toMatch(/Started r_/);
    expect(started.out).toContain('**Goal:** Ship 1.0');

    const failing = await looprig('check');
    expect(failing.code).toBe(EXIT_NOT_YET);
    expect(failing.out).toMatch(/✗ evidence:checked/);

    const blocked = await looprig('advance');
    expect(blocked.code).toBe(EXIT_NOT_YET);
    expect(blocked.out).toMatch(/^retry:/);

    expect(
      (await looprig('evidence', 'add', 'checked', 'All green', '--data', 'ok'))
        .out
    ).toMatch(/Recorded "checked" evidence #1\./);
    expect((await looprig('check')).code).toBe(EXIT_OK);

    const advanced = await looprig('advance');
    expect(advanced.code).toBe(EXIT_OK);
    expect(advanced.out).toMatch(/^advanced:/);
    // What the gate found, and where the run now is, without asking again.
    expect(advanced.out).toMatch(/^✓ evidence:checked — 1 "checked" evidence/m);
    expect(advanced.out).toContain('Now in phase "ship".');
    const status = (await looprig('status')).out;
    expect(status).toContain('release · phase 2/2: ship');
    // An agent at a terminal has commands, not MCP tools.
    expect(status).toContain('loop_advance is `looprig advance`');
  });

  it('converts output text using the type the phase declares', async () => {
    writeProject();
    await looprig('start', 'release');
    expect((await looprig('output', 'set', 'count', '3')).out).toBe(
      'count = 3'
    );
    expect((await looprig('output', 'set', 'ready', 'true')).out).toBe(
      'ready = true'
    );
    // Not a number: passed through as text, and the engine refuses it.
    const refused = await looprig('output', 'set', 'count', 'three');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toMatch(/must be a number, got "three"/);
    expect((await looprig('output', 'set', 'ready', 'yes')).code).toBe(
      EXIT_ERROR
    );
  });

  it('start --force replaces a live run; without it, start refuses', async () => {
    writeProject();
    await looprig('start', 'release');
    const refused = await looprig('start', 'release');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toMatch(/is still active/);
    expect((await looprig('start', 'release', '--force')).code).toBe(EXIT_OK);
  });

  it('pause, resume and abort', async () => {
    writeProject();
    await looprig('start', 'release');
    expect((await looprig('pause')).out).toMatch(/^Paused run r_/);
    expect((await looprig('advance')).code).toBe(EXIT_NOT_YET);
    expect((await looprig('resume')).out).toMatch(/^Resumed run r_/);
    expect((await looprig('abort', '--reason', 'Wrong branch')).out).toMatch(
      /^Aborted run r_/
    );
    expect((await looprig('abort')).code).toBe(EXIT_ERROR);
  });
});

describe('human-only commands', () => {
  async function toApprovalGate(): Promise<void> {
    writeProject();
    await looprig('start', 'release');
    await looprig('evidence', 'add', 'checked', 'All green');
    await looprig('advance');
  }

  it('approve satisfies an approval gate, and the run completes', async () => {
    await toApprovalGate();
    expect((await looprig('advance')).code).toBe(EXIT_NOT_YET);
    const approved = await looprig('approve', '--note', 'Go', '--by', 'chris');
    expect(approved.code).toBe(EXIT_OK);
    expect(approved.out).toMatch(/^Approved run r_.*; it is active\.$/m);
    // A person who acts is handed the ledger's head to keep.
    expect(approved.out).toMatch(/^Ledger head: #\d+ [0-9a-f]{64}\./m);
    const done = await looprig('advance');
    expect(done.out).toMatch(/^completed:/);
    expect(done.code).toBe(EXIT_OK);
  });

  it('approve and reject a held decision by its id', async () => {
    writeProject();
    await looprig('start', 'release');
    const held = await looprig(
      'decide',
      'Drop the legacy table?',
      '--chosen',
      'yes',
      '--rationale',
      'Unused since v2.',
      '--reversibility',
      'one-way',
      '--confidence',
      '0.9',
      '--option',
      'yes',
      '--option',
      'no'
    );
    expect(held.out).toMatch(/is waiting for approval \(one-way/);
    const first = idIn(held.out, 'd');
    expect((await looprig('status')).out).toContain('Waiting on a human');

    const approvedFirst = (await looprig('approve', first)).out.split(/\n/);
    expect(approvedFirst[0]).toBe(`Approved decision ${first}.`);
    // A person who acts is handed the ledger's head to keep.
    expect(approvedFirst[1]).toMatch(/^Ledger head: #\d+ [0-9a-f]{64}\./);
    // Already resolved: it cannot be rejected afterwards.
    const twice = await looprig('reject', first);
    expect(twice.code).toBe(EXIT_ERROR);
    expect(twice.err).toMatch(/is approved, not pending/);

    const second = idIn(
      (
        await looprig(
          'decide',
          'Force-push main?',
          '--chosen',
          'yes',
          '--rationale',
          'Tidy history.',
          '--reversibility',
          'one-way'
        )
      ).out,
      'd'
    );
    expect((await looprig('reject', second, '--note', 'No.')).out).toBe(
      `Rejected decision ${second}.`
    );
  });

  it('resumes an escalated run on approval', async () => {
    write('.looprig/loops/strict.json', {
      name: 'strict',
      phases: [
        {
          id: 'only',
          gates: [{type: 'evidence', kind: 'proof'}],
          onFail: {retry: 0},
        },
      ],
    });
    await looprig('start', 'strict');
    expect((await looprig('advance')).out).toMatch(/^escalated:/);
    expect((await looprig('status')).out).toContain('Escalated to a human');
    expect((await looprig('approve')).out).toMatch(/it is active\.$/m);
  });

  it('refuses approve and reject inside an agent process', async () => {
    await toApprovalGate();
    vi.stubEnv('CLAUDECODE', '1');
    const refused = await looprig('approve');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toMatch(
      /Refusing to approve a run from inside an agent process \(CLAUDECODE is set\)/
    );
    // Still at the gate: nothing was approved.
    vi.stubEnv('CLAUDECODE', undefined);
    expect((await looprig('advance')).code).toBe(EXIT_NOT_YET);
  });

  it('rejects a malformed id instead of guessing what was meant', async () => {
    await toApprovalGate();
    const result = await looprig('approve', 'the-current-one');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/is not a valid run id/);
  });

  it('decide requires a real reversibility', async () => {
    writeProject();
    await looprig('start', 'release');
    const result = await looprig('decide', 'Q?', '--reversibility', 'maybe');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /--reversibility must be one of: two-way, one-way/
    );
  });
});

describe('routing, memory, artifacts and the ledger', () => {
  it('routes, halts when nothing matches, and resets', async () => {
    writeProject();
    write('.looprig/orchestrator.json', {
      routes: [{id: 'first', when: {not: {run: 'release'}}, to: 'release'}],
    });
    const preview = await looprig('route', '--dry-run');
    expect(preview.out).toMatch(/^would start → release/);
    expect(preview.out).toMatch(/✓ first → release: not\(run release never\)/);

    expect((await looprig('route')).out).toMatch(/^start → release/);
    await looprig('abort');
    expect((await looprig('route')).out).toMatch(/^halt: No route matched/);
    expect((await looprig('reset', '--goal', 'Next')).out).toBe(
      'Cursor main is idle at epoch 2.'
    );
  });

  it('remembers and recalls', async () => {
    writeProject();
    const added = await looprig(
      'memory',
      'add',
      'Run the migration before deploying.',
      '--kind',
      'warning',
      '--key',
      'deploy-order',
      '--tag',
      'database'
    );
    expect(added.out).toMatch(/^Remembered m_/);
    expect((await looprig('memory', 'recall', 'deploying')).out).toMatch(
      /\(warning, repo\) Run the migration/
    );
    expect((await looprig('memory', 'recall', 'kubernetes')).out).toBe(
      'No matching memories.'
    );
    const bad = await looprig('memory', 'add', 'x', '--kind', 'rumour');
    expect(bad.code).toBe(EXIT_ERROR);
  });

  it('renders and verifies artifacts, and notices a hand edit', async () => {
    // A loop that renders the note: only what a run's loop lists is rendered.
    write('.looprig/loops/release.json', {
      name: 'release',
      phases: [
        {id: 'prepare', gates: [{type: 'evidence', kind: 'checked'}]},
        {id: 'ship', artifacts: ['note'], gates: [{type: 'approval'}]},
      ],
    });
    write('.looprig/artifacts/note.json', {
      output: 'notes/{{run.id}}.md',
      template: 'note.md',
    });
    fs.writeFileSync(
      path.join(root, '.looprig/artifacts/note.md'),
      'Run {{run.id}} of {{loop.name}}.'
    );
    expect((await looprig('artifact', 'verify')).out).toBe(
      'No artifacts have been rendered.'
    );
    await looprig('start', 'release');
    const rendered = await looprig('artifact', 'render', 'note');
    expect(rendered.out).toMatch(/^Rendered: notes\/r_/);
    const verified = await looprig('artifact', 'verify');
    expect(verified.code).toBe(EXIT_OK);
    expect(verified.out).toMatch(/^✓ notes\/.* on disk: match; reproducible$/);

    const file = path.join(root, rendered.out.replace('Rendered: ', ''));
    fs.writeFileSync(file, 'tampered');
    const tampered = await looprig('artifact', 'verify');
    expect(tampered.code).toBe(EXIT_NOT_YET);
    expect(tampered.out).toMatch(/^✗ .* on disk: modified/);
  });

  it('queries and verifies the ledger', async () => {
    writeProject();
    await looprig('start', 'release');
    const all = await looprig('ledger', 'query', '--kind', 'run.*');
    expect(all.out).toMatch(/#\d+ .* run\.started \[r_/);
    expect(all.out).toMatch(/next: \d+$/);
    expect(
      (await looprig('ledger', 'query', '--text', 'no-such-text')).out
    ).toBe('No matching events.');
    const verified = await looprig('ledger', 'verify');
    expect(verified.code).toBe(EXIT_OK);
    expect(verified.out).toMatch(/^✓ \d+ events; the chain is intact\.$/m);
    expect(verified.out).toMatch(/^ {2}head: [0-9a-f]{64}$/m);
    expect((await looprig('ledger', 'query', '--run', 'nonsense')).code).toBe(
      EXIT_ERROR
    );
  });

  it('records the person at the keyboard as the actor', async () => {
    writeProject();
    await looprig('start', 'release');
    const started = await looprig('ledger', 'query', '--kind', 'run.started');
    expect(started.code).toBe(EXIT_OK);
    const direct = await import('@looprig/core').then(core => {
      const session = core.openProject(root);
      try {
        return session.engine.queryLedger({kind: 'run.started'}).events[0]
          ?.actor;
      } finally {
        session.close();
      }
    });
    expect(direct).toBe(`cli:${os.userInfo().username}`);
  });
});
