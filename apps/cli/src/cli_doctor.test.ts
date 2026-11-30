import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {allowLongTests, clearLooprigEnv, writeFixture} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// Each test runs whole looprig commands, which open the store and ask git.
allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-doctor-'));
  clearLooprigEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Fails on Windows if any command left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);

describe('doctor', () => {
  it('says there is no project, and how to make one', async () => {
    const result = await looprig('doctor');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(/✗ There is no looprig project here/);
    expect(result.out).toMatch(/→ looprig setup/);
    expect(result.out).toMatch(/1 thing\(s\) to fix/);
  });

  it('finds nothing to fix in a project whose gates run nothing that is missing', async () => {
    writeFixture(root, '.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
    });
    const result = await looprig('doctor');
    expect(result.out).toMatch(/✓ Definitions are valid: 1 loop\(s\)/);
    expect(result.out).toMatch(/· Nothing has been run here yet/);
    // Reading must not be what creates the record.
    expect(fs.existsSync(path.join(root, '.looprig', 'state'))).toBe(false);
    expect(result.out).not.toMatch(/^✗/m);
    expect(result.out).toMatch(/Nothing needs fixing\./);
    expect(result.code).toBe(EXIT_OK);
  });

  it('names a program a gate runs that is not installed, wherever in the gate it is', async () => {
    writeFixture(root, '.looprig/loops/work.json', {
      name: 'work',
      phases: [
        {
          id: 'do',
          gates: [
            {type: 'command', run: 'no-such-program-a1 --check'},
            {
              type: 'custom',
              name: 'scan',
              options: {tools: [{command: 'no-such-program-b2 scan .'}]},
            },
          ],
        },
      ],
    });
    writeFixture(
      root,
      '.looprig/gates/scan.mjs',
      'export default () => ({pass: true, message: ""});\n'
    );
    const result = await looprig('doctor');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.out).toMatch(/✗ `no-such-program-a1` is not installed/);
    expect(result.out).toMatch(/✗ `no-such-program-b2` is not installed/);
    expect(result.out).toMatch(/gate of the "work" loop runs it/);
    expect(result.out).toMatch(/2 thing\(s\) to fix/);
  });

  it('reports an invalid definition, and a custom gate with no file, as things to fix', async () => {
    writeFixture(root, '.looprig/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'custom', name: 'missing'}]}],
    });
    const missing = await looprig('doctor');
    expect(missing.out).toMatch(/custom gate "missing" has no file/);
    expect(missing.code).toBe(EXIT_ERROR);

    fs.writeFileSync(path.join(root, '.looprig/loops/work.json'), '{ "name": ');
    const broken = await looprig('doctor');
    expect(broken.code).toBe(EXIT_ERROR);
    expect(broken.out).toMatch(/✗ A definition is invalid/);
    expect(broken.out).toMatch(/→ looprig validate/);
  });
});

describe('help', () => {
  it('opens with where to start, groups the commands, and keeps plumbing to one line', async () => {
    const {out, code} = await looprig('help');
    expect(code).toBe(EXIT_OK);
    expect(out).toMatch(/^Start here:$/m);
    expect(out).toMatch(/^Run a loop:$/m);
    expect(out).toMatch(
      /^ {2}doctor +Check this repository is set up to work/m
    );
    // A dot inside a name does not end a summary.
    expect(out).toMatch(
      /^ {2}init +Create \.looprig\/ here, with an example loop\.$/m
    );
    // A long summary is cut to its opening; `--help` has the rest.
    expect(out).not.toMatch(/--no-context-files/);
    expect(out).toMatch(
      /^Run by a harness or by looprig itself, not by you: .*\bhook\b/m
    );
    expect(out).not.toMatch(/^ {2}hook /m);
  });
});
