import {verify} from 'node:crypto';
import * as fs from 'node:fs';
import {describe, expect, it} from 'vitest';
import {z} from 'zod';

import {canonicalJson} from '@lilcaddie/shared';

import {readSentKey} from './messages.js';
import {checkRecord} from './record.js';

/** The bytes of an Ed25519 signature. */
const SIGNATURE_BYTES = 64;

/** The examples the Clubhouse server's own tests read too, so the two cannot come to disagree. */
function examples<T>(name: string, schema: z.ZodType<T>): T {
  const file = new URL(`../../../testing/records/${name}`, import.meta.url);
  return schema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
}

const canonicalSchema = z.array(
  z.strictObject({name: z.string(), json: z.string(), canonical: z.string()})
);
const recordsSchema = z.array(
  z.strictObject({
    name: z.string(),
    key: z.string(),
    text: z.string(),
    answer: z.union([
      z.strictObject({ok: z.literal(true), mark: z.string()}),
      z.strictObject({
        ok: z.literal(false),
        status: z.number(),
        event: z.number().nullable(),
      }),
    ]),
  })
);
const messagesSchema = z.array(
  z.strictObject({
    message: z.string(),
    signature: z.string(),
    key: z.string(),
    holds: z.boolean(),
  })
);

describe('the examples shared with the Clubhouse server', () => {
  it('have the canonical form lilcaddie gives them', () => {
    // Arrange
    const shared = examples('canonical.json', canonicalSchema);

    // Act
    const written = shared.map(({json}) => canonicalJson(JSON.parse(json)));

    // Assert
    expect(written).toEqual(shared.map(({canonical}) => canonical));
    expect(shared.length).toBeGreaterThanOrEqual(20);
  });

  it('are records lilcaddie answers as the file says', () => {
    // Arrange
    const shared = examples('records.json', recordsSchema);

    // Act
    const answers = shared.map(({text, key}) => {
      const verdict = checkRecord(text, key);
      return verdict.ok
        ? {ok: true, mark: verdict.mark}
        : {ok: false, status: verdict.status, event: verdict.event};
    });

    // Assert
    expect(answers).toEqual(shared.map(({answer}) => answer));
    expect(new Set(shared.map(({answer}) => answer.ok))).toEqual(
      new Set([true, false])
    );
  });

  it('are signed messages lilcaddie takes or refuses as the file says', () => {
    // Arrange
    const shared = examples('messages.json', messagesSchema);

    // Act
    const refusedBy = shared.map(({message, signature, key}) => {
      const publicKey = readSentKey(key);
      if (publicKey === null) return 'the reading of the key';
      const signed = Buffer.from(signature, 'base64url');
      if (
        signed.byteLength !== SIGNATURE_BYTES ||
        signed.toString('base64url') !== signature
      ) {
        return 'the form of the signature';
      }
      return verify(null, Buffer.from(message, 'utf8'), publicKey, signed)
        ? null
        : 'the signature';
    });

    // Assert
    expect(refusedBy.map(reading => reading === null)).toEqual(
      shared.map(({holds}) => holds)
    );
    expect(new Set(refusedBy)).toEqual(
      new Set([
        null,
        'the reading of the key',
        'the form of the signature',
        'the signature',
      ])
    );
  });
});
