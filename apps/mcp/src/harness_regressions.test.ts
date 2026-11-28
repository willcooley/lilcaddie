/**
 * Found by driving a loop through these tools from a model in a real harness.
 * Each test is a call an agent made and the answer it should have had.
 */
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject} from '@looprig/core';
import {writeFixture} from '@looprig/testing';

import {createMcpServer} from './server.js';

let root: string;
let client: Client;

interface Called {
  readonly text: string;
  readonly isError: boolean;
}

async function call(
  name: string,
  args: Record<string, unknown> = {}
): Promise<Called> {
  const result = await client.callTool({name, arguments: args});
  return {
    text: JSON.stringify(result.content),
    isError: result.isError === true,
  };
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-mcp-harness-'));
  writeFixture(root, '.looprig/loops/change.json', {
    name: 'change',
    phases: [
      {
        id: 'implement',
        outputs: {summary: {type: 'string'}, files: {type: 'number'}},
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
  await server.connect(serverSide);
  client = new Client({name: 'some-harness', version: '0.0.0'});
  await client.connect(clientSide);
});

afterEach(async () => {
  await client.close();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('a query that cannot match anything', () => {
  it('a misspelt event kind is refused, not answered with "no events"', async () => {
    await call('loop_start', {loop: 'change'});
    const typo = await call('ledger_query', {kind: 'run.strated'});
    expect(typo.isError).toBe(true);
    expect(typo.text).toContain('No event kind matches');
    expect(typo.text).toContain('run.started');
    const family = await call('ledger_query', {kind: 'bogus.*'});
    expect(family.isError).toBe(true);
    expect((await call('ledger_query', {kind: 'run.*'})).isError).toBe(false);
  });

  it('a memory scope no memory can have is refused, not answered with "no memories"', async () => {
    await call('memory_write', {content: 'The build needs Node 24.'});
    const wrong = await call('memory_recall', {
      query: 'build',
      scope: 'banana',
    });
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toContain('is not a memory scope');
    const right = await call('memory_recall', {query: 'build', scope: 'repo'});
    expect(right.text).toContain('The build needs Node 24.');
  });
});

describe('hints an agent can follow', () => {
  it('a number sent for a string output is not called "a string that looks like one"', async () => {
    await call('loop_start', {loop: 'change'});
    const refused = await call('output_set', {key: 'summary', value: 42});
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('Pass a string, not a number.');
    const other = await call('output_set', {key: 'files', value: true});
    expect(other.text).toContain('Pass a number, not a boolean.');
  });

  it('a second start does not offer the agent a force it cannot use', async () => {
    await call('loop_start', {loop: 'change'});
    const second = await call('loop_start', {loop: 'change'});
    expect(second.isError).toBe(true);
    expect(second.text).toContain('is still active');
    expect(second.text).not.toContain('start with force');
    expect(second.text).toContain('Only a human ends a run early');
  });
});

describe('a run started over MCP', () => {
  it('records which harness started it', async () => {
    await call('loop_start', {loop: 'change'});
    const session = openProject(root);
    try {
      const page = session.engine.queryLedger({kind: 'run.started'});
      expect(page.events[0]?.payload['harness']).toBe('some-harness');
    } finally {
      session.close();
    }
  });
});
