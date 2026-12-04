import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {sandboxCopiesDirectory} from '@lilcaddie/harness';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

const NO_DOCKER = 'lilcaddie-no-such-docker';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-disk-'));
  clearLilCaddieEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('lilcaddie sandbox clear', () => {
  it('is a person’s to run: with nobody at a terminal it asks Docker nothing and removes nothing', async () => {
    const copy = path.join(
      sandboxCopiesDirectory(),
      'aaaa-2020-01-01T00-00-00-000Z'
    );
    writeFixture(copy, 'a.txt', 'work\n');

    const result = await runIn(
      root,
      ['sandbox', 'clear', '--copies', '--remove', '--docker', NO_DOCKER],
      undefined,
      undefined,
      undefined,
      true
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('is for a person');
    expect(result.err).not.toContain(NO_DOCKER);
    expect(fs.existsSync(path.join(copy, 'a.txt'))).toBe(true);
  });

  it('removes nothing when Docker cannot be asked what there is', async () => {
    const copy = path.join(
      sandboxCopiesDirectory(),
      'aaaa-2020-01-01T00-00-00-000Z'
    );
    writeFixture(copy, 'a.txt', 'work\n');

    const result = await runIn(root, [
      'sandbox',
      'clear',
      '--copies',
      '--remove',
      '--docker',
      NO_DOCKER,
    ]);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain(`Could not find "${NO_DOCKER}"`);
    expect(fs.existsSync(path.join(copy, 'a.txt'))).toBe(true);
  });

  it('refuses hours that are not a whole number before asking Docker anything', async () => {
    const result = await runIn(root, [
      'sandbox',
      'clear',
      '--older-than',
      'soon',
      '--docker',
      NO_DOCKER,
    ]);

    expect(result.err).toContain('--older-than must be a whole number');
    expect(result.err).not.toContain(NO_DOCKER);
  });
});

describe('lilcaddie sandbox usage', () => {
  it('says what to do when Docker is not there', async () => {
    const result = await runIn(root, [
      'sandbox',
      'usage',
      '--docker',
      NO_DOCKER,
    ]);

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain(`Could not find "${NO_DOCKER}"`);
    expect(result.err).toContain('--docker');
  });
});

describe('lilcaddie doctor', () => {
  it('notes the copies of sandbox runs that are kept, and where to look', async () => {
    writeFixture(root, '.lilcaddie/loops/build.json', {
      name: 'build',
      phases: [{id: 'work'}],
    });
    writeFixture(
      path.join(sandboxCopiesDirectory(), 'aaaa-2020-01-01T00-00-00-000Z'),
      'a.txt',
      'work\n'
    );

    const result = await runIn(root, ['doctor']);

    expect(result.out).toContain('1 copy(ies) of sandbox runs are kept');
    expect(result.out).toContain('lilcaddie sandbox usage');
  });

  it('says nothing of the sandbox where no copy is kept', async () => {
    writeFixture(root, '.lilcaddie/loops/build.json', {
      name: 'build',
      phases: [{id: 'work'}],
    });

    expect((await runIn(root, ['doctor'])).out).not.toContain('sandbox runs');
  });
});
