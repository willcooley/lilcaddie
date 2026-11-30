import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// Each test runs whole commands against a project it has just set up.
allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-protect-'));
  clearLooprigEnv();
  writeFixture(root, '.looprig/loops/bugfix.json', {
    name: 'bugfix',
    phases: [{id: 'fix', gates: [{type: 'command', run: 'npm test'}]}],
  });
  writeFixture(root, '.claude/settings.json', {hooks: {}});
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);

describe('looprig sandbox run, and what the host runs afterwards', () => {
  it('gives a harness the definitions and its own settings read-only', async () => {
    const result = await looprig('sandbox', 'run', '--print', '--', 'claude');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/target=\/workspace\/\.looprig\/loops,readonly/);
    // The harness's folder whole: a file alone is got round by renaming
    // the folder it is in.
    expect(result.out).toMatch(/target=\/workspace\/\.claude,readonly/);
    // The repository itself is still the agent's to work in.
    expect(result.out).toMatch(/target=\/workspace(?!\/)(?!,readonly)/);
  });

  it('leaves them writable only when the person says so', async () => {
    const result = await looprig(
      'sandbox',
      'run',
      '--print',
      '--writable-definitions',
      '--',
      'claude'
    );

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).not.toContain('readonly');
  });
});
