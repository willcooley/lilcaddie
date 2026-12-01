import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-files-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

const writes = (harness: string, file: string) =>
  runIn(
    root,
    ['hook', harness, 'pre-tool'],
    JSON.stringify({
      cwd: root,
      session_id: 'session-a',
      tool_name: 'Edit',
      tool_input: {file_path: path.join(root, file)},
    })
  );

describe('lilcaddie files', () => {
  it('says nothing is reserved, and how files come to be', async () => {
    const result = await lilcaddie('files');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('No files are reserved');
    expect(result.out).toContain('lilcaddie files reserve');
  });

  it('reserves files for the person typing, lists them, and refuses an agent’s write to them', async () => {
    const reserved = await lilcaddie(
      'files',
      'reserve',
      'src/billing/**',
      'README.md',
      '--minutes',
      '30',
      '--note',
      'Mine for now'
    );

    expect(reserved.code).toBe(EXIT_OK);
    expect(reserved.out).toContain('Reserved 2.');
    const listed = await lilcaddie('files');
    expect(listed.out).toContain('src/billing/**  human, until ');
    expect(listed.out).toContain('(Mine for now)');
    expect(listed.out).toContain('README.md');

    const refused = await writes('claude', 'src/billing/invoice.ts');
    expect(refused.out).toContain('human reserved');
    expect((await writes('claude', 'src/shop/cart.ts')).out).not.toContain(
      'reserved'
    );
  });

  it('ends an agent’s reservations for a person, and only its own for an agent', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    await lilcaddie('files', 'reserve', 'src/**');
    vi.stubEnv('CLAUDECODE', undefined);
    vi.stubEnv('CODEX_SANDBOX', '1');
    await lilcaddie('files', 'reserve', 'docs/**');

    const notTheirs = await lilcaddie('files', 'release', '--of', 'claude');
    expect(notTheirs.out).toContain('Released.');
    expect(notTheirs.out).toContain('docs/**  codex');
    expect((await lilcaddie('files')).out).toContain('src/**  claude');

    vi.stubEnv('CODEX_SANDBOX', undefined);
    const ended = await lilcaddie('files', 'release', '--of', 'claude');
    expect(ended.out).toContain('src/**  claude');
    expect((await lilcaddie('files')).out).toContain('No files are reserved');
    expect((await lilcaddie('files', 'release')).out).toContain(
      'Nothing was reserved'
    );
  });

  it('refuses a reservation with no glob, or one outside the repository', async () => {
    const none = await lilcaddie('files', 'reserve');
    expect(none.code).toBe(EXIT_ERROR);
    expect(none.err).toContain('Say which files');

    const outside = await lilcaddie('files', 'reserve', '../elsewhere/**');
    expect(outside.code).toBe(EXIT_ERROR);
    expect(outside.err).toContain('not a glob that can be reserved');
  });

  it('keeps a reservation an agent already holds from another agent', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    vi.stubEnv(ENV.agent, 'claude:builder');
    await lilcaddie('files', 'reserve', 'src/**');
    vi.stubEnv(ENV.agent, 'claude:reviewer');

    const second = await lilcaddie('files', 'reserve', 'src/**');

    expect(second.code).toBe(EXIT_ERROR);
    expect(second.err).toContain('reserved by claude:builder');
  });
});
