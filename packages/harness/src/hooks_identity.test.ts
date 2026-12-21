import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, type HarnessId, type HookEvent} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {handleHook} from './hooks.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-identity-'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const hook = (
  harness: HarnessId,
  event: HookEvent,
  payload: Readonly<Record<string, unknown>>
) =>
  handleHook(harness, event, JSON.stringify({cwd: root, ...payload}), {
    cwd: root,
  });

const runs = (command: string, tool = 'Bash') =>
  hook('claude', 'pre-tool', {
    session_id: 'session-a',
    tool_name: tool,
    tool_input: {command},
  });

function said(reply: Awaited<ReturnType<typeof hook>>): string | null {
  return reply.output === null ? null : JSON.stringify(reply.output);
}

describe('a shell command that changes who is acting', () => {
  it.each([
    'LILCADDIE_AGENT=reviewer lilcaddie evidence add --kind review',
    'export LILCADDIE_AGENT=reviewer',
    'unset LILCADDIE_AGENT && lilcaddie advance',
    'env -u LILCADDIE_AGENT lilcaddie advance',
    "$env:LILCADDIE_AGENT = 'reviewer'; lilcaddie advance",
    '$env:lilcaddie_agent="reviewer"',
    'Remove-Item Env:LILCADDIE_AGENT',
    "[Environment]::SetEnvironmentVariable('LILCADDIE_AGENT', 'x')",
    'cmd /c "set LILCADDIE_AGENT=reviewer&& lilcaddie advance"',
    'CLAUDECODE= lilcaddie approve',
    'env -u CLAUDECODE lilcaddie approve',
    'env -i PATH="$PATH" lilcaddie approve',
    'env - lilcaddie approve',
  ])('is refused: %s', async command => {
    const refused = said(await runs(command));

    expect(refused).toContain('this command was not run');
    expect(refused).toContain('this session is \\"claude\\"');
  });

  it('is refused in Claude Code’s PowerShell tool as in its Bash tool', async () => {
    const refused = said(
      await runs("$env:LILCADDIE_AGENT = 'reviewer'", 'PowerShell')
    );

    expect(refused).toContain('this command was not run');
  });

  it('is refused in monitor mode too, since the guard mode does not cover who is acting', async () => {
    writeFixture(root, '.lilcaddie/config.json', {guard: {mode: 'monitor'}});

    const refused = said(
      await runs('LILCADDIE_AGENT=reviewer lilcaddie advance')
    );

    expect(refused).toContain('this command was not run');
    expect(refused).not.toContain('monitor mode');
  });

  it.each([
    'echo "$LILCADDIE_AGENT"',
    'echo $env:LILCADDIE_AGENT',
    'printenv CLAUDECODE',
    'lilcaddie status',
    'git log --author=someone',
    'curl "https://example.test/?agent=1"',
    'node scripts/check.js --env -u',
  ])('is not what this is: %s', async command => {
    expect(said(await runs(command))).toBeNull();
  });

  it('is only looked for in a shell, not in a file an agent writes', async () => {
    const reply = await hook('claude', 'pre-tool', {
      session_id: 'session-a',
      tool_name: 'Write',
      tool_input: {
        file_path: path.join(root, 'notes.md'),
        content: 'LILCADDIE_AGENT=reviewer',
      },
    });

    expect(said(reply)).toBeNull();
  });
});

describe('a session that starts while another of its name is working', () => {
  async function heardFrom(session: string): Promise<void> {
    await hook('claude', 'prompt', {session_id: session, prompt: 'Carry on.'});
  }

  it('is told the two share what is held by name, and what to ask the person', async () => {
    await heardFrom('session-a');

    const started = said(
      await hook('claude', 'session-start', {session_id: 'session-b'})
    );

    expect(started).toContain('another session named \\"claude\\"');
    expect(started).toContain('session-a');
    expect(started).toContain('LILCADDIE_AGENT');
  });

  it('is told nothing where it has a name of its own, where it is that session again, or where the other went quiet', async () => {
    await heardFrom('session-a');

    vi.stubEnv(ENV.agent, 'reviewer');
    const named = said(
      await hook('claude', 'session-start', {session_id: 'session-b'})
    );
    vi.stubEnv(ENV.agent, undefined);
    const resumed = said(
      await hook('claude', 'session-start', {session_id: 'session-a'})
    );
    vi.stubEnv(ENV.now, '2026-01-01T00:31:00.000Z');
    const later = said(
      await hook('claude', 'session-start', {session_id: 'session-c'})
    );

    for (const started of [named, resumed, later]) {
      expect(started ?? '').not.toContain('another session named');
    }
  });
});
