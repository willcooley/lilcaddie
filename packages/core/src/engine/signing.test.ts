import {createPrivateKey} from 'node:crypto';
import nodeFs, * as fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, errorChain, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  fileLinksCanBeMade,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from '../project/project.js';
import type {LedgerEvent} from '../store/ledger.js';
import {
  createSigningKey,
  enrollApprover,
  loadApprovers,
  loadSigner,
  protectSigningKey,
  readPublicKey,
  signatureProblem,
  signingKeyLocked,
  type Approver,
} from './signing.js';

// A passphrase is stretched on purpose: each key made or unlocked takes about a second.
allowLongTests();

let root: string;
let keys: string;
const sessions: OpenProject[] = [];

const BEFORE = '2026-03-01T09:00:00.000Z';
const ENROLLED = '2026-03-01T10:00:00.000Z';
const AFTER = '2026-03-01T11:00:00.000Z';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-signing-'));
  keys = path.join(root, 'home-keys');
  clearLilCaddieEnv();
  vi.stubEnv(ENV.keys, keys);
  writeFixture(root, '.lilcaddie/loops/ship.json', {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const projectDir = (): string => path.join(root, '.lilcaddie');

function session(): OpenProject {
  const opened = openProject(root);
  sessions.push(opened);
  return opened;
}

function enrollMe(): string {
  const created = createSigningKey();
  vi.stubEnv(ENV.now, ENROLLED);
  enrollApprover(projectDir(), {name: 'chris', publicKey: created.publicKey});
  vi.stubEnv(ENV.now, AFTER);
  return created.keyId;
}

async function awaitingApproval(): Promise<void> {
  const {engine} = session();
  engine.startRun('ship');
  await engine.advance();
}

const eventsOf = (kind: string): readonly LedgerEvent[] =>
  session().engine.queryLedger({kind}).events;

/** The run's latest event before this one, activity aside: the place a signature on a run is made for. */
function runAnchorOf(event: LedgerEvent): string | null {
  if (event.runId === null) return null;
  const before = session()
    .engine.queryLedger({runId: event.runId, limit: 500})
    .events.filter(
      other => other.seq < event.seq && other.kind !== 'activity.recorded'
    );
  return before.at(-1)?.hash ?? null;
}

function recordSomeActivity(): void {
  session().engine.recordActivity({
    source: 'harness',
    name: 'Read',
    ok: true,
    durationMs: 0,
  });
}

const c09 = () =>
  session()
    .engine.conformance()
    .find(check => check.id === 'C09');

describe('a signing key', () => {
  it('is created once, and its public half can be read back', () => {
    expect(loadSigner()).toBeNull();
    expect(readPublicKey()).toBeNull();
    const created = createSigningKey();
    expect(created.keyId).toMatch(/^[0-9a-f]{16}$/);
    expect(created.publicKey).toContain('BEGIN PUBLIC KEY');
    expect(loadSigner()?.keyId).toBe(created.keyId);
    expect(readPublicKey()).toEqual({
      keyId: created.keyId,
      publicKey: created.publicKey,
    });
  });

  it('is never replaced silently', () => {
    const first = createSigningKey();
    const error = thrownBy(() => createSigningKey());
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(error)).toContain('already exists');
    expect(loadSigner()?.keyId).toBe(first.keyId);
  });

  it('cannot be created or enrolled by an agent', () => {
    vi.stubEnv('CLAUDECODE', '1');
    expect(
      isLilCaddieError(
        thrownBy(() => createSigningKey()),
        'E_HUMAN_ONLY'
      )
    ).toBe(true);
    expect(fs.existsSync(keys)).toBe(false);
    vi.stubEnv('CLAUDECODE', undefined);
    const {publicKey} = createSigningKey();
    vi.stubEnv('CLAUDECODE', '1');
    expect(
      isLilCaddieError(
        thrownBy(() =>
          enrollApprover(projectDir(), {name: 'agent', publicKey})
        ),
        'E_HUMAN_ONLY'
      )
    ).toBe(true);
    expect(loadApprovers(projectDir())).toEqual([]);
  });
});

describe('a key with a passphrase', () => {
  const PASSPHRASE = 'correct horse';

  it('cannot be used by reading its file: it takes the passphrase', () => {
    expect(signingKeyLocked()).toBe(false);
    const created = createSigningKey({passphrase: PASSPHRASE});
    expect(created.locked).toBe(true);
    expect(signingKeyLocked()).toBe(true);
    expect(fs.readFileSync(created.file, 'utf8')).toContain(
      'BEGIN LILCADDIE ENCRYPTED KEY'
    );
    const unattended = thrownBy(() => loadSigner());
    expect(isLilCaddieError(unattended, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(unattended)).toContain('nobody here to type it');
    const wrong = thrownBy(() => loadSigner('correct house'));
    expect(isLilCaddieError(wrong, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(wrong)).toContain('That is not the passphrase');
    expect(loadSigner(PASSPHRASE)?.keyId).toBe(created.keyId);
  });

  it('is not read from a file whose check has been cut short, even with the passphrase', () => {
    const created = createSigningKey({passphrase: PASSPHRASE});
    const text = fs.readFileSync(created.file, 'utf8');
    const [header = '', footer = ''] = text.match(/-----[A-Z ]+-----/g) ?? [];
    const stored: unknown = JSON.parse(
      Buffer.from(
        text.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, ''),
        'base64'
      ).toString('utf8')
    );
    const tag =
      typeof stored === 'object' && stored !== null && 'tag' in stored
        ? String(stored.tag)
        : '';
    const short = Buffer.from(tag, 'base64').subarray(0, 4).toString('base64');
    const body = Buffer.from(
      JSON.stringify({...(stored as object), tag: short}),
      'utf8'
    ).toString('base64');
    fs.writeFileSync(created.file, `${header}\n${body}\n${footer}\n`);

    const refused = thrownBy(() => loadSigner(PASSPHRASE));
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
  });

  it('is kept under a key that is costly to guess at, with what it cost written beside it', () => {
    const created = createSigningKey({passphrase: PASSPHRASE});
    const text = fs.readFileSync(created.file, 'utf8');
    const body = text.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
    const stored = JSON.parse(
      Buffer.from(body, 'base64').toString('utf8')
    ) as unknown;
    expect(stored).toMatchObject({v: 1, kdf: 'scrypt', n: 131072, r: 8, p: 1});
    expect(text).not.toContain('PRIVATE KEY');
    fs.rmSync(keys, {recursive: true, force: true});
    const again = createSigningKey({passphrase: PASSPHRASE});
    expect(fs.readFileSync(again.file, 'utf8')).not.toBe(text);
  });

  it('still opens a key protected the older way, and writes it the new way when its passphrase is set again', () => {
    const created = createSigningKey();
    const plain = createPrivateKey(fs.readFileSync(created.file, 'utf8'));
    fs.writeFileSync(
      created.file,
      plain.export({
        type: 'pkcs8',
        format: 'pem',
        cipher: 'aes-256-cbc',
        passphrase: PASSPHRASE,
      })
    );
    expect(signingKeyLocked()).toBe(true);
    expect(loadSigner(PASSPHRASE)?.keyId).toBe(created.keyId);
    expect(errorChain(thrownBy(() => loadSigner('correct house')))).toContain(
      'That is not the passphrase'
    );

    protectSigningKey(PASSPHRASE, PASSPHRASE);
    expect(fs.readFileSync(created.file, 'utf8')).toContain(
      'BEGIN LILCADDIE ENCRYPTED KEY'
    );
    expect(loadSigner(PASSPHRASE)?.keyId).toBe(created.keyId);
  });

  it('must be long enough to be worth having', () => {
    const error = thrownBy(() => createSigningKey({passphrase: 'horse'}));
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.existsSync(keys)).toBe(false);
  });

  it('can be given to a key later, and changed, leaving the key what it was', () => {
    const created = createSigningKey();
    const message = 'the same words';
    const before = loadSigner()?.sign(message);
    expect(protectSigningKey(PASSPHRASE).keyId).toBe(created.keyId);
    expect(signingKeyLocked()).toBe(true);
    expect(loadSigner(PASSPHRASE)?.sign(message)).toBe(before);
    const wrong = thrownBy(() => protectSigningKey('battery staple', 'nope'));
    expect(errorChain(wrong)).toContain('That is not the passphrase');
    protectSigningKey('battery staple', PASSPHRASE);
    expect(loadSigner('battery staple')?.sign(message)).toBe(before);
    expect(readPublicKey()?.keyId).toBe(created.keyId);
  });

  it('cannot be set by an agent', () => {
    createSigningKey();
    vi.stubEnv('CLAUDECODE', '1');
    expect(
      isLilCaddieError(
        thrownBy(() => protectSigningKey(PASSPHRASE)),
        'E_HUMAN_ONLY'
      )
    ).toBe(true);
    expect(signingKeyLocked()).toBe(false);
  });

  it('stops a person’s action where nobody was asked for it', async () => {
    createSigningKey({passphrase: PASSPHRASE});
    await awaitingApproval();
    const {engine} = session();
    const error = thrownBy(() => engine.approveRun());
    expect(errorChain(error)).toContain('protected by a passphrase');
    expect(eventsOf('approval.granted')).toEqual([]);
    const unlocked = openProject(root, {
      signer: () => loadSigner(PASSPHRASE),
    });
    sessions.push(unlocked);
    unlocked.engine.approveRun();
    expect(eventsOf('approval.granted')[0]?.payload['signature']).toBeDefined();
  });
});

describe('enrolling an approver', () => {
  it('records the key and when it began to count, once', () => {
    const {publicKey} = createSigningKey();
    vi.stubEnv(ENV.now, ENROLLED);
    expect(enrollApprover(projectDir(), {name: 'chris', publicKey})).toBe(true);
    expect(enrollApprover(projectDir(), {name: 'again', publicKey})).toBe(
      false
    );
    expect(loadApprovers(projectDir())).toEqual([
      {name: 'chris', key: publicKey.trim(), since: ENROLLED},
    ]);
  });

  it('refuses a list that is a link to a folder', () => {
    // Arrange
    const {publicKey} = createSigningKey();
    const elsewhere = path.join(root, 'elsewhere');
    fs.mkdirSync(elsewhere);
    fs.symlinkSync(
      elsewhere,
      path.join(projectDir(), 'approvers.json'),
      'junction'
    );

    // Act
    const error = thrownBy(() =>
      enrollApprover(projectDir(), {name: 'chris', publicKey})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(errorChain(error)).toContain(
      '.lilcaddie/approvers.json is a link; put the file itself there'
    );
    expect(fs.readdirSync(elsewhere)).toEqual([]);
  });

  it.runIf(fileLinksCanBeMade())(
    'refuses a list that is a link to a file that is not there, and does not make that file',
    () => {
      // Arrange
      const {publicKey} = createSigningKey();
      const elsewhere = path.join(root, 'elsewhere');
      fs.symlinkSync(
        elsewhere,
        path.join(projectDir(), 'approvers.json'),
        'file'
      );

      // Act
      const error = thrownBy(() =>
        enrollApprover(projectDir(), {name: 'chris', publicKey})
      );

      // Assert
      expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
      expect(errorChain(error)).toContain(
        '.lilcaddie/approvers.json is a link; put the file itself there'
      );
      expect(fs.existsSync(elsewhere)).toBe(false);
    }
  );

  it('refuses a file that lists something other than a public key', () => {
    writeFixture(root, '.lilcaddie/approvers.json', {
      approvers: [{name: 'mallory', key: 'trust me', since: ENROLLED}],
    });
    const error = thrownBy(() => loadApprovers(projectDir()));
    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(errorChain(error)).toContain(
      'the key of "mallory" is not an Ed25519 public key'
    );
  });
});

describe('what a person does', () => {
  it('is recorded unsigned while they have no key, as it always was', async () => {
    await awaitingApproval();
    session().engine.approveRun();
    expect(eventsOf('approval.granted')[0]?.payload['signature']).toBe(
      undefined
    );
    const check = c09();
    expect(check?.pass).toBe(true);
    expect(check?.detail).toContain('No approver is enrolled');
    expect(check?.detail).toContain('1 human-only actions, 0 signed');
  });

  it('is signed once they have a key, over the action and its place in the ledger', async () => {
    const keyId = enrollMe();
    await awaitingApproval();
    session().engine.approveRun(undefined, {by: 'chris', note: 'Ship it.'});
    const [event] = eventsOf('approval.granted');
    expect(event?.payload['signature']).toEqual({
      key: keyId,
      after: event?.prevHash,
      value: expect.stringMatching(/^[A-Za-z0-9+/]+=*$/) as unknown,
    });
    const check = c09();
    expect(check?.pass).toBe(true);
    expect(check?.detail).toBe(
      '1 actions, each signed by an enrolled approver.'
    );
  });

  it('is signed whichever of the human-only actions it is', () => {
    enrollMe();
    writeFixture(root, '.env', 'SECRET=1\n');
    writeFixture(root, '.lilcaddie/config.json', {
      invariants: {protect: ['.env']},
    });
    const {engine} = session();
    const run = engine.startRun('ship');
    const held = engine.recordDecision({
      question: 'Drop the old table?',
      chosen: 'yes',
      rationale: 'Nothing reads it.',
      reversibility: 'one-way',
      confidence: 0.9,
    });
    engine.rejectDecision(held.id);
    engine.breakGlass({reason: 'Rotating the secret is the point here.'});
    writeFixture(root, '.lilcaddie/config.json', {
      invariants: {protect: ['.env', '*.lock']},
    });
    session().engine.repin(run.id);
    for (const kind of [
      'decision.rejected',
      'invariant.break-glass',
      'run.repinned',
    ]) {
      expect(eventsOf(kind)[0]?.payload['signature'], kind).toBeDefined();
    }
    expect(c09()?.detail).toBe(
      '3 actions, each signed by an enrolled approver.'
    );
  });
});

describe('once someone is enrolled', () => {
  it('an action without a signature is refused, and nothing is recorded', async () => {
    enrollMe();
    await awaitingApproval();
    vi.stubEnv(ENV.keys, path.join(root, 'no-keys-here'));
    const refused = thrownBy(() => session().engine.approveRun());
    expect(isLilCaddieError(refused, 'E_HUMAN_ONLY')).toBe(true);
    expect(errorChain(refused)).toContain('accepts only signed actions');
    expect(eventsOf('approval.granted')).toEqual([]);
    expect(session().engine.status().run?.status).toBe('escalated');
  });

  it('the approval gate refuses an approval signed by a key that is not enrolled', async () => {
    enrollMe();
    await awaitingApproval();
    vi.stubEnv(ENV.keys, path.join(root, 'another-home'));
    const other = createSigningKey();
    const {engine} = session();
    const approved = engine.approveRun();
    expect(eventsOf('approval.granted')).toHaveLength(1);
    const [result] = await session().engine.checkGates(approved.id);
    expect(result?.pass).toBe(false);
    expect(result?.message).toContain(
      `is signed with key ${other.keyId}, which is not enrolled`
    );
  });

  it('the approval gate counts an approval signed by an enrolled approver', async () => {
    enrollMe();
    await awaitingApproval();
    const approved = session().engine.approveRun(undefined, {by: 'chris'});
    const [result] = await session().engine.checkGates(approved.id);
    expect(result).toMatchObject({pass: true, message: 'Approved by chris.'});
  });
});

describe('conformance check C09', () => {
  it('fails for a signature by a key that is not enrolled', async () => {
    enrollMe();
    await awaitingApproval();
    vi.stubEnv(ENV.keys, path.join(root, 'another-home'));
    const other = createSigningKey();
    session().engine.approveRun();
    const check = c09();
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain(
      `is signed with key ${other.keyId}, which is not enrolled`
    );
  });

  it('does not ask for a signature on what was done before anyone was enrolled', async () => {
    vi.stubEnv(ENV.now, BEFORE);
    await awaitingApproval();
    session().engine.approveRun();
    enrollMe();
    const check = c09();
    expect(check?.pass).toBe(true);
    expect(check?.detail).toBe(
      '0 actions, each signed by an enrolled approver.'
    );
  });
});

describe('a signature', () => {
  async function signedApproval(): Promise<{
    event: LedgerEvent;
    approvers: Approver[];
  }> {
    enrollMe();
    await awaitingApproval();
    session().engine.approveRun();
    const [event] = eventsOf('approval.granted');
    if (event === undefined) throw new Error('expected an approval event');
    return {event, approvers: loadApprovers(projectDir())};
  }

  it('holds for the event it was made for', async () => {
    const {event, approvers} = await signedApproval();
    expect(signatureProblem(event, approvers, runAnchorOf(event))).toBeNull();
  });

  it('does not hold if what was approved is changed', async () => {
    const {event, approvers} = await signedApproval();
    const altered = {...event, payload: {...event.payload, phase: 'other'}};
    expect(signatureProblem(altered, approvers, runAnchorOf(event))).toContain(
      'does not verify'
    );
  });

  it('does not hold when copied to another place in the ledger', async () => {
    const {event, approvers} = await signedApproval();
    const moved = {...event, prevHash: 'f'.repeat(64)};
    expect(signatureProblem(moved, approvers, 'e'.repeat(64))).toContain(
      'made for another place in the ledger'
    );
  });

  it('holds when activity was recorded on the run before the action', async () => {
    enrollMe();
    await awaitingApproval();
    recordSomeActivity();
    const approved = session().engine.approveRun();
    recordSomeActivity();
    const [event] = eventsOf('approval.granted');
    if (event === undefined) throw new Error('expected an approval event');
    const anchor = runAnchorOf(event);
    expect(event.payload['signature']).toMatchObject({after: anchor});
    expect(anchor).not.toBe(event.prevHash);
    expect(
      signatureProblem(event, loadApprovers(projectDir()), anchor)
    ).toBeNull();
    const [judged] = await session().engine.checkGates(approved.id);
    expect(judged?.pass).toBe(true);
  });

  it('does not hold for a run other than the one it names', async () => {
    const {event, approvers} = await signedApproval();
    const other = {...event, runId: 'r_someoneelse1'};
    expect(signatureProblem(other, approvers, runAnchorOf(event))).toContain(
      'does not verify'
    );
  });
});

describe('a key that cannot be used', () => {
  it('stops the action rather than letting it be recorded unsigned', async () => {
    enrollMe();
    await awaitingApproval();
    fs.writeFileSync(path.join(keys, 'approver.key'), 'not a key');
    const {engine} = session();
    const error = thrownBy(() => engine.approveRun());
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(error)).toContain('cannot be read');
    expect(eventsOf('approval.granted')).toEqual([]);
    expect(engine.currentRun()?.status).toBe('escalated');
  });
});

describe('who may sign', () => {
  it('is part of what a run is held to: changing it stops the run', async () => {
    await awaitingApproval();
    enrollMe();
    const {engine} = session();
    const error = await engine.checkGates().then(
      () => undefined,
      (caught: unknown) => caught
    );
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
    engine.repin();
    expect(eventsOf('run.repinned')[0]?.payload['signature']).toBeDefined();
  });
});

describe('a list of approvers that is there and cannot be read', () => {
  const LIST = '.lilcaddie/approvers.json';

  /** Lets every way of opening the list fail, as where others may not read it. */
  function cannotBeRead(): void {
    const {readFileSync, openSync} = nodeFs;
    const list = path.join(root, LIST);
    const refuse = (where: unknown): void => {
      if (typeof where === 'string' && path.relative(list, where) === '') {
        throw Object.assign(new Error(`EACCES: ${list}`), {code: 'EACCES'});
      }
    };
    vi.spyOn(nodeFs, 'readFileSync').mockImplementation((where, options) => {
      refuse(where);
      return readFileSync(where, options);
    });
    vi.spyOn(nodeFs, 'openSync').mockImplementation((where, flags, mode) => {
      refuse(where);
      return openSync(where, flags, mode);
    });
    syncBuiltinESMExports();
  }

  const canBeReadAgain = (): void => {
    vi.restoreAllMocks();
    syncBuiltinESMExports();
  };

  afterEach(canBeReadAgain);

  it('is not taken for an empty one', () => {
    // Arrange
    fs.mkdirSync(path.join(root, LIST));

    // Act
    const error = thrownBy(() => loadApprovers(projectDir()));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(errorChain(error)).toContain(`${LIST} could not be read`);
    expect(error instanceof Error ? error.cause : undefined).toBeInstanceOf(
      Error
    );
  });

  it('refuses another approver and stays as it was', () => {
    // Arrange
    const {publicKey} = createSigningKey();
    const text = JSON.stringify({
      approvers: [{name: 'ada', key: publicKey.trim(), since: ENROLLED}],
    });
    writeFixture(root, LIST, text);
    cannotBeRead();

    // Act
    const error = thrownBy(() =>
      enrollApprover(projectDir(), {name: 'chris', publicKey})
    );

    // Assert
    canBeReadAgain();
    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(errorChain(error)).toContain(`${LIST} could not be read`);
    expect(errorChain(error)).toContain('EACCES');
    expect(fs.readFileSync(path.join(root, LIST), 'utf8')).toBe(text);
  });

  it('is empty where the file is missing', () => {
    // Arrange
    fs.rmSync(path.join(root, LIST), {force: true});

    // Act
    const approvers = loadApprovers(projectDir());

    // Assert
    expect(approvers).toEqual([]);
  });
});
