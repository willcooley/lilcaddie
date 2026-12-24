import {
  createCipheriv,
  createHash,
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
import {and, asc, desc, eq, lt, ne} from 'drizzle-orm';
import {z} from 'zod';
import {
  ENV,
  GENESIS_HASH,
  LilCaddieError,
  PROJECT_DIR,
  canonicalJson,
  errorChain,
  errorCode,
  nowIso,
  readEnv,
  sha256,
  stripBom,
  userDirectory,
  type RunId,
} from '@lilcaddie/shared';
import {isLink, linkRefused} from '../project/trust.js';
import {
  ledgerTip,
  type EventKind,
  type EventPayload,
  type LedgerEvent,
} from '../store/ledger.js';
import {events} from '../store/schema.js';
import {type Conn, type Tx} from '../store/store.js';
import {assertHuman, emit, type EngineContext} from './context.js';
import {
  assertionProblem,
  deviceSchema,
  passkeyKeyOf,
  webauthnSchema,
  type ApproverDevice,
  type WebauthnFields,
} from './passkey.js';

const PRIVATE_KEY_FILE = 'approver.key';
const ENCRYPTED_MARK = 'ENCRYPTED PRIVATE KEY';
const PUBLIC_KEY_FILE = 'approver.pub';
export const APPROVERS_FILE = 'approvers.json';
const APPROVERS_LABEL = `${PROJECT_DIR}/${APPROVERS_FILE}`;
/** What is said of a key that is not one, after its subject: "That …", "the key of … …". */
export const NOT_ED25519_PUBLIC_KEY = 'is not an Ed25519 public key';

export interface Signer {
  readonly keyId: string;
  sign(message: string): string;
  readonly webauthn?: WebauthnFields | undefined;
}

export const signatureSchema = z.object({
  key: z.string(),
  after: z.string(),
  value: z.string(),
  webauthn: webauthnSchema.optional(),
});
export type EventSignature = z.infer<typeof signatureSchema>;

const approverSchema = z.strictObject({
  name: z.string().min(1),
  key: z.string().min(1),
  since: z.string().min(1),
  device: deviceSchema.optional(),
});
const approversFileSchema = z.strictObject({
  $schema: z.string().optional(),
  approvers: z.array(approverSchema).default([]),
});
export type Approver = z.infer<typeof approverSchema>;

export function keysDirectory(): string {
  return readEnv(ENV.keys) ?? path.join(userDirectory(), 'keys');
}

export function keyIdOf(publicKey: KeyObject): string {
  return sha256(publicKey.export({type: 'spki', format: 'der'})).slice(0, 16);
}

export function publicKeyOf(pem: string): KeyObject | null {
  try {
    const key = createPublicKey(pem);
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch {
    return null;
  }
}

export function approverKey(approver: Approver): KeyObject | null {
  return approver.device === undefined
    ? publicKeyOf(approver.key)
    : passkeyKeyOf(approver.key);
}

function readPrivateKeyFile(): {file: string; pem: string} | null {
  const file = path.join(keysDirectory(), PRIVATE_KEY_FILE);
  try {
    return {file, pem: fs.readFileSync(file, 'utf8')};
  } catch {
    return null;
  }
}

export function signingKeyLocked(): boolean {
  const key = readPrivateKeyFile();
  return key !== null && isLocked(key.pem);
}

function unlock(
  key: {readonly file: string; readonly pem: string},
  passphrase: string | undefined
): KeyObject {
  const locked = isLocked(key.pem);
  if (locked && passphrase === undefined) {
    throw new LilCaddieError(
      `The signing key at ${key.file} is protected by a passphrase, and there is nobody here to type it.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A person must run this command themselves, at a terminal: lilcaddie asks for the passphrase there. It cannot be passed any other way.',
      }
    );
  }
  try {
    return key.pem.includes(WRAPPED_HEADER) && passphrase !== undefined
      ? unwrapKey(key.pem, passphrase)
      : createPrivateKey({key: key.pem, format: 'pem', passphrase});
  } catch (error) {
    throw new LilCaddieError(
      locked
        ? `That is not the passphrase of the signing key at ${key.file}.`
        : `The signing key at ${key.file} cannot be read.`,
      {
        code: 'E_INVALID_INPUT',
        hint: locked
          ? 'Run the command again and type the passphrase the key was given. Nothing was recorded.'
          : 'Restore it from a backup, or delete it and create a new one with `lilcaddie key init`, then enroll the new one.',
        cause: error,
      }
    );
  }
}

const SCRYPT = {n: 2 ** 17, r: 8, p: 1} as const;
const SCRYPT_MAX_MEMORY = 256 * 1024 * 1024;
const WRAPPING_CIPHER = 'aes-256-gcm';
const WRAPPING_KEY_BYTES = 32;
const SALT_BYTES = 16;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const WRAPPED_HEADER = '-----BEGIN LILCADDIE ENCRYPTED KEY-----';
const WRAPPED_FOOTER = '-----END LILCADDIE ENCRYPTED KEY-----';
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

function isLocked(pem: string): boolean {
  return pem.includes(WRAPPED_HEADER) || pem.includes(ENCRYPTED_MARK);
}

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
    nonce,
    {authTagLength: TAG_BYTES}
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
    Buffer.from(wrapped.nonce, 'base64'),
    {authTagLength: TAG_BYTES}
  );
  decipher.setAuthTag(Buffer.from(wrapped.tag, 'base64'));
  const der = Buffer.concat([
    decipher.update(Buffer.from(wrapped.data, 'base64')),
    decipher.final(),
  ]);
  return createPrivateKey({key: der, format: 'der', type: 'pkcs8'});
}

/** The Ed25519 signature of `message` by `privateKey`, in base64. */
export function signWithKey(privateKey: KeyObject, message: string): string {
  return signBytes(null, Buffer.from(message, 'utf8'), privateKey).toString(
    'base64'
  );
}

export function loadSigner(passphrase?: string): Signer | null {
  const key = readPrivateKeyFile();
  if (key === null) return null;
  const privateKey = unlock(key, passphrase);
  const keyId = keyIdOf(createPublicKey(privateKey));
  return {
    keyId,
    sign: message => signWithKey(privateKey, message),
  };
}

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
    throw new LilCaddieError(`A signing key already exists at ${file}.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Use it: `lilcaddie key show` prints its public key. To replace it, move the old file away first; signatures made with it stay valid while its public key stays enrolled.',
    });
  }
  const pair = generateKeyPairSync('ed25519');
  const publicKey = pair.publicKey.export({type: 'spki', format: 'pem'});
  fs.mkdirSync(directory, {recursive: true, mode: 0o700});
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

export const MIN_PASSPHRASE_CHARS = 8;

function usablePassphrase(passphrase: string | undefined): string | undefined {
  if (passphrase === undefined) return undefined;
  if (passphrase.length < MIN_PASSPHRASE_CHARS) {
    throw new LilCaddieError(
      `A passphrase must be at least ${MIN_PASSPHRASE_CHARS} characters.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Choose a longer one. Several words you will remember do well.',
      }
    );
  }
  return passphrase;
}

export function protectSigningKey(
  next: string,
  current?: string
): {keyId: string; file: string} {
  assertHuman('change the passphrase of a signing key');
  const key = readPrivateKeyFile();
  if (key === null) {
    throw new LilCaddieError('You have no signing key to protect.', {
      code: 'E_INVALID_INPUT',
      hint: 'Create one with `lilcaddie key init`.',
    });
  }
  const privateKey = unlock(key, current);
  const passphrase = usablePassphrase(next);
  fs.writeFileSync(key.file, storedKey(privateKey, passphrase), {mode: 0o600});
  return {keyId: keyIdOf(createPublicKey(privateKey)), file: key.file};
}

export function readPublicKey(): {keyId: string; publicKey: string} | null {
  let pem: string;
  try {
    pem = fs.readFileSync(path.join(keysDirectory(), PUBLIC_KEY_FILE), 'utf8');
  } catch {
    return null;
  }
  const key = publicKeyOf(pem);
  return key === null ? null : {keyId: keyIdOf(key), publicKey: pem};
}

/** The approvers of a project: none where it has no list. A list that is a link is refused, as whoever enrolls one writes to it. */
export function loadApprovers(directory: string): Approver[] {
  const file = path.join(directory, APPROVERS_FILE);
  if (isLink(file)) throw linkRefused(APPROVERS_LABEL, 'file');
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return [];
    throw new LilCaddieError(`${APPROVERS_LABEL} could not be read`, {
      code: 'E_INVALID_DEFINITION',
      hint: 'Make it a file that you can read, then run this again. Nothing was written.',
      cause: error,
    });
  }
  return parseApprovers(text);
}

/** The approvers that the text of a project's approvers.json names. */
export function parseApprovers(text: string): Approver[] {
  let json: unknown;
  try {
    json = JSON.parse(stripBom(text));
  } catch (error) {
    throw new LilCaddieError(`${APPROVERS_LABEL}: is not valid JSON.`, {
      code: 'E_INVALID_DEFINITION',
      hint: `Fix the syntax (${errorChain(error)}), or enroll again with \`lilcaddie key enroll\`.`,
      cause: error,
    });
  }
  const parsed = approversFileSchema.safeParse(json);
  if (!parsed.success) {
    throw new LilCaddieError(
      `${APPROVERS_LABEL}: is invalid.\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'It is {"approvers": [{"name": "...", "key": "<public key>", "since": "<timestamp>"}]}. `lilcaddie key enroll` writes it.',
      }
    );
  }
  for (const approver of parsed.data.approvers) {
    if (approverKey(approver) === null) {
      throw new LilCaddieError(
        approver.device === undefined
          ? `${APPROVERS_LABEL}: the key of "${approver.name}" ${NOT_ED25519_PUBLIC_KEY}.`
          : `${APPROVERS_LABEL}: the key of the device "${approver.name}" is not a passkey's (P-256) public key.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint:
            approver.device === undefined
              ? 'Paste the key `lilcaddie key show` prints, whole, or enroll it with `lilcaddie key enroll`.'
              : 'Take the entry out and enroll the device again with `lilcaddie device add`.',
        }
      );
    }
  }
  return parsed.data.approvers;
}

export function enrollApprover(
  directory: string,
  approver: {readonly name: string; readonly publicKey: string}
): boolean {
  assertHuman('enroll an approver');
  const key = publicKeyOf(approver.publicKey);
  if (key === null) {
    throw new LilCaddieError(`That ${NOT_ED25519_PUBLIC_KEY}.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Pass the key `lilcaddie key show` prints.',
    });
  }
  const enrolled = loadApprovers(directory);
  const id = keyIdOf(key);
  const already = enrolled.some(existing => {
    const existingKey = approverKey(existing);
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

export function enrollDevice(
  directory: string,
  approver: {
    readonly name: string;
    readonly publicKey: string;
    readonly device: ApproverDevice;
  }
): boolean {
  assertHuman('enroll a device as an approver');
  const key = passkeyKeyOf(approver.publicKey);
  const device = deviceSchema.safeParse(approver.device);
  if (key === null || !device.success) {
    throw new LilCaddieError('That is not a passkey lilcaddie can enroll.', {
      code: 'E_INVALID_INPUT',
      hint: 'Make it again on the device with `lilcaddie device add <name>`: it must be an ES256 passkey, made on the page lilcaddie served.',
    });
  }
  const enrolled = loadApprovers(directory);
  const id = keyIdOf(key);
  const already = enrolled.some(existing => {
    const existingKey = approverKey(existing);
    return existingKey !== null && keyIdOf(existingKey) === id;
  });
  if (already) return false;
  if (enrolled.some(existing => existing.name === approver.name)) {
    throw new LilCaddieError(
      `"${approver.name}" is already an approver of this project.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Give the device a name of its own: what an approval by it is recorded as.',
      }
    );
  }
  const next = [
    ...enrolled,
    {
      name: approver.name,
      key: approver.publicKey.trim(),
      since: nowIso(),
      device: device.data,
    },
  ];
  fs.writeFileSync(
    path.join(directory, APPROVERS_FILE),
    `${JSON.stringify({approvers: next}, null, 2)}\n`
  );
  return true;
}

export function signedMessage(
  kind: string,
  runId: string | null,
  payload: EventPayload,
  after: string
): string {
  return canonicalJson({kind, run_id: runId, payload, after});
}

/** The hash of the run's latest event before `seq` (of all its events when null), activity aside; null when it has none. */
export function runAnchorBefore(
  conn: Conn,
  runId: RunId,
  seq: number | null
): string | null {
  return (
    conn
      .select({hash: events.hash})
      .from(events)
      .where(
        and(
          eq(events.runId, runId),
          ne(events.kind, 'activity.recorded'),
          seq === null ? undefined : lt(events.seq, seq)
        )
      )
      .orderBy(desc(events.seq))
      .limit(1)
      .get()?.hash ?? null
  );
}

const HISTORY_SEPARATOR = '\n';

/** A run's history as it grows: `digest()` is `historyOf` the hashes added so far, at a cost that does not grow with them. */
export interface RunningHistory {
  add(hash: string): void;
  digest(): string;
}

export function runningHistory(): RunningHistory {
  const digest = createHash('sha256');
  let empty = true;
  return {
    add: hash => {
      if (!empty) digest.update(HISTORY_SEPARATOR);
      digest.update(hash);
      empty = false;
    },
    digest: () => digest.copy().digest('hex'),
  };
}

/** The digest a person's action on a run records of the hashes, in order, of the run's events before it. */
function historyOf(hashes: readonly string[]): string {
  const history = runningHistory();
  for (const hash of hashes) history.add(hash);
  return history.digest();
}

/** `historyOf` all of the run's events, activity aside. */
export function runHistory(conn: Conn, runId: RunId): string {
  return historyOf(
    conn
      .select({hash: events.hash})
      .from(events)
      .where(and(eq(events.runId, runId), ne(events.kind, 'activity.recorded')))
      .orderBy(asc(events.seq))
      .all()
      .map(row => row.hash)
  );
}

/** The payload field in which a person's action on a run records `runHistory`. */
export const RUN_HISTORY_FIELD = 'runHistory';

/**
 * What a person's action records and signs: on a run, `payload` with the
 * digest of every event of the run before it, so none can be left out or
 * changed unnoticed; on no run, `payload` itself.
 */
export function withRunHistory(
  conn: Conn,
  runId: RunId | null,
  payload: EventPayload
): EventPayload {
  return runId === null
    ? payload
    : {...payload, [RUN_HISTORY_FIELD]: runHistory(conn, runId)};
}

/**
 * The place in the ledger a person's signature is made for. An action on a
 * run is anchored to the run's own latest event, activity aside, so what
 * other sessions record while a person reads and signs does not void it. It
 * still cannot be replayed: once it lands, it is the run's latest event. An
 * action on no run is anchored to the ledger's tip.
 */
export function signingAnchor(conn: Conn, runId: RunId | null): string {
  return (
    (runId === null ? null : runAnchorBefore(conn, runId, null)) ??
    ledgerTip(conn)?.hash ??
    GENESIS_HASH
  );
}

/**
 * The kinds of event a person's action is recorded as, and the only ones
 * `emitHuman` writes. `waiver.recorded` is a person's unless its payload says
 * `agent: true`: an agent's is written unsigned.
 */
export const HUMAN_EVENT_KINDS = [
  'approval.granted',
  'decision.approved',
  'decision.rejected',
  'invariant.break-glass',
  'run.repinned',
  'standards.revoked',
  'standards.signed',
  'waiver.confirmed',
  'waiver.recorded',
  'waiver.refused',
  'waiver.revoked',
] as const satisfies readonly EventKind[];
export type HumanEventKind = (typeof HUMAN_EVENT_KINDS)[number];

export function emitHuman(
  ctx: EngineContext,
  tx: Tx,
  kind: HumanEventKind,
  payload: EventPayload,
  runId: RunId | null
): LedgerEvent {
  const signer = ctx.signer();
  const recorded = withRunHistory(tx, runId, payload);
  if (signer === null) {
    if (ctx.approvers.length > 0) {
      throw new LilCaddieError(
        `This project accepts only signed actions, and no signing key was found in ${keysDirectory()}.`,
        {
          code: 'E_HUMAN_ONLY',
          hint: 'Run the command as the person whose key is enrolled, at their own terminal. A person without a key creates one with `lilcaddie key init` and is enrolled with `lilcaddie key enroll`. Nothing was recorded.',
        }
      );
    }
    return emit(ctx, tx, kind, recorded, runId);
  }
  const after = signingAnchor(tx, runId);
  const value = signer.sign(signedMessage(kind, runId, recorded, after));
  const signature: EventSignature = {
    key: signer.keyId,
    after,
    value,
    ...(signer.webauthn === undefined ? {} : {webauthn: signer.webauthn}),
  };
  return emit(ctx, tx, kind, {...recorded, signature}, runId);
}

export function signatureProblem(
  event: {
    readonly kind: string;
    readonly runId: string | null;
    readonly payload: EventPayload;
    readonly prevHash: string;
    readonly createdAt: string;
  },
  approvers: readonly Approver[],
  /** The hash of the run's latest event before this one, activity aside (`runAnchorBefore`); null for an event on no run. */
  runAnchor: string | null
): string | null {
  const {signature: raw, ...payload} = event.payload;
  if (raw === undefined) return 'is not signed';
  const parsed = signatureSchema.safeParse(raw);
  if (!parsed.success) return 'carries a malformed signature';
  const signature = parsed.data;
  const approver = approvers.find(candidate => {
    const key = approverKey(candidate);
    return key !== null && keyIdOf(key) === signature.key;
  });
  if (approver === undefined) {
    return `is signed with key ${signature.key}, which is not enrolled`;
  }
  if (Date.parse(event.createdAt) < Date.parse(approver.since)) {
    return `is signed by ${approver.name}, who was enrolled only later`;
  }
  // Made for the place it stands: the event before it, or, for an action on a run, the run's own event before it (`signingAnchor`).
  if (
    signature.after !== event.prevHash &&
    (event.runId === null || signature.after !== runAnchor)
  ) {
    return 'carries a signature made for another place in the ledger';
  }
  const {webauthn, ...signed} = signature;
  if (approver.device !== undefined) {
    const deviceKey = passkeyKeyOf(approver.key);
    if (deviceKey === null || webauthn === undefined) {
      return `carries a signature by the device ${approver.name} that is not a passkey’s`;
    }
    const problem = assertionProblem(
      deviceKey,
      approver.device,
      signedMessage(event.kind, event.runId, payload, signed.after),
      signed.value,
      webauthn
    );
    return problem === null
      ? null
      : `carries a signature by the device ${approver.name} that ${problem}`;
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
