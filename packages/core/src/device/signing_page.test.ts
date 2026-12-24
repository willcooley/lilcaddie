import {
  createHash,
  generateKeyPairSync,
  sign,
  type KeyObject,
} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as vm from 'node:vm';
import {deflateRawSync} from 'node:zlib';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, nowIso} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {enrollDevice, type Engine} from '../engine/engine.js';
import {openProject} from '../project/project.js';
import {
  deviceFingerprint,
  readPendingDevice,
  takeEnrollCode,
} from './server.js';
import {SIGNING_HTML, SIGNING_SCRIPT, SIGNING_STYLE} from './signing_page.js';

allowLongTests();

const ORIGIN = 'https://willcooley.github.io';
const CREDENTIAL = Buffer.from('credential-0001');

const sha256 = (data: string | Buffer | Uint8Array): Buffer =>
  createHash('sha256').update(data).digest();

class Element {
  hidden = true;
  disabled = false;
  value = '';
  textContent = '';
  readonly dataset: Record<string, string> = {};
  readonly children: Element[] = [];
  private readonly clicked: Array<() => void> = [];

  appendChild(child: Element): Element {
    this.children.push(child);
    return child;
  }
  addEventListener(name: string, listener: () => void): void {
    if (name === 'click') this.clicked.push(listener);
  }
  setAttribute(): void {
    return undefined;
  }
  focus(): void {
    return undefined;
  }
  select(): void {
    return undefined;
  }
  click(): void {
    for (const listener of this.clicked) listener();
  }
}

interface Opened {
  readonly by: (id: string) => Element;
  /** What the page shows, as label and value pairs. */
  readonly facts: () => Array<readonly [string, string]>;
}

/** A phone's browser with the page open at an address: a document, and a passkey made in software. */
function openPage(
  fragment: string,
  key: {readonly privateKey: KeyObject; readonly publicKey: KeyObject},
  {framed = false, oldBrowser = false} = {}
): Opened {
  const byId = new Map<string, Element>();
  const by = (id: string): Element => {
    const found = byId.get(id) ?? new Element();
    byId.set(id, found);
    return found;
  };
  const credentials = {
    get: (asked: {publicKey: {challenge: Uint8Array; rpId: string}}) => {
      const authenticatorData = Buffer.concat([
        sha256(asked.publicKey.rpId),
        Buffer.from([0x05, 0, 0, 0, 1]),
      ]);
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.get',
          challenge: Buffer.from(asked.publicKey.challenge).toString(
            'base64url'
          ),
          origin: ORIGIN,
        })
      );
      return Promise.resolve({
        rawId: CREDENTIAL,
        response: {
          authenticatorData,
          clientDataJSON,
          signature: sign(
            'sha256',
            Buffer.concat([authenticatorData, sha256(clientDataJSON)]),
            key.privateKey
          ),
        },
      });
    },
    create: () =>
      Promise.resolve({
        rawId: CREDENTIAL,
        response: {
          getPublicKey: () =>
            key.publicKey.export({type: 'spki', format: 'der'}),
          getPublicKeyAlgorithm: () => -7,
        },
      }),
  };
  vm.runInNewContext(SIGNING_SCRIPT, {
    document: {
      getElementById: by,
      createElement: () => new Element(),
    },
    window: {
      PublicKeyCredential: {},
      addEventListener: () => undefined,
      top: framed ? 'another site' : 'this page',
      self: 'this page',
    },
    ...(oldBrowser
      ? {
          RegExp: function unreadable(): never {
            throw new SyntaxError('invalid group specifier name');
          },
        }
      : {}),
    location: {hash: fragment, hostname: 'willcooley.github.io'},
    navigator: {credentials},
    btoa,
    atob,
    crypto: globalThis.crypto,
    TextEncoder,
    Blob,
    Response,
    DecompressionStream,
    Uint8Array,
  });
  return {
    by,
    facts: () => {
      const {children} = by('facts');
      return children.flatMap((child, index) =>
        index % 2 === 0
          ? [
              [
                child.textContent,
                children[index + 1]?.textContent ?? '',
              ] as const,
            ]
          : []
      );
    },
  };
}

function ask(message: string): string {
  const body = deflateRawSync(
    JSON.stringify({
      credentialId: CREDENTIAL.toString('base64url'),
      message,
    })
  ).toString('base64url');
  return `#ask=${body}.${sha256(body).toString('hex').slice(0, 8)}`;
}

const ASKED = nowIso();

const DECISION = {
  after: 'a'.repeat(64),
  kind: 'decision.approved',
  payload: {
    asked: ASKED,
    by: 'phone',
    id: 'd_mxwkqkba211938',
    note: null,
    runHistory: 'c'.repeat(64),
    shown: {
      chosen: 'Yes',
      goal: 'Ship it',
      question: 'Drop the old table?',
      reason: 'Unused.',
      repository: 'shop',
    },
  },
  run_id: 'r_mxwkeebf35dbaa',
};

const keyPair = () => generateKeyPairSync('ec', {namedCurve: 'prime256v1'});

describe('the signing page shows what it signs', () => {
  it('shows a decision’s words from the text to be signed, and offers to approve or reject it', async () => {
    // Act
    const page = openPage(ask(JSON.stringify(DECISION)), keyPair());

    // Assert
    await vi.waitFor(() => {
      expect(page.by('approve').hidden).toBe(false);
    });
    expect(page.by('reject').hidden).toBe(false);
    expect(page.facts()).toEqual([
      ['Question', 'Drop the old table?'],
      ['What was chosen', 'Yes'],
      ['Reason given', 'Unused.'],
      ['What the run is for', 'Ship it'],
      ['Repository', 'shop'],
      ['Decision', 'd_mxwkqkba211938'],
      ['Run', 'r_mxwkeebf35dbaa'],
      ['Asked', ASKED],
    ]);
  });

  it('shows a run’s phase and what it rested on, and offers no way to reject a run', async () => {
    // Arrange
    const run = {
      after: 'a'.repeat(64),
      kind: 'approval.granted',
      payload: {
        asked: ASKED,
        by: 'phone',
        note: null,
        phase: 'ship',
        resumed: true,
        runHistory: 'c'.repeat(64),
        shown: {
          goal: null,
          repository: 'shop',
          rested: 'The run rested on no exceptions.',
          stopped: 'A person has to approve this phase.',
        },
        tree: 'b'.repeat(16),
      },
      run_id: 'r_mxwkeebf35dbaa',
    };

    // Act
    const page = openPage(ask(JSON.stringify(run)), keyPair());

    // Assert
    await vi.waitFor(() => {
      expect(page.by('approve').hidden).toBe(false);
    });
    expect(page.by('reject').hidden).toBe(true);
    expect(page.facts()).toEqual([
      ['Phase being approved', 'ship'],
      [
        'Why the run stopped (approving starts it again)',
        'A person has to approve this phase.',
      ],
      ['What the run rested on', 'The run rested on no exceptions.'],
      ['Repository', 'shop'],
      ['Run', 'r_mxwkeebf35dbaa'],
      ['Asked', ASKED],
    ]);
  });

  it('shows a character that would turn the text round as a mark', async () => {
    // Arrange
    const turned = {
      ...DECISION,
      payload: {
        ...DECISION.payload,
        shown: {...DECISION.payload.shown, question: 'Keep\u202eit?'},
      },
    };

    // Act
    const page = openPage(ask(JSON.stringify(turned)), keyPair());

    // Assert
    await vi.waitFor(() => {
      expect(page.facts()[0]).toEqual(['Question', 'Keep[U+202E]it?']);
    });
  });

  it.each([
    ['a blank that is not a space', 'Keep\u2800it?', 'Keep[U+2800]it?'],
    ['a variation selector after a letter', 'Keep\ufe0fit?', 'Keep[U+FE0F]it?'],
    ['one that belongs to an emoji', 'Keep \u26a0\ufe0f', 'Keep \u26a0\ufe0f'],
    [
      'marks heaped on a letter, past the third',
      `Keep${'\u0301'.repeat(5)}`,
      `Keep${'\u0301'.repeat(3)}[U+0301][U+0301]`,
    ],
  ])('shows %s as it should', async (_what, question, seen) => {
    // Arrange
    const asked = {
      ...DECISION,
      payload: {
        ...DECISION.payload,
        shown: {...DECISION.payload.shown, question},
      },
    };

    // Act
    const page = openPage(ask(JSON.stringify(asked)), keyPair());

    // Assert
    await vi.waitFor(() => {
      expect(page.facts()[0]).toEqual(['Question', seen]);
    });
  });

  it('offers nothing to sign inside another site’s frame', async () => {
    // Act
    const page = openPage(ask(JSON.stringify(DECISION)), keyPair(), {
      framed: true,
    });

    // Assert
    await vi.waitFor(() => {
      expect(page.by('status').textContent).toBe(
        'This page answers only in a tab of its own.'
      );
    });
    expect(page.by('approve').hidden).toBe(true);
  });

  it('says the browser may be too old where it cannot read the pattern for unseen characters', async () => {
    // Act
    const page = openPage(ask(JSON.stringify(DECISION)), keyPair(), {
      oldBrowser: true,
    });

    // Assert
    await vi.waitFor(() => {
      expect(page.by('status').textContent).toMatch(/may be too old/);
    });
    expect(page.by('approve').hidden).toBe(true);
  });

  it('stops unpacking an address that holds more than a request does', async () => {
    // Act
    const page = openPage(ask('a'.repeat(70_000)), keyPair());

    // Assert
    await vi.waitFor(() => {
      expect(page.by('status').textContent).toBe(
        'This address holds more than a request does.'
      );
    });
  });

  it.each([
    [
      'an answer no phone gives',
      ask(JSON.stringify({...DECISION, kind: 'waiver.confirmed'})),
    ],
    [
      'a field it does not show',
      ask(
        JSON.stringify({
          ...DECISION,
          payload: {...DECISION.payload, chosen: 'No'},
        })
      ),
    ],
    [
      'a word said twice, of which it would show one',
      ask(
        JSON.stringify(DECISION).replace(
          '"chosen":"Yes"',
          '"chosen":"No","chosen":"Yes"'
        )
      ),
    ],
    [
      'a run with no fingerprint of its files',
      ask(
        JSON.stringify({
          after: 'a'.repeat(64),
          kind: 'approval.granted',
          payload: {
            asked: ASKED,
            by: 'phone',
            note: null,
            phase: 'ship',
            resumed: false,
            runHistory: 'c'.repeat(64),
            shown: {goal: null, repository: 'shop', rested: 'x', stopped: null},
            tree: null,
          },
          run_id: 'r_mxwkeebf35dbaa',
        })
      ),
    ],
    [
      'a history of the run that is not a digest',
      ask(
        JSON.stringify({
          ...DECISION,
          payload: {...DECISION.payload, runHistory: 'c'.repeat(63)},
        })
      ),
    ],
    [
      'a request over an hour old',
      ask(
        JSON.stringify(DECISION).replace(
          ASKED,
          new Date(Date.parse(ASKED) - 3_601_000).toISOString()
        )
      ),
    ],
    [
      'a request dated ahead of the phone’s clock',
      ask(
        JSON.stringify(DECISION).replace(
          ASKED,
          new Date(Date.parse(ASKED) + 900_000).toISOString()
        )
      ),
    ],
    [
      'an address that was cut short',
      ask(JSON.stringify(DECISION)).slice(0, -12),
    ],
    ['an address with nothing to answer', ''],
  ])('offers nothing to sign for %s, and says so', async (_what, fragment) => {
    // Act
    const page = openPage(fragment, keyPair());

    // Assert
    await vi.waitFor(() => {
      expect(page.by('status').dataset['tone']).toBe('bad');
    });
    expect(page.by('approve').hidden).toBe(true);
    expect(page.by('reject').hidden).toBe(true);
    expect(page.by('code').value).toBe('');
  });
});

describe('from the page to the record and back', () => {
  let root: string;
  let home: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-page-'));
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-page-home-'));
    clearLilCaddieEnv();
    vi.stubEnv(ENV.home, home);
    writeFixture(root, '.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(root, {recursive: true, force: true});
    fs.rmSync(home, {recursive: true, force: true});
  });

  function withEngine<T>(use: (engine: Engine) => T): T {
    const session = openProject(root, {actor: 'test'});
    try {
      return use(session.engine);
    } finally {
      session.close();
    }
  }

  it.each([
    ['approve', 'approved'],
    ['reject', 'rejected'],
  ])(
    'gives a code the engine takes when the owner presses %s',
    async (button, status) => {
      // Arrange
      const key = keyPair();
      enrollDevice(path.join(root, '.lilcaddie'), {
        name: 'phone',
        publicKey: key.publicKey
          .export({type: 'spki', format: 'pem'})
          .toString(),
        device: {
          credentialId: CREDENTIAL.toString('base64url'),
          rpId: 'willcooley.github.io',
          origin: ORIGIN,
        },
      });
      const address = withEngine(engine => {
        engine.startRun('ship', {goal: 'Schritt für Schritt — 完了'});
        engine.recordDecision({
          question: 'Drop the “old” table?',
          chosen: 'Yes',
          rationale: 'Unused.',
          reversibility: 'one-way',
          confidence: 0.9,
        });
        return engine.phoneRequest().address;
      });
      vi.stubEnv('CLAUDECODE', '1');
      const page = openPage(address.slice(address.indexOf('#')), key);
      await vi.waitFor(() => {
        expect(page.by('approve').hidden).toBe(false);
      });
      page.by(button).click();
      await vi.waitFor(() => {
        expect(page.by('code').value).toMatch(/^lca1\./);
      });

      // Act
      const answered = withEngine(engine =>
        engine.answerFromPhone(page.by('code').value)
      );

      // Assert
      expect(answered.kind).toBe(`decision.${status}`);
      expect(withEngine(engine => engine.status().pendingDecisions)).toEqual(
        []
      );
    }
  );

  it('gives a code the engine takes for a run, whose files git can say', async () => {
    // Arrange
    const key = keyPair();
    enrollDevice(path.join(root, '.lilcaddie'), {
      name: 'phone',
      publicKey: key.publicKey.export({type: 'spki', format: 'pem'}).toString(),
      device: {
        credentialId: CREDENTIAL.toString('base64url'),
        rpId: 'willcooley.github.io',
        origin: ORIGIN,
      },
    });
    writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
    execFileSync('git', ['init', '-q'], {cwd: root, stdio: 'ignore'});
    const address = withEngine(engine => {
      engine.startRun('ship', {goal: 'Ship it'});
      return engine.phoneRequest().address;
    });
    vi.stubEnv('CLAUDECODE', '1');
    const page = openPage(address.slice(address.indexOf('#')), key);
    await vi.waitFor(() => {
      expect(page.by('approve').hidden).toBe(false);
    });
    page.by('approve').click();
    await vi.waitFor(() => {
      expect(page.by('code').value).toMatch(/^lca1\./);
    });

    // Act
    const answered = withEngine(engine =>
      engine.answerFromPhone(page.by('code').value)
    );

    // Assert
    expect(answered).toMatchObject({kind: 'approval.granted', by: 'phone'});
  });

  it('makes a passkey whose code is kept to be confirmed, with the fingerprint the page shows', async () => {
    // Arrange
    const key = keyPair();
    const page = openPage('#add=phone', key);
    await vi.waitFor(() => {
      expect(page.by('approve').hidden).toBe(false);
    });
    page.by('approve').click();
    await vi.waitFor(() => {
      expect(page.by('code').value).toMatch(/^lce1\./);
    });

    // Act
    const fingerprint = takeEnrollCode('phone', page.by('code').value);

    // Assert
    const pem = key.publicKey.export({type: 'spki', format: 'pem'}).toString();
    expect(fingerprint).toBe(deviceFingerprint(pem));
    expect(page.facts()).toEqual([
      ['Name', 'phone'],
      ['Fingerprint of this phone’s key', fingerprint],
    ]);
    expect(readPendingDevice('phone')).toEqual({
      name: 'phone',
      publicKey: pem,
      device: {
        credentialId: CREDENTIAL.toString('base64url'),
        rpId: 'willcooley.github.io',
        origin: ORIGIN,
      },
    });
  });

  it('keeps no passkey for an agent', async () => {
    // Arrange
    const page = openPage('#add=phone', keyPair());
    await vi.waitFor(() => {
      expect(page.by('approve').hidden).toBe(false);
    });
    page.by('approve').click();
    await vi.waitFor(() => {
      expect(page.by('code').value).toMatch(/^lce1\./);
    });
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const error = thrownBy(() =>
      takeEnrollCode('phone', page.by('code').value)
    );

    // Assert
    expect(isLilCaddieError(error, 'E_HUMAN_ONLY')).toBe(true);
    expect(readPendingDevice('phone')).toBeNull();
  });

  it('keeps nothing for a code that is not whole', () => {
    // Act
    const error = thrownBy(() => takeEnrollCode('phone', 'lce1.e30.00000000'));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(readPendingDevice('phone')).toBeNull();
  });
});

describe('the page on the website', () => {
  it.each([
    ['approve.html', SIGNING_HTML],
    ['approve.css', SIGNING_STYLE],
    ['approve.js', SIGNING_SCRIPT],
  ])('is the committed site/%s', (file, text) => {
    // Act
    const committed = fs.readFileSync(
      fileURLToPath(new URL(`../../../../site/${file}`, import.meta.url)),
      'utf8'
    );

    // Assert
    expect(
      committed.replaceAll('\r\n', '\n') === text,
      `site/${file} is out of date. Run: pnpm --filter @lilcaddie/core build && pnpm --filter @lilcaddie/core site:approve`
    ).toBe(true);
  });
});
