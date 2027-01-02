import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {EXPOSURE_ACTIVITY, openProject, recordTrust} from '@lilcaddie/core';
import {LilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {connectRecorded} from './serve.js';
import {createMcpServer, type RunsApart} from './server.js';

allowLongTests();

let base: string;
let root: string;
let client: Client;

interface Called {
  readonly text: string;
  readonly isError: boolean;
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

async function call(
  name: string,
  args: Record<string, unknown> = {}
): Promise<Called> {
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

/** The payload of each `run.started` in the record of the checkout at a folder, oldest first. */
function startsIn(folder: string): unknown[] {
  const there = openProject(folder);
  try {
    return there.engine
      .queryLedger({kind: 'run.started'})
      .events.map(event => event.payload);
  } finally {
    there.close();
  }
}

/** The name of each call logged in the record of the checkout at a folder, oldest first. */
function callsIn(folder: string): string[] {
  const there = openProject(folder);
  try {
    return there.engine
      .activity({source: 'mcp'})
      .map(row => row.name)
      .filter(name => name !== EXPOSURE_ACTIVITY)
      .reverse();
  } finally {
    there.close();
  }
}

function besides(): string[] {
  return fs.readdirSync(base).filter(name => name !== 'app');
}

function statusAt(folder: string): string | undefined {
  const there = openProject(folder);
  try {
    return there.engine.currentRun()?.status;
  } finally {
    there.close();
  }
}

async function connect(apart: RunsApart | undefined): Promise<void> {
  const server = createMcpServer(
    actor => openProject(root, {actor}),
    undefined,
    apart
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await connectRecorded(server, serverSide, {
    cwd: root,
    warn: () => undefined,
  });
  client = new Client({name: 'test-harness', version: '0.0.0'});
  await client.connect(clientSide);
}

function apartFromRoot(): RunsApart {
  return {
    cwd: root,
    requireTrust: false,
    openAt: (where, actor) => openProject(where, {actor}),
  };
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-mcp-start-'));
  root = path.join(base, 'app');
  fs.mkdirSync(root);
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/note.json', {
    name: 'note',
    phases: [{id: 'write', gates: [{type: 'evidence', kind: 'written'}]}],
  });
  writeFixture(root, '.gitignore', '.lilcaddie/\n');
  writeFixture(root, 'a.txt', 'a\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', 'a.txt', '.gitignore');
  git(root, 'commit', '-q', '-m', 'first');
});

afterEach(async () => {
  await client.close();
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
});

describe('loop_start with no worktree named', () => {
  it('starts the run in this checkout and makes no other', async () => {
    // Arrange
    await connect(apartFromRoot());

    // Act
    const started = await call('loop_start', {loop: 'note'});

    // Assert
    expect(started.isError).toBe(false);
    expect(besides()).toEqual([]);
    expect(statusAt(root)).toBe('active');
    expect(started.text).not.toContain('checkout of its own');
  });
});

describe('loop_start with a worktree named', () => {
  it('starts the run in a new checkout on its own branch and says where', async () => {
    // Arrange
    await connect(apartFromRoot());

    // Act
    const started = await call('loop_start', {
      loop: 'note',
      goal: 'Write it',
      worktree: 'login-fix',
    });

    // Assert
    expect(started.isError).toBe(false);
    expect(besides()).toEqual(['app.login-fix']);
    expect(started.text).toContain(path.join(base, 'app.login-fix'));
    expect(started.text).toContain('run/login-fix');
    expect(started.text).toContain('Write it');
    expect(started.text).toContain('nothing guards a write under');
    expect(git(root, 'branch', '--list', 'run/login-fix')).toContain(
      'run/login-fix'
    );
  });

  it('with a ticket’s key, records the key with the start of the run in the new checkout', async () => {
    // Arrange
    await connect(apartFromRoot());
    const args = {loop: 'note', goal: 'Write it', worktree: 'login-fix'};

    // Act
    const started = await call('loop_start', {...args, ticket: 'T-12'});

    // Assert
    const beside = path.join(base, 'app.login-fix');
    expect(started.isError).toBe(false);
    expect(startsIn(beside)).toHaveLength(1);
    expect(startsIn(beside)[0]).toHaveProperty('ticket', 'T-12');
  });

  it('with a ticket’s key, shows the key when the status is asked for later', async () => {
    // Arrange
    await connect(apartFromRoot());
    const args = {loop: 'note', goal: 'Write it', worktree: 'login-fix'};
    await call('loop_start', {...args, ticket: 'T-12'});

    // Act
    const status = await call('loop_status');

    // Assert
    expect(status.text).toContain('**Goal:** Write it\n**Ticket:** T-12\n');
  });

  it('refuses a text that is not a ticket’s key, saying so, with nothing made and no run here', async () => {
    // Arrange
    await connect(apartFromRoot());
    const args = {loop: 'note', goal: 'Write it', worktree: 'login-fix'};

    // Act
    const refused = await call('loop_start', {...args, ticket: '12'});

    // Assert
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('"12" is not a ticket\'s key.');
    expect(besides()).toEqual([]);
    expect(git(root, 'branch', '--list', 'run/*')).toBe('');
    expect(statusAt(root)).toBeUndefined();
  });

  it('refuses an empty text as a ticket’s key, saying so, with nothing made and no run here', async () => {
    // Arrange
    await connect(apartFromRoot());
    const args = {loop: 'note', goal: 'Write it', worktree: 'login-fix'};

    // Act
    const refused = await call('loop_start', {...args, ticket: ''});

    // Assert
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('"" is not a ticket\'s key.');
    expect(besides()).toEqual([]);
    expect(git(root, 'branch', '--list', 'run/*')).toBe('');
    expect(statusAt(root)).toBeUndefined();
    expect(startsIn(root)).toEqual([]);
  });

  it('leaves this checkout with no run', async () => {
    // Arrange
    await connect(apartFromRoot());

    // Act
    await call('loop_start', {loop: 'note', worktree: 'login-fix'});

    // Assert
    expect(statusAt(root)).toBeUndefined();
    expect(statusAt(path.join(base, 'app.login-fix'))).toBe('active');
  });

  it('records the session’s own harness as the one that started it', async () => {
    // Arrange
    await connect(apartFromRoot());

    // Act
    await call('loop_start', {loop: 'note', worktree: 'login-fix'});

    // Assert
    const there = openProject(path.join(base, 'app.login-fix'));
    try {
      expect(there.engine.currentRun()?.harness).toBe('test-harness');
    } finally {
      there.close();
    }
  });

  it('answers later calls from that checkout’s record until the run ends, then from this one’s', async () => {
    // Arrange
    await connect(apartFromRoot());
    const beside = path.join(base, 'app.login-fix');
    await call('loop_start', {loop: 'note', worktree: 'login-fix'});

    // Act
    const during = await call('loop_status');
    await call('evidence_add', {kind: 'written', summary: 'It is written.'});
    const advanced = await call('loop_advance');
    const after = await call('loop_status');

    // Assert
    expect(during.text).toContain('phase 1/1');
    expect(during.text).toContain(beside);
    expect(advanced.text).toContain('no longer live');
    expect(statusAt(beside)).toBe('completed');
    expect(after.text).not.toContain(beside);
    expect(after.text).not.toContain('phase 1/1');
  });

  it('logs each call in the record of the checkout that answered it', async () => {
    // Arrange
    await connect(apartFromRoot());
    const beside = path.join(base, 'app.login-fix');

    // Act
    await call('memory_recall');
    await call('loop_start', {loop: 'note', worktree: 'login-fix'});
    await call('evidence_add', {kind: 'written', summary: 'It is written.'});
    await call('loop_advance');
    await call('loop_status');

    // Assert
    expect(callsIn(root)).toEqual(['memory_recall', 'loop_status']);
    expect(callsIn(beside)).toEqual([
      'loop_start',
      'evidence_add',
      'loop_advance',
    ]);
  });

  it('logs a call the followed checkout refused there, with why', async () => {
    // Arrange
    await connect(apartFromRoot());
    const beside = path.join(base, 'app.login-fix');
    await call('loop_start', {loop: 'note', worktree: 'login-fix'});

    // Act
    const refused = await call('loop_start', {loop: 'no-such-loop'});

    // Assert
    expect(refused.isError).toBe(true);
    expect(callsIn(root)).toEqual([]);
    expect(callsIn(beside)).toEqual(['loop_start', 'loop_start']);
  });

  it('goes back to this checkout’s record when the other is gone', async () => {
    // Arrange
    await connect(apartFromRoot());
    await call('loop_start', {loop: 'note', worktree: 'login-fix'});
    fs.rmSync(path.join(base, 'app.login-fix'), {recursive: true, force: true});

    // Act
    const status = await call('loop_status');

    // Assert
    expect(status.isError).toBe(false);
    expect(status.text).not.toContain('phase 1/1');
  });

  it('says so, and keeps to that checkout, when it is there and cannot be opened', async () => {
    // Arrange
    let broken = false;
    await connect({
      ...apartFromRoot(),
      openAt: (where, actor) => {
        if (broken) {
          throw new LilCaddieError(
            'What that checkout defines is not trusted.',
            {
              code: 'E_UNTRUSTED',
              hint: 'A person runs `lilcaddie trust` there.',
            }
          );
        }
        return openProject(where, {actor});
      },
    });
    const beside = path.join(base, 'app.login-fix');
    await call('loop_start', {loop: 'note', worktree: 'login-fix'});

    // Act
    broken = true;
    const refused = await call('loop_status');
    broken = false;
    const again = await call('loop_status');

    // Assert
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('is not trusted');
    expect(again.text).toContain(beside);
    expect(again.text).toContain('phase 1/1');
  });

  it('refuses a name that cannot be a folder and a branch, with nothing made', async () => {
    // Arrange
    await connect(apartFromRoot());

    // Act
    const started = await call('loop_start', {
      loop: 'note',
      worktree: '../elsewhere',
    });

    // Assert
    expect(started.isError).toBe(true);
    expect(besides()).toEqual([]);
    expect(git(root, 'branch', '--list', 'run/*')).toBe('');
  });

  it('refuses a name already taken, leaving the first run as it was', async () => {
    // Arrange
    await connect(apartFromRoot());
    await call('loop_start', {loop: 'note', worktree: 'login-fix'});

    // Act
    const second = await call('loop_start', {
      loop: 'note',
      worktree: 'login-fix',
    });

    // Assert
    expect(second.isError).toBe(true);
    expect(besides()).toEqual(['app.login-fix']);
    expect(statusAt(path.join(base, 'app.login-fix'))).toBe('active');
  });

  it('refuses a loop that does not exist, with nothing made', async () => {
    // Arrange
    await connect(apartFromRoot());

    // Act
    const started = await call('loop_start', {
      loop: 'no-such-loop',
      worktree: 'login-fix',
    });

    // Assert
    expect(started.isError).toBe(true);
    expect(besides()).toEqual([]);
  });

  it('refuses where the server was given no way to make one, with nothing made', async () => {
    // Arrange
    await connect(undefined);

    // Act
    const started = await call('loop_start', {
      loop: 'note',
      worktree: 'login-fix',
    });

    // Assert
    expect(started.isError).toBe(true);
    expect(started.text).toContain('Leave `worktree` out');
    expect(besides()).toEqual([]);
    expect(statusAt(root)).toBeUndefined();
  });
});

describe('loop_start with a worktree whose preparation fails', () => {
  const FAIL_WITH_3 = `node -e "process.exit(3)"`;
  let home: string;

  beforeEach(() => {
    home = stubHome();
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [FAIL_WITH_3]},
    });
    recordTrust(root);
  });

  afterEach(() => {
    fs.rmSync(home, {recursive: true, force: true});
  });

  it('starts no run there, keeps the checkout, and tells the agent to stop and tell the person', async () => {
    // Arrange
    await connect(apartFromRoot());

    // Act
    const started = await call('loop_start', {
      loop: 'note',
      goal: 'Write it',
      worktree: 'login-fix',
    });

    // Assert
    expect([
      besides(),
      statusAt(path.join(base, 'app.login-fix')),
      started.text.includes(
        `The checkout is not ready: \`${FAIL_WITH_3}\` exited with code 3.`
      ),
      started.text.includes('Stop and tell the person'),
    ]).toEqual([['app.login-fix'], undefined, true, true]);
  });
});
