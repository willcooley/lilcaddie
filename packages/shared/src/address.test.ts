import {describe, expect, it} from 'vitest';

import {isServerAddress} from './index.js';

describe('isServerAddress', () => {
  it.each([
    'https://clubhouse.example.com',
    'https://clubhouse.example.com:8443/team',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'http://[::1]:8080',
  ])('takes %s', url => {
    // Arrange: the address is in the table.

    // Act
    const taken = isServerAddress(url);

    // Assert
    expect(taken).toBe(true);
  });

  it.each([
    ['http to another machine', 'http://clubhouse.example.com'],
    [
      'http to a name that begins as this machine’s',
      'http://localhost.example.com',
    ],
    ['http to another loopback address', 'http://127.0.0.2:8080'],
    ['another scheme', 'ftp://clubhouse.example.com'],
    ['a file', 'file:///clubhouse'],
    ['a host without a scheme', 'clubhouse.example.com'],
    ['a malformed text', 'https//clubhouse.example.com'],
    ['an empty text', ''],
  ])('refuses %s', (_what, url) => {
    // Arrange: the address is in the table.

    // Act
    const taken = isServerAddress(url);

    // Assert
    expect(taken).toBe(false);
  });
});
