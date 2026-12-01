import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// Each test runs whole lilcaddie commands.
allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-activity-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

function writeProject(): void {
  const file = path.join(root, '.lilcaddie', 'loops', 'release.json');
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(
    file,
    JSON.stringify({
      name: 'release',
      phases: [{id: 'prepare', gates: [{type: 'evidence', kind: 'checked'}]}],
    })
  );
}

const SANDBOX_MARKER = path.join('.lilcaddie', 'state', 'SANDBOX_ACTIVE');

describe('the activity record', () => {
  it('records every command, with its arguments and who ran it', async () => {
    writeProject();
    await lilcaddie('start', 'release', '--goal', 'Ship 1.0');
    await lilcaddie('check');
    const listed = await lilcaddie('activity');
    expect(listed.code).toBe(EXIT_OK);
    const [newest] = listed.out.split('\n');
    expect(newest).toMatch(/^#2 .* ok {4}cli:check \d+ms by cli:/);
    expect(listed.out).toMatch(/#1 .* ok {4}cli:start \d+ms by cli:/);
    expect(listed.out).toContain('args: ["release","--goal","Ship 1.0"]');
    expect(listed.out).not.toMatch(/ERROR/);
  });

  it('records a failed command with its error, and --errors finds it', async () => {
    writeProject();
    await lilcaddie('status');
    const failed = await lilcaddie('start', 'nonexistent');
    expect(failed.code).toBe(EXIT_ERROR);
    const errors = await lilcaddie('activity', '--errors');
    expect(errors.out).toMatch(/ERROR cli:start/);
    expect(errors.out).toContain('E_NOT_FOUND: Unknown loop "nonexistent".');
    expect(errors.out).not.toMatch(/cli:status/);
  });

  it('records usage errors and unknown commands', async () => {
    writeProject();
    await lilcaddie('start', 'release', '--gaol', 'typo');
    await lilcaddie('frobnicate', 'now');
    const errors = await lilcaddie('activity', '--errors');
    expect(errors.out).toMatch(/ERROR cli:unknown/);
    expect(errors.out).toContain('unknown command "frobnicate now"');
    expect(errors.out).toMatch(/ERROR cli:start/);
    expect(errors.out).toMatch(/gaol/);
  });

  it('records a refused approval, so the attempt is on record', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    vi.stubEnv('CLAUDECODE', '1');
    expect((await lilcaddie('approve')).code).toBe(EXIT_ERROR);
    vi.stubEnv('CLAUDECODE', undefined);
    const errors = await lilcaddie('activity', '--errors', '--tool', 'approve');
    expect(errors.out).toMatch(/ERROR cli:approve/);
    expect(errors.out).toContain('E_HUMAN_ONLY');
    expect(errors.out).toMatch(/\[r_[a-z0-9]+\]/);
  });

  it('does not record --help', async () => {
    writeProject();
    await lilcaddie('approve', '--help');
    expect((await lilcaddie('activity')).out).toBe('No matching activity.');
  });

  it('records nothing, and does not complain, where there is no project', async () => {
    const outside = await lilcaddie('status');
    expect(outside.code).toBe(EXIT_ERROR);
    expect(outside.err).not.toMatch(/was not recorded/);
    expect(fs.existsSync(path.join(root, '.lilcaddie'))).toBe(false);
  });

  it('summarizes calls and errors per command', async () => {
    writeProject();
    await lilcaddie('status');
    await lilcaddie('status');
    await lilcaddie('start', 'nope');
    const summary = await lilcaddie('activity', 'summary');
    expect(summary.code).toBe(EXIT_OK);
    expect(summary.out).toMatch(/cli:status +2 calls +0 errors/);
    expect(summary.out).toMatch(/cli:start +1 calls +1 errors/);
    expect(summary.out).toMatch(/total: 3 calls, 1 errors/);
  });

  it('an empty record says so', async () => {
    writeProject();
    expect((await lilcaddie('activity', 'summary')).out).toBe(
      'No activity recorded.'
    );
  });

  it('filters by source and rejects an unknown one', async () => {
    writeProject();
    await lilcaddie('status');
    expect((await lilcaddie('activity', '--source', 'mcp')).out).toBe(
      'No matching activity.'
    );
    expect((await lilcaddie('activity', '--source', 'cli')).out).toMatch(
      /cli:status/
    );
    const bad = await lilcaddie('activity', '--source', 'telepathy');
    expect(bad.code).toBe(EXIT_ERROR);
    expect(bad.err).toMatch(/--source must be one of: mcp, cli, harness/);
  });

  it('tells the user when a command could not be recorded', async () => {
    writeProject();
    await lilcaddie('status');
    fs.writeFileSync(
      path.join(root, SANDBOX_MARKER),
      JSON.stringify({pid: process.pid, startedAt: '2026-11-27T00:00:00Z'})
    );
    const blocked = await lilcaddie('status');
    expect(blocked.code).toBe(EXIT_ERROR);
    expect(blocked.err).toMatch(/this command was not recorded/);
    fs.rmSync(path.join(root, SANDBOX_MARKER));
  });

  it('recording a command never changes its exit code', async () => {
    writeProject();
    await lilcaddie('start', 'release');
    fs.writeFileSync(
      path.join(root, SANDBOX_MARKER),
      JSON.stringify({pid: 2 ** 30, startedAt: '2026-11-27T00:00:00Z'})
    );
    expect((await lilcaddie('status')).code).toBe(EXIT_OK);
  });

  it('the record survives in the ledger and verifies', async () => {
    writeProject();
    await lilcaddie('start', 'nope');
    const events = await lilcaddie('ledger', 'query', '--kind', 'activity.*');
    expect(events.out).toMatch(/activity\.recorded .*"name":"start"/);
    expect((await lilcaddie('ledger', 'verify')).out).toMatch(
      /the chain is intact/
    );
  });
});
