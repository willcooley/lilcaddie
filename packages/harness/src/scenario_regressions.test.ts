import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {handleHook} from './hooks.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hook-scenario-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function start(loop: string): void {
  const session = openProject(root, {actor: 'test'});
  try {
    session.engine.startRun(loop, {goal: 'g'});
  } finally {
    session.close();
  }
}

const statusOf = (): string | undefined => {
  const session = openProject(root, {actor: 'test'});
  try {
    return session.engine.currentRun()?.status;
  } finally {
    session.close();
  }
};

describe('pre-tool', () => {
  beforeEach(() => {
    write('.lilcaddie/loops/fix.json', {
      name: 'fix',
      phases: [
        {id: 'fix', protect: ['test.js'], gates: [{type: 'file', path: 'X'}]},
      ],
    });
    write('test.js', '// the test');
    start('fix');
  });

  const editOf = (file: string) =>
    handleHook(
      'claude',
      'pre-tool',
      JSON.stringify({
        cwd: root,
        tool_name: 'Edit',
        tool_input: {file_path: file},
      }),
      {cwd: root}
    );

  it('refuses a protected path spelled in another case where the file system would resolve it', async () => {
    const reply = await editOf(path.join(root, 'TEST.JS'));
    const caseInsensitive =
      process.platform === 'win32' || process.platform === 'darwin';
    expect(JSON.stringify(reply.output).includes('"deny"')).toBe(
      caseInsensitive
    );
  });

  it('still refuses the exact path, and allows an unprotected one', async () => {
    expect(JSON.stringify((await editOf('test.js')).output)).toContain(
      '"deny"'
    );
    expect((await editOf('src/app.js')).output).toBeNull();
  });
});

describe('a payload that starts with a byte-order mark', () => {
  it('is still read: the stop hook sends the agent back', async () => {
    write('.lilcaddie/loops/a.json', {
      name: 'a',
      phases: [{id: 'work', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    start('a');
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-else-'));
    try {
      const reply = await handleHook(
        'claude',
        'stop',
        `\uFEFF${JSON.stringify({cwd: root})}`,
        {cwd: elsewhere}
      );
      expect(reply.output).toMatchObject({decision: 'block'});
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });
});

describe('stop, in a phase that only lacks a human’s approval', () => {
  it('lets the agent stop at once instead of sending it back until the budget runs out', async () => {
    write('.lilcaddie/loops/release.json', {
      name: 'release',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    start('release');
    const reply = await handleHook(
      'claude',
      'stop',
      JSON.stringify({cwd: root}),
      {
        cwd: root,
      }
    );
    expect(reply.output).toBeNull();
    expect(statusOf()).toBe('escalated');
  });
});
