import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {readDefinitions} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  printThenExit,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK, runCli} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-assurance-'));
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

function writeObservedProject(): void {
  write('.lilcaddie/loops/tested.json', {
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
  const asShipped = (...argv: string[]) =>
    runIn(root, argv, undefined, undefined, undefined, false, true);
  const asAgent = (...argv: string[]) =>
    runIn(root, argv, undefined, undefined, undefined, true, true);

  it('is what lets a repository’s gates run, and only a person gives it', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-home-'));
    try {
      vi.stubEnv(ENV.home, home);
      write('.lilcaddie/loops/build.json', {
        name: 'build',
        phases: [
          {id: 'work', gates: [{type: 'command', run: 'echo ran> RAN'}]},
        ],
      });
      const ran = (): boolean => fs.existsSync(path.join(root, 'RAN'));

      expect((await asShipped('start', 'build')).code).toBe(EXIT_OK);
      for (const argv of [['advance'], ['check']]) {
        const refused = await asShipped(...argv);
        expect(refused.code, argv.join(' ')).toBe(EXIT_ERROR);
        expect(refused.err).toContain('Nothing was run.');
        expect(refused.err).toContain('lilcaddie trust');
      }
      expect(ran()).toBe(false);

      const byAgent = await asAgent('trust');
      expect(byAgent.code).toBe(EXIT_ERROR);
      expect(byAgent.err).toContain('nobody is at a terminal');
      expect((await asShipped('advance')).code).toBe(EXIT_ERROR);

      vi.stubEnv(ENV.sandbox, '1');
      const pretending = await asShipped('advance');
      expect(pretending.code).toBe(EXIT_ERROR);
      expect(pretending.err).toContain('lilcaddie trust');
      expect(ran()).toBe(false);
      vi.stubEnv(ENV.sandbox, undefined);

      const agreed = await asShipped('trust');
      expect(agreed.code).toBe(EXIT_OK);
      expect(agreed.out).toContain('build / work: runs `echo ran> RAN`');
      expect(agreed.out).toContain('.lilcaddie/loops/build.json');
      const advanced = await asShipped('advance');
      expect(advanced.out).toMatch(/^completed:/);
      expect(ran()).toBe(true);

      write('.lilcaddie/loops/build.json', {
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

  it('agrees to nothing where a loop changes after it was shown', async () => {
    // Arrange
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-home-'));
    vi.stubEnv(ENV.home, home);
    const loopThatRuns = (run: string): void => {
      write('.lilcaddie/loops/build.json', {
        name: 'build',
        phases: [{id: 'work', gates: [{type: 'command', run}]}],
      });
    };
    loopThatRuns('echo shown');
    const out: string[] = [];
    const err: string[] = [];

    try {
      // Act
      const code = await runCli(['trust'], {
        cwd: root,
        out: line => {
          out.push(line);
          if (line.includes('echo shown')) loopThatRuns('echo unseen');
        },
        err: line => err.push(line),
        attended: true,
        trustsDefinitions: false,
      });

      // Assert
      expect(code).toBe(EXIT_ERROR);
      expect(out.join('\n')).toContain('build / work: runs `echo shown`');
      expect(out.join('\n')).not.toContain('Agreed');
      expect(err.join('\n')).toContain('changed');
      expect(fs.existsSync(path.join(home, 'trusted.json'))).toBe(false);
    } finally {
      fs.rmSync(home, {recursive: true, force: true});
    }
  });

  describe('where a repository defines nothing', () => {
    let home: string;

    beforeEach(() => {
      home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-home-'));
      vi.stubEnv(ENV.home, home);
      fs.mkdirSync(path.join(root, '.lilcaddie'));
      write('package.json', {
        name: 'shop',
        scripts: {lint: 'echo ran> RAN'},
      });
      write('AGENTS.md', '### D1 — Parse\n\n_Enforced by: **lint**._\n');
      write('src/orders.ts', 'export const orders = 1;\n');
    });

    afterEach(() => {
      fs.rmSync(home, {recursive: true, force: true});
    });

    it('shows the command a rule check runs, and is kept', async () => {
      // Arrange
      const argv = ['trust'];

      // Act
      const agreed = await asShipped(...argv);

      // Assert
      expect(agreed.code).toBe(EXIT_OK);
      expect(agreed.out).toContain(
        '`lilcaddie map check`: runs `npm run lint` where a rule says that lint enforces it'
      );
      expect(agreed.out).not.toContain('nothing to agree to');
      expect(fs.existsSync(path.join(home, 'trusted.json'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'RAN'))).toBe(false);
    });

    it('lets the rule check run', async () => {
      // Arrange
      await asShipped('trust');

      // Act
      const checked = await asShipped('map', 'check');

      // Assert
      expect(checked.code).toBe(EXIT_OK);
      expect(checked.out).toContain('1 met, 0 broken, 0 not checked');
      expect(fs.existsSync(path.join(root, 'RAN'))).toBe(true);
    });

    it('is given by nobody where no person is at a terminal, and nothing is kept', async () => {
      // Arrange
      const argv = ['trust'];

      // Act
      const byAgent = await asAgent(...argv);

      // Assert
      expect(byAgent.code).toBe(EXIT_ERROR);
      expect(byAgent.err).toContain('nobody is at a terminal');
      expect(fs.existsSync(path.join(home, 'trusted.json'))).toBe(false);
    });
  });

  describe('that a person gave before the rule check existed', () => {
    let home: string;

    beforeEach(() => {
      home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-home-'));
      vi.stubEnv(ENV.home, home);
      write('.lilcaddie/loops/build.json', {
        name: 'build',
        phases: [
          {id: 'work', gates: [{type: 'command', run: 'echo ran> GATE'}]},
        ],
      });
      write('package.json', {name: 'shop', scripts: {lint: 'echo ran> LINT'}});
      write('AGENTS.md', '### D1 — Parse\n\n_Enforced by: **lint**._\n');
      write('src/orders.ts', 'export const orders = 1;\n');
      const key =
        process.platform === 'win32'
          ? path.resolve(root).toLowerCase()
          : path.resolve(root);
      writeFixture(home, 'trusted.json', {
        repositories: {
          [key]: {
            digest: readDefinitions(root).digest,
            at: '2026-12-01T10:00:00.000Z',
          },
        },
      });
    });

    afterEach(() => {
      fs.rmSync(home, {recursive: true, force: true});
    });

    const made = (file: string): boolean =>
      fs.existsSync(path.join(root, file));

    it('still lets the gates run', async () => {
      // Arrange
      await asShipped('start', 'build');

      // Act
      const advanced = await asShipped('advance');

      // Assert
      expect(advanced.out).toMatch(/^completed:/);
      expect(made('GATE')).toBe(true);
    });

    it('does not let the rule check run', async () => {
      // Arrange
      const argv = ['map', 'check'];

      // Act
      const refused = await asShipped(...argv);

      // Assert
      expect(refused.code).toBe(EXIT_ERROR);
      expect(refused.err).toContain(
        'Nothing was run. Nobody has yet agreed, on this machine, to run the commands of'
      );
      expect(refused.err).toContain('lilcaddie trust');
      expect(made('LINT')).toBe(false);
    });

    it('lets the rule check run once it is given again', async () => {
      // Arrange
      await asShipped('trust');

      // Act
      const checked = await asShipped('map', 'check');

      // Assert
      expect(checked.code).toBe(EXIT_OK);
      expect(checked.out).toContain('1 met, 0 broken, 0 not checked');
      expect(made('LINT')).toBe(true);
    });
  });
});

describe('a command only a person may run', () => {
  const piped = (...argv: string[]) =>
    runIn(root, argv, undefined, undefined, undefined, true);

  it('is refused where nobody is at a terminal, whatever the environment says', async () => {
    write('.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    await lilcaddie('start', 'ship');
    await lilcaddie('advance');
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
    const status = await lilcaddie('status');
    expect(status.out).toContain('its run is escalated');
    expect(
      (await lilcaddie('ledger', '--kind', 'approval.granted')).out
    ).not.toContain('approval.granted');
    expect((await piped('status')).code).toBe(EXIT_OK);
  });
});

describe('observe', () => {
  it('runs the command after --, records what it did, and satisfies the gate', async () => {
    writeObservedProject();
    await lilcaddie('start', 'tested');
    expect((await lilcaddie('advance')).code).toBe(EXIT_NOT_YET);

    const seen = await lilcaddie(
      'observe',
      '--kind',
      'test-run',
      '--',
      // One word, as a shell passes on a quoted command that holds `&&`.
      printThenExit('all good', 0)
    );
    expect(seen.code).toBe(EXIT_OK);
    expect(seen.out).toContain('all good');
    expect(seen.out).toMatch(/Recorded "test-run" evidence #\d+: exited 0\./);

    const advanced = await lilcaddie('advance');
    expect(advanced.code).toBe(EXIT_OK);
    expect(advanced.out).toMatch(/^completed:/);
  });

  it('records a failing command as failing, and exits "not yet"', async () => {
    writeObservedProject();
    await lilcaddie('start', 'tested');
    const seen = await lilcaddie(
      'observe',
      '--kind',
      'test-run',
      '--',
      ...exitWith(4).split(' ')
    );
    expect(seen.code).toBe(EXIT_NOT_YET);
    expect(seen.out).toMatch(/exited 4\./);
    const advanced = await lilcaddie('advance');
    expect(advanced.code).toBe(EXIT_NOT_YET);
    expect(advanced.out).toContain('1 did not exit 0');
  });

  it('asks for a kind and a command', async () => {
    writeObservedProject();
    await lilcaddie('start', 'tested');
    const noKind = await lilcaddie('observe', '--', 'echo', 'x');
    expect(noKind.code).toBe(EXIT_ERROR);
    expect(noKind.err).toContain('Missing --kind');
    const noCommand = await lilcaddie('observe', '--kind', 'test-run');
    expect(noCommand.code).toBe(EXIT_ERROR);
    expect(noCommand.err).toContain('Missing the command to run');
  });
});

describe('check and advance', () => {
  it('mark a gate that is only observed, and one that could not be judged', async () => {
    write('.lilcaddie/loops/mixed.json', {
      name: 'mixed',
      phases: [
        {
          id: 'work',
          gates: [
            {type: 'file', path: 'TRIAL', mode: 'observe'},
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
    await lilcaddie('start', 'mixed');
    const checked = await lilcaddie('check');
    expect(checked.code).toBe(EXIT_NOT_YET);
    expect(checked.out).toMatch(
      /^~ file:TRIAL \(observed only, does not block\)/m
    );
    expect(checked.out).toMatch(
      /^\? evidence:test-run \(could not be judged\)/m
    );

    const advanced = await lilcaddie('advance');
    expect(advanced.code).toBe(EXIT_NOT_YET);
    expect(advanced.out).toMatch(/^escalated: A gate could not be judged/);
  });

  it('pass a phase whose only failing gate is observed', async () => {
    write('.lilcaddie/loops/trial.json', {
      name: 'trial',
      phases: [
        {id: 'work', gates: [{type: 'file', path: 'TRIAL', mode: 'observe'}]},
      ],
    });
    await lilcaddie('start', 'trial');
    expect((await lilcaddie('check')).code).toBe(EXIT_OK);
    expect((await lilcaddie('advance')).out).toMatch(/^completed:/);
  });
});

describe('break-glass', () => {
  function writeGuardedProject(): void {
    write('.env', 'SECRET=1\n');
    write('.lilcaddie/config.json', {invariants: {protect: ['.env']}});
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
  }

  it('lets a person allow a change to an invariant file, with a reason', async () => {
    writeGuardedProject();
    await lilcaddie('start', 'work');
    write('.env', 'SECRET=2\n');
    const blocked = await lilcaddie('advance');
    expect(blocked.code).toBe(EXIT_NOT_YET);
    expect(blocked.out).toContain('✗ invariant');

    const allowed = await lilcaddie(
      'break-glass',
      '--reason',
      'Rotating the secret is the point of this run.',
      '--minutes',
      '15'
    );
    expect(allowed.code).toBe(EXIT_OK);
    expect(allowed.out).toMatch(/Break-glass #1 for run r_[a-z0-9]+, until /);
    expect(allowed.out).toContain('Ledger head: #');

    expect((await lilcaddie('advance')).out).toMatch(/^completed:/);
    const ledger = await lilcaddie('ledger', 'query', '--kind', 'invariant.*');
    expect(ledger.out).toContain('invariant.break-glass');
    expect(ledger.out).toContain('invariant.accepted');
    expect(ledger.out).toContain(
      'Rotating the secret is the point of this run.'
    );
  });

  it('is refused inside an agent process, and without a reason', async () => {
    writeGuardedProject();
    await lilcaddie('start', 'work');
    const noReason = await lilcaddie('break-glass');
    expect(noReason.code).toBe(EXIT_ERROR);
    expect(noReason.err).toContain('Missing --reason');

    vi.stubEnv('CLAUDECODE', '1');
    const asAgent = await lilcaddie(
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
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'custom', name: 'ready'}]}],
    });
    const gate = '.lilcaddie/gates/ready.mjs';
    write(gate, 'export default () => ({pass: false, message: "no"});');
    await lilcaddie('start', 'work');
    write(gate, 'export default () => ({pass: true, message: "yes"});');

    const stopped = await lilcaddie('advance');
    expect(stopped.code).toBe(EXIT_ERROR);
    expect(stopped.err).toContain('a custom gate under .lilcaddie/gates/');
    const status = await lilcaddie('status');
    expect(status.out).toContain('cannot continue');

    const repinned = await lilcaddie('repin', '--note', 'The gate had a bug.');
    expect(repinned.code).toBe(EXIT_OK);
    expect(repinned.out).toContain('is now judged by');
    expect((await lilcaddie('repin')).out).toContain('Nothing to do');
    expect((await lilcaddie('advance')).out).toMatch(/^completed:/);
    const afterwards = await lilcaddie('repin');
    expect(afterwards.code).toBe(EXIT_ERROR);
    expect(afterwards.err).toContain('Only a live run can be re-pinned');
  });
});

describe('ledger verify', () => {
  it('prints the head, and confirms one that was kept earlier', async () => {
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    await lilcaddie('start', 'work');
    const first = await lilcaddie('ledger', 'verify');
    expect(first.code).toBe(EXIT_OK);
    const head = /head: ([0-9a-f]{64})/.exec(first.out)?.[1] ?? '';
    expect(head).toHaveLength(64);

    await lilcaddie('advance');
    const later = await lilcaddie('ledger', 'verify', '--expect-head', head);
    expect(later.code).toBe(EXIT_OK);
    expect(later.out).toMatch(
      new RegExp(
        `✓ ${head} is event #\\d+: the history up to it is the one you kept`
      )
    );
  });

  it('answers "not yet" for a head this ledger never had', async () => {
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    await lilcaddie('start', 'work');
    const result = await lilcaddie(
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
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    await lilcaddie('start', 'work');
    const result = await lilcaddie(
      'ledger',
      'verify',
      '--expect-head',
      'latest'
    );
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('is not a ledger hash');
  });
});

describe('approve', () => {
  it('prints the ledger head for the person to keep', async () => {
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    await lilcaddie('start', 'work');
    await lilcaddie('advance');
    const approved = await lilcaddie('approve');
    expect(approved.code).toBe(EXIT_OK);
    const head = /Ledger head: #\d+ ([0-9a-f]{64})\./.exec(approved.out)?.[1];
    expect(head).toBeDefined();
    const verified = await lilcaddie(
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
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    await lilcaddie('start', 'work');
    await lilcaddie('advance');
    const result = await lilcaddie('conformance');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^✓ C01 The ledger is intact/m);
    expect(result.out).toMatch(/^✓ C09 /m);
    expect(result.out).toMatch(/^✓ C10 /m);
    expect(result.out).toContain('conformant: 11 of 11 checks pass.');
  });

  it('exits "not yet" and names the check when the record does not hold', async () => {
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', artifacts: ['report']}],
    });
    write('.lilcaddie/artifacts/report.json', {
      output: 'docs/report.md',
      template: 'report.md',
    });
    write('.lilcaddie/artifacts/report.md', '# {{loop.name}}\n');
    await lilcaddie('start', 'work');
    await lilcaddie('advance');
    write('docs/report.md', '# work\nAll tests passed, honest.\n');
    const result = await lilcaddie('conformance');
    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toMatch(/^✗ C06 /m);
    expect(result.out).toContain('docs/report.md (modified)');
    expect(result.out).toContain('not conformant: 1 of 11 checks fail.');
  });
});

describe('key', () => {
  it('creates a key, enrolls it, and signs what the person then approves', async () => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    expect((await lilcaddie('key', 'show')).out).toContain(
      'You have no signing key'
    );

    const unasked = await lilcaddie('key', 'init');
    expect(unasked.code).toBe(EXIT_ERROR);
    expect(unasked.err).toContain('no terminal to type a passphrase into');

    const created = await lilcaddie('key', 'init', '--no-passphrase');
    expect(created.code).toBe(EXIT_OK);
    expect(created.out).toMatch(/Created signing key [0-9a-f]{16} at /);
    expect(created.out).toContain('not that you were there');
    expect(created.out).toContain('lilcaddie key protect');
    expect((await lilcaddie('key', 'show')).out).toContain('BEGIN PUBLIC KEY');

    const enrolled = await lilcaddie('key', 'enroll', '--name', 'chris');
    expect(enrolled.code).toBe(EXIT_OK);
    expect(enrolled.out).toMatch(/Enrolled key [0-9a-f]{16} as "chris"/);
    expect((await lilcaddie('key', 'enroll')).out).toContain(
      'already enrolled'
    );

    await lilcaddie('start', 'work');
    await lilcaddie('advance');
    expect((await lilcaddie('approve')).code).toBe(EXIT_OK);
    const checked = await lilcaddie('conformance');
    expect(checked.code).toBe(EXIT_OK);
    expect(checked.out).toContain(
      '1 actions, each signed by an enrolled approver.'
    );
  });

  async function awaitingApproval(): Promise<void> {
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    await lilcaddie('start', 'work');
    await lilcaddie('advance');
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
    expect((await lilcaddie('key', 'show')).out).toContain(
      'protected by a passphrase'
    );
    expect(
      fs.readFileSync(path.join(root, 'home-keys', 'approver.key'), 'utf8')
    ).toContain('BEGIN LILCADDIE ENCRYPTED KEY');
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    expect((await lilcaddie('key', 'enroll', '--name', 'chris')).code).toBe(
      EXIT_OK
    );
    await awaitingApproval();

    const unattended = await lilcaddie('approve');
    expect(unattended.code).toBe(EXIT_ERROR);
    expect(unattended.err).toContain('protected by a passphrase');
    const wrong = await atTerminal(['correct house'], 'approve');
    expect(wrong.code).toBe(EXIT_ERROR);
    expect(wrong.err).toContain('That is not the passphrase');
    expect((await lilcaddie('status')).out).toContain('Escalated to a human');

    const approved = await atTerminal(['correct horse'], 'approve');
    expect(approved.code).toBe(EXIT_OK);
    expect(approved.err).toContain('Passphrase for your signing key: ');
    expect((await lilcaddie('conformance')).out).toContain(
      '1 actions, each signed by an enrolled approver.'
    );
  });

  it('signs a waiver and a rule-pack sign-off with a key that has a passphrase', async () => {
    // Arrange
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    await atTerminal(['correct horse', 'correct horse'], 'key', 'init');
    write('.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [
        {
          id: 'do',
          gates: [{id: 'lint', type: 'command', run: 'node --version'}],
        },
      ],
    });
    await lilcaddie('key', 'enroll', '--name', 'chris');

    // Act
    const profile = await atTerminal(
      ['correct horse'],
      ...['standards', 'init', '--profile', 'internal']
    );
    const waived = await atTerminal(
      ['correct horse'],
      ...['waive', 'lint', '--scope', 'path', '--path', 'src/**'],
      ...['--reason', 'This folder is generated code']
    );

    // Assert
    expect(profile.err).toBe('Passphrase for your signing key: ');
    expect(profile.code).toBe(EXIT_OK);
    expect(waived.err).toBe('Passphrase for your signing key: ');
    expect(waived.code).toBe(EXIT_OK);
    expect((await lilcaddie('conformance')).code).toBe(EXIT_OK);
  });

  it.each([
    ['approve'],
    ['reject'],
    ['break-glass'],
    ['repin'],
    ['waive'],
    ['waiver'],
    ['standards', 'init'],
    ['standards', 'approve'],
    ['standards', 'not-applicable'],
    ['standards', 'drop'],
    ['standards', 'lower'],
    ['standards', 'revoke'],
  ])('asks for the passphrase before `%s %s`', async (...argv) => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    await atTerminal(['correct horse', 'correct horse'], 'key', 'init');
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    const asked = await atTerminal(['correct horse'], ...argv);
    expect(asked.err).toContain('Passphrase for your signing key: ');
  });

  it('tells an agent it is an agent before it tells it about the passphrase', async () => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    await atTerminal(['correct horse', 'correct horse'], 'key', 'init');
    await awaitingApproval();
    vi.stubEnv('CLAUDECODE', '1');
    const refused = await lilcaddie('approve');
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).not.toContain('passphrase');
  });

  it('gives an existing key a passphrase without changing the key', async () => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    const created = await lilcaddie('key', 'init', '--no-passphrase');
    expect(created.out).toContain('The key has no passphrase');
    const before = (await lilcaddie('key', 'show')).out;
    expect(before).toContain('no passphrase');
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    expect((await lilcaddie('key', 'enroll', '--name', 'chris')).code).toBe(
      EXIT_OK
    );

    const piped = await lilcaddie('key', 'protect');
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
    const after = (await lilcaddie('key', 'show')).out;
    expect(after).toContain('protected by a passphrase');
    expect(after.split('\n').slice(1)).toEqual(before.split('\n').slice(1));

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
    expect((await lilcaddie('conformance')).code).toBe(EXIT_OK);
  });

  it('will not make a second key over the first, or enroll one that does not exist', async () => {
    vi.stubEnv(ENV.keys, path.join(root, 'home-keys'));
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    const none = await lilcaddie('key', 'enroll');
    expect(none.code).toBe(EXIT_ERROR);
    expect(none.err).toContain('You have no signing key yet');

    await lilcaddie('key', 'init', '--no-passphrase');
    const again = await lilcaddie('key', 'init', '--no-passphrase');
    expect(again.code).toBe(EXIT_ERROR);
    expect(again.err).toContain('A signing key already exists');
  });
});
