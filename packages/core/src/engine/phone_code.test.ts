import {createHash} from 'node:crypto';
import {describe, expect, it} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy} from '@lilcaddie/testing';

import {readAnswerCode} from './phone_code.js';

const FIELDS = {
  kind: 'approval.granted',
  run: 'r_mxwlizba620dc8',
  id: null,
  by: 'phone',
  asked: '2026-12-20T12:00:00.000Z',
  after: 'a'.repeat(64),
  tree: null,
  proof: {authenticatorData: 'YQ==', clientDataJSON: 'Yg==', signature: 'Yw=='},
};

function code(fields: unknown): string {
  const body = Buffer.from(JSON.stringify(fields)).toString('base64url');
  const check = createHash('sha256').update(body).digest('hex').slice(0, 8);
  return `lca1.${body}.${check}`;
}

describe('the code a phone gives', () => {
  it('is read as the fields it holds, with the spaces a chat puts around it left out', () => {
    // Arrange
    const given = `  ${code(FIELDS)}\n`;

    // Act
    const read = readAnswerCode(given);

    // Assert
    expect(read).toEqual(FIELDS);
  });

  it('is refused past 32,768 characters before anything of it is read', () => {
    // Arrange
    const most = `lca1.${'A'.repeat(32_754)}.00000000`;
    const more = `lca1.${'A'.repeat(32_755)}.00000000`;
    expect([most.length, more.length]).toEqual([32_768, 32_769]);

    // Act
    const errors = [most, more].map(given =>
      thrownBy(() => readAnswerCode(given))
    );

    // Assert
    expect(
      errors.map(error => isLilCaddieError(error, 'E_INVALID_INPUT'))
    ).toEqual([true, true]);
    expect(String(errors[0])).toContain('not whole');
    expect(String(errors[1])).toContain('32,768');
  });

  it.each([
    ['nothing', ''],
    ['other words', 'approve it'],
    [
      'a code with a letter changed',
      code(FIELDS).replace('lca1.ey', 'lca1.ez'),
    ],
    ['a code cut short', code(FIELDS).slice(0, -3)],
    ['a kind no phone answers with', code({...FIELDS, kind: 'run.repinned'})],
    ['a field too many', code({...FIELDS, note: 'x'})],
    ['a run that is not one', code({...FIELDS, run: 'x'})],
  ])('is refused as %s', (_what, given) => {
    // Act
    const error = thrownBy(() => readAnswerCode(given));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
  });
});
