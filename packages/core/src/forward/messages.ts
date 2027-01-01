import {createPublicKey, type KeyObject} from 'node:crypto';

import {
  LilCaddieError,
  canonicalJson,
  isServerAddress,
} from '@lilcaddie/shared';

const LINK_MESSAGE = 'lilcaddie.link/1';
const SEND_MESSAGE = 'lilcaddie.send/1';
const READING_MESSAGE = 'lilcaddie.ticket/1';
const KEY_FORM = {type: 'spki', format: 'der'} as const;

/** An address in the one form a signed message names a server by, or null where it is not a server's. */
export function normalAddress(given: string): string | null {
  if (!isServerAddress(given)) return null;
  const url = new URL(given);
  const bare =
    url.username === '' &&
    url.password === '' &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === '';
  return bare ? url.origin : null;
}

export function serverAddress(given: string): string {
  const address = normalAddress(given);
  if (address === null) {
    throw new LilCaddieError('That is not the address of a Clubhouse server.', {
      code: 'E_INVALID_INPUT',
      hint: 'Give it as https://, the host, and the port where it has one, with nothing after: "https://clubhouse.example.com". http:// is taken for this machine only.',
    });
  }
  return address;
}

/** What a checkout signs to be linked: for this server and this code only. */
export function linkMessage(link: {
  readonly server: string;
  readonly code: string;
  readonly key: string;
}): string {
  const {server, code, key} = link;
  return canonicalJson({type: LINK_MESSAGE, server, code, key});
}

/** What a checkout signs to send a body: `digest` is the body's SHA-256 and `length` its bytes. */
export function sendMessage(send: {
  readonly server: string;
  readonly checkout: string;
  readonly digest: string;
  readonly length: number;
  readonly time: string;
}): string {
  const {server, checkout, digest, length, time} = send;
  return canonicalJson({
    type: SEND_MESSAGE,
    server,
    checkout,
    digest,
    length,
    time,
  });
}

/** What a checkout signs to read the words of a ticket: `ticket` is the ticket's key. */
export function readingMessage(reading: {
  readonly server: string;
  readonly checkout: string;
  readonly ticket: string;
  readonly time: string;
}): string {
  const {server, checkout, ticket, time} = reading;
  return canonicalJson({
    type: READING_MESSAGE,
    server,
    checkout,
    ticket,
    time,
  });
}

/** A checkout's public key as the server is given it: SPKI DER in base64url. */
export function sentKey(publicKey: string | KeyObject): string {
  const key =
    typeof publicKey === 'string' ? createPublicKey(publicKey) : publicKey;
  return key.export(KEY_FORM).toString('base64url');
}

/** A signature as the server is given it: base64url without padding. */
export function sentSignature(signature: string): string {
  return Buffer.from(signature, 'base64').toString('base64url');
}

/** The Ed25519 key `sentKey` wrote, or null where the text is not exactly that. */
export function readSentKey(text: string): KeyObject | null {
  let key: KeyObject;
  try {
    key = createPublicKey({key: Buffer.from(text, 'base64url'), ...KEY_FORM});
  } catch {
    // Not a key at all, which the caller is told as it is told of any other text.
    return null;
  }
  return key.asymmetricKeyType === 'ed25519' && sentKey(key) === text
    ? key
    : null;
}
