/**
 * The evidence_observe tool, and how the tools report a gate that is only
 * observed or could not be judged, driven as a harness would drive them.
 */
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject} from '@looprig/core';
import {
  allowLongTests,
  exitWith,
  printThenExit,
  writeFixture,
} from '@looprig/testing';

import {connectRecorded} from './serve.js';
import {createMcpServer} from './server.js';

// evidence_observe runs shell commands, in a git repository each test builds.
allowLongTests();

let root: string;
let client: Client;

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

async function call(
  name: string,
  args: Record<string, unknown> = {}
): Promise<{text: string; isError: boolean}> {
  const result = await client.callTool({name, arguments: args});
  const content = Array.isArray(result.content) ? result.content : [];
  const text = content
    .map((part: unknown) =>
      typeof part === 'object' &&
      part !== null &&
      'text' in part &&
      typeof part.text === 'string'
        ? part.text
        : ''
    )
    .join('');
  return {text, isError: result.isError === true};
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-mcp-observe-'));
  write('.looprig/loops/tested.json', {
    name: 'tested',
    phases: [
      {
        id: 'test',
        gates: [
          {
            type: 'evidence',
            kind: 'test-run',
            observed: true,
            fresh: false,
            commands: [printThenExit('all good', 0), exitWith(2), exitWith(0)],
          },
          {type: 'file', path: 'TRIAL', mode: 'observe'},
        ],
      },
    ],
  });
  const server = createMcpServer(actor => {
    const session = openProject(root, {actor});
    return {
      engine: session.engine,
      close: () => {
        session.close();
      },
    };
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await connectRecorded(server, serverSide, {cwd: root, warn: () => undefined});
  client = new Client({name: 'test-harness', version: '0.0.0'});
  await client.connect(clientSide);
});

afterEach(async () => {
  await client.close();
  // Fails on Windows if any call left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

describe('evidence_observe', () => {
  it('is what satisfies a gate that wants observed evidence', async () => {
    await call('loop_start', {loop: 'tested'});
    // The agent's own word is recorded, and does not count.
    await call('evidence_add', {kind: 'test-run', summary: 'All tests pass.'});
    const before = await call('gate_check');
    expect(before.text).toContain('Not done yet:');
    expect(before.text).toContain('✗ evidence:test-run');
    expect(before.text).toContain('evidence_observe');

    const seen = await call('evidence_observe', {
      kind: 'test-run',
      command: printThenExit('all good', 0),
    });
    expect(seen.isError).toBe(false);
    expect(seen.text).toMatch(
      /Recorded "test-run" evidence #\d+: .* exited 0\./
    );
    expect(seen.text).toContain('all good');

    const after = await call('gate_check');
    expect(after.text).toContain('All gates pass.');
    expect(after.text).toContain('✓ evidence:test-run');
    // The observed-only gate still fails, is shown, and does not block.
    expect(after.text).toContain(
      '~ file:TRIAL (observed only, does not block)'
    );
    expect((await call('loop_advance')).text).toMatch(/^completed:/);
  });

  it('reports a failing command as failing, without pretending otherwise', async () => {
    await call('loop_start', {loop: 'tested'});
    const seen = await call('evidence_observe', {
      kind: 'test-run',
      command: exitWith(2),
    });
    expect(seen.isError).toBe(false);
    expect(seen.text).toMatch(/exited 2\./);
    expect((await call('gate_check')).text).toContain('1 did not exit 0');
  });

  it('answers with what to do when there is no run, or no command', async () => {
    const noRun = await call('evidence_observe', {
      kind: 'test-run',
      command: exitWith(0),
    });
    expect(noRun.isError).toBe(true);
    expect(noRun.text).toContain('There is no current run');

    await call('loop_start', {loop: 'tested'});
    const blank = await call('evidence_observe', {
      kind: 'test-run',
      command: '   ',
    });
    expect(blank.isError).toBe(true);
    expect(blank.text).toContain('say which command to run');
  });

  it('runs nothing a gate of the phase does not name, and says what it would run', async () => {
    await call('loop_start', {loop: 'tested'});
    // What an agent talked into it would ask for: a command of its own.
    const marker = path.join(root, 'RAN');
    const own = await call('evidence_observe', {
      kind: 'test-run',
      command: `echo ran > "${marker}"`,
    });
    expect(own.isError).toBe(true);
    expect(own.text).toContain('does not ask for');
    expect(own.text).toContain(exitWith(0));
    expect(own.text).toContain("a person's decision");
    expect(fs.existsSync(marker)).toBe(false);
    // Nor a named command somewhere else than its gate says.
    fs.mkdirSync(path.join(root, 'elsewhere'));
    const moved = await call('evidence_observe', {
      kind: 'test-run',
      command: exitWith(0),
      cwd: 'elsewhere',
    });
    expect(moved.isError).toBe(true);
    expect(moved.text).toContain('where its gate says it runs');
  });

  it('tells the agent in the status that observed evidence is wanted', async () => {
    const started = await call('loop_start', {loop: 'tested'});
    expect(started.text).toContain(
      'evidence: 1 "test-run" run(s) in this phase that looprig observed exit 0, of exactly `'
    );
    // The commands it may ask for are named: there is nothing else to run.
    expect(started.text).toContain(`\`${exitWith(0)}\``);
    expect(started.text).toContain('(observed only: recorded, does not block)');
  });
});
