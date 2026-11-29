import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject, recordExposure, relevantMemories} from '@looprig/core';
import {sha256} from '@looprig/shared';
import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// Each test runs whole commands, and their gates run shell commands.
allowLongTests();

let root: string;

const INSTRUCTIONS = 'Check the release notes.';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-tune-'));
  clearLooprigEnv();
  writeFixture(root, '.looprig/loops/release.json', {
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
  // Fails on Windows if a command left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);

/** Gives an agent the status, as the MCP server does. */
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
    await looprig('start', 'release');
    // The command line is a person's interface: its status records nothing.
    await looprig('status');

    const report = await looprig('tune', 'report');

    expect(report.code).toBe(EXIT_OK);
    expect(report.out).toMatch(/^No exposure recorded yet\./);
  });

  it('sets how phases came out beside the instructions and memories shown', async () => {
    await looprig('memory', 'add', 'The notes are in CHANGELOG.md.');
    await looprig('start', 'release');
    showStatus();
    await looprig('advance');
    showStatus();
    await looprig('evidence', 'add', 'checked', 'Read them.');
    await looprig('advance');

    const report = await looprig('tune', 'report');

    expect(report.code).toBe(EXIT_OK);
    const counts = 'shown 1 · passed 1 · first try 0 · failed evaluations 1';
    expect(report.out).toContain(
      `release/prepare ${sha256(INSTRUCTIONS).slice(0, 12)} — ${counts}`
    );
    expect(report.out).toMatch(new RegExp(`m_[a-z0-9]+ — ${counts}`));
    expect(report.out).toContain('The notes are in CHANGELOG.md.');
    expect(report.out).toContain('From 2 exposure record(s).');
  });
});
