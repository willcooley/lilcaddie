import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, recordExposure, relevantMemories} from '@lilcaddie/core';
import {ENV, sha256} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

const INSTRUCTIONS = 'Check the release notes.';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-tune-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/release.json', {
    name: 'release',
    phases: [
      {
        id: 'prepare',
        instructions: INSTRUCTIONS,
        gates: [{type: 'evidence', kind: 'checked'}],
      },
    ],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

function showStatus(): void {
  const session = openProject(root, {actor: 'mcp:test'});
  try {
    const view = session.engine.status();
    recordExposure(
      session.engine,
      view,
      relevantMemories(session.engine, view),
      'mcp'
    );
  } finally {
    session.close();
  }
}

describe('tune report', () => {
  it('says how an exposure comes to be recorded when there is none', async () => {
    await lilcaddie('start', 'release');
    await lilcaddie('status');

    const report = await lilcaddie('tune', 'report');

    expect(report.code).toBe(EXIT_OK);
    expect(report.out).toMatch(/^No exposure recorded yet\./);
  });

  it('records what `lilcaddie status` showed an agent in its own process, once', async () => {
    await lilcaddie('start', 'release');
    vi.stubEnv('CLAUDECODE', '1');
    await lilcaddie('status');
    await lilcaddie('status');
    vi.stubEnv('CLAUDECODE', undefined);

    const report = await lilcaddie('tune', 'report');

    expect(report.out).toContain(
      `release/prepare ${sha256(INSTRUCTIONS).slice(0, 12)} — shown 1`
    );
    expect(report.out).toContain('From 1 exposure record(s).');
  });

  it('records it for a harness the driver started, which reads its phase there', async () => {
    await lilcaddie('start', 'release');
    vi.stubEnv(ENV.driver, '1');
    await lilcaddie('status');
    vi.stubEnv(ENV.driver, undefined);

    expect((await lilcaddie('tune', 'report')).out).toContain(
      'From 1 exposure record(s).'
    );
  });

  it('records it for `status --json` too, which carries the same instructions', async () => {
    await lilcaddie('start', 'release');
    vi.stubEnv('CLAUDECODE', '1');
    await lilcaddie('status', '--json');
    vi.stubEnv('CLAUDECODE', undefined);

    expect((await lilcaddie('tune', 'report')).out).toContain(
      'From 1 exposure record(s).'
    );
  });

  it('sets how phases came out beside the instructions and memories shown', async () => {
    await lilcaddie('memory', 'add', 'The notes are in CHANGELOG.md.');
    await lilcaddie('start', 'release');
    showStatus();
    await lilcaddie('advance');
    showStatus();
    await lilcaddie('evidence', 'add', 'checked', 'Read them.');
    await lilcaddie('advance');

    const report = await lilcaddie('tune', 'report');

    expect(report.code).toBe(EXIT_OK);
    const counts = 'shown 1 · passed 1 · first try 0 · failed evaluations 1';
    expect(report.out).toContain(
      `release/prepare ${sha256(INSTRUCTIONS).slice(0, 12)} — ${counts}`
    );
    expect(report.out).toMatch(new RegExp(`m_[a-z0-9]+ — ${counts}`));
    expect(report.out).toContain('The notes are in CHANGELOG.md.');
    expect(report.out).toContain('From 2 exposure record(s).');
  });

  it('lists a lesson drafted from a check that kept failing, for a person to keep', async () => {
    await lilcaddie('start', 'release');
    await lilcaddie('advance');
    await lilcaddie('advance');
    await lilcaddie('evidence', 'add', 'checked', 'Read them.');
    await lilcaddie('advance');

    const report = await lilcaddie('tune', 'report');

    expect(report.code).toBe(EXIT_OK);
    expect(report.out).toContain(
      'Lessons drafted from gate results, waiting for you:'
    );
    const drafted =
      /^ {2}(d_[a-z0-9]+) — The "evidence:checked" check of phase "prepare" failed 2 times before it passed\./m.exec(
        report.out
      );
    expect(drafted).not.toBeNull();
    expect((await lilcaddie('memory', 'list')).out).toBe('No memories.');

    const approved = await lilcaddie('approve', drafted?.[1] ?? '');

    expect(approved.code).toBe(EXIT_OK);
    expect((await lilcaddie('memory', 'list')).out).toMatch(
      /\(learning, loop:release, learned-[0-9a-f]{12}\) The "evidence:checked" check/
    );
    expect((await lilcaddie('tune', 'report')).out).not.toContain(
      'waiting for you'
    );
  });
});
