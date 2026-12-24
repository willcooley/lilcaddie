import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function writeProject(): void {
  write('.lilcaddie/loops/release.json', {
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
    const result = await lilcaddie();
    expect(result.code).toBe(EXIT_OK);
    for (const name of ['init', 'status', 'approve', 'ledger verify']) {
      expect(result.out).toContain(name);
    }
    expect(result.out).toMatch(/Exit codes: 0 ok · 1 error · 2 not yet/);
  });

  it('shows one command’s usage with --help, without needing a project', async () => {
    const result = await lilcaddie('approve', '--help');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/lilcaddie approve \[<run-id>\|<decision-id>\]/);
  });

  it('rejects an unknown command and an unknown option', async () => {
    const unknown = await lilcaddie('frobnicate');
    expect(unknown.code).toBe(EXIT_ERROR);
    expect(unknown.err).toMatch(/unknown command "frobnicate"/);

    writeProject();
    const option = await lilcaddie('start', 'release', '--gaol', 'typo');
    expect(option.code).toBe(EXIT_ERROR);
    expect(option.err).toMatch(/usage: lilcaddie start \[<loop>\]/);
    expect((await lilcaddie('status')).out).toMatch(/No loop is running/);
  });

  it('shows one command’s usage with -h, and with help <command>', async () => {
    for (const argv of [
      ['approve', '-h'],
      ['help', 'approve'],
      ['-h', 'approve'],
    ]) {
      const result = await lilcaddie(...argv);
      expect(result.code).toBe(EXIT_OK);
      expect(result.out).toMatch(/lilcaddie approve \[<run-id>/);
      expect(result.out).not.toMatch(/Start here/);
    }
    const twoWords = await lilcaddie('help', 'work', 'add');
    expect(twoWords.out).toMatch(/lilcaddie work add/);
    expect((await lilcaddie('-h')).out).toMatch(/Start here/);
  });

  it('suggests the command a typo was likely meant to be', async () => {
    const typo = await lilcaddie('statu');
    expect(typo.code).toBe(EXIT_ERROR);
    expect(typo.err).toMatch(/unknown command "statu"/);
    expect(typo.err).toMatch(/Did you mean `lilcaddie status`/);

    const help = await lilcaddie('help', 'aprove');
    expect(help.code).toBe(EXIT_ERROR);
    expect(help.err).toMatch(/Did you mean `lilcaddie approve`/);

    const second = await lilcaddie('work', 'ad');
    expect(second.err).toMatch(/unknown command "work ad"/);
    expect(second.err).toMatch(/`lilcaddie work add`/);
  });

  it('lists the words a group of commands takes', async () => {
    const result = await lilcaddie('work');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/"work" needs one more word: add, list/);
  });

  it('says options go after the command', async () => {
    const result = await lilcaddie('--verbose', 'status');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/unknown option "--verbose"/);
    expect(result.err).toMatch(/Options go after the command/);
  });

  it('says what is wrong with an option in its own words', async () => {
    writeProject();
    const typo = await lilcaddie('start', 'release', '--gaol', 'typo');
    expect(typo.err).toMatch(
      /lilcaddie: this command has no option --gaol\. Did you mean `--goal`\?/
    );
    expect(typo.err).not.toMatch(/positional argument/);

    const missing = await lilcaddie('start', 'release', '--goal');
    expect(missing.code).toBe(EXIT_ERROR);
    expect(missing.err).toMatch(/--goal needs a value/);
  });

  it('says how to begin when there is no project', async () => {
    const result = await lilcaddie('status');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/No \.lilcaddie directory found/);
  });

  it('refuses a goal given without --goal instead of starting the run without it', async () => {
    writeProject();

    const result = await lilcaddie('start', 'release', 'Ship the release');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /"Ship the release" was not expected: `lilcaddie start` takes one word/
    );
    expect(result.err).toMatch(
      /usage: lilcaddie start \[<loop>\] \[--goal <text>\]/
    );
    expect((await lilcaddie('status')).out).toMatch(/No loop is running/);
  });

  it('refuses a run id where a command acts on the current run only', async () => {
    writeProject();
    await lilcaddie('start', 'release');

    const result = await lilcaddie('pause', 'r_another');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /"r_another" was not expected: `lilcaddie pause` takes options only/
    );
    expect((await lilcaddie('status')).out).not.toMatch(/Paused/);
  });

  it('names the command a mistyped second word was likely meant to be, and does not run the first alone', async () => {
    writeProject();

    const result = await lilcaddie('activity', 'sumary');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/`lilcaddie activity` has no "sumary"/);
    expect(result.err).toMatch(/Did you mean `lilcaddie activity summary`\?/);
    expect(result.out).toBe('');
  });

  it('still takes a question, a message or a search in several words', async () => {
    writeProject();
    await lilcaddie('init');

    const asked = await lilcaddie('ask', 'how', 'do', 'I', 'start');
    const recalled = await lilcaddie('memory', 'recall', 'node', 'version');

    expect(asked.err).not.toMatch(/was not expected/);
    expect(recalled.err).not.toMatch(/was not expected/);
  });
});

describe('init', () => {
  it('creates a project that works straight away', async () => {
    const created = await lilcaddie('init');
    expect(created.code).toBe(EXIT_OK);
    expect(created.out).toMatch(
      /Next: lilcaddie start --goal "<what to change>"/
    );
    expect(
      fs.readFileSync(path.join(root, '.lilcaddie/.gitignore'), 'utf8')
    ).toBe('state/\n');
    expect((await lilcaddie('loops')).out).toMatch(/^example {2}\(work\)/);
    expect((await lilcaddie('start', 'example')).code).toBe(EXIT_OK);
  });

  it('never overwrites an existing project', async () => {
    writeProject();
    const again = await lilcaddie('init');
    expect(again.code).toBe(EXIT_OK);
    expect(again.out).toMatch(/already exists here\. Nothing was changed/);
    expect(
      fs.existsSync(path.join(root, '.lilcaddie/loops/example.json'))
    ).toBe(false);
  });

  it.each(['quick', 'feature', 'onboard'])(
    'installs the %s flow (AC-1, AC-2, AC-3)',
    async flow => {
      // Act
      await lilcaddie('init');

      // Assert
      expect(
        fs.existsSync(path.join(root, `.lilcaddie/loops/${flow}.json`))
      ).toBe(true);
    }
  );

  it('leaves the flows of a project that already exists as they are (AC-7)', async () => {
    // Arrange
    writeProject();

    // Act
    await lilcaddie('init');

    // Assert
    expect(fs.readdirSync(path.join(root, '.lilcaddie/loops'))).toEqual([
      'release.json',
    ]);
  });
});

describe('start with no loop named', () => {
  it('begins the short flow with the goal given (AC-13)', async () => {
    // Arrange
    await lilcaddie('init');

    // Act
    const started = await lilcaddie('start', '--goal', 'Fix the typo');

    // Assert
    expect(started.code).toBe(EXIT_OK);
    expect(started.out).toContain('No loop was named: starting `quick`');
    expect(started.out).toMatch(/Started r_[a-z0-9]+ \(quick\)\./);
    expect(started.out).toContain('**Goal:** Fix the typo');
  });

  it('refuses where the project has no quick loop, and says how to get one (AC-14)', async () => {
    // Arrange
    writeProject();

    // Act
    const refused = await lilcaddie('start', '--goal', 'Fix the typo');

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain(
      'No loop was named, and this project has no `quick` loop'
    );
    expect(refused.err).toContain('lilcaddie flow install quick');
    expect(refused.err).toContain('lilcaddie start <loop>');
    expect((await lilcaddie('status')).out).toMatch(/No loop is running/);
  });

  it('with no goal either, is a usage error and starts no run', async () => {
    // Arrange
    await lilcaddie('init');

    // Act
    const refused = await lilcaddie('start');

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toMatch(/usage: lilcaddie start/);
    expect(refused.err).toContain('--goal');
    expect((await lilcaddie('status')).out).toMatch(/No loop is running/);
  });

  it('refuses while a run is live, as it does when a loop is named (AC-15)', async () => {
    // Arrange
    await lilcaddie('init');
    await lilcaddie('start', 'example', '--goal', 'The first run');

    // Act
    const refused = await lilcaddie('start', '--goal', 'Fix the typo');

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toMatch(/Run r_[a-z0-9]+ \(example\) is still active/);
    expect((await lilcaddie('status')).out).toContain(
      '**Goal:** The first run'
    );
  });
});

describe('a run from the command line', () => {
  it('start, check, record, advance: exit codes say whether it is done', async () => {
    writeProject();
    const started = await lilcaddie('start', 'release', '--goal', 'Ship 1.0');
    expect(started.code).toBe(EXIT_OK);
    expect(started.out).toMatch(/Started r_/);
    expect(started.out).toContain('**Goal:** Ship 1.0');

    const failing = await lilcaddie('check');
    expect(failing.code).toBe(EXIT_NOT_YET);
    expect(failing.out).toMatch(/✗ evidence:checked/);

    const blocked = await lilcaddie('advance');
    expect(blocked.code).toBe(EXIT_NOT_YET);
    expect(blocked.out).toMatch(/^retry:/);

    expect(
      (
        await lilcaddie(
          'evidence',
          'add',
          'checked',
          'All green',
          '--data',
          'ok'
        )
      ).out
    ).toMatch(/Recorded "checked" evidence #1\./);
    expect((await lilcaddie('check')).code).toBe(EXIT_OK);

    const advanced = await lilcaddie('advance');
    expect(advanced.code).toBe(EXIT_OK);
    expect(advanced.out).toMatch(/^advanced:/);
    expect(advanced.out).toMatch(/^✓ evidence:checked — 1 "checked" evidence/m);
    expect(advanced.out).toContain('Now in phase "ship".');
    const status = (await lilcaddie('status')).out;
    expect(status).toContain('release · phase 2/2: ship');
    expect(status).toContain('loop_advance is `lilcaddie advance`');
  });

  it('converts output text using the type the phase declares', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    expect((await lilcaddie('output', 'set', 'count', '3')).out).toBe(
      'count = 3'
    );
    expect((await lilcaddie('output', 'set', 'ready', 'true')).out).toBe(
      'ready = true'
    );
    const refused = await lilcaddie('output', 'set', 'count', 'three');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toMatch(/must be a number, got "three"/);
    expect((await lilcaddie('output', 'set', 'ready', 'yes')).code).toBe(
      EXIT_ERROR
    );
  });

  it('start --force replaces a live run; without it, start refuses', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    const refused = await lilcaddie('start', 'release');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toMatch(/is still active/);
    expect((await lilcaddie('start', 'release', '--force')).code).toBe(EXIT_OK);
  });

  it('pause, resume and abort', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    expect((await lilcaddie('pause')).out).toMatch(/^Paused run r_/);
    expect((await lilcaddie('advance')).code).toBe(EXIT_NOT_YET);
    expect((await lilcaddie('resume')).out).toMatch(/^Resumed run r_/);
    expect((await lilcaddie('abort', '--reason', 'Wrong branch')).out).toMatch(
      /^Aborted run r_/
    );
    expect((await lilcaddie('abort')).code).toBe(EXIT_ERROR);
  });
});

describe('human-only commands', () => {
  async function toApprovalGate(): Promise<void> {
    writeProject();
    await lilcaddie('start', 'release');
    await lilcaddie('evidence', 'add', 'checked', 'All green');
    await lilcaddie('advance');
  }

  it('approve satisfies an approval gate, and the run completes', async () => {
    await toApprovalGate();
    expect((await lilcaddie('advance')).code).toBe(EXIT_NOT_YET);
    const approved = await lilcaddie(
      'approve',
      '--note',
      'Go',
      '--by',
      'chris'
    );
    expect(approved.code).toBe(EXIT_OK);
    expect(approved.out).toMatch(/^Approved run r_.*; it is active\.$/m);
    const lines = approved.out.split('\n');
    const said = lines.findIndex(line => line.startsWith('Approving run r_'));
    expect(lines[said]).toContain('of "release", at phase "');
    expect(lines[said]).toContain(fs.realpathSync.native(root));
    expect(said).toBeLessThan(
      lines.findIndex(line => line.startsWith('Approved run'))
    );
    expect(approved.out).toMatch(/^Ledger head: #\d+ [0-9a-f]{64}\./m);
    const done = await lilcaddie('advance');
    expect(done.out).toMatch(/^completed:/);
    expect(done.code).toBe(EXIT_OK);
  });

  it('approve names the decisions that took effect without a person', async () => {
    await toApprovalGate();
    await lilcaddie(
      'decide',
      'Rename the helper?',
      '--chosen',
      'yes',
      '--rationale',
      'Clearer.',
      '--reversibility',
      'two-way',
      '--confidence',
      '0.9'
    );
    await lilcaddie('advance');

    const approved = await lilcaddie('approve', '--by', 'chris');

    expect(approved.out).toMatch(/1 decision\(s\) in this run/);
    expect(approved.out).toMatch(/^ {2}d_\S+: Rename the helper\? → yes$/m);
  });

  it('approve and reject a held decision by its id', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    const held = await lilcaddie(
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
    expect((await lilcaddie('status')).out).toContain('Waiting on a human');

    const approvedFirst = (await lilcaddie('approve', first)).out.split(/\n/);
    expect(approvedFirst[0]).toBe(`Approved decision ${first}.`);
    expect(approvedFirst[1]).toMatch(/^Ledger head: #\d+ [0-9a-f]{64}\./);
    const twice = await lilcaddie('reject', first);
    expect(twice.code).toBe(EXIT_ERROR);
    expect(twice.err).toMatch(/is approved, not pending/);

    const second = idIn(
      (
        await lilcaddie(
          'decide',
          'Force-push main?',
          '--chosen',
          'yes',
          '--rationale',
          'Tidy history.',
          '--reversibility',
          'one-way',
          '--confidence',
          '0.9'
        )
      ).out,
      'd'
    );
    expect((await lilcaddie('reject', second, '--note', 'No.')).out).toBe(
      `Rejected decision ${second}.`
    );
  });

  it('resumes an escalated run on approval', async () => {
    write('.lilcaddie/loops/strict.json', {
      name: 'strict',
      phases: [
        {
          id: 'only',
          gates: [{type: 'evidence', kind: 'proof'}],
          onFail: {retry: 0},
        },
      ],
    });
    await lilcaddie('start', 'strict');
    expect((await lilcaddie('advance')).out).toMatch(/^escalated:/);
    expect((await lilcaddie('status')).out).toContain('Escalated to a human');
    expect((await lilcaddie('approve')).out).toMatch(/it is active\.$/m);
  });

  it('refuses approve and reject inside an agent process', async () => {
    await toApprovalGate();
    vi.stubEnv('CLAUDECODE', '1');
    const refused = await lilcaddie('approve');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toMatch(
      /Refusing to approve a run from inside an agent process \(CLAUDECODE is set\)/
    );
    vi.stubEnv('CLAUDECODE', undefined);
    expect((await lilcaddie('advance')).code).toBe(EXIT_NOT_YET);
  });

  it.each([
    [['trust'], /Refusing to agree to run what this repository defines/],
    [['abort'], /Refusing to end a run early/],
    [['resume'], /Refusing to resume a paused run/],
    [['reset'], /Refusing to begin a new epoch/],
    [['start', 'release', '--force'], /Refusing to end a live run early/],
    [
      ['flow', 'install', 'bug', '--force'],
      /Refusing to replace loops and gates/,
    ],
  ])(
    'refuses %j inside an agent process, even at a terminal',
    async (argv, refusal) => {
      writeProject();
      await lilcaddie('start', 'release');
      await lilcaddie('pause');
      vi.stubEnv('CLAUDECODE', '1');

      const refused = await lilcaddie(...argv);

      expect(refused.code).toBe(EXIT_ERROR);
      expect(refused.err).toMatch(refusal);
      expect(refused.err).toMatch(/\(CLAUDECODE is set\)/);
      vi.stubEnv('CLAUDECODE', undefined);
      expect((await lilcaddie('status')).out).toMatch(/\*\*Paused\.\*\*/);
    }
  );

  it('rejects a malformed id instead of guessing what was meant', async () => {
    await toApprovalGate();
    const result = await lilcaddie('approve', 'the-current-one');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/is not a valid run id/);
  });

  it('decide requires a stated confidence, and records nothing without one', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    const result = await lilcaddie(
      'decide',
      'Q?',
      '--chosen',
      'yes',
      '--rationale',
      'Clearer.',
      '--reversibility',
      'two-way'
    );
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Missing --confidence/);
  });

  it('decide requires a real reversibility', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    const result = await lilcaddie('decide', 'Q?', '--reversibility', 'maybe');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(
      /--reversibility must be one of: two-way, one-way/
    );
  });
});

describe('routing, memory, artifacts and the ledger', () => {
  it('routes, halts when nothing matches, and resets', async () => {
    writeProject();
    write('.lilcaddie/orchestrator.json', {
      routes: [{id: 'first', when: {not: {run: 'release'}}, to: 'release'}],
    });
    const preview = await lilcaddie('route', '--dry-run');
    expect(preview.out).toMatch(/^would start → release/);
    expect(preview.out).toMatch(/✓ first → release: not\(run release never\)/);

    expect((await lilcaddie('route')).out).toMatch(/^start → release/);
    await lilcaddie('abort');
    expect((await lilcaddie('route')).out).toMatch(/^halt: No route matched/);
    expect((await lilcaddie('reset', '--goal', 'Next')).out).toBe(
      'Cursor main is idle at epoch 2.'
    );
  });

  it('remembers and recalls', async () => {
    writeProject();
    const added = await lilcaddie(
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
    expect((await lilcaddie('memory', 'recall', 'deploying')).out).toMatch(
      /\(warning, repo\) Run the migration/
    );
    expect((await lilcaddie('memory', 'recall', 'kubernetes')).out).toBe(
      'No matching memories.'
    );
    const bad = await lilcaddie('memory', 'add', 'x', '--kind', 'rumour');
    expect(bad.code).toBe(EXIT_ERROR);
  });

  it('renders and verifies artifacts, and notices a hand edit', async () => {
    write('.lilcaddie/loops/release.json', {
      name: 'release',
      phases: [
        {id: 'prepare', gates: [{type: 'evidence', kind: 'checked'}]},
        {id: 'ship', artifacts: ['note'], gates: [{type: 'approval'}]},
      ],
    });
    write('.lilcaddie/artifacts/note.json', {
      output: 'notes/{{run.id}}.md',
      template: 'note.md',
    });
    fs.writeFileSync(
      path.join(root, '.lilcaddie/artifacts/note.md'),
      'Run {{run.id}} of {{loop.name}}.'
    );
    expect((await lilcaddie('artifact', 'verify')).out).toBe(
      'No artifacts have been rendered.'
    );
    await lilcaddie('start', 'release');
    const rendered = await lilcaddie('artifact', 'render', 'note');
    expect(rendered.out).toMatch(/^Rendered: notes\/r_/);
    const verified = await lilcaddie('artifact', 'verify');
    expect(verified.code).toBe(EXIT_OK);
    expect(verified.out).toMatch(/^✓ notes\/.* on disk: match; reproducible$/);

    const file = path.join(root, rendered.out.replace('Rendered: ', ''));
    fs.writeFileSync(file, 'tampered');
    const tampered = await lilcaddie('artifact', 'verify');
    expect(tampered.code).toBe(EXIT_NOT_YET);
    expect(tampered.out).toMatch(/^✗ .* on disk: modified/);
  });

  it('queries and verifies the ledger', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    const all = await lilcaddie('ledger', 'query', '--kind', 'run.*');
    expect(all.out).toMatch(/#\d+ .* run\.started \[r_/);
    expect(all.out).toMatch(/next: \d+$/);
    expect(
      (await lilcaddie('ledger', 'query', '--text', 'no-such-text')).out
    ).toBe('No matching events.');
    const verified = await lilcaddie('ledger', 'verify');
    expect(verified.code).toBe(EXIT_OK);
    expect(verified.out).toMatch(/^✓ \d+ events; the chain is intact\.$/m);
    expect(verified.out).toMatch(/^ {2}head: [0-9a-f]{64}$/m);
    expect((await lilcaddie('ledger', 'query', '--run', 'nonsense')).code).toBe(
      EXIT_ERROR
    );
  });

  it('records the person at the keyboard as the actor', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    const started = await lilcaddie('ledger', 'query', '--kind', 'run.started');
    expect(started.code).toBe(EXIT_OK);
    const direct = await import('@lilcaddie/core').then(core => {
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
