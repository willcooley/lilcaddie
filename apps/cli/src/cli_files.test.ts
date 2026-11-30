import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@looprig/shared';
import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-files-'));
  clearLooprigEnv();
  writeFixture(root, '.looprig/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);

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

describe('looprig files', () => {
  it('says nothing is reserved, and how files come to be', async () => {
    const result = await looprig('files');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('No files are reserved');
    expect(result.out).toContain('looprig files reserve');
  });

  it('reserves files for the person typing, lists them, and refuses an agent’s write to them', async () => {
    const reserved = await looprig(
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
    const listed = await looprig('files');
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
    await looprig('files', 'reserve', 'src/**');
    vi.stubEnv('CLAUDECODE', undefined);
    vi.stubEnv('CODEX_SANDBOX', '1');
    await looprig('files', 'reserve', 'docs/**');

    const notTheirs = await looprig('files', 'release', '--of', 'claude');
    expect(notTheirs.out).toContain('Released.');
    expect(notTheirs.out).toContain('docs/**  codex');
    expect((await looprig('files')).out).toContain('src/**  claude');

    vi.stubEnv('CODEX_SANDBOX', undefined);
    const ended = await looprig('files', 'release', '--of', 'claude');
    expect(ended.out).toContain('src/**  claude');
    expect((await looprig('files')).out).toContain('No files are reserved');
    expect((await looprig('files', 'release')).out).toContain(
      'Nothing was reserved'
    );
  });

  it('refuses a reservation with no glob, or one outside the repository', async () => {
    const none = await looprig('files', 'reserve');
    expect(none.code).toBe(EXIT_ERROR);
    expect(none.err).toContain('Say which files');

    const outside = await looprig('files', 'reserve', '../elsewhere/**');
    expect(outside.code).toBe(EXIT_ERROR);
    expect(outside.err).toContain('not a glob that can be reserved');
  });

  it('keeps a reservation an agent already holds from another agent', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    vi.stubEnv(ENV.agent, 'claude:builder');
    await looprig('files', 'reserve', 'src/**');
    vi.stubEnv(ENV.agent, 'claude:reviewer');

    const second = await looprig('files', 'reserve', 'src/**');

    expect(second.code).toBe(EXIT_ERROR);
    expect(second.err).toContain('reserved by claude:builder');
  });
});
