import {deflateRawSync} from 'node:zlib';
import {z} from 'zod';

import {
  LilCaddieError,
  isIdOf,
  parseId,
  sha256,
  type RunId,
} from '@lilcaddie/shared';

import {deviceSchema, webauthnSchema} from './passkey.js';

/** Where the owner's phone answers: a page on the project's website, which no agent on this machine can change. */
export const SIGNING_PAGE =
  'https://willcooley.github.io/lilcaddie/approve.html';
/** How long after it was asked for an answer is taken. */
export const REQUEST_LIFETIME_MS = 60 * 60_000;

export const SIGNING_ORIGIN = new URL(SIGNING_PAGE).origin;

const DECISION_ANSWER_KINDS = [
  'decision.approved',
  'decision.rejected',
] as const;
export const PHONE_ANSWER_KINDS = [
  'approval.granted',
  ...DECISION_ANSWER_KINDS,
] as const;
export type PhoneAnswerKind = (typeof PHONE_ANSWER_KINDS)[number];

export const ANSWER_PREFIX = 'lca1';
export const ENROLL_PREFIX = 'lce1';
export const CHECK_CHARS = 8;
export const MAX_CODE_CHARS = 32_768;
export const MAX_ADDRESS_CHARS = 65_536;
const MAX_NAME_CHARS = 200;
const MAX_TIME_CHARS = 40;
const MAX_TREE_CHARS = 200;
const MAX_SIGNATURE_CHARS = 2_048;
const MAX_PUBLIC_KEY_CHARS = 2_048;

const base64 = (max: number): z.ZodString =>
  z
    .string()
    .max(max)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/);

const idOf = <K extends 'run' | 'decision'>(kind: K) =>
  z
    .string()
    .max(MAX_NAME_CHARS)
    .refine(raw => isIdOf(kind, raw), {error: `must be a ${kind} id`})
    .transform(raw => parseId(kind, raw));

const answerFields = {
  run: idOf('run'),
  by: z.string().min(1).max(MAX_NAME_CHARS),
  asked: z.iso.datetime().max(MAX_TIME_CHARS),
  after: z.string().regex(/^[0-9a-f]{64}$/),
  tree: z.string().max(MAX_TREE_CHARS).nullable(),
  // Left out by whoever has none: the engine then says who may answer.
  proof: webauthnSchema
    .extend({signature: base64(MAX_SIGNATURE_CHARS)})
    .optional(),
};

const answerSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('approval.granted'),
    id: z.null(),
    ...answerFields,
  }),
  z.strictObject({
    kind: z.enum(DECISION_ANSWER_KINDS),
    id: idOf('decision'),
    ...answerFields,
  }),
]);
export type PhoneAnswerCode = Readonly<z.infer<typeof answerSchema>>;

const enrollSchema = z.strictObject({
  publicKey: base64(MAX_PUBLIC_KEY_CHARS),
  algorithm: z.number().int(),
  credentialId: deviceSchema.shape.credentialId,
});
export type EnrollCode = Readonly<z.infer<typeof enrollSchema>>;

function checkOf(body: string): string {
  return sha256(body).slice(0, CHECK_CHARS);
}

function notWhole(hint: string): LilCaddieError {
  return new LilCaddieError(
    'That code is not whole, or is not one the page gives. Nothing was recorded.',
    {code: 'E_INVALID_INPUT', hint}
  );
}

function readCode<T>(
  given: string,
  prefix: string,
  schema: z.ZodType<T>,
  hint: string
): T {
  if (given.length > MAX_CODE_CHARS) {
    throw new LilCaddieError(
      `That code has ${given.length.toLocaleString('en-US')} characters, and one from the page has at most ${MAX_CODE_CHARS.toLocaleString('en-US')}. Nothing was read or recorded.`,
      {code: 'E_INVALID_INPUT', hint}
    );
  }
  // A chat or a terminal may break a long line.
  const [mark, body = '', check, ...more] = given
    .replace(/\s+/g, '')
    .split('.');
  if (mark !== prefix || check !== checkOf(body) || more.length > 0) {
    throw notWhole(hint);
  }
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    throw notWhole(hint);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new LilCaddieError(
      `That code does not hold what the page puts in one. Nothing was recorded.\n${z.prettifyError(parsed.error)}`,
      {code: 'E_INVALID_INPUT', hint, cause: parsed.error}
    );
  }
  return parsed.data;
}

/** Reads the code the owner's phone gives for an answer. It is not believed here: only its form is checked. */
export function readAnswerCode(given: string): PhoneAnswerCode {
  return readCode(
    given,
    ANSWER_PREFIX,
    answerSchema,
    'Ask the person to copy the whole code from the page again, from "lca1." to its end. Only their phone makes one.'
  );
}

/** Reads the code the page gives for a passkey a phone made there. */
export function readEnrollCode(given: string): EnrollCode {
  return readCode(
    given,
    ENROLL_PREFIX,
    enrollSchema,
    'Copy the whole code from the page again, from "lce1." to its end.'
  );
}

/**
 * The address on which a phone answers one request. The text to be signed is
 * in the part after `#`, which a browser does not send to the website.
 */
export function requestAddress(
  run: RunId,
  request: {readonly credentialId: string; readonly message: string}
): string {
  const body = deflateRawSync(
    JSON.stringify({
      credentialId: request.credentialId,
      message: request.message,
    })
  ).toString('base64url');
  const address = `${SIGNING_PAGE}#ask=${body}.${checkOf(body)}`;
  if (address.length > MAX_ADDRESS_CHARS) {
    throw new LilCaddieError(
      `What run ${run} asks does not fit in an address of ${MAX_ADDRESS_CHARS.toLocaleString('en-US')} characters. Nothing was recorded.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A person answers this one at the computer, with `lilcaddie approve` or `lilcaddie reject`.',
      }
    );
  }
  return address;
}
