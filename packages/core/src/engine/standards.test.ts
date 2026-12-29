import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, canonicalJson, isLilCaddieError} from '@lilcaddie/shared';
import {LIBRARY_SOURCE} from '@lilcaddie/standards';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import type {GateResult} from '../loop/gates.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {gateResults, standardDocuments} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {parseLibrary} from '../standards/library.js';
import {Engine} from './engine.js';

const REASON = 'The service has no form: an identity provider signs people in.';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-standards-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function engineAs(actor: string): Engine {
  const work = parseLoop(
    {
      name: 'work',
      phases: [
        {
          id: 'spec',
          gates: [{type: 'standards', stage: 'resolve', spec: 'spec.md'}],
        },
        {
          id: 'verify',
          gates: [{type: 'standards', stage: 'enforce', spec: 'spec.md'}],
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

async function codeOf(
  act: () => Promise<unknown>
): Promise<string | undefined> {
  try {
    await act();
  } catch (error) {
    return isLilCaddieError(error) ? error.code : String(error);
  }
  return undefined;
}

describe('the standards gate at resolve', () => {
  it('fixes the obligations, writes them for the builder and records them with the library’s hash', async () => {
    // Arrange
    const engine = agent();
    const run = engine.startRun('work', {goal: 'Sign-in'});
    spec('handles-passwords');

    // Act
    const result = only(await engine.checkGates());

    // Assert
    expect(result.pass).toBe(true);
    const record = result.evidence['standards'] as {
      controls: string[];
      level: number;
      library: {hash: string};
    };
    expect(record.level).toBe(2);
    expect(record.controls).toContain('auth.password.min-length');
    expect(record.controls).toContain('secrets.not-in-source');
    const written = fs.readFileSync(
      path.join(
        root,
        '.lilcaddie',
        'state',
        'standards',
        run.id,
        'obligations.md'
      ),
      'utf8'
    );
    expect(written).toContain('`auth.password.min-length`');
    const kept = store.db.select().from(standardDocuments).all();
    expect(kept.map(one => [one.kind, one.hash])).toEqual([
      ['library', record.library.hash],
    ]);
    expect(
      queryEvents(store.db, {kind: 'standards.stored', limit: 10}).events
    ).toHaveLength(1);
    expect(verifyChain(store.db).ok).toBe(true);
  });

  it('fails when the specification has no Capabilities section', async () => {
    const engine = agent();
    engine.startRun('work', {goal: 'Sign-in'});
    write('spec.md', '# Feature\n\nPeople sign in.\n');
    const result = only(await engine.checkGates());
    expect(result.pass).toBe(false);
    expect(result.message).toContain('"## Capabilities"');
  });

  it('fails when the code shows a capability the specification did not tag', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Sign-in'});
    spec('none');
    write(
      'src/login.ts',
      'export const ok = (password: string, hash: string) => bcrypt.compare(password, hash);\n'
    );

    // Act
    const result = only(await engine.checkGates());

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain('The code shows "handles-passwords"');
    expect(result.message).toContain('src/login.ts:1');
  });

  it('lets a person clear a capability the backstop names wrongly, on the record', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Sign-in'});
    spec('none');
    write(
      'src/login.ts',
      'export const ok = (password: string, hash: string) => bcrypt.compare(password, hash);\n'
    );
    await person().recordStandardsSignoff({
      kind: 'not-applicable',
      subject: 'capability:handles-passwords',
      reason: REASON,
    });

    // Act
    const result = only(await engine.checkGates());

    // Assert
    expect(result.pass).toBe(true);
  });

  it('refuses to drop an obligation an earlier judging of the run fixed, until a person signs the drop', async () => {
    // Arrange
    const engine = agent();
    const run = engine.startRun('work', {goal: 'Sign-in'});
    spec('handles-passwords');
    expect(only(await engine.checkGates()).pass).toBe(true);
    spec('none');

    // Act
    const refused = only(await engine.checkGates());
    for (const id of [
      'auth.password.min-length',
      'auth.password.long-allowed',
      'auth.password.no-composition-rules',
      'auth.password.common-refused',
      'auth.password.breached-refused',
      'auth.password.change-needs-current',
      'auth.password.no-forced-rotation',
      'auth.password.paste-allowed',
      'auth.password.hashed-with-kdf',
      'auth.brute-force-limited',
      'auth.events-logged',
      'log.no-credentials',
    ]) {
      const listed = (refused.evidence['changes'] as {removed: string[]})
        .removed;
      if (!listed.includes(id)) continue;
      await person().recordStandardsSignoff({
        kind: 'drop',
        subject: id,
        runId: run.id,
        reason: REASON,
      });
    }
    const allowed = only(await engine.checkGates());

    // Assert
    expect(refused.pass).toBe(false);
    expect(refused.message).toContain(
      `lilcaddie standards drop auth.password.min-length --run ${run.id}`
    );
    expect(allowed.pass).toBe(true);
  });

  it('holds a run to the library it was first resolved with', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Sign-in'});
    spec('has-sessions');

    // Act
    const first = only(await engine.checkGates());
    const second = only(await engine.checkGates());

    // Assert
    const hashOf = (result: GateResult) =>
      (result.evidence['standards'] as {library: {hash: string}}).library.hash;
    expect(hashOf(second)).toBe(hashOf(first));
  });
});

describe('a project’s own pack', () => {
  const PACK = {
    id: 'orders',
    title: 'Order rules',
    controls: [
      {
        id: 'orders.total-not-negative',
        title: 'An order total is never negative',
        domain: 'business',
        checks: [
          {
            type: 'grep',
            paths: ['src/**/*.ts'],
            pattern: 'assertNonNegative\\(total\\)',
          },
        ],
      },
    ],
  };

  it('counts only once a person approved it as it stands', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Orders'});
    spec('none');
    write('.lilcaddie/standards/packs/orders.json', JSON.stringify(PACK));

    // Act
    const waiting = only(await engine.checkGates());
    await person().recordStandardsSignoff({
      kind: 'approve',
      subject: '.lilcaddie/standards/packs/orders.json',
      reason: 'Read it; these are the order rules we agreed.',
    });
    const approved = only(await engine.checkGates());
    write(
      '.lilcaddie/standards/packs/orders.json',
      JSON.stringify({...PACK, title: 'Changed since'})
    );
    const changed = only(await engine.checkGates());

    // Assert
    expect(waiting.pass).toBe(false);
    expect(waiting.message).toContain('has not been approved as it now stands');
    expect(approved.pass).toBe(true);
    expect(
      (approved.evidence['standards'] as {controls: string[]}).controls
    ).toContain('orders.total-not-negative');
    expect(changed.pass).toBe(false);
  });
});

describe('the standards gate at enforce', () => {
  it('runs each obligation’s check, and fails closed on one it cannot judge', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Sign-in'});
    spec('handles-passwords');
    write('src/config.ts', 'export const port = Number(process.env.PORT);\n');
    const advanced = await engine.advance();
    expect(advanced.run.phase).toBe('verify');

    // Act
    const result = only(await engine.checkGates());

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain('pass secrets.not-in-source');
    expect(result.message).toContain('NOT JUDGED auth.password.min-length');
    expect(result.message).toContain('the project has no binding yet');
    const results = (
      result.evidence['standards'] as {
        results: Array<{control: string; status: string}>;
      }
    ).results;
    expect(results).toContainEqual({
      control: 'secrets.not-in-source',
      status: 'pass',
    });
  });

  it('fails a secret written into the source', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Config'});
    spec('none');
    await engine.advance();
    write('src/config.ts', "export const apiKey = 'sk9Hq2LmPz4Rt8Vw';\n");

    // Act
    const result = only(await engine.checkGates());

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain('FAIL secrets.not-in-source');
  });
});

describe('sign-offs', () => {
  it('are a person’s: an agent is refused and nothing is recorded', async () => {
    // Act
    const code = await codeOf(() =>
      agent().recordStandardsSignoff({
        kind: 'lower-level',
        subject: '1',
        reason: REASON,
      })
    );

    // Assert
    expect(code).toBe('E_HUMAN_ONLY');
    expect(
      queryEvents(store.db, {kind: 'standards.signed', limit: 10}).events
    ).toHaveLength(0);
  });

  it('need a reason, and name a control that exists', async () => {
    expect(
      await codeOf(() =>
        person().recordStandardsSignoff({
          kind: 'not-applicable',
          subject: 'auth.password.min-length',
          reason: 'no',
        })
      )
    ).toBe('E_INVALID_INPUT');
    expect(
      await codeOf(() =>
        person().recordStandardsSignoff({
          kind: 'not-applicable',
          subject: 'auth.password.nope',
          reason: REASON,
        })
      )
    ).toBe('E_INVALID_INPUT');
  });

  it('refuse to approve a binding whose checks cannot tell its samples apart', async () => {
    // Arrange
    write(
      '.lilcaddie/standards/bindings/loose.json',
      JSON.stringify({
        framework: 'loose',
        concepts: {
          'health-endpoint': {
            means: 'anything',
            check: {type: 'grep', paths: ['**/*.ts'], pattern: '.'},
            samples: {
              good: [{path: 'a.ts', content: 'health'}],
              bad: [{path: 'b.ts', content: 'other'}],
            },
          },
        },
      })
    );

    // Act
    const code = await codeOf(() =>
      person().recordStandardsSignoff({
        kind: 'approve',
        subject: '.lilcaddie/standards/bindings/loose.json',
        reason: 'Looked at it and it seems right.',
      })
    );

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
  });

  it('can be revoked by a person, and then count no longer', async () => {
    // Arrange
    const signed = await person().recordStandardsSignoff({
      kind: 'not-applicable',
      subject: 'auth.password.paste-allowed',
      reason: REASON,
    });

    // Act
    const revoked = person().revokeStandardsSignoff(signed.id);

    // Assert
    expect(revoked.state).toBe('revoked');
    expect(revoked.revokedBy).toBe('cli:ada');
    expect(
      queryEvents(store.db, {kind: 'standards.revoked', limit: 10}).events
    ).toHaveLength(1);
    expect(verifyChain(store.db).ok).toBe(true);
  });
});

describe('a sign-off for a run judged by an older library', () => {
  const RENAMED = 'secrets.named-otherwise-since';

  /** A run whose record says it was resolved by a library that named a control this build no longer has. */
  async function runOfAnOlderLibrary(): Promise<string> {
    const engine = agent();
    const run = engine.startRun('work', {goal: 'Sign-in'});
    spec('none');
    const evidence = only(await engine.checkGates()).evidence;
    await engine.advance();
    const text = canonicalJson(LIBRARY_SOURCE).replaceAll(
      'secrets.not-in-source',
      RENAMED
    );
    const {hash} = parseLibrary(JSON.parse(text));
    store.db
      .insert(standardDocuments)
      .values({
        hash,
        kind: 'library',
        name: 'lilcaddie-standards@0.0.1',
        body: text,
        eventSeq: 1,
        createdAt: '2026-01-10T12:00:00.000Z',
      })
      .run();
    const record = evidence['standards'] as Record<string, unknown>;
    store.db
      .update(gateResults)
      .set({
        evidence: canonicalJson({
          standards: {...record, library: {version: '0.0.1', hash}},
        }),
      })
      .run();
    return run.id;
  }

  it('may name a control only that library has', async () => {
    // Arrange
    const runId = await runOfAnOlderLibrary();

    // Act
    const signoff = await person().recordStandardsSignoff({
      kind: 'drop',
      subject: RENAMED,
      runId,
      reason: REASON,
    });

    // Assert
    expect(signoff.subject).toBe(RENAMED);
  });

  it('is refused for every run at once, which are judged by the library of this build', async () => {
    // Arrange
    await runOfAnOlderLibrary();

    // Act
    const code = await codeOf(() =>
      person().recordStandardsSignoff({
        kind: 'not-applicable',
        subject: RENAMED,
        reason: REASON,
      })
    );

    // Assert
    expect(code).toBe('E_INVALID_INPUT');
  });
});

describe('a standards gate with no specification to read', () => {
  it('is the agent’s to put right, so it is retried', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('work', {goal: 'Sign-in'});

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('retry');
  });
});
