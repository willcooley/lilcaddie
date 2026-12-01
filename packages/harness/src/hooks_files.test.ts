import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {ENV, type HarnessId} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {handleHook} from './hooks.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-files-'));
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

function reserves(client: string, globs: readonly string[]): void {
  const session = openProject(root, {actor: `mcp:${client}`});
  try {
    session.engine.reserveFiles({globs, note: 'Reworking invoices'});
  } finally {
    session.close();
  }
}

const calls = (harness: HarnessId, file: string, tool = 'Edit') =>
  handleHook(
    harness,
    'pre-tool',
    JSON.stringify({
      cwd: root,
      session_id: 'session-a',
      tool_name: tool,
      tool_input: {file_path: path.join(root, file)},
    }),
    {cwd: root}
  );

function refusal(reply: Awaited<ReturnType<typeof calls>>): string | null {
  return reply.output === null ? null : JSON.stringify(reply.output);
}

describe('a write to a file another agent reserved', () => {
  it('is refused, and told who holds it, until when, and what to do', async () => {
    reserves('claude-code', ['src/billing/**']);

    const refused = refusal(await calls('codex', 'src/billing/invoice.ts'));

    expect(refused).toContain('src/billing/invoice.ts');
    expect(refused).toContain('claude reserved');
    expect(refused).toContain('2026-01-01T01:00:00.000Z');
    expect(refused).toContain('Reworking invoices');
    expect(refused).toContain('agent_send');
    expect(refused).toContain('lilcaddie files release');
  });

  it('is let through for the agent that reserved it, for other files, and for reading', async () => {
    reserves('claude-code', ['src/billing/**']);

    expect(refusal(await calls('claude', 'src/billing/invoice.ts'))).toBeNull();
    expect(refusal(await calls('codex', 'src/shop/cart.ts'))).toBeNull();
    expect(
      refusal(await calls('codex', 'src/billing/invoice.ts', 'Read'))
    ).toBeNull();
  });

  it('is let through once the reservation has run out', async () => {
    reserves('claude-code', ['src/billing/**']);

    vi.stubEnv(ENV.now, '2026-01-01T01:00:00.000Z');

    expect(refusal(await calls('codex', 'src/billing/invoice.ts'))).toBeNull();
  });

  it('holds a session to the name it was started under', async () => {
    reserves('claude-code', ['src/billing/**']);

    vi.stubEnv(ENV.agent, 'claude:reviewer');

    expect(refusal(await calls('claude', 'src/billing/invoice.ts'))).toContain(
      'this session is \\"claude:reviewer\\"'
    );
  });
});
