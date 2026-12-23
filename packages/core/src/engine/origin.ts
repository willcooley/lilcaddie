import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  verify as verifyBytes,
  type KeyObject,
} from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';
import {
  LilCaddieError,
  canonicalJson,
  errorChain,
  errorCode,
  isLilCaddieError,
  nowIso,
  stripBom,
  writeFileWhole,
} from '@lilcaddie/shared';
import {assertHuman} from './context.js';
import {
  NOT_ED25519_PUBLIC_KEY,
  keyIdOf,
  publicKeyOf,
  signWithKey,
} from './signing.js';

const CHECKOUT_KEY_FILE = 'checkout.key';
export const ORIGINS_FILE = 'origins.json';
const OWNER_ONLY = 0o600;
const OWNER_ONLY_DIRECTORY = 0o700;
const TEMPORARY_NAME_BYTES = 6;
/** What a seal's signed message says it seals, so the signature stands for nothing else. */
export type Sealed = {readonly seals: string} | {readonly type: string};
/** How the seal of a bundle names it. Every bundle sealed so far says this. */
export const SEALED_BUNDLE: Sealed = {seals: 'lilcaddie.bundle'};
const CONTROL_CHARACTER = /\p{Cc}/u;
const ONE_PUBLIC_KEY =
  /^\s*-----BEGIN PUBLIC KEY-----[A-Za-z0-9+/=\s]+-----END PUBLIC KEY-----\s*$/;
const PRIVATE_KEY_MARK = 'PRIVATE KEY';

/** What a sealed bundle carries. */
export const originSealSchema = z.strictObject({
  checkout: z.string().min(1),
  key: z.string().min(1),
  value: z.string().min(1),
});
export type OriginSeal = z.infer<typeof originSealSchema>;

const originNameSchema = z
  .string()
  .min(1)
  .refine(name => !CONTROL_CHARACTER.test(name), {
    error: 'A name holds no control character.',
  });
const knownOriginSchema = z.strictObject({
  name: originNameSchema,
  key: z.string().min(1),
  since: z.string().min(1),
});
const originsFileSchema = z.strictObject({
  $schema: z.string().optional(),
  origins: z
    .array(knownOriginSchema)
    .refine(
      origins =>
        new Set(origins.map(origin => origin.name)).size === origins.length,
      {error: 'Two checkouts have one name.'}
    )
    .default([]),
});
export type KnownOrigin = z.infer<typeof knownOriginSchema>;

export interface CheckoutSigner {
  readonly checkout: string;
  readonly publicKey: string;
  sign(message: string): string;
}

export interface OriginStanding {
  /** The seal's signature is canonical base64 and verifies for the digest, with the key it carries, and its id is that key's. */
  readonly valid: boolean;
  /** The name this project enrolled that key under, or null. Always null for a seal that is not valid. */
  readonly known: string | null;
}

function brokenKeyFile(file: string, cause?: unknown): LilCaddieError {
  return new LilCaddieError(
    `${file} does not hold this checkout's key (an Ed25519 private key).`,
    {
      code: 'E_STORE',
      hint: 'Delete it to have a new one made, then enroll the new key in every project that knew the old one: records this checkout seals from then on carry the new key.',
      cause,
    }
  );
}

function readCheckoutKey(file: string): KeyObject | null {
  let pem: string;
  try {
    pem = fs.readFileSync(file, 'utf8');
  } catch (error) {
    // No key has been made for this checkout yet.
    if (errorCode(error) === 'ENOENT') return null;
    throw new LilCaddieError(`This checkout's key at ${file} cannot be read.`, {
      code: 'E_STORE',
      hint: 'Check that the file is one this user may read.',
      cause: error,
    });
  }
  if (pem === '') {
    throw new LilCaddieError(`This checkout's key at ${file} is empty.`, {
      code: 'E_STORE',
      hint: 'It may be still being written: run the command again. Delete the file only if it stays empty; a new key is then made, to enroll in every project that knew the old one.',
    });
  }
  let key: KeyObject;
  try {
    key = createPrivateKey({key: pem, format: 'pem'});
  } catch (error) {
    throw brokenKeyFile(file, error);
  }
  if (key.asymmetricKeyType !== 'ed25519') throw brokenKeyFile(file);
  return key;
}

function keyNotWritten(file: string, cause?: unknown): LilCaddieError {
  return new LilCaddieError(
    `This checkout's key could not be written to ${file}.`,
    {
      code: 'E_STORE',
      hint: 'Check that the disk has room and the folder is one this user may write to, and run the command again. Nothing was kept.',
      cause,
    }
  );
}

/** Removes a file that may hold private key text. It is tried once: one that stays is named, for a person to delete. */
function removeKeyText(file: string): void {
  try {
    fs.rmSync(file, {force: true});
  } catch (error) {
    throw new LilCaddieError(`${file} could not be removed.`, {
      code: 'E_STORE',
      hint: "It may hold this checkout's private key, whole or in part, and nothing uses it. Delete it by hand, then run the command again.",
      cause: error,
    });
  }
}

/** Creates the key file and writes it, where no file is there; false where one is. A file that could not be written whole is removed. */
function createKeyFile(file: string, pem: string | Buffer): boolean {
  let descriptor: number;
  try {
    descriptor = fs.openSync(file, 'wx', OWNER_ONLY);
  } catch (error) {
    if (errorCode(error) === 'EEXIST') return false;
    throw error;
  }
  try {
    try {
      fs.writeFileSync(descriptor, pem);
    } finally {
      fs.closeSync(descriptor);
    }
  } catch (error) {
    removeKeyText(file);
    throw error;
  }
  return true;
}

/** Puts the key at `file` by way of `temporary`, which is left for the caller to remove; false where a key is already there. */
function placeKey(
  file: string,
  temporary: string,
  pem: string | Buffer
): boolean {
  fs.mkdirSync(path.dirname(file), {
    recursive: true,
    mode: OWNER_ONLY_DIRECTORY,
  });
  fs.writeFileSync(temporary, pem, {mode: OWNER_ONLY, flag: 'wx'});
  try {
    // A link, not a rename: it fails where a key is already there, and the key file is never seen part-written.
    fs.linkSync(temporary, file);
    return true;
  } catch (error) {
    if (errorCode(error) === 'EEXIST') return false;
    // This file system makes no hard link. The key file is created outright, still only where none is there; another process may see it part-written, and is told so.
    return createKeyFile(file, pem);
  }
}

function makeCheckoutKey(file: string): KeyObject {
  const found = readCheckoutKey(file);
  if (found !== null) return found;
  const {privateKey} = generateKeyPairSync('ed25519');
  const temporary = path.join(
    path.dirname(file),
    `.${CHECKOUT_KEY_FILE}.${randomBytes(TEMPORARY_NAME_BYTES).toString('hex')}.tmp`
  );
  let placed: boolean;
  try {
    placed = placeKey(
      file,
      temporary,
      privateKey.export({type: 'pkcs8', format: 'pem'})
    );
  } catch (error) {
    if (isLilCaddieError(error)) throw error;
    throw keyNotWritten(file, error);
  } finally {
    // A temporary file that stays is the failure reported, whatever else happened: it holds a private key.
    removeKeyText(temporary);
  }
  if (placed) return privateKey;
  // Another process made the key first: this checkout has one key, theirs. It is read once, not waited for.
  const theirs = readCheckoutKey(file);
  if (theirs === null) throw keyNotWritten(file);
  return theirs;
}

function publicKeyText(key: KeyObject): string {
  return String(key.export({type: 'spki', format: 'pem'}));
}

function sealedMessage(digest: string, sealed: Sealed): string {
  return canonicalJson({...sealed, digest});
}

/** Reads the key of the checkout whose state folder is `stateDirectory`, making the folder and the key on first use. */
export function checkoutSigner(stateDirectory: string): CheckoutSigner {
  const privateKey = makeCheckoutKey(
    path.join(stateDirectory, CHECKOUT_KEY_FILE)
  );
  const publicKey = createPublicKey(privateKey);
  return {
    checkout: keyIdOf(publicKey),
    publicKey: publicKeyText(publicKey),
    sign: message => signWithKey(privateKey, message),
  };
}

export function sealDigest(
  stateDirectory: string,
  digest: string,
  sealed: Sealed = SEALED_BUNDLE
): OriginSeal {
  const signer = checkoutSigner(stateDirectory);
  return {
    checkout: signer.checkout,
    key: signer.publicKey,
    value: signer.sign(sealedMessage(digest, sealed)),
  };
}

function sameKey(left: KeyObject, right: KeyObject): boolean {
  return left
    .export({type: 'spki', format: 'der'})
    .equals(right.export({type: 'spki', format: 'der'}));
}

function originOf(
  key: KeyObject,
  origins: readonly KnownOrigin[]
): KnownOrigin | undefined {
  return origins.find(origin => {
    const enrolled = publicKeyOf(origin.key);
    return enrolled !== null && sameKey(enrolled, key);
  });
}

/** `directory` is the project's `.lilcaddie` folder. No file means no known checkouts. */
export function loadOrigins(directory: string): KnownOrigin[] {
  const label = `.lilcaddie/${ORIGINS_FILE}`;
  let text: string;
  try {
    text = fs.readFileSync(path.join(directory, ORIGINS_FILE), 'utf8');
  } catch (error) {
    // No checkout has been enrolled in this project.
    if (errorCode(error) === 'ENOENT') return [];
    throw new LilCaddieError(`${label} cannot be read.`, {
      code: 'E_STORE',
      hint: 'Check that it is a file this user may read. No checkout is taken as known until it can be.',
      cause: error,
    });
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(text));
  } catch (error) {
    throw new LilCaddieError(`${label}: is not valid JSON.`, {
      code: 'E_INVALID_DEFINITION',
      hint: `Fix the syntax (${errorChain(error)}), or take the file away and enroll each checkout again.`,
      cause: error,
    });
  }
  const parsed = originsFileSchema.safeParse(json);
  if (!parsed.success) {
    throw new LilCaddieError(
      `${label}: is invalid.\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'It is {"origins": [{"name": "...", "key": "<public key>", "since": "<timestamp>"}]}, each name used once and holding no control character. Enrolling a checkout writes it.',
      }
    );
  }
  for (const origin of parsed.data.origins) {
    if (publicKeyOf(origin.key) === null) {
      throw new LilCaddieError(
        `${label}: the key of "${origin.name}" ${NOT_ED25519_PUBLIC_KEY}.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: 'Paste the public key that checkout gives as its own, whole, or take the entry out and enroll the checkout again.',
        }
      );
    }
  }
  return parsed.data.origins;
}

/** Adds a checkout to the ones this project knows; false when that key is already enrolled. */
export function enrollOrigin(
  directory: string,
  origin: {readonly name: string; readonly publicKey: string}
): boolean {
  assertHuman('enroll a checkout');
  if (origin.publicKey.includes(PRIVATE_KEY_MARK)) {
    throw new LilCaddieError('That holds a private key.', {
      code: 'E_INVALID_INPUT',
      hint: 'A private key never leaves its checkout. Pass the public key `lilcaddie bundle origin` prints there. Nothing was written.',
    });
  }
  const key = ONE_PUBLIC_KEY.test(origin.publicKey)
    ? publicKeyOf(origin.publicKey)
    : null;
  if (key === null) {
    throw new LilCaddieError(`That ${NOT_ED25519_PUBLIC_KEY}.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Pass the public key `lilcaddie bundle origin` prints in the other checkout, whole and with nothing beside it.',
    });
  }
  const name = originNameSchema.safeParse(origin.name);
  if (!name.success) {
    throw new LilCaddieError(
      'A checkout is enrolled under a name with no control character in it.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Give it one: what a record it sealed is said to come from.',
      }
    );
  }
  const enrolled = loadOrigins(directory);
  if (originOf(key, enrolled) !== undefined) return false;
  if (enrolled.some(existing => existing.name === name.data)) {
    throw new LilCaddieError(
      `"${name.data}" is already a checkout this project knows.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Give this checkout a name of its own: what a record it sealed is said to come from.',
      }
    );
  }
  const next: KnownOrigin[] = [
    ...enrolled,
    {name: name.data, key: publicKeyText(key), since: nowIso()},
  ];
  try {
    writeFileWhole(
      path.join(directory, ORIGINS_FILE),
      `${JSON.stringify({origins: next}, null, 2)}\n`
    );
  } catch (error) {
    throw new LilCaddieError(
      `The checkouts this project knows could not be written to .lilcaddie/${ORIGINS_FILE}.`,
      {
        code: 'E_STORE',
        hint: 'Check that the folder is one this user may write to, and enroll the checkout again. The file was left as it was.',
        cause: error,
      }
    );
  }
  return true;
}

/** Whether `signature` is what `key` signs to seal `digest` as what `sealed` names. */
export function isSealOf(
  key: KeyObject,
  signature: Buffer,
  digest: string,
  sealed: Sealed
): boolean {
  return verifyBytes(
    null,
    Buffer.from(sealedMessage(digest, sealed), 'utf8'),
    key,
    signature
  );
}

/** How a seal stands against a digest and the known checkouts. */
export function originStanding(
  seal: OriginSeal,
  digest: string,
  origins: readonly KnownOrigin[],
  sealed: Sealed = SEALED_BUNDLE
): OriginStanding {
  const key = publicKeyOf(seal.key);
  const signature = Buffer.from(seal.value, 'base64');
  const valid =
    key !== null &&
    keyIdOf(key) === seal.checkout &&
    signature.toString('base64') === seal.value &&
    isSealOf(key, signature, digest, sealed);
  return {
    valid,
    known: valid ? (originOf(key, origins)?.name ?? null) : null,
  };
}
