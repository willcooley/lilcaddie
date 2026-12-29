import {describe, expect, it} from 'vitest';

import {payloadText} from './payload_text.js';

describe('payloadText', () => {
  it('gives a short payload as it is', () => {
    expect(payloadText({phase: 'build'})).toBe('{"phase":"build"}');
  });

  it('keeps every result of a phase with a dozen checks', () => {
    // Arrange
    const results = Array.from({length: 12}, (_, n) => ({
      enforced: true,
      evaluated: true,
      gate: `custom:check-number-${n}`,
      pass: true,
    }));

    // Act
    const shown: unknown = JSON.parse(payloadText({phase: 'verify', results}));

    // Assert
    expect(shown).toEqual({phase: 'verify', results});
  });

  it('keeps a long payload readable: long text is cut, and what does not fit is named', () => {
    // Arrange
    const snapshot = Array.from({length: 200}, (_, n) => `src/file_${n}.ts`);

    // Act
    const shown: unknown = JSON.parse(
      payloadText({snapshot, reason: 'x'.repeat(900), phase: 'build'})
    );

    // Assert
    expect(shown).toMatchObject({
      phase: 'build',
      reason: expect.stringMatching(/^x{100}/) as unknown,
      '(too long to show here)': 'snapshot',
    });
    expect(shown).not.toHaveProperty('snapshot');
  });
});
