import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {afterEach, describe, expect, it} from 'vitest';

import {observeToolCalls, type ObservedCall} from './observe.js';
import {allowLongTests} from '@looprig/testing';

// Observed evidence runs shell commands, in a git repository each test builds.
allowLongTests();

let client: Client | undefined;

afterEach(async () => {
  await client?.close();
  client = undefined;
});

/** A tiny server with one tool that works and one that reports an error. */
async function connect(
  onCall: (call: ObservedCall) => void,
  onProblem: (problem: string) => void = () => undefined
): Promise<Client> {
  const server = new McpServer({name: 'probe', version: '0.0.0'});
  server.registerTool('echo', {description: 'Echo.', inputSchema: {}}, () => ({
    content: [{type: 'text', text: 'hello'}],
  }));
  server.registerTool('fail', {description: 'Fail.', inputSchema: {}}, () => ({
    content: [{type: 'text', text: 'it broke\nsecond line'}],
    isError: true,
    _meta: {'looprig/errorCode': 'E_NOT_ACTIVE'},
  }));
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(observeToolCalls(serverSide, onCall, onProblem));
  client = new Client({name: 'probe-client', version: '0.0.0'});
  await client.connect(clientSide);
  return client;
}

describe('observeToolCalls', () => {
  it('reports each tool call once, with its outcome', async () => {
    const calls: ObservedCall[] = [];
    const connected = await connect(call => calls.push(call));
    await connected.callTool({name: 'echo', arguments: {a: 1}});
    await connected.callTool({name: 'fail', arguments: {}});
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({name: 'echo', args: {a: 1}, ok: true});
    expect(calls[1]).toMatchObject({
      name: 'fail',
      ok: false,
      errorCode: 'E_NOT_ACTIVE',
      errorMessage: 'it broke\nsecond line',
    });
    expect(calls[0]?.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('does not report messages that are not tool calls', async () => {
    const calls: ObservedCall[] = [];
    const connected = await connect(call => calls.push(call));
    await connected.listTools();
    await connected.ping();
    expect(calls).toEqual([]);
  });

  it('reports the call before the client sees the answer', async () => {
    // So that anything reading the record right after a call finds it.
    const order: string[] = [];
    const connected = await connect(() => order.push('recorded'));
    await connected.callTool({name: 'echo', arguments: {}});
    order.push('answered');
    expect(order).toEqual(['recorded', 'answered']);
  });

  it('still answers the call when recording throws, and says so', async () => {
    const problems: string[] = [];
    const connected = await connect(
      () => {
        throw new Error('disk full', {cause: new Error('ENOSPC')});
      },
      problem => problems.push(problem)
    );
    const result = await connected.callTool({name: 'echo', arguments: {}});
    expect(result.isError).not.toBe(true);
    expect(JSON.stringify(result.content)).toContain('hello');
    expect(problems).toEqual(['disk full ← ENOSPC']);
  });

  it('does not change what the client receives', async () => {
    const observed = await connect(() => undefined);
    const result = await observed.callTool({name: 'fail', arguments: {}});
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      {type: 'text', text: 'it broke\nsecond line'},
    ]);
  });
});
