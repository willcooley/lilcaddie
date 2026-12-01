import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-context-'));
  clearLilCaddieEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);
const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));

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

    const result = await lilcaddie('init');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(
      'Its test gates run `pnpm run test`, read from this repository’s manifests.'
    );
    const loop = read('.lilcaddie/loops/feature.json');
    expect(loop).toContain('pnpm run test');
    expect(loop).not.toContain('npm test');
  });

  it('keeps the default, and says so, where no test command can be read', async () => {
    const result = await lilcaddie('init');

    expect(result.out).toContain(
      'Its test gates run `npm test`, the default, because no test command could be read from this repository.'
    );
    expect(read('.lilcaddie/loops/feature.json')).toContain('npm test');
  });

  it('installs the onboard flow, with the gate that checks its notes', async () => {
    await lilcaddie('init');

    expect(exists('.lilcaddie/loops/onboard.json')).toBe(true);
    expect(exists('.lilcaddie/gates/context-written.mjs')).toBe(true);
    expect((await lilcaddie('validate')).code).toBe(EXIT_OK);
  });
});

describe('setup', () => {
  it('builds the profile, writes lilcaddie’s block into the context file, and says to onboard', async () => {
    writeApplication();
    write('CLAUDE.md', '# Acme\n\nOur rules.\n');

    const result = await lilcaddie(
      'setup',
      '--harness',
      'claude',
      '--no-hooks'
    );

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(
      '✓ Application profile: 2 package(s) and 2 command(s) read from the manifests; tests run with `pnpm run test`.'
    );
    expect(result.out).toContain(
      '✓ CLAUDE.md: lilcaddie’s block added at the end; the rest is as it was.'
    );
    expect(result.out).toContain(
      'First, have an agent record what this application is: /lilcaddie-onboard in your harness'
    );
    const file = read('CLAUDE.md');
    expect(
      file.startsWith('# Acme\n\nOur rules.\n\n<!-- lilcaddie:begin')
    ).toBe(true);
    expect(file).toContain('2. Call `app_context` before working on the code.');
    expect(file).toContain('- test: `pnpm run test`');
    expect(exists('.claude/commands/lilcaddie-onboard.md')).toBe(true);
  });

  it('a second run finds the block current and leaves the file as it is', async () => {
    writeApplication();
    await lilcaddie('setup', '--harness', 'claude', '--no-hooks');
    const before = read('CLAUDE.md');

    const again = await lilcaddie('setup', '--harness', 'claude', '--no-hooks');

    expect(again.out).toContain('✓ CLAUDE.md: lilcaddie’s block is current.');
    expect(read('CLAUDE.md')).toBe(before);
  });

  it('--no-context-files leaves the context files alone', async () => {
    writeApplication();

    const result = await lilcaddie(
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
    const result = await lilcaddie(
      'setup',
      '--harness',
      'claude',
      '--harness',
      'gemini',
      '--dry-run'
    );

    expect(result.out).toContain(
      '· put lilcaddie’s block into CLAUDE.md, GEMINI.md, leaving the rest of each file as it is'
    );
    expect(exists('CLAUDE.md')).toBe(false);
  });

  it('reports a context file with half a block, leaves it alone, and still finishes', async () => {
    writeApplication();
    write('GEMINI.md', '# Notes\n\n<!-- lilcaddie:begin -->\nhalf\n');

    const result = await lilcaddie(
      'setup',
      '--harness',
      'gemini',
      '--no-hooks'
    );

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(
      '· Context files not written: GEMINI.md: has one of lilcaddie’s markers without the other.'
    );
    expect(read('GEMINI.md')).toBe(
      '# Notes\n\n<!-- lilcaddie:begin -->\nhalf\n'
    );
    expect(result.out).toContain('Next:');
  });

  it('adds the onboard flow to a project that was made before it existed', async () => {
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});

    const result = await lilcaddie(
      'setup',
      '--harness',
      'claude',
      '--no-hooks'
    );

    expect(result.out).toContain('✓ Flow "onboard" added');
    expect(exists('.lilcaddie/loops/onboard.json')).toBe(true);
  });
});

describe('update', () => {
  it('rebuilds the profile and the block when the repository’s commands change', async () => {
    writeApplication();
    await lilcaddie('setup', '--harness', 'claude', '--no-hooks');

    write('package.json', {
      name: 'acme',
      packageManager: 'pnpm@9.1.0',
      scripts: {build: 'tsc', test: 'vitest run', lint: 'eslint .'},
    });
    const file = path.join(root, 'package.json');
    const stat = fs.statSync(file);
    fs.utimesSync(file, stat.atime, new Date(stat.mtimeMs + 5000));
    const result = await lilcaddie('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain(
      '✓ CLAUDE.md: lilcaddie’s block brought up to date; the rest is as it was.'
    );
    expect(read('CLAUDE.md')).toContain('- lint: `pnpm run lint`');
  });

  it('adds the onboard flow and the block to a project set up by an earlier lilcaddie', async () => {
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    write('.claude/settings.json', {});

    const result = await lilcaddie('update');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('✓ Flow "onboard" added');
    expect(result.out).toContain(
      '✓ CLAUDE.md: created, holding lilcaddie’s block.'
    );
    expect(result.out).toContain('/lilcaddie-onboard in your harness');
  });

  it('--no-context-files leaves the context files alone', async () => {
    write('.lilcaddie/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
    write('.claude/settings.json', {});

    await lilcaddie('update', '--no-context-files');

    expect(exists('CLAUDE.md')).toBe(false);
  });
});

describe('sync', () => {
  async function addLintScript(): Promise<void> {
    write('package.json', {
      name: 'acme',
      packageManager: 'pnpm@9.1.0',
      scripts: {build: 'tsc', test: 'vitest run', lint: 'eslint .'},
    });
    const file = path.join(root, 'package.json');
    const stat = fs.statSync(file);
    fs.utimesSync(file, stat.atime, new Date(stat.mtimeMs + 5000));
    await lilcaddie('index');
  }

  it('--check reports a block that no longer matches the commands, and sync brings it into line', async () => {
    writeApplication();
    await lilcaddie('setup', '--harness', 'claude', '--no-hooks');
    expect((await lilcaddie('sync', '--check')).out).toContain(
      '✓ CLAUDE.md — lilcaddie’s block in sync'
    );
    await addLintScript();

    const stale = await lilcaddie('sync', '--check');

    expect(stale.code).toBe(EXIT_NOT_YET);
    expect(stale.out).toContain(
      '✗ CLAUDE.md — lilcaddie’s block is out of date'
    );
    expect(read('CLAUDE.md')).not.toContain('- lint:');

    const applied = await lilcaddie('sync');

    expect(applied.code).toBe(EXIT_OK);
    expect(applied.out).toContain('· CLAUDE.md — lilcaddie’s block updated');
    expect(applied.out).not.toContain('Already in sync.');
    expect(read('CLAUDE.md')).toContain('- lint: `pnpm run lint`');
    expect((await lilcaddie('sync', '--check')).code).toBe(EXIT_OK);
  });

  it('never puts a block into a context file that has none', async () => {
    writeApplication();
    write('AGENTS.md', '# Rules\n');
    await lilcaddie(
      'setup',
      '--harness',
      'codex',
      '--no-hooks',
      '--no-context-files'
    );

    const checked = await lilcaddie('sync', '--check');
    await lilcaddie('sync');

    expect(checked.code).toBe(EXIT_OK);
    expect(checked.out).not.toContain('AGENTS.md');
    expect(read('AGENTS.md')).toBe('# Rules\n');
    expect(exists('CLAUDE.md')).toBe(false);
  });
});

describe('context', () => {
  it('prints what is known about the application, read as it is now', async () => {
    await lilcaddie('init');
    writeApplication();

    const result = await lilcaddie('context');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('# Application context — acme');
    expect(result.out).toContain('- `@acme/core` — packages/core (node)');
    expect(result.out).toContain('- test `pnpm run test`');
    expect(result.out).toContain(
      'The `onboard` loop surveys it and records that'
    );
  });

  it('status says what the application is once the profile is built', async () => {
    await lilcaddie('init');
    writeApplication();
    await lilcaddie('index');

    const status = await lilcaddie('status');

    expect(status.out).toContain('## This application');
    expect(status.out).toContain(
      '**acme** — 2 packages (pnpm): packages/core.'
    );
  });
});
