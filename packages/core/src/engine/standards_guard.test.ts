import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import type {GateResult} from '../loop/gates.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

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

describe('project packs that share a control id', () => {
  const pack = (id: string, pattern: string) => ({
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
  });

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
