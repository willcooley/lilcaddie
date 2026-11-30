import {createHash, createPublicKey, verify, type KeyObject} from 'node:crypto';
import {z} from 'zod';

const FLAG_USER_PRESENT = 0x01;
const FLAG_USER_VERIFIED = 0x04;
const RP_ID_HASH_BYTES = 32;
const MAX_FIELD_CHARS = 8_192;

const base64 = z.string().min(1).max(MAX_FIELD_CHARS);

export const deviceSchema = z.strictObject({
  credentialId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{8,1024}$/, {error: 'must be base64url'}),
  rpId: z.string().regex(/^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/),
  origin: z.string().regex(/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/),
});
export type ApproverDevice = z.infer<typeof deviceSchema>;

export const webauthnSchema = z.strictObject({
  authenticatorData: base64,
  clientDataJSON: base64,
});
export type WebauthnFields = z.infer<typeof webauthnSchema>;

const clientDataSchema = z.looseObject({
  type: z.string(),
  challenge: z.string(),
  origin: z.string(),
});

export function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

export function challengeFor(message: string): string {
  return toBase64Url(createHash('sha256').update(message, 'utf8').digest());
}

export function passkeyKeyOf(pem: string): KeyObject | null {
  try {
    const key = createPublicKey(pem);
    return key.asymmetricKeyType === 'ec' &&
      key.asymmetricKeyDetails?.namedCurve === 'prime256v1'
      ? key
      : null;
  } catch {
    return null;
  }
}

export function passkeyPem(spkiBase64: string): string | null {
  try {
    const key = createPublicKey({
      key: Buffer.from(spkiBase64, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const pem = key.export({type: 'spki', format: 'pem'}).toString();
    return passkeyKeyOf(pem) === null ? null : pem;
  } catch {
    return null;
  }
}

function clientDataOf(
  encoded: string
): z.infer<typeof clientDataSchema> | null {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
  } catch {
    return null;
  }
  const parsed = clientDataSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export function clientDataProblem(
  encoded: string,
  expected: {
    readonly type: 'webauthn.create' | 'webauthn.get';
    readonly challenge: string;
    readonly origin: string;
  }
): string | null {
  const data = clientDataOf(encoded);
  if (data === null) return 'carries client data that cannot be read';
  if (data.type !== expected.type) {
    return `was made for "${data.type}", not "${expected.type}"`;
  }
  if (data.origin !== expected.origin) {
    return `was made on a page at ${data.origin}, not ${expected.origin}`;
  }
  if (data.challenge !== expected.challenge) {
    return 'was made for another challenge';
  }
  return null;
}

export function assertionProblem(
  key: KeyObject,
  device: ApproverDevice,
  message: string,
  signature: string,
  fields: WebauthnFields
): string | null {
  const client = clientDataProblem(fields.clientDataJSON, {
    type: 'webauthn.get',
    challenge: challengeFor(message),
    origin: device.origin,
  });
  if (client !== null) return client;
  const authenticatorData = Buffer.from(fields.authenticatorData, 'base64');
  if (authenticatorData.length <= RP_ID_HASH_BYTES) {
    return 'carries authenticator data that is too short';
  }
  const rpIdHash = createHash('sha256').update(device.rpId, 'utf8').digest();
  if (!authenticatorData.subarray(0, RP_ID_HASH_BYTES).equals(rpIdHash)) {
    return `was made for another site than ${device.rpId}`;
  }
  const flags = authenticatorData[RP_ID_HASH_BYTES] ?? 0;
  if ((flags & FLAG_USER_PRESENT) === 0) {
    return 'was made with nobody present at the device';
  }
  if ((flags & FLAG_USER_VERIFIED) === 0) {
    return 'was made without the device checking who was there';
  }
  const signed = Buffer.concat([
    authenticatorData,
    createHash('sha256')
      .update(Buffer.from(fields.clientDataJSON, 'base64'))
      .digest(),
  ]);
  let valid = false;
  try {
    valid = verify('sha256', signed, key, Buffer.from(signature, 'base64'));
  } catch {
    // A signature that is not one at all.
  }
  return valid ? null : 'does not verify';
}
