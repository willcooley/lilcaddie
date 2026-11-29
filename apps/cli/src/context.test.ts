/**
 * The application context from the command line: what `init`, `setup` and
 * `update` generate about the application, and `context`, which shows it.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLooprigEnv,
  stubHome,
  writeFixture,
} from '@looprig/testing';

import {EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// setup and update build the code map and the application profile.
allowLongTests();

let root: string;
/** Stands in for the home directory: nothing here may touch the real one. */
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-context-'));
  clearLooprigEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Fails on Windows if any command left the store open.
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);
const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));

/** A small application: a root manifest with scripts, one package, one file. */
function writeApplication(): void {
  write('package.json', {
    name: 'acme',
    packageManager: 'pnpm@9.1.0',
    scripts: {build: 'tsc', test: 'vitest run'},
  });
  write('packages/core/package.json', {name: '@acme/core'});
  write('packages/core/src/index.ts', 'export function open() {}\n');
}

describe('init', () => {
  it('points the feature flow’s test gates at the repository’s own test command', async () => {
    writeApplication();

    const result = await looprig('init');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(
      'Its test gates run `pnpm run test`, read from this repository’s manifests.'
    );
    const loop = read('.looprig/loops/feature.json');
    expect(loop).toContain('pnpm run test');
    expect(loop).not.toContain('npm test');
  });

  it('keeps the default, and says so, where no test command can be read', async () => {
    const result = await looprig('init');

    expect(result.out).toContain(
      'Its test gates run `npm test`, the default, because no test command could be read from this repository.'
    );
    expect(read('.looprig/loops/feature.json')).toContain('npm test');
  });

  it('installs the onboard flow, with the gate that checks its notes', async () => {
    await looprig('init');

    expect(exists('.looprig/loops/onboard.json')).toBe(true);
    expect(exists('.looprig/gates/context-written.mjs')).toBe(true);
    expect((await looprig('validate')).code).toBe(EXIT_OK);
  });
});

describe('setup', () => {
  it('builds the profile, writes looprig’s block into the context file, and says to onboard', async () => {
    writeApplication();
    write('CLAUDE.md', '# Acme\n\nOur rules.\n');

    const result = await looprig('setup', '--harness', 'claude', '--no-hooks');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(
      '✓ Application profile: 2 package(s) and 2 command(s) read from the manifests; tests run with `pnpm run test`.'
    );
    expect(result.out).toContain(
      '✓ CLAUDE.md: looprig’s block added at the end; the rest is as it was.'
    );
    expect(result.out).toContain(
      'First, have an agent record what this application is: /looprig-onboard in your harness'
    );
    const file = read('CLAUDE.md');
    expect(file.startsWith('# Acme\n\nOur rules.\n\n<!-- looprig:begin')).toBe(
      true
    );
    expect(file).toContain('2. Call `app_context` before working on the code.');
    expect(file).toContain('- test: `pnpm run test`');
    expect(exists('.claude/commands/looprig-onboard.md')).toBe(true);
  });

  it('a second run finds the block current and leaves the file as it is', async () => {
    writeApplication();
    await looprig('setup', '--harness', 'claude', '--no-hooks');
    const before = read('CLAUDE.md');

    const again = await looprig('setup', '--harness', 'claude', '--no-hooks');

    expect(again.out).toContain('✓ CLAUDE.md: looprig’s block is current.');
    expect(read('CLAUDE.md')).toBe(before);
  });

  it('--no-context-files leaves the context files alone', async () => {
    writeApplication();

    const result = await looprig(
      'setup',
      '--harness',
      'codex',
      '--no-hooks',
      '--no-context-files'
    );

    expect(result.code).toBe(EXIT_OK);
    expect(exists('AGENTS.md')).toBe(false);
    expect(result.out).not.toContain('AGENTS.md:');
  });

  it('--dry-run names the context files it would write, and writes none', async () => {
    const result = await looprig(
      'setup',
      '--harness',
      'claude',
      '--harness',
      'gemini',
      '--dry-run'
    );

    expect(result.out).toContain(
      '· put looprig’s block into CLAUDE.md, GEMINI.md, leaving the rest of each file as it is'
    );
    expect(exists('CLAUDE.md')).toBe(false);
  });

  it('reports a context file with half a block, leaves it alone, and still finishes', async () => {
    writeApplication();
    write('GEMINI.md', '# Notes\n\n<!-- looprig:begin -->\nhalf\n');

    const result = await looprig('setup', '--harness', 'gemini', '--no-hooks');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(
      '· Context files not written: GEMINI.md: has one of looprig’s markers without the other.'
    );
    expect(read('GEMINI.md')).toBe('# Notes\n\n<!-- looprig:begin -->\nhalf\n');
    expect(result.out).toContain('Next:');
  });

  it('adds the onboard flow to a project that was made before it existed', async () => {
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});

    const result = await looprig('setup', '--harness', 'claude', '--no-hooks');

    expect(result.out).toContain('✓ Flow "onboard" added');
    expect(exists('.looprig/loops/onboard.json')).toBe(true);
  });
});

describe('update', () => {
  it('rebuilds the profile and the block when the repository’s commands change', async () => {
    writeApplication();
    await looprig('setup', '--harness', 'claude', '--no-hooks');

    write('package.json', {
      name: 'acme',
      packageManager: 'pnpm@9.1.0',
      scripts: {build: 'tsc', test: 'vitest run', lint: 'eslint .'},
    });
    const file = path.join(root, 'package.json');
    const stat = fs.statSync(file);
    fs.utimesSync(file, stat.atime, new Date(stat.mtimeMs + 5000));
    const result = await looprig('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(
      '✓ CLAUDE.md: looprig’s block brought up to date; the rest is as it was.'
    );
    expect(read('CLAUDE.md')).toContain('- lint: `pnpm run lint`');
  });

  it('adds the onboard flow and the block to a project set up by an earlier looprig', async () => {
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    write('.claude/settings.json', {});

    const result = await looprig('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('✓ Flow "onboard" added');
    expect(result.out).toContain(
      '✓ CLAUDE.md: created, holding looprig’s block.'
    );
    expect(result.out).toContain('/looprig-onboard in your harness');
  });

  it('--no-context-files leaves the context files alone', async () => {
    write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    write('.claude/settings.json', {});

    await looprig('update', '--no-context-files');

    expect(exists('CLAUDE.md')).toBe(false);
  });
});

describe('sync', () => {
  /** Changes the root manifest's scripts, as an edit would, and re-indexes. */
  async function addLintScript(): Promise<void> {
    write('package.json', {
      name: 'acme',
      packageManager: 'pnpm@9.1.0',
      scripts: {build: 'tsc', test: 'vitest run', lint: 'eslint .'},
    });
    const file = path.join(root, 'package.json');
    const stat = fs.statSync(file);
    fs.utimesSync(file, stat.atime, new Date(stat.mtimeMs + 5000));
    await looprig('index');
  }

  it('--check reports a block that no longer matches the commands, and sync brings it into line', async () => {
    writeApplication();
    await looprig('setup', '--harness', 'claude', '--no-hooks');
    expect((await looprig('sync', '--check')).out).toContain(
      '✓ CLAUDE.md — looprig’s block in sync'
    );
    await addLintScript();

    const stale = await looprig('sync', '--check');

    expect(stale.code).toBe(EXIT_NOT_YET);
    expect(stale.out).toContain('✗ CLAUDE.md — looprig’s block is out of date');
    expect(read('CLAUDE.md')).not.toContain('- lint:');

    const applied = await looprig('sync');

    expect(applied.code).toBe(EXIT_OK);
    expect(applied.out).toContain('· CLAUDE.md — looprig’s block updated');
    expect(applied.out).not.toContain('Already in sync.');
    expect(read('CLAUDE.md')).toContain('- lint: `pnpm run lint`');
    expect((await looprig('sync', '--check')).code).toBe(EXIT_OK);
  });

  it('never puts a block into a context file that has none', async () => {
    writeApplication();
    write('AGENTS.md', '# Rules\n');
    await looprig(
      'setup',
      '--harness',
      'codex',
      '--no-hooks',
      '--no-context-files'
    );

    const checked = await looprig('sync', '--check');
    await looprig('sync');

    expect(checked.code).toBe(EXIT_OK);
    expect(checked.out).not.toContain('AGENTS.md');
    expect(read('AGENTS.md')).toBe('# Rules\n');
    expect(exists('CLAUDE.md')).toBe(false);
  });
});

describe('context', () => {
  it('prints what is known about the application, read as it is now', async () => {
    await looprig('init');
    writeApplication();

    const result = await looprig('context');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('# Application context — acme');
    expect(result.out).toContain('- `@acme/core` — packages/core (node)');
    expect(result.out).toContain('- test `pnpm run test`');
    expect(result.out).toContain(
      'The `onboard` loop surveys it and records that'
    );
  });

  it('status says what the application is once the profile is built', async () => {
    await looprig('init');
    writeApplication();
    await looprig('index');

    const status = await looprig('status');

    expect(status.out).toContain('## This application');
    expect(status.out).toContain(
      '**acme** — 2 packages (pnpm): packages/core.'
    );
  });
});
