import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import type {GateResult} from '../loop/gates.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

allowLongTests();

const PROFILE = '.lilcaddie/standards/profile.json';
const REASON = 'Read it as it stands; it says what the project holds.';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-standards-guard-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

/** A loop whose two standards gates pass a project that has not taken rule packs up, as the feature flow's do. */
function engineAs(actor: string): Engine {
  const work = parseLoop(
    {
      name: 'work',
      phases: [
        {
          id: 'spec',
          gates: [
            {
              type: 'standards',
              stage: 'resolve',
              spec: 'spec.md',
              requireSetup: false,
            },
          ],
        },
        {
          id: 'verify',
          gates: [
            {
              type: 'standards',
              stage: 'enforce',
              spec: 'spec.md',
              requireSetup: false,
            },
          ],
        },
        {id: 'done'},
      ],
    },
    'test'
  );
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[work.name, work]]),
    actor,
  });
}

const agent = (): Engine => engineAs('mcp:claude');
const person = (): Engine => engineAs('cli:ada');

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

function spec(...tags: string[]): void {
  write(
    'spec.md',
    `# Feature\n\n## Capabilities\n\n${tags.map(tag => `- ${tag}`).join('\n')}\n`
  );
}

function only(results: readonly GateResult[]): GateResult {
  const [result] = results;
  if (result === undefined || results.length !== 1)
    throw new Error('expected one result');
  return result;
}

async function approveProfile(): Promise<void> {
  await person().recordStandardsSignoff({
    kind: 'approve',
    subject: PROFILE,
    reason: REASON,
  });
}

describe('the project’s profile', () => {
  it('counts only as a person approved it, and not once it is edited', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Payments'});
    spec('none');
    write(PROFILE, JSON.stringify({profile: 'public', sensitive: ['money']}));

    // Act
    const unapproved = only(await engine.checkGates());
    await approveProfile();
    const approved = only(await engine.checkGates());
    write(PROFILE, JSON.stringify({profile: 'public', sensitive: []}));
    const edited = only(await engine.checkGates());

    // Assert
    expect(unapproved.pass).toBe(false);
    expect(unapproved.message).toContain(
      'is not the profile a person approved'
    );
    expect(approved.pass).toBe(true);
    expect((approved.evidence['standards'] as {level: number}).level).toBe(3);
    expect(edited.pass).toBe(false);
    expect(edited.message).toContain(
      'lilcaddie standards approve .lilcaddie/standards/profile.json'
    );
  });

  it('cannot be removed to take a project a person set up out of rule packs', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Payments'});
    spec('none');
    write(PROFILE, JSON.stringify({profile: 'public', sensitive: ['money']}));
    await approveProfile();
    fs.rmSync(path.join(root, PROFILE));

    // Act
    const result = only(await engine.checkGates());

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain('is gone');
  });

  it('cannot be removed after the run fixed its obligations under it', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Payments'});
    spec('none');
    write(PROFILE, JSON.stringify({profile: 'public', sensitive: ['money']}));
    await approveProfile();
    expect(only(await engine.checkGates()).pass).toBe(true);
    for (const one of person().standardsSignoffs())
      person().revokeStandardsSignoff(one.id);
    fs.rmSync(path.join(root, PROFILE));

    // Act
    const result = only(await engine.checkGates());

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain('this run fixed its obligations under it');
  });

  it('may be absent from a project that never took rule packs up', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Payments'});
    spec('none');

    // Act
    const result = only(await engine.checkGates());

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['setUp']).toBe(false);
    expect(result.evidence['basis']).toBe('not-judged');
  });
});

describe('a capability a person cleared for one run', () => {
  it('is still named in another run', async () => {
    // Arrange
    write(PROFILE, JSON.stringify({profile: 'internal'}));
    await approveProfile();
    spec('none');
    write(
      'src/login.ts',
      'export const ok = (password: string, hash: string) => bcrypt.compare(password, hash);\n'
    );
    const first = agent().startRun('work', {goal: 'Sign-in'});
    await person().recordStandardsSignoff({
      kind: 'not-applicable',
      subject: 'capability:handles-passwords',
      runId: first.id,
      reason: 'The bcrypt call is a fixture, not a real password check.',
    });
    const inFirst = only(await agent().checkGates());
    person().abort();
    agent().startRun('work', {goal: 'Sign-in again'});

    // Act
    const inSecond = only(await agent().checkGates());

    // Assert
    expect(inFirst.pass).toBe(true);
    expect(inSecond.pass).toBe(false);
    expect(inSecond.message).toContain('The code shows "handles-passwords"');
  });
});

function pack(id: string, pattern: string): Record<string, unknown> {
  return {
    id,
    title: `Rules for ${id}`,
    controls: [
      {
        id: 'org.audit-trail',
        title: 'Every change leaves an audit record',
        domain: 'business',
        checks: [{type: 'grep', paths: ['src/**/*.ts'], pattern}],
      },
    ],
  };
}

describe('a project pack a person approved', () => {
  const PACK = '.lilcaddie/standards/packs/orders.json';

  async function approvedThenDeleted(): Promise<string> {
    write(PROFILE, JSON.stringify({profile: 'internal'}));
    await approveProfile();
    spec('none');
    write(PACK, JSON.stringify(pack('orders', 'audit\\(')));
    const signoff = await person().recordStandardsSignoff({
      kind: 'approve',
      subject: PACK,
      reason: REASON,
    });
    fs.rmSync(path.join(root, PACK));
    agent().startRun('work', {goal: 'Orders'});
    return signoff.id;
  }

  it('fails the gate once its file is gone, naming how a person ends it', async () => {
    // Arrange
    const id = await approvedThenDeleted();

    // Act
    const result = only(await agent().checkGates());

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain(`${PACK} is gone`);
    expect(result.message).toContain(`lilcaddie standards revoke ${id}`);
  });

  it('may be gone once a person took the approval back', async () => {
    // Arrange
    person().revokeStandardsSignoff(await approvedThenDeleted());

    // Act
    const result = only(await agent().checkGates());

    // Assert
    expect(result.pass).toBe(true);
  });
});

describe('what the code shows and the specification does not tag', () => {
  beforeEach(async () => {
    write(PROFILE, JSON.stringify({profile: 'internal'}));
    await approveProfile();
    spec('none');
    agent().startRun('work', {goal: 'Sign-in'});
  });

  it('is seen in a template as well as in code', async () => {
    // Arrange
    write('src/login.component.html', '<input type="password">\n');

    // Act
    const result = only(await agent().checkGates());

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain('The code shows "handles-passwords"');
  });

  it('cannot be ruled out for a file too large to read, so the gate names it', async () => {
    // Arrange
    write('src/huge.ts', 'x\n'.repeat(1_100_000));

    // Act
    const result = only(await agent().checkGates());

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain('src/huge.ts');
  });
});

describe('a look at what a specification owes', () => {
  it('never answers with the obligations of another specification', async () => {
    // Arrange
    write(PROFILE, JSON.stringify({profile: 'internal'}));
    await approveProfile();
    write('a.md', '## Capabilities\n\n- handles-passwords\n');
    write('b.md', '# No tags here\n');
    const first = await agent().previewStandards({
      stage: 'resolve',
      spec: 'a.md',
    });

    // Act
    const second = await agent().previewStandards({
      stage: 'resolve',
      spec: 'b.md',
    });

    // Assert
    expect(first.obligations).toContain('auth.password.min-length');
    expect(second.pass).toBe(false);
    expect(second.obligations).toBeNull();
  });
});

describe('project packs that share a control id', () => {
  it('fail the gate, since only one of the two rules could be checked', async () => {
    // Arrange
    write(PROFILE, JSON.stringify({profile: 'internal'}));
    await approveProfile();
    spec('none');
    for (const [name, pattern] of [
      ['audit', 'audit\\('],
      ['payments', 'auditPayment\\('],
    ] as const) {
      const file = `.lilcaddie/standards/packs/${name}.json`;
      write(file, JSON.stringify(pack(name, pattern)));
      await person().recordStandardsSignoff({
        kind: 'approve',
        subject: file,
        reason: REASON,
      });
    }
    agent().startRun('work', {goal: 'Audit'});

    // Act
    const result = only(await agent().checkGates());

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain(
      'The control org.audit-trail is defined in .lilcaddie/standards/packs/audit.json and .lilcaddie/standards/packs/payments.json'
    );
  });
});

describe('a try of the checks before the definitions are agreed to', () => {
  it('runs nothing and says who can agree', async () => {
    // Arrange
    const engine = new Engine({
      store,
      root,
      loops: new Map<string, Loop>(),
      actor: 'cli:ada',
      untrusted: () => 'Nobody has agreed to what this repository runs.',
    });
    spec('none');

    // Act
    const refused = await engine
      .previewStandards({stage: 'enforce', spec: 'spec.md'})
      .catch((error: unknown) => error);

    // Assert
    expect(isLilCaddieError(refused, 'E_UNTRUSTED')).toBe(true);
  });
});

describe('a record that came with the repository', () => {
  const git = (...args: string[]): void => {
    execFileSync('git', args, {cwd: root, stdio: 'ignore'});
  };

  it('gives no approval of a rule pack: whoever sent it could have written one', async () => {
    // Arrange
    write(PROFILE, JSON.stringify({profile: 'internal'}));
    await approveProfile();
    spec('none');
    const before = await agent().previewStandards({
      stage: 'resolve',
      spec: 'spec.md',
    });
    git('init', '-q');
    git('add', '--force', '.lilcaddie/state/lilcaddie.db');

    // Act
    const after = await agent().previewStandards({
      stage: 'resolve',
      spec: 'spec.md',
    });

    // Assert
    expect(before.pass).toBe(true);
    expect(after.pass).toBe(false);
    expect(after.message).toContain('is tracked by git');
    expect(after.message).toContain('git rm --cached');
  });

  it('is believed where git only sees it as a file it does not track', async () => {
    // Arrange
    write(PROFILE, JSON.stringify({profile: 'internal'}));
    await approveProfile();
    spec('none');
    git('init', '-q');

    // Act
    const seen = await agent().previewStandards({
      stage: 'resolve',
      spec: 'spec.md',
    });

    // Assert
    expect(seen.pass).toBe(true);
  });
});
