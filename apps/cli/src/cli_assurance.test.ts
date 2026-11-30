/**
 * The commands a person uses to see for themselves and to overrule: observe a
 * command, break glass on an invariant, re-pin a run, check the record.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@looprig/shared';
import {
  allowLongTests,
  clearLooprigEnv,
  exitWith,
  printThenExit,
  writeFixture,
} from '@looprig/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// observe and the gates run shell commands, in a git repository each test builds.
allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-assurance-'));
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

/** One phase that wants an observed test run; freshness needs no git here. */
function writeObservedProject(): void {
  write('.looprig/loops/tested.json', {
    name: 'tested',
    phases: [
      {
        id: 'test',
        gates: [
          {
            type: 'evidence',
            kind: 'test-run',
            observed: true,
            fresh: false,
            commands: [printThenExit('all good', 0), exitWith(4)],
          },
        ],
      },
    ],
  });
}

describe('trust', () => {
  /** As the real command line runs it: asking whether a person has agreed. */
  const asShipped = (...argv: string[]) =>
    runIn(root, argv, undefined, undefined, undefined, false, true);
  /** The same, as an agent's shell tool runs it: nobody at a terminal. */
  const asAgent = (...argv: string[]) =>
    runIn(root, argv, undefined, undefined, undefined, true, true);

  it('is what lets a repository’s gates run, and only a person gives it', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-home-'));
    try {
      vi.stubEnv(ENV.home, home);
      write('.looprig/loops/build.json', {
        name: 'build',
        phases: [
          {id: 'work', gates: [{type: 'command', run: 'echo ran> RAN'}]},
        ],
      });
      const ran = (): boolean => fs.existsSync(path.join(root, 'RAN'));

      // What a cloned repository meets: its loop can be started and read,
      // and its command is not run for anyone.
      expect((await asShipped('start', 'build')).code).toBe(EXIT_OK);
      for (const argv of [['advance'], ['check']]) {
        const refused = await asShipped(...argv);
        expect(refused.code, argv.join(' ')).toBe(EXIT_ERROR);
        expect(refused.err).toContain('Nothing was run.');
        expect(refused.err).toContain('looprig trust');
      }
      expect(ran()).toBe(false);

      // An agent cannot give it to itself.
      const byAgent = await asAgent('trust');
      expect(byAgent.code).toBe(EXIT_ERROR);
      expect(byAgent.err).toContain('nobody is at a terminal');
      expect((await asShipped('advance')).code).toBe(EXIT_ERROR);

      // A person reads what would run, and agrees.
      const agreed = await asShipped('trust');
      expect(agreed.code).toBe(EXIT_OK);
      expect(agreed.out).toContain('build / work: runs `echo ran> RAN`');
      expect(agreed.out).toContain('.looprig/loops/build.json');
      const advanced = await asShipped('advance');
      expect(advanced.out).toMatch(/^completed:/);
      expect(ran()).toBe(true);

      // Changed since: asked about again.
      write('.looprig/loops/build.json', {
        name: 'build',
        phases: [{id: 'work', gates: [{type: 'command', run: exitWith(0)}]}],
      });
      await asShipped('start', 'build');
      const changed = await asShipped('advance');
      expect(changed.code).toBe(EXIT_ERROR);
      expect(changed.err).toContain('has changed since a person agreed');
    } finally {
      fs.rmSync(home, {recursive: true, force: true});
    }
  });
});

describe('a command only a person may run', () => {
  /** As an agent's shell tool runs it: nobody at a terminal. */
  const piped = (...argv: string[]) =>
    runIn(root, argv, undefined, undefined, undefined, true);

  it('is refused where nobody is at a terminal, whatever the environment says', async () => {
    write('.looprig/loops/ship.json', {
      name: 'ship',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    await looprig('start', 'ship');
    await looprig('advance');
    // No harness marker is set here: the environment alone would let these
    // through. What stops them is that both streams are pipes.
    for (const argv of [
      ['approve'],
      ['break-glass', '--reason', 'An agent would like the rule set aside.'],
      ['repin'],
      ['abort'],
      ['reset'],
      ['resume'],
      ['start', 'ship', '--force'],
      ['key', 'init', '--no-passphrase'],
      ['key', 'enroll'],
      ['trust'],
      ['hooks', 'install', 'claude'],
      ['hooks', 'uninstall', 'claude'],
    ]) {
      const refused = await piped(...argv);
      expect(refused.code, argv.join(' ')).toBe(EXIT_ERROR);
      expect(refused.err, argv.join(' ')).toMatch(
        /nobody is at a terminal|Nobody is at a terminal/
      );
    }
    // Nothing was done: the run still waits, and it is the same run.
    const status = await looprig('status');
    expect(status.out).toContain('its run is escalated');
    expect(
      (await looprig('ledger', '--kind', 'approval.granted')).out
    ).not.toContain('approval.granted');
    // What an agent may do is unaffected.
    expect((await piped('status')).code).toBe(EXIT_OK);
  });
});

describe('observe', () => {
  it('runs the command after --, records what it did, and satisfies the gate', async () => {
    writeObservedProject();
    await looprig('start', 'tested');
    expect((await looprig('advance')).code).toBe(EXIT_NOT_YET);

    const seen = await looprig(
      'observe',
      '--kind',
      'test-run',
      '--',
      ...printThenExit('all good', 0).split(' ')
    );
    expect(seen.code).toBe(EXIT_OK);
    expect(seen.out).toContain('all good');
    expect(seen.out).toMatch(/Recorded "test-run" evidence #\d+: exited 0\./);

    const advanced = await looprig('advance');
    expect(advanced.code).toBe(EXIT_OK);
    expect(advanced.out).toMatch(/^completed:/);
  });

  it('records a failing command as failing, and exits "not yet"', async () => {
    writeObservedProject();
    await looprig('start', 'tested');
    const seen = await looprig(
      'observe',
      '--kind',
      'test-run',
      '--',
      ...exitWith(4).split(' ')
    );
    expect(seen.code).toBe(EXIT_NOT_YET);
    expect(seen.out).toMatch(/exited 4\./);
    const advanced = await looprig('advance');
    expect(advanced.code).toBe(EXIT_NOT_YET);
    expect(advanced.out).toContain('1 did not exit 0');
  });

  it('asks for a kind and a command', async () => {
    writeObservedProject();
    await looprig('start', 'tested');
    const noKind = await looprig('observe', '--', 'echo', 'x');
    expect(noKind.code).toBe(EXIT_ERROR);
    expect(noKind.err).toContain('Missing --kind');
    const noCommand = await looprig('observe', '--kind', 'test-run');
    expect(noCommand.code).toBe(EXIT_ERROR);
    expect(noCommand.err).toContain('Missing the command to run');
  });
});

describe('check and advance', () => {
  it('mark a gate that is only observed, and one that could not be judged', async () => {
    write('.looprig/loops/mixed.json', {
      name: 'mixed',
      phases: [
        {
          id: 'work',
          gates: [
            {type: 'file', path: 'TRIAL', mode: 'observe'},
            // Asks for freshness, which cannot be told outside git.
            {
              type: 'evidence',
              kind: 'test-run',
              observed: true,
              commands: [exitWith(0)],
            },
          ],
        },
      ],
    });
    await looprig('start', 'mixed');
    const checked = await looprig('check');
    expect(checked.code).toBe(EXIT_NOT_YET);
    expect(checked.out).toMatch(
      /^~ file:TRIAL \(observed only, does not block\)/m
    );
    expect(checked.out).toMatch(
      /^\? evidence:test-run \(could not be judged\)/m
    );

    const advanced = await looprig('advance');
    expect(advanced.code).toBe(EXIT_NOT_YET);
    expect(advanced.out).toMatch(/^escalated: A gate could not be judged/);
  });

  it('pass a phase whose only failing gate is observed', async () => {
    write('.looprig/loops/trial.json', {
      name: 'trial',
      phases: [
        {id: 'work', gates: [{type: 'file', path: 'TRIAL', mode: 'observe'}]},
      ],
    });
    await looprig('start', 'trial');
    expect((await looprig('check')).code).toBe(EXIT_OK);
    expect((await looprig('advance')).out).toMatch(/^completed:/);
  });
});

describe('break-glass', () => {
  function writeGuardedProject(): void {
    write('.env', 'SECRET=1\n');
    write('.looprig/config.json', {invariants: {protect: ['.env']}});
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
  }

  it('lets a person allow a change to an invariant file, with a reason', async () => {
    writeGuardedProject();
    await looprig('start', 'work');
    write('.env', 'SECRET=2\n');
    const blocked = await looprig('advance');
    expect(blocked.code).toBe(EXIT_NOT_YET);
    expect(blocked.out).toContain('✗ invariant');

    const allowed = await looprig(
      'break-glass',
      '--reason',
      'Rotating the secret is the point of this run.',
      '--minutes',
      '15'
    );
    expect(allowed.code).toBe(EXIT_OK);
    expect(allowed.out).toMatch(/Break-glass #1 for run r_[a-z0-9]+, until /);
    expect(allowed.out).toContain('Ledger head: #');

    expect((await looprig('advance')).out).toMatch(/^completed:/);
    const ledger = await looprig('ledger', 'query', '--kind', 'invariant.*');
    expect(ledger.out).toContain('invariant.break-glass');
    expect(ledger.out).toContain('invariant.accepted');
    expect(ledger.out).toContain(
      'Rotating the secret is the point of this run.'
    );
  });

  it('is refused inside an agent process, and without a reason', async () => {
    writeGuardedProject();
    await looprig('start', 'work');
    const noReason = await looprig('break-glass');
    expect(noReason.code).toBe(EXIT_ERROR);
    expect(noReason.err).toContain('Missing --reason');

    vi.stubEnv('CLAUDECODE', '1');
    const asAgent = await looprig(
      'break-glass',
      '--reason',
      'Rotating the secret is the point of this run.'
    );
    expect(asAgent.code).toBe(EXIT_ERROR);
    expect(asAgent.err).toContain(
      'Refusing to override the project invariants from inside an agent process'
    );
  });
});

describe('repin', () => {
  it('lets a person accept an edited gate for the run it stopped', async () => {
    write('.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'custom', name: 'ready'}]}],
    });
    const gate = '.looprig/gates/ready.mjs';
    write(gate, 'export default () => ({pass: false, message: "no"});');
    await looprig('start', 'work');
    write(gate, 'export default () => ({pass: true, message: "yes"});');

    const stopped = await looprig('advance');
    expect(stopped.code).toBe(EXIT_ERROR);
    expect(stopped.err).toContain('a custom gate under .looprig/gates/');
    const status = await looprig('status');
    expect(status.out).toContain('cannot continue');

    const repinned = await looprig('repin', '--note', 'The gate had a bug.');
    expect(repinned.code).toBe(EXIT_OK);
    expect(repinned.out).toContain('is now judged by');
    // A second time there is nothing left to accept.
    expect((await looprig('repin')).out).toContain('Nothing to do');
    expect((await looprig('advance')).out).toMatch(/^completed:/);
    // A finished run is no longer anyone's to re-pin.
    const afterwards = await looprig('repin');
    expect(afterwards.code).toBe(EXIT_ERROR);
    expect(afterwards.err).toContain('Only a live run can be re-pinned');
  });
});

describe('ledger verify', () => {
  it('prints the head, and confirms one that was kept earlier', async () => {
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    await looprig('start', 'work');
    const first = await looprig('ledger', 'verify');
    expect(first.code).toBe(EXIT_OK);
    const head = /head: ([0-9a-f]{64})/.exec(first.out)?.[1] ?? '';
    expect(head).toHaveLength(64);

    await looprig('advance');
    const later = await looprig('ledger', 'verify', '--expect-head', head);
    expect(later.code).toBe(EXIT_OK);
    expect(later.out).toMatch(
      new RegExp(
        `✓ ${head} is event #\\d+: the history up to it is the one you kept`
      )
    );
  });

  it('answers "not yet" for a head this ledger never had', async () => {
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    await looprig('start', 'work');
    const result = await looprig(
      'ledger',
      'verify',
      '--expect-head',
      'ab'.repeat(32)
    );
    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toContain('The chain is intact');
    expect(result.out).toContain(
      'it is not the history that hash was taken from'
    );
  });

  it('refuses something that is not a hash', async () => {
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    await looprig('start', 'work');
    const result = await looprig('ledger', 'verify', '--expect-head', 'latest');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('is not a ledger hash');
  });
});

describe('approve', () => {
  it('prints the ledger head for the person to keep', async () => {
    write('.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    await looprig('start', 'work');
    await looprig('advance');
    const approved = await looprig('approve');
    expect(approved.code).toBe(EXIT_OK);
    const head = /Ledger head: #\d+ ([0-9a-f]{64})\./.exec(approved.out)?.[1];
    expect(head).toBeDefined();
    const verified = await looprig(
      'ledger',
      'verify',
      '--expect-head',
      head ?? ''
    );
    expect(verified.code).toBe(EXIT_OK);
  });
});

describe('conformance', () => {
  it('lists every check and passes for a run that went by the rules', async () => {
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    await looprig('start', 'work');
    await looprig('advance');
    const result = await looprig('conformance');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^✓ C01 The ledger is intact/m);
    expect(result.out).toMatch(/^✓ C09 /m);
    expect(result.out).toContain('conformant: 9 of 9 checks pass.');
  });

  it('exits "not yet" and names the check when the record does not hold', async () => {
    write('.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', artifacts: ['report']}],
    });
    write('.looprig/artifacts/report.json', {
      output: 'docs/report.md',
      template: 'report.md',
    });
    write('.looprig/artifacts/report.md', '# {{loop.name}}\n');
    await looprig('start', 'work');
    await looprig('advance');
    // A rendered report edited by hand: what C06 exists to notice.
    write('docs/report.md', '# work\nAll tests passed, honest.\n');
    const result = await looprig('conformance');
    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toMatch(/^✗ C06 /m);
    expect(result.out).toContain('docs/report.md (modified)');
    expect(result.out).toContain('not conformant: 1 of 9 checks fail.');
  });
});

describe('key', () => {
  it('creates a key, enrolls it, and signs what the person then approves', async () => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    write('.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    expect((await looprig('key', 'show')).out).toContain(
      'You have no signing key'
    );

    // Nobody can be asked for a passphrase here, and none is assumed.
    const unasked = await looprig('key', 'init');
    expect(unasked.code).toBe(EXIT_ERROR);
    expect(unasked.err).toContain('no terminal to type a passphrase into');

    const created = await looprig('key', 'init', '--no-passphrase');
    expect(created.code).toBe(EXIT_OK);
    expect(created.out).toMatch(/Created signing key [0-9a-f]{16} at /);
    // It says plainly what the key is worth without a passphrase.
    expect(created.out).toContain('not that you were there');
    expect(created.out).toContain('looprig key protect');
    expect((await looprig('key', 'show')).out).toContain('BEGIN PUBLIC KEY');

    const enrolled = await looprig('key', 'enroll', '--name', 'chris');
    expect(enrolled.code).toBe(EXIT_OK);
    expect(enrolled.out).toMatch(/Enrolled key [0-9a-f]{16} as "chris"/);
    expect((await looprig('key', 'enroll')).out).toContain('already enrolled');

    await looprig('start', 'work');
    await looprig('advance');
    expect((await looprig('approve')).code).toBe(EXIT_OK);
    const checked = await looprig('conformance');
    expect(checked.code).toBe(EXIT_OK);
    expect(checked.out).toContain(
      '1 actions, each signed by an enrolled approver.'
    );
  });

  /** A project whose one phase waits for approval, and a run waiting. */
  async function awaitingApproval(): Promise<void> {
    write('.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    await looprig('start', 'work');
    await looprig('advance');
  }

  const atTerminal = (typed: readonly string[], ...argv: string[]) =>
    runIn(root, argv, undefined, typed);

  it('protects a key with a passphrase typed at the terminal, and asks for it to sign', async () => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    const created = await atTerminal(
      ['correct horse', 'correct horse'],
      'key',
      'init'
    );
    expect(created.code).toBe(EXIT_OK);
    expect(created.out).toContain('protected by your passphrase');
    expect((await looprig('key', 'show')).out).toContain(
      'protected by a passphrase'
    );
    expect(
      fs.readFileSync(path.join(root, 'home-keys', 'approver.key'), 'utf8')
    ).toContain('BEGIN LOOPRIG ENCRYPTED KEY');
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    expect((await looprig('key', 'enroll', '--name', 'chris')).code).toBe(
      EXIT_OK
    );
    await awaitingApproval();

    // Nobody to ask: the key cannot be used, and nothing is approved.
    const unattended = await looprig('approve');
    expect(unattended.code).toBe(EXIT_ERROR);
    expect(unattended.err).toContain('protected by a passphrase');
    // A wrong passphrase stops it before anything is done.
    const wrong = await atTerminal(['correct house'], 'approve');
    expect(wrong.code).toBe(EXIT_ERROR);
    expect(wrong.err).toContain('That is not the passphrase');
    expect((await looprig('status')).out).toContain('Escalated to a human');

    const approved = await atTerminal(['correct horse'], 'approve');
    expect(approved.code).toBe(EXIT_OK);
    expect(approved.err).toContain('Passphrase for your signing key: ');
    expect((await looprig('conformance')).out).toContain(
      '1 actions, each signed by an enrolled approver.'
    );
  });

  it('tells an agent it is an agent before it tells it about the passphrase', async () => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    await atTerminal(['correct horse', 'correct horse'], 'key', 'init');
    await awaitingApproval();
    vi.stubEnv('CLAUDECODE', '1');
    const refused = await looprig('approve');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).not.toContain('passphrase');
  });

  it('gives an existing key a passphrase without changing the key', async () => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    const created = await looprig('key', 'init', '--no-passphrase');
    expect(created.out).toContain('The key has no passphrase');
    const before = (await looprig('key', 'show')).out;
    expect(before).toContain('no passphrase');
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    expect((await looprig('key', 'enroll', '--name', 'chris')).code).toBe(
      EXIT_OK
    );

    // It is typed, or it is not set at all.
    const piped = await looprig('key', 'protect');
    expect(piped.code).toBe(EXIT_ERROR);
    expect(piped.err).toContain('needs a terminal');
    const slipped = await atTerminal(
      ['correct horse', 'correct hrose'],
      'key',
      'protect'
    );
    expect(slipped.code).toBe(EXIT_ERROR);
    expect(slipped.err).toContain('were not the same');
    const short = await atTerminal(['horse', 'horse'], 'key', 'protect');
    expect(short.code).toBe(EXIT_ERROR);
    expect(short.err).toContain('at least 8 characters');

    const done = await atTerminal(
      ['correct horse', 'correct horse'],
      'key',
      'protect'
    );
    expect(done.code).toBe(EXIT_OK);
    const after = (await looprig('key', 'show')).out;
    expect(after).toContain('protected by a passphrase');
    // The same key: only how it is kept has changed.
    expect(after.split('\n').slice(1)).toEqual(before.split('\n').slice(1));

    // Changing it takes the one it has.
    const changed = await atTerminal(
      ['correct horse', 'battery staple', 'battery staple'],
      'key',
      'protect'
    );
    expect(changed.code).toBe(EXIT_OK);
    await awaitingApproval();
    expect((await atTerminal(['correct horse'], 'approve')).code).toBe(
      EXIT_ERROR
    );
    expect((await atTerminal(['battery staple'], 'approve')).code).toBe(
      EXIT_OK
    );
    expect((await looprig('conformance')).code).toBe(EXIT_OK);
  });

  it('will not make a second key over the first, or enroll one that does not exist', async () => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    const none = await looprig('key', 'enroll');
    expect(none.code).toBe(EXIT_ERROR);
    expect(none.err).toContain('You have no signing key yet');

    await looprig('key', 'init', '--no-passphrase');
    const again = await looprig('key', 'init', '--no-passphrase');
    expect(again.code).toBe(EXIT_ERROR);
    expect(again.err).toContain('A signing key already exists');
  });
});
