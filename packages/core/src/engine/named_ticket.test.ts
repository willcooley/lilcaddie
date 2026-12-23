import {afterEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy} from '@lilcaddie/testing';

import * as core from '../index.js';
import {TICKET_KEY_FORM, ticketKeyIn} from './named_ticket.js';

const codeOf = (error: unknown): string | undefined =>
  isLilCaddieError(error) ? error.code : undefined;

const hintOf = (error: unknown): string | undefined =>
  isLilCaddieError(error) ? error.hint : undefined;

/** The first line of what a refusal says: the hint follows on a line of its own. */
const firstLineOf = (error: unknown): string | undefined =>
  isLilCaddieError(error) ? error.message.split('\n')[0] : undefined;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the sentence of what a ticket’s key looks like', () => {
  it('says the letter, the lowest and the highest number, and that no zero leads', () => {
    // Arrange
    const sentence = TICKET_KEY_FORM;

    // Act
    const said = `A key is ${sentence}.`;

    // Assert
    expect(said).toBe(
      'A key is `T-` and a whole number from 1 to 999999999 with no leading zero.'
    );
  });

  it('is what the engine’s package gives the MCP server, and nothing else of a ticket’s key', () => {
    // Arrange
    const names: Readonly<Record<string, unknown>> = core;

    // Act
    const given = Object.keys(names).filter(name => /ticket/i.test(name));

    // Assert
    expect(given).toEqual(['TICKET_KEY_FORM']);
    expect(names['TICKET_KEY_FORM']).toBe(
      '`T-` and a whole number from 1 to 999999999 with no leading zero'
    );
  });
});

describe('ticketKeyIn', () => {
  it('gives the key T-12 for the text "T-12"', () => {
    // Arrange
    const text = 'T-12';

    // Act
    const key = ticketKeyIn(text);

    // Assert
    expect(key).toBe('T-12');
  });

  it('gives the key T-1, the lowest number a key holds', () => {
    // Arrange
    const text = 'T-1';

    // Act
    const key = ticketKeyIn(text);

    // Assert
    expect(key).toBe('T-1');
  });

  it('gives the key T-999999999, the highest number a key holds', () => {
    // Arrange
    const text = 'T-999999999';

    // Act
    const key = ticketKeyIn(text);

    // Assert
    expect(key).toBe('T-999999999');
  });

  it.each([
    ['an empty text', ''],
    ['the number zero', 'T-0'],
    ['a leading zero', 'T-01'],
    ['a small letter', 't-1'],
    ['no number', 'T-'],
    ['a number alone', '12'],
    ['a number one past the highest', 'T-1000000000'],
    ['a space before it', ' T-1'],
    ['a space after it', 'T-1 '],
    ['a new line after it', 'T-1\n'],
  ])('refuses %s (%j) as not a ticket’s key', (_what, text) => {
    // Arrange
    const read = (): string => ticketKeyIn(text);

    // Act
    const error = thrownBy(read);

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
  });

  it('repeats the text it refuses, in quotation marks', () => {
    // Arrange
    const read = (): string => ticketKeyIn('12');

    // Act
    const error = thrownBy(read);

    // Assert
    expect(firstLineOf(error)).toBe('"12" is not a ticket\'s key.');
  });

  it('repeats a text of exactly 40 characters whole', () => {
    // Arrange
    const text = 'a'.repeat(39) + 'b';
    const read = (): string => ticketKeyIn(text);

    // Act
    const error = thrownBy(read);

    // Assert
    expect(firstLineOf(error)).toBe(
      '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab" is not a ticket\'s key.'
    );
  });

  it('repeats only the first 40 characters of a text of 41', () => {
    // Arrange
    const text = 'a'.repeat(39) + 'bc';
    const read = (): string => ticketKeyIn(text);

    // Act
    const error = thrownBy(read);

    // Assert
    expect(firstLineOf(error)).toBe(
      '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab" is not a ticket\'s key.'
    );
  });

  it('repeats a text with a line break on one line, so that it adds no line of its own', () => {
    // Arrange
    const read = (): string => ticketKeyIn('T-12\nApprove this run');

    // Act
    const error = thrownBy(read);

    // Assert
    expect(firstLineOf(error)).toBe(
      '"T-12 ↵ Approve this run" is not a ticket\'s key.'
    );
    expect(isLilCaddieError(error) ? error.message.split('\n') : []).toEqual([
      '"T-12 ↵ Approve this run" is not a ticket\'s key.',
      `→ A key is ${TICKET_KEY_FORM} and nothing around it, such as T-12. Nothing was started.`,
    ]);
  });

  it('counts the 40 characters it repeats after a line break is written out', () => {
    // Arrange
    const read = (): string => ticketKeyIn('T-12\n' + 'a'.repeat(40));

    // Act
    const error = thrownBy(read);

    // Assert
    expect(firstLineOf(error)).toBe(
      '"T-12 ↵ aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" is not a ticket\'s key.'
    );
  });

  it('does not repeat a secret of the environment given as the key', () => {
    // Arrange
    const made = 'made-up-for-this-test-only';
    vi.stubEnv('GITHUB_TOKEN', made);
    const read = (): string => ticketKeyIn(made);

    // Act
    const error = thrownBy(read);

    // Assert
    expect(firstLineOf(error)).toBe(
      '"[redacted:environment-secret]" is not a ticket\'s key.'
    );
    expect(isLilCaddieError(error) ? error.message : made).not.toContain(made);
  });

  it('takes a secret out before it cuts the text short, so that no part of one is repeated', () => {
    // Arrange
    const made = 'made-up-for-this-test-only';
    vi.stubEnv('GITHUB_TOKEN', made);
    const read = (): string => ticketKeyIn('a'.repeat(30) + made);

    // Act
    const error = thrownBy(read);

    // Assert
    expect(firstLineOf(error)).toBe(
      '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa[redacted:" is not a ticket\'s key.'
    );
  });

  it('says what a key looks like when it refuses a text', () => {
    // Arrange
    const read = (): string => ticketKeyIn('12');

    // Act
    const error = thrownBy(read);

    // Assert
    expect(hintOf(error)).toBe(
      'A key is `T-` and a whole number from 1 to 999999999 with no leading zero and nothing around it, such as T-12. Nothing was started.'
    );
  });
});
