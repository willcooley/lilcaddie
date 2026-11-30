/**
 * Signatures on what only a person may do: approving, rejecting, breaking
 * glass and re-pinning.
 *
 * Without one, the ledger records who acted as a name the caller supplied.
 * With one, the event carries an Ed25519 signature over what was done and
 * over the hash of the event before it, so it cannot be forged without the
 * key, altered, or copied to another place in the chain.
 *
 * WHAT THIS PROVES, AND DOES NOT. The private key is a file under the user's
 * home directory, which any process running as that user can read, and an
 * agent with a shell is such a process.
 *
 *   With a passphrase, the file is encrypted. Reading it is not enough: a
 *   signature shows the action was made by someone who typed the passphrase.
 *   The passphrase is asked for at a terminal and taken from nowhere else:
 *   there is no variable or flag for it, because an agent could set one.
 *   What is left is an agent that watches the person type, or replaces the
 *   program they type into. Keeping that out needs the agent kept off the
 *   machine: `looprig sandbox run`.
 *
 *   Without a passphrase, a signature shows only that the key was used, by
 *   anything able to read it. It still makes a forgery by anyone without
 *   the key impossible. It does not prove a person was present.
 *
 * Signing is opt-in: with no key, actions are recorded unsigned, as before.
 * Verification trusts only the public keys enrolled in
 * `.looprig/approvers.json`, which is in git and so reviewed like code.
 *
 * FAILURE DIRECTION: CLOSED. A key that exists and cannot be used stops the
 * action; it is never quietly recorded unsigned.
 */
import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  scryptSync,
  sign as signBytes,
  verify as verifyBytes,
  type KeyObject,
} from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';
import {
  ENV,
  GENESIS_HASH,
  LooprigError,
  canonicalJson,
  errorChain,
  nowIso,
  readEnv,
  sha256,
  stripBom,
  userDirectory,
  type RunId,
} from '@looprig/shared';
import {
  ledgerTip,
  type EventKind,
  type EventPayload,
  type LedgerEvent,
} from '../store/ledger.js';
import {type Tx} from '../store/store.js';
import {assertHuman, emit, type EngineContext} from './context.js';

const PRIVATE_KEY_FILE = 'approver.key';
/**
 * What a PEM private key encrypted the older way says on its first line:
 * PKCS#8's own encryption, whose key derivation is cheap to guess against.
 * Such a key is still read; none is written that way any more.
 */
const ENCRYPTED_MARK = 'ENCRYPTED PRIVATE KEY';
const PUBLIC_KEY_FILE = 'approver.pub';
/** The file, in the project directory, that lists whose signatures count. */
export const APPROVERS_FILE = 'approvers.json';

/** Something that can sign as one enrolled key. */
export interface Signer {
  /** Short, stable name of the key: the start of its public key's hash. */
  readonly keyId: string;
  /** Signs `message`, returning the signature as base64. */
  sign(message: string): string;
}

/** A signature as it is stored in an event's payload. */
export const signatureSchema = z.object({
  key: z.string(),
  /** The hash of the event before the signed one: its place in the chain. */
  after: z.string(),
  value: z.string(),
});
export type EventSignature = z.infer<typeof signatureSchema>;

const approverSchema = z.strictObject({
  name: z.string().min(1),
  /** The public key, PEM. */
  key: z.string().min(1),
  /** From when this key's signature is required and accepted. */
  since: z.string().min(1),
});
const approversFileSchema = z.strictObject({
  $schema: z.string().optional(),
  approvers: z.array(approverSchema).default([]),
});
export type Approver = z.infer<typeof approverSchema>;

/** Where signing keys are kept: `LOOPRIG_KEYS`, or `~/.looprig/keys`. */
export function keysDirectory(): string {
  return readEnv(ENV.keys) ?? path.join(userDirectory(), 'keys');
}

/** The short id of a public key: the first 16 hex of its DER's SHA-256. */
export function keyIdOf(publicKey: KeyObject): string {
  return sha256(publicKey.export({type: 'spki', format: 'der'})).slice(0, 16);
}

/**
 * Parses a PEM public key and returns its id, or null if it is not one.
 * Enrolled keys are text from a file anyone may edit, so they are parsed.
 */
export function publicKeyOf(pem: string): KeyObject | null {
  try {
    const key = createPublicKey(pem);
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    // Not a public key at all.
    return null;
  }
}

/** The private key file's text, or null when this user has no key. */
function readPrivateKeyFile(): {file: string; pem: string} | null {
  const file = path.join(keysDirectory(), PRIVATE_KEY_FILE);
  try {
    return {file, pem: fs.readFileSync(file, 'utf8')};
  } catch {
    // No key file: this user does not sign.
    return null;
  }
}

/**
 * Whether this user's signing key is protected by a passphrase, so that
 * using it takes something a process that can read the file does not have.
 * False when there is no key.
 */
export function signingKeyLocked(): boolean {
  const key = readPrivateKeyFile();
  return key !== null && isLocked(key.pem);
}

/**
 * Reads a private key from its file's text.
 *
 * @throws LooprigError `E_INVALID_INPUT` if it needs a passphrase that was
 *     not given or is wrong, or is not a key at all.
 */
function unlock(
  key: {readonly file: string; readonly pem: string},
  passphrase: string | undefined
): KeyObject {
  const locked = isLocked(key.pem);
  if (locked && passphrase === undefined) {
    throw new LooprigError(
      `The signing key at ${key.file} is protected by a passphrase, and there is nobody here to type it.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A person must run this command themselves, at a terminal: looprig asks for the passphrase there. It cannot be passed any other way.',
      }
    );
  }
  try {
    // A key protected before scrypt was used is still read as it was
    // written; `looprig key protect` writes it again as it is written now.
    return key.pem.includes(WRAPPED_HEADER) && passphrase !== undefined
      ? unwrapKey(key.pem, passphrase)
      : createPrivateKey({key: key.pem, format: 'pem', passphrase});
  } catch (error) {
    throw new LooprigError(
      locked
        ? `That is not the passphrase of the signing key at ${key.file}.`
        : `The signing key at ${key.file} cannot be read.`,
      {
        code: 'E_INVALID_INPUT',
        hint: locked
          ? 'Run the command again and type the passphrase the key was given. Nothing was recorded.'
          : 'Restore it from a backup, or delete it and create a new one with `looprig key init`, then enroll the new one.',
        cause: error,
      }
    );
  }
}

/**
 * How a passphrase is turned into the key a private key is encrypted under:
 * scrypt, at a cost that makes each guess take a good part of a second and
 * over a hundred megabytes. The file is readable by anything that runs as
 * the person, an agent included, so what protects the key is how much each
 * guess at the passphrase costs. The parameters are stored with the key, so
 * they can be raised without orphaning keys made before.
 */
const SCRYPT = {n: 2 ** 17, r: 8, p: 1} as const;
/** scrypt needs about 128 * n * r bytes; this leaves it room. */
const SCRYPT_MAX_MEMORY = 256 * 1024 * 1024;
const WRAPPING_CIPHER = 'aes-256-gcm';
const WRAPPING_KEY_BYTES = 32;
const SALT_BYTES = 16;
const NONCE_BYTES = 12;
/** The first line of a key file encrypted as above. */
const WRAPPED_HEADER = '-----BEGIN LOOPRIG ENCRYPTED KEY-----';
const WRAPPED_FOOTER = '-----END LOOPRIG ENCRYPTED KEY-----';
const BASE64_LINE_CHARS = 64;

const wrappedKeySchema = z.strictObject({
  v: z.literal(1),
  kdf: z.literal('scrypt'),
  n: z.number().int().positive(),
  r: z.number().int().positive(),
  p: z.number().int().positive(),
  salt: z.string(),
  nonce: z.string(),
  tag: z.string(),
  data: z.string(),
});

/** Whether a key file's text is one that needs a passphrase to use. */
function isLocked(pem: string): boolean {
  return pem.includes(WRAPPED_HEADER) || pem.includes(ENCRYPTED_MARK);
}

/** The key a passphrase gives, for encrypting or decrypting a private key. */
function wrappingKey(
  passphrase: string,
  salt: Buffer,
  cost: {readonly n: number; readonly r: number; readonly p: number}
): Buffer {
  return scryptSync(passphrase, salt, WRAPPING_KEY_BYTES, {
    N: cost.n,
    r: cost.r,
    p: cost.p,
    maxmem: SCRYPT_MAX_MEMORY,
  });
}

/** The text a private key is stored as, encrypted when given a passphrase. */
function storedKey(
  privateKey: KeyObject,
  passphrase: string | undefined
): string | Buffer {
  if (passphrase === undefined) {
    return privateKey.export({type: 'pkcs8', format: 'pem'});
  }
  const salt = randomBytes(SALT_BYTES);
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(
    WRAPPING_CIPHER,
    wrappingKey(passphrase, salt, SCRYPT),
    nonce
  );
  const data = Buffer.concat([
    cipher.update(privateKey.export({type: 'pkcs8', format: 'der'})),
    cipher.final(),
  ]);
  const body = Buffer.from(
    JSON.stringify({
      v: 1,
      kdf: 'scrypt',
      ...SCRYPT,
      salt: salt.toString('base64'),
      nonce: nonce.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      data: data.toString('base64'),
    } satisfies z.infer<typeof wrappedKeySchema>),
    'utf8'
  ).toString('base64');
  const lines: string[] = [];
  for (let at = 0; at < body.length; at += BASE64_LINE_CHARS) {
    lines.push(body.slice(at, at + BASE64_LINE_CHARS));
  }
  return `${WRAPPED_HEADER}\n${lines.join('\n')}\n${WRAPPED_FOOTER}\n`;
}

/**
 * Reads a private key from a file encrypted by {@link storedKey}.
 *
 * @throws Error when the passphrase is wrong (the cipher says the text was
 *     not made with this key) or the file is not such a file.
 */
function unwrapKey(pem: string, passphrase: string): KeyObject {
  const body = pem
    .replace(WRAPPED_HEADER, '')
    .replace(WRAPPED_FOOTER, '')
    .replace(/\s+/g, '');
  const wrapped = wrappedKeySchema.parse(
    JSON.parse(Buffer.from(body, 'base64').toString('utf8')) as unknown
  );
  const decipher = createDecipheriv(
    WRAPPING_CIPHER,
    wrappingKey(passphrase, Buffer.from(wrapped.salt, 'base64'), wrapped),
    Buffer.from(wrapped.nonce, 'base64')
  );
  decipher.setAuthTag(Buffer.from(wrapped.tag, 'base64'));
  const der = Buffer.concat([
    decipher.update(Buffer.from(wrapped.data, 'base64')),
    decipher.final(),
  ]);
  return createPrivateKey({key: der, format: 'der', type: 'pkcs8'});
}

/**
 * Loads this user's signing key.
 *
 * @param passphrase What the person typed, for a key that has one.
 * @returns null when the user has no key: signing is opt-in.
 * @throws LooprigError `E_INVALID_INPUT` if a key file exists and cannot be
 *     used: it is not a key, or it needs a passphrase that was not given or
 *     is wrong. An action is then refused rather than recorded unsigned.
 */
export function loadSigner(passphrase?: string): Signer | null {
  const key = readPrivateKeyFile();
  if (key === null) return null;
  const privateKey = unlock(key, passphrase);
  const keyId = keyIdOf(createPublicKey(privateKey));
  return {
    keyId,
    sign: message =>
      signBytes(null, Buffer.from(message, 'utf8'), privateKey).toString(
        'base64'
      ),
  };
}

/**
 * Creates this user's signing key. The private key never leaves the keys
 * directory; the public key is returned to be enrolled.
 *
 * @param options.passphrase Encrypts the key, so that reading the file is
 *     not enough to sign with it. Omitted: the key is stored as it is.
 * @throws LooprigError `E_INVALID_INPUT` if a key already exists: replacing
 *     one silently would orphan every signature made with it.
 */
export function createSigningKey(
  options: {readonly passphrase?: string | undefined} = {}
): {
  keyId: string;
  publicKey: string;
  file: string;
  locked: boolean;
} {
  assertHuman('create a signing key');
  const passphrase = usablePassphrase(options.passphrase);
  const directory = keysDirectory();
  const file = path.join(directory, PRIVATE_KEY_FILE);
  if (fs.existsSync(file)) {
    throw new LooprigError(`A signing key already exists at ${file}.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Use it: `looprig key show` prints its public key. To replace it, move the old file away first; signatures made with it stay valid while its public key stays enrolled.',
    });
  }
  const pair = generateKeyPairSync('ed25519');
  const publicKey = pair.publicKey.export({type: 'spki', format: 'pem'});
  fs.mkdirSync(directory, {recursive: true, mode: 0o700});
  // Owner-only where the file system has such a thing; Windows ignores it.
  fs.writeFileSync(file, storedKey(pair.privateKey, passphrase), {
    mode: 0o600,
  });
  fs.writeFileSync(path.join(directory, PUBLIC_KEY_FILE), publicKey);
  return {
    keyId: keyIdOf(pair.publicKey),
    publicKey: String(publicKey),
    file,
    locked: passphrase !== undefined,
  };
}

/** Shortest passphrase accepted. Shorter is guessable by trying. */
export const MIN_PASSPHRASE_CHARS = 8;

/**
 * A passphrase fit to protect a key, or undefined when none was given.
 *
 * @throws LooprigError `E_INVALID_INPUT` for one too short to protect it.
 */
function usablePassphrase(passphrase: string | undefined): string | undefined {
  if (passphrase === undefined) return undefined;
  if (passphrase.length < MIN_PASSPHRASE_CHARS) {
    throw new LooprigError(
      `A passphrase must be at least ${MIN_PASSPHRASE_CHARS} characters.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Choose a longer one. Several words you will remember do well.',
      }
    );
  }
  return passphrase;
}

/**
 * Gives this user's signing key a passphrase, or changes the one it has. The
 * key itself is unchanged, so signatures already made with it still verify
 * and it stays enrolled wherever it was.
 *
 * @param current The passphrase the key has now; omitted if it has none.
 * @throws LooprigError `E_INVALID_INPUT` if there is no key, `current` is
 *     wrong, or `next` is too short.
 */
export function protectSigningKey(
  next: string,
  current?: string
): {keyId: string; file: string} {
  assertHuman('change the passphrase of a signing key');
  const key = readPrivateKeyFile();
  if (key === null) {
    throw new LooprigError('You have no signing key to protect.', {
      code: 'E_INVALID_INPUT',
      hint: 'Create one with `looprig key init`.',
    });
  }
  const privateKey = unlock(key, current);
  const passphrase = usablePassphrase(next);
  fs.writeFileSync(key.file, storedKey(privateKey, passphrase), {mode: 0o600});
  return {keyId: keyIdOf(createPublicKey(privateKey)), file: key.file};
}

/** This user's public key, or null when they have no key. */
export function readPublicKey(): {keyId: string; publicKey: string} | null {
  let pem: string;
  try {
    pem = fs.readFileSync(path.join(keysDirectory(), PUBLIC_KEY_FILE), 'utf8');
  } catch {
    // No key was created here.
    return null;
  }
  const key = publicKeyOf(pem);
  return key === null ? null : {keyId: keyIdOf(key), publicKey: pem};
}

/**
 * Reads the approvers a project enrolls. No file means none.
 *
 * @param directory The project directory (`<root>/.looprig`).
 * @throws LooprigError `E_INVALID_DEFINITION` for a file that is malformed
 *     or lists something that is not an Ed25519 public key.
 */
export function loadApprovers(directory: string): Approver[] {
  const file = path.join(directory, APPROVERS_FILE);
  const label = `.looprig/${APPROVERS_FILE}`;
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    // No file: nobody is enrolled, and nothing is required to be signed.
    return [];
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(text));
  } catch (error) {
    throw new LooprigError(`${label}: is not valid JSON.`, {
      code: 'E_INVALID_DEFINITION',
      hint: `Fix the syntax (${errorChain(error)}), or enroll again with \`looprig key enroll\`.`,
      cause: error,
    });
  }
  const parsed = approversFileSchema.safeParse(json);
  if (!parsed.success) {
    throw new LooprigError(
      `${label}: is invalid.\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'It is {"approvers": [{"name": "...", "key": "<public key>", "since": "<timestamp>"}]}. `looprig key enroll` writes it.',
      }
    );
  }
  for (const approver of parsed.data.approvers) {
    if (publicKeyOf(approver.key) === null) {
      throw new LooprigError(
        `${label}: the key of "${approver.name}" is not an Ed25519 public key.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: 'Paste the key `looprig key show` prints, whole, or enroll it with `looprig key enroll`.',
        }
      );
    }
  }
  return parsed.data.approvers;
}

/**
 * Enrolls a public key as an approver of the project, from now on. A key
 * already enrolled keeps its entry and its date.
 *
 * @param directory The project directory (`<root>/.looprig`).
 * @returns whether the file was changed.
 */
export function enrollApprover(
  directory: string,
  approver: {readonly name: string; readonly publicKey: string}
): boolean {
  assertHuman('enroll an approver');
  const key = publicKeyOf(approver.publicKey);
  if (key === null) {
    throw new LooprigError('That is not an Ed25519 public key.', {
      code: 'E_INVALID_INPUT',
      hint: 'Pass the key `looprig key show` prints.',
    });
  }
  const enrolled = loadApprovers(directory);
  const id = keyIdOf(key);
  const already = enrolled.some(existing => {
    const existingKey = publicKeyOf(existing.key);
    return existingKey !== null && keyIdOf(existingKey) === id;
  });
  if (already) return false;
  const next = [
    ...enrolled,
    {name: approver.name, key: approver.publicKey.trim(), since: nowIso()},
  ];
  fs.writeFileSync(
    path.join(directory, APPROVERS_FILE),
    `${JSON.stringify({approvers: next}, null, 2)}\n`
  );
  return true;
}

/** The exact text a signature is made over. */
function signedMessage(
  kind: string,
  runId: string | null,
  payload: EventPayload,
  after: string
): string {
  return canonicalJson({kind, run_id: runId, payload, after});
}

/**
 * Appends the event for something only a person may do, signed if this user
 * has a key. The signature covers the action and the hash of the event
 * before it, so it holds for this event in this place and no other.
 */
export function emitHuman(
  ctx: EngineContext,
  tx: Tx,
  kind: EventKind,
  payload: EventPayload,
  runId: RunId | null
): LedgerEvent {
  const signer = ctx.signer();
  if (signer === null) {
    // Where the project enrolls approvers, an unsigned action would be
    // recorded only to be refused by every gate that reads it. Refuse now,
    // and say what is missing, rather than record what cannot count.
    if (ctx.approvers.length > 0) {
      throw new LooprigError(
        `This project accepts only signed actions, and no signing key was found in ${keysDirectory()}.`,
        {
          code: 'E_HUMAN_ONLY',
          hint: 'Run the command as the person whose key is enrolled, at their own terminal. A person without a key creates one with `looprig key init` and is enrolled with `looprig key enroll`. Nothing was recorded.',
        }
      );
    }
    return emit(ctx, tx, kind, payload, runId);
  }
  const after = ledgerTip(tx)?.hash ?? GENESIS_HASH;
  const signature: EventSignature = {
    key: signer.keyId,
    after,
    value: signer.sign(signedMessage(kind, runId, payload, after)),
  };
  return emit(ctx, tx, kind, {...payload, signature}, runId);
}

/** Why an event's signature does not hold, or null when it does. */
export function signatureProblem(
  event: {
    readonly kind: string;
    readonly runId: string | null;
    readonly payload: EventPayload;
    readonly prevHash: string;
    readonly createdAt: string;
  },
  approvers: readonly Approver[]
): string | null {
  const {signature: raw, ...payload} = event.payload;
  if (raw === undefined) return 'is not signed';
  const parsed = signatureSchema.safeParse(raw);
  if (!parsed.success) return 'carries a malformed signature';
  const signature = parsed.data;
  const approver = approvers.find(candidate => {
    const key = publicKeyOf(candidate.key);
    return key !== null && keyIdOf(key) === signature.key;
  });
  if (approver === undefined) {
    return `is signed with key ${signature.key}, which is not enrolled`;
  }
  if (Date.parse(event.createdAt) < Date.parse(approver.since)) {
    return `is signed by ${approver.name}, who was enrolled only later`;
  }
  // The place in the chain is part of what was signed: a signature copied
  // from another event names another predecessor.
  if (signature.after !== event.prevHash) {
    return 'carries a signature made for another place in the ledger';
  }
  const key = publicKeyOf(approver.key);
  const valid =
    key !== null &&
    verifyBytes(
      null,
      Buffer.from(
        signedMessage(event.kind, event.runId, payload, signature.after),
        'utf8'
      ),
      key,
      Buffer.from(signature.value, 'base64')
    );
  return valid
    ? null
    : `carries a signature by ${approver.name} that does not verify`;
}
