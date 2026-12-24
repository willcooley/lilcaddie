import {generateKeyPairSync} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, thrownBy} from '@lilcaddie/testing';

import {
  ORIGINS_FILE,
  checkoutSigner,
  enrollOrigin,
  loadOrigins,
  originStanding,
  sealDigest,
} from './origin.js';
import {keyIdOf} from './signing.js';

// Linking, opening, writing and removing are stood in for by the real ones, so that one test can make any of them fail.
vi.mock('node:fs', async importOriginal => {
  const real = await importOriginal<typeof fs>();
  return {
    ...real,
    linkSync: vi.fn(real.linkSync),
    openSync: vi.fn(real.openSync),
    rmSync: vi.fn(real.rmSync),
    writeFileSync: vi.fn(real.writeFileSync),
  };
});

const KEY_FILE = 'checkout.key';
const DIGEST = 'a'.repeat(64);
const OTHER_DIGEST = 'b'.repeat(64);

let root: string;
/** The state folder of the checkout under test, where its key lives. */
let state: string;
/** The state folder of a second checkout. */
let otherState: string;
/** A project's `.lilcaddie` folder. */
let project: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-origin-'));
  state = path.join(root, 'state');
  otherState = path.join(root, 'other-state');
  project = path.join(root, 'project');
  for (const folder of [state, otherState, project]) fs.mkdirSync(folder);
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-03-01T10:00:00.000Z');
});

afterEach(() => {
  vi.mocked(fs.linkSync).mockReset();
  vi.mocked(fs.openSync).mockReset();
  vi.mocked(fs.rmSync).mockReset();
  vi.mocked(fs.writeFileSync).mockReset();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const keyFile = (): string => path.join(state, KEY_FILE);
const originsFile = (): string => path.join(project, ORIGINS_FILE);

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '';
}

function hintOf(error: unknown): string {
  return isLilCaddieError(error) ? (error.hint ?? '') : '';
}

/** What the file system throws: an error with its code. */
function fileError(code: string): Error {
  return Object.assign(new Error(`${code}: the operation failed`), {code});
}

/** A key pair that is not Ed25519, as PEM text. */
function p256(): {readonly publicKey: string; readonly privateKey: string} {
  return generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    publicKeyEncoding: {type: 'spki', format: 'pem'},
    privateKeyEncoding: {type: 'pkcs8', format: 'pem'},
  });
}

/** The line of a PEM text that holds the start of its key. */
function bodyOf(pem: string): string {
  return pem.split('\n')[1] ?? '';
}

describe('a checkout’s key', () => {
  it('is made on first use, and names the same checkout on a second call', () => {
    // Arrange
    const first = checkoutSigner(state);

    // Act
    const second = checkoutSigner(state);

    // Assert
    expect(first.checkout).toMatch(/^[0-9a-f]{16,64}$/);
    expect(second.checkout).toBe(first.checkout);
    expect(second.publicKey).toBe(first.publicKey);
  });

  it('leaves no temporary file beside it once it is made', () => {
    // Act
    checkoutSigner(state);

    // Assert
    expect(fs.readdirSync(state)).toEqual(['checkout.key']);
  });

  it('is refused when its file holds something other than a key, without repeating what the file holds', () => {
    // Arrange
    fs.writeFileSync(keyFile(), 'not a key: MARK-7f3a9c\n');

    // Act
    const refused = thrownBy(() => checkoutSigner(state));

    // Assert
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(messageOf(refused)).not.toContain('MARK-7f3a9c');
    expect(hintOf(refused)).not.toContain('MARK-7f3a9c');
    expect(fs.readFileSync(keyFile(), 'utf8')).toBe('not a key: MARK-7f3a9c\n');
  });

  it('is refused when its file holds a private key that is not Ed25519, without repeating the key', () => {
    // Arrange
    const {privateKey} = p256();
    fs.writeFileSync(keyFile(), privateKey);

    // Act
    const refused = thrownBy(() => checkoutSigner(state));

    // Assert
    expect(bodyOf(privateKey)).toMatch(/^[A-Za-z0-9+/=]{16,}$/);
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(messageOf(refused)).not.toContain(bodyOf(privateKey));
    expect(hintOf(refused)).not.toContain(bodyOf(privateKey));
    expect(fs.readFileSync(keyFile(), 'utf8')).toBe(privateKey);
  });

  it('is refused when its file is empty, saying it may still be being written, and the file is left', () => {
    // Arrange
    fs.writeFileSync(keyFile(), '');

    // Act
    const refused = thrownBy(() => checkoutSigner(state));

    // Assert
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(hintOf(refused)).toContain('still being written');
    expect(fs.readdirSync(state)).toEqual(['checkout.key']);
    expect(fs.readFileSync(keyFile(), 'utf8')).toBe('');
  });

  it.each(['EPERM', 'ENOTSUP'])(
    'is still made where a hard link cannot be, failing with %s',
    code => {
      // Arrange
      vi.mocked(fs.linkSync).mockImplementation(() => {
        throw fileError(code);
      });

      // Act
      const signer = checkoutSigner(state);

      // Assert
      expect(signer.checkout).toMatch(/^[0-9a-f]{16}$/);
      expect(fs.readdirSync(state)).toEqual(['checkout.key']);
      expect(checkoutSigner(state).checkout).toBe(signer.checkout);
    }
  );

  it('is the one another process made first, and no temporary file is left', () => {
    // Arrange
    const theirs = generateKeyPairSync('ed25519');
    vi.mocked(fs.linkSync).mockImplementation(() => {
      fs.writeFileSync(
        keyFile(),
        theirs.privateKey.export({type: 'pkcs8', format: 'pem'})
      );
      throw fileError('EEXIST');
    });

    // Act
    const signer = checkoutSigner(state);

    // Assert
    expect(signer.checkout).toBe(keyIdOf(theirs.publicKey));
    expect(signer.publicKey).toBe(
      theirs.publicKey.export({type: 'spki', format: 'pem'})
    );
    expect(fs.readdirSync(state)).toEqual(['checkout.key']);
  });

  it('is refused as a store failure where it cannot be written, and nothing new is left', () => {
    // Arrange
    const notAFolder = path.join(root, 'not-a-folder');
    fs.writeFileSync(notAFolder, 'a file where the state folder would be\n');
    const before = fs.readdirSync(root).sort();

    // Act
    const refused = thrownBy(() => checkoutSigner(notAFolder));

    // Assert
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(fs.readdirSync(root).sort()).toEqual(before);
    expect(fs.readFileSync(notAFolder, 'utf8')).toBe(
      'a file where the state folder would be\n'
    );
    expect(fs.readdirSync(state)).toEqual([]);
  });

  it('is refused as a store failure naming the temporary file, where that file cannot be removed', async () => {
    // Arrange
    const real = await vi.importActual<typeof fs>('node:fs');
    const kept: string[] = [];
    vi.mocked(fs.rmSync).mockImplementation((target, options) => {
      if (typeof target === 'string' && target.endsWith('.tmp')) {
        kept.push(target);
        throw fileError('EBUSY');
      }
      real.rmSync(target, options);
    });

    // Act
    const refused = thrownBy(() => checkoutSigner(state));

    // Assert
    const [temporary] = kept;
    expect(kept).toHaveLength(1);
    expect(path.dirname(temporary ?? '')).toBe(state);
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(`${messageOf(refused)}\n${hintOf(refused)}`).toContain(temporary);
  });

  it('is refused as a store failure where no hard link can be made and its file cannot be written whole, and the folder is left empty', async () => {
    // Arrange
    const real = await vi.importActual<typeof fs>('node:fs');
    vi.mocked(fs.linkSync).mockImplementation(() => {
      throw fileError('EPERM');
    });
    vi.mocked(fs.writeFileSync).mockImplementation((target, data, options) => {
      // The key file is written through its descriptor, the temporary file by its path.
      if (typeof target === 'number') throw fileError('ENOSPC');
      real.writeFileSync(target, data, options);
    });

    // Act
    const refused = thrownBy(() => checkoutSigner(state));

    // Assert
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(fs.readdirSync(state)).toEqual([]);
  });

  it('is the one another process made before its file could be created, where no hard link can be made', async () => {
    // Arrange
    const real = await vi.importActual<typeof fs>('node:fs');
    const theirs = generateKeyPairSync('ed25519');
    vi.mocked(fs.linkSync).mockImplementation(() => {
      throw fileError('EPERM');
    });
    vi.mocked(fs.openSync).mockImplementation((target, flags, mode) => {
      if (target === keyFile() && flags === 'wx') {
        real.writeFileSync(
          keyFile(),
          theirs.privateKey.export({type: 'pkcs8', format: 'pem'})
        );
        throw fileError('EEXIST');
      }
      return real.openSync(target, flags, mode);
    });

    // Act
    const signer = checkoutSigner(state);

    // Assert
    expect(signer.checkout).toBe(keyIdOf(theirs.publicKey));
    expect(signer.publicKey).toBe(
      theirs.publicKey.export({type: 'spki', format: 'pem'})
    );
    expect(fs.readdirSync(state)).toEqual(['checkout.key']);
  });

  it('is refused as a store failure where its temporary file cannot be written, and the folder is left empty', async () => {
    // Arrange
    const real = await vi.importActual<typeof fs>('node:fs');
    vi.mocked(fs.writeFileSync).mockImplementation((target, data, options) => {
      if (typeof target === 'string' && target.endsWith('.tmp')) {
        // The disk fills part-way: the file is there, and holds only a part.
        real.writeFileSync(target, 'the start of a key\n', options);
        throw fileError('ENOSPC');
      }
      real.writeFileSync(target, data, options);
    });

    // Act
    const refused = thrownBy(() => checkoutSigner(state));

    // Assert
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(fs.readdirSync(state)).toEqual([]);
  });

  it('is refused as a store failure where no hard link can be made and its file may not be created, and the folder is left empty', async () => {
    // Arrange
    const real = await vi.importActual<typeof fs>('node:fs');
    vi.mocked(fs.linkSync).mockImplementation(() => {
      throw fileError('EPERM');
    });
    vi.mocked(fs.openSync).mockImplementation((target, flags, mode) => {
      if (target === keyFile() && flags === 'wx') throw fileError('EACCES');
      return real.openSync(target, flags, mode);
    });

    // Act
    const refused = thrownBy(() => checkoutSigner(state));

    // Assert
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(fs.readdirSync(state)).toEqual([]);
  });
});

describe('a seal', () => {
  it('is valid and unknown where the project knows no checkout', () => {
    // Arrange
    const seal = sealDigest(state, DIGEST);

    // Act
    const standing = originStanding(seal, DIGEST, []);

    // Assert
    expect(seal.checkout).toBe(checkoutSigner(state).checkout);
    expect(standing).toEqual({valid: true, known: null});
  });

  it('is known by the name its checkout was enrolled under', () => {
    // Arrange
    const seal = sealDigest(state, DIGEST);
    enrollOrigin(project, {
      name: 'laptop',
      publicKey: checkoutSigner(state).publicKey,
    });

    // Act
    const standing = originStanding(seal, DIGEST, loadOrigins(project));

    // Assert
    expect(standing).toEqual({valid: true, known: 'laptop'});
  });

  it('is not valid over another digest, though its checkout is enrolled', () => {
    // Arrange
    const seal = sealDigest(state, DIGEST);
    enrollOrigin(project, {
      name: 'laptop',
      publicKey: checkoutSigner(state).publicKey,
    });

    // Act
    const standing = originStanding(seal, OTHER_DIGEST, loadOrigins(project));

    // Assert
    expect(standing).toEqual({valid: false, known: null});
  });

  it('is not valid when the checkout it names is not its key’s', () => {
    // Arrange
    const seal = sealDigest(state, DIGEST);
    enrollOrigin(project, {
      name: 'laptop',
      publicKey: checkoutSigner(state).publicKey,
    });
    const renamed = {...seal, checkout: checkoutSigner(otherState).checkout};

    // Act
    const standing = originStanding(renamed, DIGEST, loadOrigins(project));

    // Assert
    expect(renamed.checkout).not.toBe(seal.checkout);
    expect(standing).toEqual({valid: false, known: null});
  });

  it('is not valid when another enrolled checkout’s key and id are put in place of its own', () => {
    // Arrange
    const seal = sealDigest(state, DIGEST);
    const other = checkoutSigner(otherState);
    enrollOrigin(project, {name: 'desktop', publicKey: other.publicKey});
    const swapped = {...seal, checkout: other.checkout, key: other.publicKey};

    // Act
    const standing = originStanding(swapped, DIGEST, loadOrigins(project));

    // Assert
    expect(standing).toEqual({valid: false, known: null});
  });

  it('is not valid when characters follow its signature’s base64', () => {
    // Arrange
    const seal = sealDigest(state, DIGEST);
    enrollOrigin(project, {
      name: 'laptop',
      publicKey: checkoutSigner(state).publicKey,
    });
    const padded = {...seal, value: `${seal.value}AAAA`};

    // Act
    const standing = originStanding(padded, DIGEST, loadOrigins(project));

    // Assert
    expect(seal.value).toMatch(/^[A-Za-z0-9+/]{86}==$/);
    expect(standing).toEqual({valid: false, known: null});
  });

  it('is not valid when its checkout’s key signed the digest alone', () => {
    // Arrange
    const signer = checkoutSigner(state);
    const bare = {
      checkout: signer.checkout,
      key: signer.publicKey,
      value: signer.sign(DIGEST),
    };

    // Act
    const standing = originStanding(bare, DIGEST, []);

    // Assert
    expect(bare.value).toMatch(/^[A-Za-z0-9+/]{86}==$/);
    expect(standing).toEqual({valid: false, known: null});
  });
});

describe('enrolling a checkout', () => {
  it('keeps it under its name, and says it was enrolled', () => {
    // Arrange
    const {publicKey} = checkoutSigner(state);

    // Act
    const enrolled = enrollOrigin(project, {name: 'laptop', publicKey});

    // Assert
    expect(enrolled).toBe(true);
    expect(loadOrigins(project).map(origin => origin.name)).toEqual(['laptop']);
  });

  it('stores the key as its checkout gives it, where it was passed with other line ends', () => {
    // Arrange
    const {publicKey} = checkoutSigner(state);
    const pasted = publicKey.replaceAll('\n', '\r\n');

    // Act
    enrollOrigin(project, {name: 'laptop', publicKey: pasted});

    // Assert
    expect(pasted).not.toBe(publicKey);
    expect(loadOrigins(project).map(origin => origin.key)).toEqual([publicKey]);
    expect(fs.readFileSync(originsFile(), 'utf8')).toContain(
      JSON.stringify(publicKey)
    );
    expect(fs.readFileSync(originsFile(), 'utf8')).not.toContain('\\r');
  });

  it('says a key already enrolled was not enrolled again, and leaves the file as it was', () => {
    // Arrange
    const {publicKey} = checkoutSigner(state);
    enrollOrigin(project, {name: 'laptop', publicKey});
    const before = fs.readFileSync(originsFile(), 'utf8');

    // Act
    const enrolled = enrollOrigin(project, {name: 'desktop', publicKey});

    // Assert
    expect(enrolled).toBe(false);
    expect(fs.readFileSync(originsFile(), 'utf8')).toBe(before);
  });

  it('refuses a name another checkout is enrolled under, and leaves the file as it was', () => {
    // Arrange
    enrollOrigin(project, {
      name: 'laptop',
      publicKey: checkoutSigner(state).publicKey,
    });
    const before = fs.readFileSync(originsFile(), 'utf8');
    const other = checkoutSigner(otherState);

    // Act
    const refused = thrownBy(() =>
      enrollOrigin(project, {name: 'laptop', publicKey: other.publicKey})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.readFileSync(originsFile(), 'utf8')).toBe(before);
  });

  it('refuses an empty name, and writes nothing', () => {
    // Arrange
    const {publicKey} = checkoutSigner(state);

    // Act
    const refused = thrownBy(() =>
      enrollOrigin(project, {name: '', publicKey})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.existsSync(originsFile())).toBe(false);
  });

  it('refuses a name with a control character in it, and writes nothing', () => {
    // Arrange
    const {publicKey} = checkoutSigner(state);

    // Act
    const refused = thrownBy(() =>
      enrollOrigin(project, {name: 'lap\u0007top', publicKey})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.existsSync(originsFile())).toBe(false);
  });

  it('refuses text that is not a key, and writes nothing', () => {
    // Act
    const refused = thrownBy(() =>
      enrollOrigin(project, {name: 'laptop', publicKey: 'not a key'})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.existsSync(originsFile())).toBe(false);
  });

  it('refuses a private key, and writes nothing', () => {
    // Arrange
    const {privateKey} = generateKeyPairSync('ed25519', {
      publicKeyEncoding: {type: 'spki', format: 'pem'},
      privateKeyEncoding: {type: 'pkcs8', format: 'pem'},
    });

    // Act
    const refused = thrownBy(() =>
      enrollOrigin(project, {name: 'laptop', publicKey: privateKey})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(messageOf(refused)).not.toContain(bodyOf(privateKey));
    expect(fs.existsSync(originsFile())).toBe(false);
  });

  it('refuses a public key with other text before it, and writes nothing', () => {
    // Arrange
    const {publicKey} = checkoutSigner(state);

    // Act
    const refused = thrownBy(() =>
      enrollOrigin(project, {
        name: 'laptop',
        publicKey: `junk line\n${publicKey}`,
      })
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.existsSync(originsFile())).toBe(false);
  });

  it('refuses an agent, and writes nothing', () => {
    // Arrange
    const {publicKey} = checkoutSigner(state);
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const refused = thrownBy(() =>
      enrollOrigin(project, {name: 'laptop', publicKey})
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_HUMAN_ONLY')).toBe(true);
    expect(fs.existsSync(originsFile())).toBe(false);
  });
});

describe('the checkouts a project knows', () => {
  it('are none where no file lists them', () => {
    // Act
    const origins = loadOrigins(project);

    // Assert
    expect(origins).toEqual([]);
  });

  it('are refused as a definition when the file is not JSON', () => {
    // Arrange
    fs.writeFileSync(originsFile(), '{"origins": [');

    // Act
    const refused = thrownBy(() => loadOrigins(project));

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_DEFINITION')).toBe(true);
  });

  it('are refused as a definition when the file is not a list of checkouts', () => {
    // Arrange
    fs.writeFileSync(originsFile(), '{"origins": "laptop"}');

    // Act
    const refused = thrownBy(() => loadOrigins(project));

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_DEFINITION')).toBe(true);
  });

  it('are refused as a definition when one’s key is not an Ed25519 public key', () => {
    // Arrange
    enrollOrigin(project, {
      name: 'laptop',
      publicKey: checkoutSigner(state).publicKey,
    });
    const written = fs.readFileSync(originsFile(), 'utf8');
    const stored = loadOrigins(project)[0]?.key ?? '';
    const edited = written.replace(
      JSON.stringify(stored),
      JSON.stringify(p256().publicKey)
    );
    fs.writeFileSync(originsFile(), edited);

    // Act
    const refused = thrownBy(() => loadOrigins(project));

    // Assert
    expect(edited).not.toBe(written);
    expect(isLilCaddieError(refused, 'E_INVALID_DEFINITION')).toBe(true);
    expect(messageOf(refused)).toContain('"laptop"');
  });

  it('are refused as a definition when two have one name', () => {
    // Arrange
    enrollOrigin(project, {
      name: 'laptop',
      publicKey: checkoutSigner(state).publicKey,
    });
    enrollOrigin(project, {
      name: 'desktop',
      publicKey: checkoutSigner(otherState).publicKey,
    });
    const written = fs.readFileSync(originsFile(), 'utf8');
    const edited = written.replace('"desktop"', '"laptop"');
    fs.writeFileSync(originsFile(), edited);

    // Act
    const refused = thrownBy(() => loadOrigins(project));

    // Assert
    expect(edited).not.toBe(written);
    expect(isLilCaddieError(refused, 'E_INVALID_DEFINITION')).toBe(true);
  });

  it('are not taken to be none when the file cannot be read for another reason than being absent', () => {
    // Arrange
    fs.mkdirSync(originsFile());

    // Act
    const refused = thrownBy(() => loadOrigins(project));

    // Assert
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
  });
});
