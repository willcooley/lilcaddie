import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {execFileSync} from 'node:child_process';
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

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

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

function startReview(): string {
  const session = openProject(root);
  try {
    const run = session.engine.startRun('reviewing');
    return run.id;
  } finally {
    session.close();
  }
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-mcp-instructions-'));
  write('.lilcaddie/loops/reviewing.json', {
    name: 'reviewing',
    phases: [
      {
        id: 'review',
        reviewer: {
          template: 'review-instructions',
          spec: 'docs/work/spec.md',
          document: 'docs/work/review.md',
          exclude: ['docs/work'],
        },
        gates: [{type: 'instructed'}],
      },
    ],
  });
  write('.lilcaddie/artifacts/review-instructions.json', {
    output: '.lilcaddie/reports/{{run.id}}/{{phase}}-instructions.md',
    template: 'review-instructions.md',
  });
  write(
    '.lilcaddie/artifacts/review-instructions.md',
    'Fingerprint {{fingerprint}}\n{{spec.text}}\n{{change.text}}\n'
  );
  write('.gitignore', '.lilcaddie/state/\n');
  write('src/app.txt', 'v1\n');
  write(
    'docs/work/spec.md',
    '# Spec\n\n- **AC-1** WHEN asked THE SYSTEM SHALL answer.\n'
  );
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  git('add', '.');
  git('commit', '-q', '-m', 'start');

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

describe('instructions_issue', () => {
  it('answers with where the instructions are, their fingerprint, and what to give a session that has not seen the work', async () => {
    // Arrange
    const runId = startReview();
    write('src/app.txt', 'v2\n');

    // Act
    const answer = await call('instructions_issue');

    // Assert
    expect(answer.isError).toBe(false);
    const where = `.lilcaddie/reports/${runId}/review-instructions.md`;
    expect(answer.text).toContain(where);
    const fingerprint = /\b[0-9a-f]{16}\b/.exec(answer.text)?.[0] ?? '';
    expect(fs.readFileSync(path.join(root, where), 'utf8').split('\n')[0]).toBe(
      `Fingerprint ${fingerprint}`
    );
    expect(answer.text).toContain('has not seen the work');
  });

  it('says there is no run where none is live, and writes nothing', async () => {
    // Arrange
    write('src/app.txt', 'v2\n');

    // Act
    const answer = await call('instructions_issue');

    // Assert
    expect(answer.isError).toBe(true);
    expect(answer.text).toContain('There is no current run.');
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'reports'))).toBe(false);
  });
});
