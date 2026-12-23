import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

const PROFILE = '.lilcaddie/standards/profile.json';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-standards-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

describe('lilcaddie standards init', () => {
  it('writes the profile and records a person’s approval of it as written', async () => {
    // Arrange
    expect((await lilcaddie('init')).code).toBe(EXIT_OK);

    // Act
    const result = await lilcaddie(
      'standards',
      'init',
      '--profile',
      'public',
      '--sensitive',
      'money'
    );

    // Assert
    expect(result.err).toBe('');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(`Wrote and approved ${PROFILE}`);
    const session = openProject(root);
    try {
      const signoffs = session.engine.standardsSignoffs();
      expect(signoffs.map(one => [one.kind, one.subject])).toEqual([
        ['approve', PROFILE],
      ]);
      expect(signoffs[0]?.hash).not.toBeNull();
    } finally {
      session.close();
    }
  });
});

describe('lilcaddie standards check', () => {
  it('runs nothing in a repository nobody has agreed to', async () => {
    // Arrange
    expect((await lilcaddie('init')).code).toBe(EXIT_OK);
    fs.writeFileSync(path.join(root, 'spec.md'), '## Capabilities\n\n- none\n');

    // Act
    const result = await runIn(
      root,
      ['standards', 'check', '--spec', 'spec.md'],
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Nothing was run/);
    expect(result.err).toMatch(/lilcaddie trust/);
  });
});
