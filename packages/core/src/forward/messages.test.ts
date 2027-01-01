import {describe, expect, it} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy} from '@lilcaddie/testing';

import {
  linkMessage,
  readingMessage,
  sendMessage,
  serverAddress,
} from './messages.js';

describe('serverAddress', () => {
  it.each([
    ['https://Clubhouse.Example.com/', 'https://clubhouse.example.com'],
    ['https://clubhouse.example.com:443', 'https://clubhouse.example.com'],
    [
      'https://clubhouse.example.com:8443',
      'https://clubhouse.example.com:8443',
    ],
    ['http://localhost:8080/', 'http://localhost:8080'],
  ])('writes %s as %s', (given, expected) => {
    // Arrange: the address is in the table.

    // Act
    const written = serverAddress(given);

    // Assert
    expect(written).toBe(expected);
  });

  it.each([
    'http://clubhouse.example.com',
    'https://clubhouse.example.com/team',
    'https://user:word@clubhouse.example.com',
    'clubhouse.example.com',
    'file:///clubhouse',
  ])('refuses %s', given => {
    // Arrange: the address is in the table.

    // Act
    const refused = thrownBy(() => serverAddress(given));

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
  });
});

describe('the messages a checkout signs', () => {
  it('names linking, the server, the code and the key', () => {
    // Arrange
    const link = {server: 'https://c.example', code: 'abc', key: 'MCow'};

    // Act
    const message = linkMessage(link);

    // Assert
    expect(message).toBe(
      '{"code":"abc","key":"MCow","server":"https://c.example","type":"lilcaddie.link/1"}'
    );
  });

  it('names reading a ticket, the server, the checkout, the ticket and the time', () => {
    // Arrange
    const reading = {
      server: 'https://c.example',
      checkout: 'c1',
      ticket: 'T-12',
      time: '2026-12-29T10:00:00.000Z',
    };

    // Act
    const message = readingMessage(reading);

    // Assert
    expect(message).toBe(
      '{"checkout":"c1","server":"https://c.example","ticket":"T-12","time":"2026-12-29T10:00:00.000Z","type":"lilcaddie.ticket/1"}'
    );
  });

  it('names sending, the server, the checkout, the body and the time', () => {
    // Arrange
    const send = {
      server: 'https://c.example',
      checkout: 'c1',
      digest: 'ab',
      length: 12,
      time: '2026-03-01T10:00:00.000Z',
    };

    // Act
    const message = sendMessage(send);

    // Assert
    expect(message).toBe(
      '{"checkout":"c1","digest":"ab","length":12,"server":"https://c.example","time":"2026-03-01T10:00:00.000Z","type":"lilcaddie.send/1"}'
    );
  });
});
