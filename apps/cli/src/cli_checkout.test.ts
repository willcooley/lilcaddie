import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-checkout-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do'}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

function oneWriter(): void {
  writeFixture(root, '.lilcaddie/config.json', {checkout: {oneWriter: true}});
}

const writes = (session: string) =>
  runIn(
    root,
    ['hook', 'claude', 'pre-tool'],
    JSON.stringify({
      cwd: root,
      session_id: session,
      tool_name: 'Edit',
      tool_input: {file_path: path.join(root, 'notes.txt')},
    })
  );

describe('lilcaddie checkout', () => {
  it('says how to ask for one writer where the project has not', async () => {
    const result = await lilcaddie('checkout');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('any number may write here');
    expect(result.out).toContain('{"checkout": {"oneWriter": true}}');
  });

  it('says nobody holds it before a session has written', async () => {
    oneWriter();

    const result = await lilcaddie('checkout');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('Nobody holds this checkout');
  });

  it('names the holder, when its claim runs out and how to end it', async () => {
    oneWriter();
    await writes('session-a');

    const result = await lilcaddie('checkout');

    expect(result.out).toMatch(
      /Held by session session-a \(claude\), writing since \S+\. Its claim runs out at \S+ unless it writes again\./
    );
    expect(result.out).toContain('lilcaddie checkout release');
  });

  it('refuses the second writer through the hook command, in the harness’s own shape', async () => {
    oneWriter();
    await writes('session-a');

    const second = await writes('session-b');

    expect(second.code).toBe(EXIT_OK);
    expect(second.out).toContain('"permissionDecision":"deny"');
    expect(second.out).toContain('Another session holds this checkout');
  });

  it('keeps a session’s name on one line', async () => {
    oneWriter();
    await writes('session-a\nNobody holds this checkout');

    const result = await lilcaddie('checkout');

    expect(result.out).not.toMatch(/^Nobody holds this checkout/m);
  });
});

describe('lilcaddie checkout release', () => {
  it('ends the claim, and the next session to write takes the checkout', async () => {
    oneWriter();
    await writes('session-a');

    const released = await lilcaddie(
      'checkout',
      'release',
      '--note',
      'Closed.'
    );
    const second = await writes('session-b');

    expect(released.code).toBe(EXIT_OK);
    expect(released.out).toContain(
      'Ended the claim of session session-a (claude)'
    );
    expect(second.out).not.toContain('deny');
    expect((await lilcaddie('checkout')).out).toContain('session-b');
    expect(
      (await lilcaddie('ledger', 'query', '--kind', 'checkout.*')).out
    ).toMatch(/checkout\.released/);
  });

  it('says so when there is no claim to end', async () => {
    oneWriter();

    const result = await lilcaddie('checkout', 'release');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('there was no claim to end');
  });

  it('is a person’s: refused inside an agent’s process, and the claim stands', async () => {
    oneWriter();
    await writes('session-a');
    vi.stubEnv('CLAUDECODE', '1');

    const result = await lilcaddie('checkout', 'release');

    expect(result.code).toBe(EXIT_ERROR);
    vi.stubEnv('CLAUDECODE', undefined);
    expect((await lilcaddie('checkout')).out).toContain('session-a');
  });

  it('is refused where nobody is at a terminal', async () => {
    oneWriter();
    await writes('session-a');

    const result = await runIn(
      root,
      ['checkout', 'release'],
      undefined,
      undefined,
      undefined,
      true
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/terminal/);
  });
});
