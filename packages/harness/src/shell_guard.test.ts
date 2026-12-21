import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, type Engine} from '@lilcaddie/core';
import {ENV, type HarnessId, type HookEvent} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {handleHook} from './hooks.js';
import {discardingGit} from './shell_guard.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-shell-guard-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do'}],
  });
  writeFixture(root, 'src/billing/invoice.ts', 'export const total = 1;\n');
  writeFixture(root, 'src/shop/cart.ts', 'export const items = [];\n');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function withEngine<T>(actor: string, use: (engine: Engine) => T): T {
  const session = openProject(root, {actor});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

function claudeReserves(glob: string): void {
  withEngine('mcp:claude-code', engine =>
    engine.reserveFiles({globs: [glob], note: 'Reworking invoices'})
  );
}

const hook = (
  event: HookEvent,
  payload: Readonly<Record<string, unknown>>,
  harness: HarnessId = 'codex'
) =>
  handleHook(harness, event, JSON.stringify({cwd: root, ...payload}), {
    cwd: root,
  });

const runs = (command: string, session = 'session-b', call = 'call-1') =>
  hook('pre-tool', {
    session_id: session,
    tool_use_id: call,
    tool_name: 'Bash',
    tool_input: {command},
  });

const ran = (command: string, session = 'session-b', call = 'call-1') =>
  hook('post-tool', {
    session_id: session,
    tool_use_id: call,
    tool_name: 'Bash',
    tool_input: {command},
  });

function said(reply: Awaited<ReturnType<typeof hook>>): string | null {
  return reply.output === null ? null : JSON.stringify(reply.output);
}

describe('a shell line with a long run of brackets', () => {
  it('is read in time that does not grow with the square of its length', () => {
    const long = `git status ${')'.repeat(100_000)}x`;
    const began = performance.now();
    discardingGit(long);
    expect(performance.now() - began).toBeLessThan(2_000);
  });
});

describe('a git command that throws working-tree changes away', () => {
  it.each([
    ['git reset --hard', null],
    ['git -C sub reset --hard HEAD~1', null],
    ['npm test && git clean -fdx', null],
    ['git stash', null],
    ['git stash -u', null],
    ['git stash push -- src/a.ts', ['src/a.ts']],
    ['git checkout -- src/a.ts src/b.ts', ['src/a.ts', 'src/b.ts']],
    ['git checkout .', ['.']],
    ['git checkout -f main', null],
    ['git restore src/a.ts', ['src/a.ts']],
    ['git restore --staged --worktree src/a.ts', ['src/a.ts']],
    ['git switch --discard-changes main', null],
    ['(cd sub && git reset --hard)', null],
    ['GIT_DIR=.git git reset --hard', null],
  ])('is seen in %s', (line, paths) => {
    expect(discardingGit(line)?.paths ?? null).toEqual(paths);
    expect(discardingGit(line)).not.toBeNull();
  });

  it.each([
    'git status',
    'git checkout main',
    'git checkout -b topic',
    'git restore --staged src/a.ts',
    'git stash list',
    'git stash pop',
    'git clean -n',
    'git reset HEAD~1',
    'echo git reset --hard',
    'grep -rn "git reset --hard" docs',
  ])('is not seen in %s', line => {
    expect(discardingGit(line)).toBeNull();
  });

  it('runs where nobody else works in the checkout', async () => {
    expect(said(await runs('git reset --hard'))).toBeNull();
    expect(said(await runs('git stash'))).toBeNull();
  });

  it('is refused while another agent has files reserved, unless it names only files nobody reserved', async () => {
    claudeReserves('src/billing/**');

    const whole = said(await runs('git reset --hard'));
    const folder = said(await runs('git checkout -- src'));
    const reserved = said(await runs('git restore src/billing/invoice.ts'));
    const own = said(await runs('git restore src/shop/cart.ts'));

    expect(whole).toContain('this command was not run');
    expect(whole).toContain('claude has files reserved');
    expect(folder).toContain('this command was not run');
    expect(reserved).toContain('src/billing/invoice.ts');
    expect(reserved).toContain('claude reserved');
    expect(own).toBeNull();
  });

  it('is refused while another session holds the checkout, whatever it names', async () => {
    writeFixture(root, '.lilcaddie/config.json', {checkout: {oneWriter: true}});
    await hook(
      'pre-tool',
      {
        session_id: 'session-a',
        tool_name: 'Edit',
        tool_input: {file_path: path.join(root, 'src/billing/invoice.ts')},
      },
      'claude'
    );

    const refused = said(await runs('git restore src/shop/cart.ts'));

    expect(refused).toContain('another session holds this checkout');
  });

  it('is let through in monitor mode, and the agent is told it would have been refused', async () => {
    writeFixture(root, '.lilcaddie/config.json', {guard: {mode: 'monitor'}});
    claudeReserves('src/billing/**');

    const reply = said(await runs('git reset --hard'));

    expect(reply).toContain('monitor mode');
    expect(reply).toContain('git reset --hard');
  });
});

describe('a shell command run while another agent has files reserved', () => {
  function git(...args: string[]): void {
    execFileSync('git', args, {cwd: root, stdio: 'ignore'});
  }

  beforeEach(() => {
    git('init', '-q', '-b', 'main');
    git('add', 'src');
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.test',
      'commit',
      '-q',
      '-m',
      'base'
    );
    claudeReserves('src/billing/**');
  });

  it('is told, afterwards, which of that agent’s files changed while it ran', async () => {
    const command = "sed -i 's/1/2/' src/billing/invoice.ts";
    await runs(command);
    fs.writeFileSync(
      path.join(root, 'src/billing/invoice.ts'),
      'export const total = 22;\n'
    );

    const told = said(await ran(command));

    expect(told).toContain('files that claude reserved changed');
    expect(told).toContain('src/billing/invoice.ts');
    expect(told).toContain('agent_send');
    const recorded = withEngine('test', engine =>
      engine.activity({name: 'guard:shell-touched-reserved', limit: 5})
    );
    expect(recorded).toHaveLength(1);
  });

  it('is told nothing where it changed only files nobody reserved', async () => {
    await runs('npm run fix');
    fs.writeFileSync(path.join(root, 'src/shop/cart.ts'), 'export {};\n');

    expect(said(await ran('npm run fix'))).toBeNull();
  });

  it('pairs each command with its own call, so two at once are told apart', async () => {
    await runs('first', 'session-b', 'call-1');
    fs.writeFileSync(
      path.join(root, 'src/billing/invoice.ts'),
      'export const total = 333;\n'
    );
    await runs('second', 'session-b', 'call-2');

    const first = said(await ran('first', 'session-b', 'call-1'));
    const second = said(await ran('second', 'session-b', 'call-2'));

    expect(first).toContain('src/billing/invoice.ts');
    expect(second).toBeNull();
  });
});
