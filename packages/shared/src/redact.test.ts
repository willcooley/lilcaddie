import {describe, expect, it} from 'vitest';

import {
  UNCHECKED_TEXT,
  isSecretName,
  redactSecrets,
  redactValue,
  secretValuesOf,
} from './index.js';

const GITHUB = ['gh', 'p_', 'a1B2'.repeat(9)].join('');
const AWS = ['AK', 'IA', 'ABCD1234'.repeat(2)].join('');
const API = ['s', 'k-ant-', 'x9Y8'.repeat(8)].join('');
const JWT = [
  ['ey', 'J', 'hbGciOiJI'.repeat(2)].join(''),
  ['ey', 'J', 'zdWIiOiIx'.repeat(2)].join(''),
  'c2lnbmF0dXJl'.repeat(2),
].join('.');
const ARMOUR = ['PRIVATE', 'KEY-----'].join(' ');
const PEM = [
  `-----BEGIN RSA ${ARMOUR}`,
  'MIIEowIBAAKCAQEA1234567890abcdefghij',
  'klmnopqrstuvwxyzABCDEFGHIJKLMNOPQRST',
  `-----END RSA ${ARMOUR}`,
].join('\n');

const GITLAB = ['glpat', 'AbCdEf0123456789xyZ_-q'].join('-');
const NPM = ['npm', 'aB3'.repeat(12)].join('_');
const ASSIGNED = ['abc123def', '456ghi'].join('');

describe('redactSecrets', () => {
  it('replaces a token of a known shape and keeps the words around it', () => {
    expect(redactSecrets(`push with ${GITHUB} please`)).toBe(
      'push with [redacted:github-token] please'
    );
    expect(redactSecrets(`key ${AWS}.`)).toBe('key [redacted:aws-access-key].');
    expect(redactSecrets(`use ${API}`)).toBe('use [redacted:api-key]');
    expect(redactSecrets(`cookie ${JWT};`)).toBe('cookie [redacted:jwt];');
  });

  it('replaces the tokens of GitLab and npm, known by how they begin', () => {
    expect(redactSecrets(`glab auth login --token ${GITLAB} now`)).toBe(
      'glab auth login --token [redacted:api-key] now'
    );
    expect(redactSecrets(`//registry.npmjs.org/:_authToken=${NPM}`)).toBe(
      '//registry.npmjs.org/:_authToken=[redacted:api-key]'
    );
    expect(redactSecrets('npm_config_cache and glibc-2.36')).toBe(
      'npm_config_cache and glibc-2.36'
    );
  });

  it('replaces a whole private key, and one whose end was cut off', () => {
    expect(redactSecrets(`here:\n${PEM}\nthanks`)).toBe(
      'here:\n[redacted:private-key]\nthanks'
    );
    const cut = PEM.split('\n').slice(0, 2).join('\n');
    expect(redactSecrets(cut)).toBe('[redacted:private-key]');
  });

  it('keeps the scheme of an Authorization header and the user of a URL', () => {
    expect(redactSecrets(`Authorization: Bearer ${'t0k3n'.repeat(5)}`)).toBe(
      'Authorization: Bearer [redacted:authorization]'
    );
    expect(
      redactSecrets('clone https://deploy:hunter2secret@example.com/repo.git')
    ).toBe('clone https://deploy:[redacted:url-password]@example.com/repo.git');
  });

  it('replaces a value assigned to a name that says it is a secret', () => {
    expect(redactSecrets('DB_PASSWORD=correct4horse9battery')).toBe(
      'DB_PASSWORD=[redacted:named-secret]'
    );
    expect(redactSecrets(`{"apiKey": "${ASSIGNED}"}`)).toBe(
      '{"apiKey": "[redacted:named-secret]"}'
    );
  });

  it('leaves alone what only looks like an assignment', () => {
    for (const harmless of [
      'the token: string field is required',
      'maxTokens: 20000000',
      'password: ********',
      'see the secret-scanning gate',
    ]) {
      expect(redactSecrets(harmless)).toBe(harmless);
    }
  });

  it('does not take a hash for a secret: evidence must survive', () => {
    const sha = 'a3f5'.repeat(16);
    const text = `report sha256 ${sha} head ${sha}`;
    expect(redactSecrets(text)).toBe(text);
  });

  it('takes out a known value whatever its shape, longest first', () => {
    const known = ['plain-looking-value', 'plain-looking-value-extended'];
    expect(
      redactSecrets(
        'a plain-looking-value-extended b plain-looking-value',
        known
      )
    ).toBe('a [redacted:environment-secret] b [redacted:environment-secret]');
    expect(redactSecrets('the cat sat', ['cat'])).toBe('the cat sat');
  });

  it('never puts anything of the secret into the marker', () => {
    const redacted = redactSecrets(`${GITHUB} ${AWS} ${API}`);
    for (const secret of [GITHUB, AWS, API]) {
      expect(redacted).not.toContain(secret.slice(4, 12));
    }
  });

  it('is the same every time, and unchanged by a second pass', () => {
    const once = redactSecrets(`a ${GITHUB} b ${PEM}`);
    expect(redactSecrets(`a ${GITHUB} b ${PEM}`)).toBe(once);
    expect(redactSecrets(once)).toBe(once);
  });

  it('drops what lies beyond the length it examines, and says so', () => {
    const long = `${'x'.repeat(200_000)}${GITHUB}`;
    const redacted = redactSecrets(long);
    expect(redacted).not.toContain(GITHUB);
    expect(redacted).toMatch(/chars not kept: too long to check for secrets/);
  });

  it('answers in time proportional to the text, for text made to be slow', () => {
    const hostile = `${'password='.repeat(5_000)}${'-----BEGIN PRIVATE KEY-----'.repeat(2_000)}`;
    const startedAt = performance.now();
    redactSecrets(hostile);
    expect(performance.now() - startedAt).toBeLessThan(2_000);
  });
});

describe('redactValue', () => {
  it('redacts every string it holds and keeps the shape', () => {
    expect(
      redactValue({
        command: `curl -H "Authorization: Bearer ${'t0k3n'.repeat(5)}"`,
        args: ['--token', GITHUB],
        count: 3,
        nested: {ok: true, note: null},
      })
    ).toEqual({
      command: 'curl -H "Authorization: Bearer [redacted:authorization]"',
      args: ['--token', '[redacted:github-token]'],
      count: 3,
      nested: {ok: true, note: null},
    });
  });

  it('replaces the string under a key that names a secret, whatever it holds', () => {
    expect(redactValue({password: 'hunter2', user: 'ada'})).toEqual({
      password: '[redacted:named-secret]',
      user: 'ada',
    });
  });

  it('replaces what is nested too deep to check, never keeping it unchecked', () => {
    let deep: unknown = GITHUB;
    for (let level = 0; level < 12; level++) deep = {inner: deep};
    expect(JSON.stringify(redactValue(deep))).not.toContain(GITHUB);
    expect(JSON.stringify(redactValue(deep))).toContain(UNCHECKED_TEXT);
  });
});

describe('secretValuesOf', () => {
  it('gives the values of variables whose names say they are secrets', () => {
    expect(
      secretValuesOf({
        ANTHROPIC_API_KEY: 'value-of-the-key',
        GITHUB_TOKEN: 'value-of-the-token',
        PATH: '/usr/local/bin:/usr/bin',
        EMPTY_SECRET: '',
        SHORT_TOKEN: 'abc',
        UNSET_PASSWORD: undefined,
      }).sort()
    ).toEqual(['value-of-the-key', 'value-of-the-token']);
  });

  it('knows a secret name in any case and style', () => {
    for (const name of [
      'apiKey',
      'DB_PASSWORD',
      'client-secret',
      'passphrase',
    ]) {
      expect(isSecretName(name)).toBe(true);
    }
    expect(isSecretName('username')).toBe(false);
  });
});
