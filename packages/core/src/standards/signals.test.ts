import {describe, expect, it} from 'vitest';

import {describeSignals} from './library.js';
import {signalsHold} from './resolve.js';

describe('the cli signal', () => {
  it('holds a pattern for a command-line program only where the profile says it ships one', () => {
    // Arrange
    const condition = {cli: true};

    // Act
    const withCli = signalsHold(condition, {cli: true});
    const without = signalsHold(condition, {cli: false});
    const unsaid = signalsHold(condition, {services: 1});

    // Assert
    expect(withCli).toBe(true);
    expect(without).toBe(false);
    expect(unsaid).toBe(false);
  });

  it('leaves a pattern that names no cli signal to its other signals', () => {
    // Act
    const held = signalsHold({services: {min: 1}}, {services: 2, cli: true});

    // Assert
    expect(held).toBe(true);
  });

  it('is described in words', () => {
    // Act
    const words = describeSignals({cli: true});

    // Assert
    expect(words).toBe('a command-line program');
  });
});
