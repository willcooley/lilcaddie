import {execFileSync} from 'node:child_process';
import {
  createHash,
  generateKeyPairSync,
  sign,
  type KeyObject,
} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {inflateRawSync} from 'node:zlib';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {
  ENV,
  isLilCaddieError,
  type DecisionId,
  type RunId,
} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject} from '../project/project.js';
import {breakGlass} from '../store/schema.js';
import {openStore} from '../store/store.js';
import {describeStatus} from './describe.js';
import {enrollDevice, type Engine} from './engine.js';

allowLongTests();

const PAGE = 'https://willcooley.github.io/lilcaddie/approve.html';
const ORIGIN = 'https://willcooley.github.io';
const ASKED_AT = '2026-12-20T12:00:00.000Z';

let root: string;
let home: string;

interface Phone {
  readonly privateKey: KeyObject;
  readonly pem: string;
}

function phoneKey(): Phone {
  const pair = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  return {
    privateKey: pair.privateKey,
    pem: pair.publicKey.export({type: 'spki', format: 'pem'}).toString(),
  };
}

const sha256 = (data: string | Buffer): Buffer =>
  createHash('sha256').update(data).digest();

const messageSchema = z.object({
  kind: z.string(),
  run_id: z.string(),
  after: z.string(),
  payload: z.record(z.string(), z.unknown()),
});

/** The text an address asks the phone to sign, and what it says. */
function asks(address: string): {
  readonly text: string;
  readonly says: z.infer<typeof messageSchema>;
} {
  expect(address.startsWith(`${PAGE}#ask=`)).toBe(true);
  const [body = ''] = address.slice(`${PAGE}#ask=`.length).split('.');
  const opened = z
    .object({credentialId: z.string(), message: z.string()})
    .parse(
      JSON.parse(
        inflateRawSync(Buffer.from(body, 'base64url')).toString('utf8')
      )
    );
  return {
    text: opened.message,
    says: messageSchema.parse(JSON.parse(opened.message)),
  };
}

/** What a phone's passkey gives for a text, on the website's page. */
function proofOf(phone: Phone, text: string): Record<string, string> {
  const authenticatorData = Buffer.concat([
    sha256('willcooley.github.io'),
    Buffer.from([0x05, 0, 0, 0, 1]),
  ]);
  const clientDataJSON = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      challenge: sha256(text).toString('base64url'),
      origin: ORIGIN,
    })
  );
  return {
    authenticatorData: authenticatorData.toString('base64'),
    clientDataJSON: clientDataJSON.toString('base64'),
    signature: sign(
      'sha256',
      Buffer.concat([authenticatorData, sha256(clientDataJSON)]),
      phone.privateKey
    ).toString('base64'),
  };
}

function code(fields: unknown): string {
  const body = Buffer.from(JSON.stringify(fields)).toString('base64url');
  return `lca1.${body}.${sha256(body).toString('hex').slice(0, 8)}`;
}

/** The fields of a code answering the text an address asks for. */
function answerTo(
  phone: Phone,
  address: string,
  kind?: string
): Record<string, unknown> {
  const {text, says} = asks(address);
  const signed =
    kind === undefined ? text : JSON.stringify({...JSON.parse(text), kind});
  return {
    kind: kind ?? says.kind,
    run: says.run_id,
    id: says.payload['id'] ?? null,
    by: says.payload['by'],
    asked: says.payload['asked'],
    after: says.after,
    tree: says.payload['tree'] ?? null,
    proof: proofOf(phone, signed),
  };
}

function withEngine<T>(use: (engine: Engine) => T): T {
  const session = openProject(root, {actor: 'test'});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

function enrolled(phone: Phone, origin = ORIGIN, name = 'phone'): void {
  enrollDevice(path.join(root, '.lilcaddie'), {
    name,
    publicKey: phone.pem,
    device: {
      credentialId: 'Y3JlZGVudGlhbC0wMDAx',
      rpId: new URL(origin).hostname,
      origin,
    },
  });
}

const waitingRun = (): RunId =>
  withEngine(engine => engine.startRun('ship', {goal: 'Ship it'}).id);

const heldDecision = (question = 'Drop the old table?'): DecisionId =>
  withEngine(
    engine =>
      engine.recordDecision({
        question,
        chosen: 'Yes',
        rationale: 'Unused.',
        reversibility: 'one-way',
        confidence: 0.9,
      }).id
  );

const git = (...args: string[]): void => {
  execFileSync(
    'git',
    ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', ...args],
    {cwd: root, stdio: 'ignore'}
  );
};

/** Moves the repository's git folder aside, as anyone who can run a command can: its files can no longer be read. */
const hideGit = (): void => {
  fs.renameSync(path.join(root, '.git'), path.join(home, 'git-aside'));
};

const actAsAgent = (): void => {
  vi.stubEnv('CLAUDECODE', '1');
};

/** Every event of the record, as its number and kind. */
const recorded = (): string[] =>
  withEngine(engine =>
    engine
      .queryLedger({limit: 500})
      .events.map(event => `${event.seq} ${event.kind}`)
  );

const answers = (): Array<{kind: string; payload: Record<string, unknown>}> =>
  withEngine(engine =>
    engine
      .queryLedger({limit: 500})
      .events.filter(event =>
        ['approval.granted', 'decision.approved', 'decision.rejected'].includes(
          event.kind
        )
      )
      .map(({kind, payload}) => ({kind, payload}))
  );

function refused(answer: string): unknown {
  const before = recorded();
  const error = withEngine(engine =>
    thrownBy(() => engine.answerFromPhone(answer))
  );
  expect(recorded()).toEqual(before);
  return error;
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-phone-'));
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-phone-home-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.home, home);
  vi.stubEnv(ENV.now, ASKED_AT);
  writeFixture(root, '.lilcaddie/loops/ship.json', {
    name: 'ship',
    phases: [{id: 'ship', gates: [{type: 'approval'}]}],
  });
  writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
  git('init', '-q');
  git('add', '.');
  git('commit', '-q', '-m', 'start');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('answering from a phone, with the code carried by an agent', () => {
  it('records a held decision as approved by the phone’s name', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    const id = heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest(id));

    // Act
    const answered = withEngine(engine =>
      engine.answerFromPhone(code(answerTo(phone, address)))
    );

    // Assert
    expect(answered).toMatchObject({kind: 'decision.approved', by: 'phone'});
    expect(answers()).toMatchObject([
      {kind: 'decision.approved', payload: {id, by: 'phone'}},
    ]);
    expect(withEngine(engine => engine.status().pendingDecisions)).toEqual([]);
  });

  it('records a held decision as rejected by the phone’s name', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    const id = heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest(id));

    // Act
    withEngine(engine =>
      engine.answerFromPhone(
        code(answerTo(phone, address, 'decision.rejected'))
      )
    );

    // Assert
    expect(answers()).toMatchObject([
      {kind: 'decision.rejected', payload: {id, by: 'phone'}},
    ]);
    expect(withEngine(engine => engine.status().pendingDecisions)).toEqual([]);
  });

  it('records an approval of the run’s phase, sets an escalated run to active, and lets it complete', async () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    const run = waitingRun();
    actAsAgent();
    const session = openProject(root, {actor: 'test'});
    try {
      expect((await session.engine.advance()).outcome).toBe('escalated');
      const {address} = session.engine.phoneRequest();

      // Act
      session.engine.answerFromPhone(code(answerTo(phone, address)));

      // Assert
      expect(session.engine.getRun(run).status).toBe('active');
      expect(answers()).toMatchObject([
        {kind: 'approval.granted', payload: {phase: 'ship', by: 'phone'}},
      ]);
      expect((await session.engine.advance()).outcome).toBe('completed');
    } finally {
      session.close();
    }
  });

  it('keeps the proof in the record, where the check of signed actions verifies it', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());
    const given = answerTo(phone, address);
    withEngine(engine => engine.answerFromPhone(code(given)));

    // Act
    const check = withEngine(engine =>
      engine.conformance().find(({id}) => id === 'C09')
    );

    // Assert
    expect(check).toMatchObject({
      pass: true,
      detail: '1 actions, each signed by an enrolled approver.',
    });
    expect(answers()[0]?.payload['signature']).toMatchObject({
      value: (given['proof'] as Record<string, string>)['signature'],
    });
  });
});

describe('what a request asks for', () => {
  it('holds the decision’s question, choice and reason, the run’s goal and the repository’s name', () => {
    // Arrange
    enrolled(phoneKey());
    const run = waitingRun();
    const id = heldDecision();
    actAsAgent();

    // Act
    const request = withEngine(engine => engine.phoneRequest(id));

    // Assert
    expect(asks(request.address).says).toMatchObject({
      kind: 'decision.approved',
      run_id: run,
      payload: {
        id,
        by: 'phone',
        note: null,
        asked: ASKED_AT,
        shown: {
          repository: path.basename(root),
          goal: 'Ship it',
          question: 'Drop the old table?',
          chosen: 'Yes',
          reason: 'Unused.',
        },
      },
    });
  });

  it('holds the run’s phase, its goal, what it rested on and the repository’s name', () => {
    // Arrange
    enrolled(phoneKey());
    const run = waitingRun();
    actAsAgent();

    // Act
    const request = withEngine(engine => engine.phoneRequest(run));

    // Assert
    expect(asks(request.address).says).toMatchObject({
      kind: 'approval.granted',
      run_id: run,
      payload: {
        phase: 'ship',
        by: 'phone',
        shown: {
          repository: path.basename(root),
          goal: 'Ship it',
          rested:
            'The run rested on no exceptions, and on no reported or exit-code-only passes.',
          stopped: null,
        },
      },
    });
  });

  it('holds why the run stopped, where approving it starts it again', async () => {
    // Arrange
    enrolled(phoneKey());
    const run = waitingRun();
    actAsAgent();
    const session = openProject(root, {actor: 'test'});
    try {
      await session.engine.advance();

      // Act
      const {address} = session.engine.phoneRequest();

      // Assert
      const {reason} = session.engine.getRun(run);
      expect(reason).not.toBeNull();
      expect(asks(address).says).toMatchObject({
        payload: {resumed: true, shown: {stopped: reason}},
      });
    } finally {
      session.close();
    }
  });

  it('names the repository, not the folder, where the run is in a linked worktree', () => {
    // Arrange
    enrolled(phoneKey());
    git('add', '.');
    git('commit', '-q', '-m', 'phone');
    const linked = path.join(home, 'another-name');
    git('worktree', 'add', '-q', linked);
    const session = openProject(linked, {actor: 'test'});
    try {
      session.engine.startRun('ship', {goal: 'Ship it'});

      // Act
      const {address} = session.engine.phoneRequest();

      // Assert
      expect(asks(address).says).toMatchObject({
        payload: {shown: {repository: path.basename(root)}},
      });
    } finally {
      session.close();
    }
  });

  it('says the repository’s name is not known in the sandbox, where every one has the same folder', () => {
    // Arrange
    enrolled(phoneKey());
    standInSandbox();
    vi.stubEnv(ENV.db, path.join(home, 'volume.db'));
    waitingRun();
    heldDecision();

    // Act
    const {address} = withEngine(engine => engine.phoneRequest());

    // Assert
    expect(asks(address).says).toMatchObject({
      payload: {
        shown: {repository: 'Not known: its record is kept in the sandbox'},
      },
    });
  });

  it('is refused for a run whose files git cannot read, sending the owner to the computer', () => {
    // Arrange
    enrolled(phoneKey());
    const run = waitingRun();
    actAsAgent();
    hideGit();

    // Act
    const error = withEngine(engine =>
      thrownBy(() => engine.phoneRequest(run))
    );

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : '').toContain(
      'lilcaddie approve'
    );
  });

  it('is refused where the record in use is not the repository’s own', () => {
    // Arrange
    vi.stubEnv(ENV.db, path.join(home, 'elsewhere.db'));
    enrolled(phoneKey());
    waitingRun();
    heldDecision();
    actAsAgent();

    // Act
    const error = withEngine(engine => thrownBy(() => engine.phoneRequest()));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(isLilCaddieError(error) ? error.message : '').toContain(ENV.db);
  });

  it('is for the first held decision where nothing is named, and for each by its id', () => {
    // Arrange
    enrolled(phoneKey());
    waitingRun();
    const first = heldDecision('First?');
    const second = heldDecision('Second?');
    actAsAgent();

    // Act
    const named = withEngine(engine =>
      [undefined, first, second].map(
        target => asks(engine.phoneRequest(target).address).says.payload['id']
      )
    );

    // Assert
    expect(named).toEqual([first, first, second]);
  });

  it('is refused for a run that holds decisions, naming each', () => {
    // Arrange
    enrolled(phoneKey());
    const run = waitingRun();
    const first = heldDecision('First?');
    const second = heldDecision('Second?');
    actAsAgent();

    // Act
    const error = withEngine(engine =>
      thrownBy(() => engine.phoneRequest(run))
    );

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(String(error)).toContain(`${first}, ${second}`);
  });

  it('is refused for a run whose residue cannot be read', () => {
    // Arrange
    enrolled(phoneKey());
    const run = waitingRun();
    const store = openStore(
      path.join(root, '.lilcaddie', 'state', 'lilcaddie.db')
    );
    try {
      store.write(tx => {
        tx.insert(breakGlass)
          .values({
            runId: run,
            reason: 'Unreadable on purpose.',
            by: 'ada',
            paths: 'not json',
            expiresAt: '2099-01-10T13:00:00.000Z',
            eventSeq: 1,
            createdAt: ASKED_AT,
          })
          .run();
      });
    } finally {
      store.close();
    }
    actAsAgent();

    // Act
    const error = withEngine(engine =>
      thrownBy(() => engine.phoneRequest(run))
    );

    // Assert
    expect(isLilCaddieError(error, 'E_STORE')).toBe(true);
  });

  it.each([
    [2_000, 'r'.repeat(2_000)],
    [2_001, `${'r'.repeat(1_968)}\n… [truncated 33 chars]`],
  ])(
    'marks where its text was cut only past 6,000 characters (a reason of %i beside 4,000 others)',
    (length, shown) => {
      // Arrange
      enrolled(phoneKey());
      withEngine(engine => engine.startRun('ship', {goal: 'g'.repeat(1_000)}));
      withEngine(engine =>
        engine.recordDecision({
          question: 'q'.repeat(1_500),
          chosen: 'c'.repeat(1_500),
          rationale: 'r'.repeat(length),
          reversibility: 'one-way',
          confidence: 0.9,
        })
      );
      actAsAgent();

      // Act
      const {address} = withEngine(engine => engine.phoneRequest());

      // Assert
      expect(asks(address).says.payload['shown']).toMatchObject({
        goal: 'g'.repeat(1_000),
        question: 'q'.repeat(1_500),
        chosen: 'c'.repeat(1_500),
        reason: shown,
      });
    }
  );

  it('is refused where no phone is enrolled, saying how the owner enrolls one', () => {
    // Arrange
    waitingRun();
    actAsAgent();

    // Act
    const error = withEngine(engine => thrownBy(() => engine.phoneRequest()));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : '').toContain(
      'lilcaddie device add phone --site'
    );
  });

  it('is refused where the approvers changed after the run began', () => {
    // Arrange
    enrolled(phoneKey());
    waitingRun();
    enrolled(phoneKey(), ORIGIN, 'intruder');
    actAsAgent();

    // Act
    const error = withEngine(engine => thrownBy(() => engine.phoneRequest()));

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
  });

  it('is refused for a phone enrolled on a page this computer served', () => {
    // Arrange
    enrolled(phoneKey(), 'https://box.tailnet.ts.net');
    waitingRun();
    actAsAgent();

    // Act
    const error = withEngine(engine => thrownBy(() => engine.phoneRequest()));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('an answer that is not the owner’s', () => {
  it('is refused as human-only without a proof, and records nothing', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());

    // Act
    const error = refused(
      code({...answerTo(phone, address), proof: undefined})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
  });

  it('is refused where another key made the proof, and records nothing', () => {
    // Arrange
    enrolled(phoneKey());
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());

    // Act
    const error = refused(code(answerTo(phoneKey(), address)));

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
  });

  it('is refused for a phone nobody enrolled, and records nothing', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());

    // Act
    const error = refused(code({...answerTo(phone, address), by: 'tablet'}));

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
  });

  it('is refused for a phone enrolled on a page this computer served, and records nothing', () => {
    // Arrange
    const phone = phoneKey();
    const local = phoneKey();
    enrolled(phone);
    enrolled(local, 'https://box.tailnet.ts.net', 'local');
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());

    // Act
    const error = refused(code({...answerTo(local, address), by: 'local'}));

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
  });

  it('is refused where the key was added to the approvers after the run began, by whoever edited the file', () => {
    // Arrange
    const own = phoneKey();
    enrolled(phoneKey());
    waitingRun();
    heldDecision();
    const {address} = withEngine(engine => engine.phoneRequest());
    const {text} = asks(address);
    enrolled(own, ORIGIN, 'intruder');
    actAsAgent();
    const relabelled = text.replace('"by":"phone"', '"by":"intruder"');
    expect(relabelled).not.toBe(text);

    // Act
    const error = refused(
      code({
        ...answerTo(own, address),
        by: 'intruder',
        proof: proofOf(own, relabelled),
      })
    );

    // Assert
    expect(isLilCaddieError(error, 'E_DRIFT')).toBe(true);
  });

  it('is refused where the proof was made for the phase before', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/two.json', {
      name: 'two',
      phases: [
        {id: 'first', gates: [{type: 'approval'}]},
        {id: 'second', gates: [{type: 'approval'}]},
      ],
    });
    const phone = phoneKey();
    enrolled(phone);
    actAsAgent();
    const session = openProject(root, {actor: 'test'});
    let old = '';
    let now = '';
    try {
      session.engine.startRun('two');
      old = session.engine.phoneRequest().address;
      session.engine.answerFromPhone(code(answerTo(phone, old)));
      expect((await session.engine.advance()).outcome).toBe('advanced');
      now = session.engine.phoneRequest().address;
    } finally {
      session.close();
    }

    // Act
    const error = refused(
      code({
        ...answerTo(phone, now),
        proof: answerTo(phone, old)['proof'],
      })
    );

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
  });

  it('is refused where the proof was made for the run before', async () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    actAsAgent();
    const session = openProject(root, {actor: 'test'});
    let old = '';
    let now = '';
    try {
      session.engine.startRun('ship');
      old = session.engine.phoneRequest().address;
      session.engine.answerFromPhone(code(answerTo(phone, old)));
      expect((await session.engine.advance()).outcome).toBe('completed');
      session.engine.startRun('ship');
      now = session.engine.phoneRequest().address;
    } finally {
      session.close();
    }

    // Act
    const error = refused(
      code({
        ...answerTo(phone, now),
        proof: answerTo(phone, old)['proof'],
      })
    );

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
  });

  it('is refused where the proof was made for the other decision', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    const first = heldDecision('First?');
    const second = heldDecision('Second?');
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest(first));

    // Act
    const error = refused(code({...answerTo(phone, address), id: second}));

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
  });

  it('is refused where the proof was made to approve and the answer rejects', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());

    // Act
    const error = refused(
      code({...answerTo(phone, address), kind: 'decision.rejected'})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
  });

  it('is refused where the phone was shown other words than the record holds', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());
    const {text} = asks(address);
    const altered = text.replace('Drop the old table?', 'Fix the typo?');
    expect(altered).not.toBe(text);

    // Act
    const error = refused(
      code({...answerTo(phone, address), proof: proofOf(phone, altered)})
    );

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
  });

  it('cannot be given with `approve` or `reject` by an agent', () => {
    // Arrange
    enrolled(phoneKey());
    const run = waitingRun();
    const id = heldDecision();
    actAsAgent();
    const before = recorded();

    // Act
    const errors = withEngine(engine => [
      thrownBy(() => engine.approveRun(run)),
      thrownBy(() => {
        engine.approveDecision(id);
      }),
      thrownBy(() => {
        engine.rejectDecision(id);
      }),
    ]);

    // Assert
    expect(
      errors.map(error => isLilCaddieError(error, 'E_HUMAN_ONLY'))
    ).toEqual([true, true, true]);
    expect(recorded()).toEqual(before);
  });
});

describe('an answer given in surroundings an agent changed', () => {
  it('is refused where the run was signed for with no fingerprint of its files', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());
    const {text} = asks(address);
    const untied = text.replace(/"tree":"[0-9a-f]+"/, '"tree":null');
    expect(untied).not.toBe(text);
    hideGit();

    // Act
    const error = refused(
      code({
        ...answerTo(phone, address),
        tree: null,
        proof: proofOf(phone, untied),
      })
    );

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
  });

  it('is refused where the record in use is not the repository’s own', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());
    vi.stubEnv(ENV.db, path.join(root, '.lilcaddie/state/lilcaddie.db'));

    // Act
    const error = refused(code(answerTo(phone, address)));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('an answer that comes too late', () => {
  it('is refused where the same answer was already recorded', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision('First?');
    heldDecision('Second?');
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());
    const given = code(answerTo(phone, address));
    withEngine(engine => engine.answerFromPhone(given));

    // Act
    const error = refused(given);

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
  });

  it('is refused where the run recorded something since, saying to ask again', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());
    withEngine(engine =>
      engine.addEvidence({kind: 'note', summary: 'One more thing.'})
    );

    // Act
    const error = refused(code(answerTo(phone, address)));

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : '').toContain(
      'lilcaddie device link'
    );
  });

  it('is refused where a file changed since a run’s approval was asked for, saying to ask again', () => {
    // Arrange
    writeFixture(root, 'src/app.ts', 'export const a = 1;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'app');
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());
    writeFixture(root, 'src/app.ts', 'export const a = 2;\n');

    // Act
    const error = refused(code(answerTo(phone, address)));

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : '').toContain(
      'lilcaddie device link'
    );
  });

  it('is taken an hour after it was asked for, and refused a millisecond later', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());
    const given = code(answerTo(phone, address));
    vi.stubEnv(ENV.now, '2026-12-20T13:00:00.001Z');
    const late = refused(given);
    vi.stubEnv(ENV.now, '2026-12-20T13:00:00.000Z');

    // Act
    const answered = withEngine(engine => engine.answerFromPhone(given));

    // Assert
    expect(isLilCaddieError(late, 'E_CONCURRENT')).toBe(true);
    expect(answered).toMatchObject({kind: 'decision.approved'});
  });

  it('is refused where it says it was asked for in the future', () => {
    // Arrange
    const phone = phoneKey();
    enrolled(phone);
    waitingRun();
    heldDecision();
    actAsAgent();
    const {address} = withEngine(engine => engine.phoneRequest());
    vi.stubEnv(ENV.now, '2026-12-20T11:59:59.999Z');

    // Act
    const error = refused(code(answerTo(phone, address)));

    // Assert
    expect(isLilCaddieError(error, 'E_CONCURRENT')).toBe(true);
  });
});

describe('the status of a run that waits', () => {
  it('says how the owner answers from an enrolled phone', async () => {
    // Arrange
    enrolled(phoneKey());
    waitingRun();
    actAsAgent();
    const session = openProject(root, {actor: 'test'});
    try {
      await session.engine.advance();

      // Act
      const status = describeStatus(session.engine.status());

      // Assert
      expect(status).toContain('lilcaddie device link');
    } finally {
      session.close();
    }
  });

  it('says it too where the run goes on while a decision is held', () => {
    // Arrange
    enrolled(phoneKey());
    waitingRun();
    heldDecision();
    actAsAgent();

    // Act
    const status = withEngine(engine => describeStatus(engine.status()));

    // Assert
    expect(status).toContain('lilcaddie device link');
    expect(status).toContain('once this run is escalated, not before');
  });

  it('says nothing of a phone where nothing waits for the owner', () => {
    // Arrange
    enrolled(phoneKey());
    waitingRun();
    actAsAgent();

    // Act
    const status = withEngine(engine => describeStatus(engine.status()));

    // Assert
    expect(status).toContain('Ship it');
    expect(status).not.toContain('device link');
  });

  it('says nothing of a phone where none is enrolled on the website’s page', async () => {
    // Arrange
    enrolled(phoneKey(), 'https://box.tailnet.ts.net');
    waitingRun();
    actAsAgent();
    const session = openProject(root, {actor: 'test'});
    try {
      await session.engine.advance();

      // Act
      const status = describeStatus(session.engine.status());

      // Assert
      expect(status).toContain('Escalated to a human');
      expect(status).not.toContain('device link');
    } finally {
      session.close();
    }
  });
});
