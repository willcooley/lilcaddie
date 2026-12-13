import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {allowLongTests, writeFixture} from '@lilcaddie/testing';

import {connectRecorded} from './serve.js';
import {createMcpServer} from './server.js';

allowLongTests();

let root: string;
let client: Client;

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

/** The methods of the evidence the run holds, oldest first; null where none was stated. */
function methods(): Array<string | null> {
  const session = openProject(root);
  try {
    return session.engine
      .queryLedger({kind: 'evidence.added', limit: 50})
      .events.map(event => {
        const method = event.payload['method'];
        return typeof method === 'string' ? method : null;
      });
  } finally {
    session.close();
  }
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-mcp-method-'));
  writeFixture(root, '.lilcaddie/loops/check.json', {
    name: 'check',
    phases: [
      {
        id: 'review',
        gates: [{type: 'evidence', kind: 'review', needsMethod: true}],
      },
    ],
  });
  const starting = openProject(root);
  try {
    starting.engine.startRun('check');
  } finally {
    starting.close();
  }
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
  fs.rmSync(root, {recursive: true, force: true});
});

describe('evidence_add with a method', () => {
  it('offers the method as one of two words', async () => {
    // Arrange, Act
    const {tools} = await client.listTools();
    const tool = tools.find(candidate => candidate.name === 'evidence_add');

    // Assert
    expect(tool?.inputSchema.properties?.['method']).toMatchObject({
      enum: ['separate', 'author'],
    });
    expect(tool?.inputSchema.required).toEqual(['kind', 'summary']);
  });

  it('records a review by a separate session and answers with what the checks left aside', async () => {
    // Arrange: the run of beforeEach.

    // Act
    const answer = await call('evidence_add', {
      kind: 'review',
      summary: 'Read the diff; approve.',
      method: 'separate',
    });

    // Assert
    expect(answer).toEqual({
      isError: false,
      text: [
        'Recorded "review" evidence #1, made by a separate session.',
        'The checks set nothing aside in this run, and no evidence recorded before this carries a caveat.',
      ].join('\n'),
    });
    expect(methods()).toEqual(['separate']);
  });

  it('says a review by the session that wrote the work carries a caveat, and lists it for the next review', async () => {
    // Arrange
    const first = await call('evidence_add', {
      kind: 'review',
      summary: 'Read my own diff.',
      method: 'author',
    });

    // Act
    const second = await call('evidence_add', {
      kind: 'review',
      summary: 'Read by another session.',
      method: 'separate',
    });

    // Assert
    expect(first.text.split('\n')[0]).toBe(
      'Recorded "review" evidence #1, made by the session that wrote the work. It carries a caveat wherever it is shown, and a gate may refuse it.'
    );
    expect(second.text.split('\n')).toEqual([
      'Recorded "review" evidence #2, made by a separate session.',
      'What the checks let through in this run (1):',
      '- caveat on "review" evidence: It was made by the session that wrote the work, not by a separate one.',
      'Give this list to whoever made the review. If an entry changes a finding, have the review corrected and record it again.',
    ]);
    expect(methods()).toEqual(['author', 'separate']);
  });

  it('refuses a method that is neither word, and records nothing', async () => {
    // Arrange: the run of beforeEach.

    // Act
    const answer = await call('evidence_add', {
      kind: 'review',
      summary: 'Read it.',
      method: 'isolated',
    });

    // Assert
    expect(answer.isError).toBe(true);
    expect(methods()).toEqual([]);
  });

  it('answers a record with no method as it always did', async () => {
    // Arrange: the run of beforeEach.

    // Act
    const answer = await call('evidence_add', {
      kind: 'review',
      summary: 'Read it.',
    });

    // Assert
    expect(answer).toEqual({
      isError: false,
      text: 'Recorded "review" evidence #1.',
    });
    expect(methods()).toEqual([null]);
  });

  it('leaves the phase unpassed until a record states its method', async () => {
    // Arrange
    await call('evidence_add', {kind: 'review', summary: 'Read it.'});

    // Act
    const without = await call('loop_advance');
    await call('evidence_add', {
      kind: 'review',
      summary: 'Read it.',
      method: 'separate',
    });
    const withMethod = await call('loop_advance');

    // Assert
    expect(without.text).toContain('did not say how it was made');
    expect(withMethod.text).toContain('completed');
  });
});
