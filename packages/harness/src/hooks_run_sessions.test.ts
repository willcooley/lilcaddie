import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, type Engine} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {handleHook} from './hooks.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-sessions-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do', gates: [{type: 'evidence', kind: 'proof'}]}],
  });
  withEngine(engine => engine.startRun('easy'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function withEngine<T>(use: (engine: Engine) => T): T {
  const session = openProject(root, {actor: 'test'});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

const calls = (
  session: string,
  tool: string,
  input: unknown = {},
  event: 'post-tool' | 'post-tool-failure' = 'post-tool'
) =>
  handleHook(
    'claude',
    event,
    JSON.stringify({
      cwd: root,
      session_id: session,
      tool_name: tool,
      tool_input: input,
    }),
    {cwd: root}
  );

const stops = (session: string) =>
  handleHook(
    'claude',
    'stop',
    JSON.stringify({cwd: root, session_id: session}),
    {cwd: root}
  );

const prompts = (session: string) =>
  handleHook(
    'claude',
    'prompt',
    JSON.stringify({cwd: root, session_id: session, prompt: 'Carry on.'}),
    {cwd: root}
  );

const starts = async (session: string): Promise<string> =>
  JSON.stringify(
    (
      await handleHook(
        'claude',
        'session-start',
        JSON.stringify({cwd: root, session_id: session}),
        {cwd: root}
      )
    ).output
  );

const attempts = (): number =>
  withEngine(engine => {
    const run = engine.currentRun();
    return run === null ? 0 : engine.gateCounts(run.id).attempts;
  });

const standing = (session: string): string =>
  withEngine(engine => {
    const run = engine.currentRun();
    return run === null ? 'none' : engine.runSessionStanding(run.id, session);
  });

describe('a session ending its turn beside a run another session works on', () => {
  it('is let go, and uses no attempt of the run', async () => {
    // Arrange
    await calls('session-a', 'mcp__lilcaddie__evidence_add', {kind: 'note'});

    // Act
    const reply = await stops('session-b');

    // Assert
    expect(reply.output).toBeNull();
    expect(attempts()).toBe(0);
  });

  it('is let go while the session that holds the run is at work, even once it has worked on the run too', async () => {
    // Arrange
    vi.stubEnv(ENV.now, '2026-12-01T09:00:00.000Z');
    await calls('session-a', 'mcp__lilcaddie__evidence_add', {kind: 'note'});
    await calls('session-b', 'mcp__lilcaddie__output_set', {key: 'k'});

    // Act
    const other = await stops('session-b');
    const holder = await stops('session-a');

    // Assert
    expect(other.output).toBeNull();
    expect(holder.output).toMatchObject({decision: 'block'});
    expect(attempts()).toBe(1);
  });
});

const leaseTakers = (): unknown[] =>
  withEngine(engine =>
    engine.queryLedger({kind: 'lease.acquired'}).events.map(event => ({
      session: event.payload['session'],
      from: event.payload['from'],
    }))
  );

describe('the session that holds a run', () => {
  it('is the first to work on it, and keeps it while it does anything at all', async () => {
    // Arrange
    vi.stubEnv(ENV.now, '2026-12-01T09:00:00.000Z');
    await calls('session-a', 'mcp__lilcaddie__evidence_add', {kind: 'note'});
    for (const minute of ['10', '20', '30', '40']) {
      vi.stubEnv(ENV.now, `2026-12-01T09:${minute}:00.000Z`);
      await calls('session-a', 'Read', {file_path: 'notes.md'});
    }
    await calls('session-b', 'mcp__lilcaddie__output_set', {key: 'k'});

    // Act
    const other = await stops('session-b');
    const holder = await stops('session-a');

    // Assert
    expect(other.output).toBeNull();
    expect(holder.output).toMatchObject({decision: 'block'});
    expect(leaseTakers()).toEqual([{session: 'session-a', from: null}]);
  });

  it('passes to a session that works on the run once the holder has gone quiet, and the handover is recorded', async () => {
    // Arrange
    vi.stubEnv(ENV.now, '2026-12-01T09:00:00.000Z');
    await calls('session-a', 'mcp__lilcaddie__evidence_add', {kind: 'note'});
    vi.stubEnv(ENV.now, '2026-12-01T09:31:00.000Z');
    await calls('session-b', 'mcp__lilcaddie__output_set', {key: 'k'});

    // Act
    const quiet = await stops('session-a');
    const taker = await stops('session-b');

    // Assert
    expect(quiet.output).toBeNull();
    expect(taker.output).toMatchObject({decision: 'block'});
    expect(leaseTakers()).toEqual([
      {session: 'session-a', from: null},
      {session: 'session-b', from: 'session-a'},
    ]);
  });
});

describe('the session that works on a run', () => {
  it('is held when it ends its turn with the gates not met', async () => {
    // Arrange
    await calls('session-a', 'mcp__lilcaddie__loop_advance');

    // Act
    const reply = await stops('session-a');

    // Assert
    expect(reply.output).toMatchObject({decision: 'block'});
    expect(attempts()).toBe(1);
  });
});

describe('a run nobody is known to have worked on', () => {
  it('is judged at a session’s stop where no other session is at work here', async () => {
    // Act
    const reply = await stops('session-b');

    // Assert
    expect(reply.output).toMatchObject({decision: 'block'});
    expect(attempts()).toBe(1);
  });

  it('is left alone at a session’s stop while another session is at work here: whose it is is not known', async () => {
    // Arrange
    await prompts('session-a');

    // Act
    const reply = await stops('session-b');

    // Assert
    expect(reply.output).toBeNull();
    expect(attempts()).toBe(0);
  });

  it('is judged again once the other session has gone quiet', async () => {
    // Arrange
    vi.stubEnv(ENV.now, '2026-12-01T09:00:00.000Z');
    await prompts('session-a');
    vi.stubEnv(ENV.now, '2026-12-01T09:31:00.000Z');

    // Act
    const reply = await stops('session-b');

    // Assert
    expect(reply.output).toMatchObject({decision: 'block'});
  });
});

describe('a session that holds the checkout', () => {
  it('is held to a run nobody is known to have worked on, even while another session is at work here', async () => {
    // Arrange
    withEngine(engine => engine.claimCheckout('session-b', 'claude'));
    await prompts('session-a');

    // Act
    const reply = await stops('session-b');

    // Assert
    expect(reply.output).toMatchObject({decision: 'block'});
  });
});

describe('a session that starts beside a run', () => {
  it('is told the run is there and how to take it up, not given the phase, where another session holds its phase', async () => {
    // Arrange
    await calls('session-a', 'mcp__lilcaddie__evidence_add', {kind: 'note'});

    // Act
    const started = await starts('session-b');

    // Assert
    expect(started).toContain('It may be another session’s');
    expect(started).toContain('another session holds its current phase');
    expect(started).toContain('call loop_status');
    expect(started).not.toContain('Exit gates');
  });

  it('is told the same where others are at work and none is known to work on the run', async () => {
    // Arrange
    await prompts('session-a');

    // Act
    const started = await starts('session-b');

    // Assert
    expect(started).toContain('It may be another session’s');
    expect(started).not.toContain('Exit gates');
  });

  it('is still shown the memory, where it is not given the phase', async () => {
    // Arrange
    withEngine(engine =>
      engine.writeMemory({content: 'Run the migration before deploying.'})
    );
    await prompts('session-a');

    // Act
    const started = await starts('session-b');

    // Assert
    expect(started).toContain('It may be another session’s');
    expect(started).toContain('Run the migration before deploying.');
  });

  it('is given the phase of a run others worked on, once none of them is at work: it takes the run up', async () => {
    // Arrange
    vi.stubEnv(ENV.now, '2026-12-01T09:00:00.000Z');
    await prompts('session-a');
    await calls('session-a', 'mcp__lilcaddie__evidence_add', {kind: 'note'});
    vi.stubEnv(ENV.now, '2026-12-01T09:31:00.000Z');

    // Act
    const started = await starts('session-b');

    // Assert
    expect(standing('session-b')).toBe('others');
    expect(started).toContain('Exit gates');
    expect(started).not.toContain('It may be another session’s');
  });

  it('is given the phase where it is the session that works on the run', async () => {
    // Arrange
    await calls('session-a', 'mcp__lilcaddie__evidence_add', {kind: 'note'});
    await prompts('session-b');

    // Act
    const started = await starts('session-a');

    // Assert
    expect(started).toContain('Exit gates');
    expect(started).not.toContain('It may be another session’s');
  });

  it('is given the phase where no other session is at work here', async () => {
    // Act
    const started = await starts('session-b');

    // Assert
    expect(started).toContain('Exit gates');
  });
});

describe('what counts as working on a run', () => {
  it.each([
    [
      'a lilcaddie tool under another harness’s naming',
      'lilcaddie_gate_check',
      {},
    ],
    ['a lilcaddie tool named bare', 'evidence_observe', {}],
    [
      'the command line run from a shell',
      'Bash',
      {command: 'node apps/cli/dist/lilcaddie.js advance'},
    ],
    [
      'the command line of the Claude Code plugin',
      'Bash',
      {command: 'node "C:/plugins/dist/lilcaddie-plugin.js" advance'},
    ],
    [
      'the command line recording evidence',
      'Bash',
      {command: 'lilcaddie evidence add --kind proof --summary done'},
    ],
  ] as const)('is %s', async (_what, tool, input) => {
    // Act
    await calls('session-a', tool, input);

    // Assert
    expect(standing('session-a')).toBe('joined');
  });

  it.each([
    ['reading where the run stands', 'mcp__lilcaddie__loop_status', {}],
    ['asking the code map', 'mcp__lilcaddie__map_search', {query: 'x'}],
    ['editing a file', 'Edit', {file_path: 'src/a.ts'}],
    [
      'reading the status from a shell',
      'Bash',
      {command: 'node apps/cli/dist/lilcaddie.js status'},
    ],
    [
      'a shell command that only names a file of lilcaddie’s',
      'Bash',
      {command: 'cat docs/lilcaddie-advance.md'},
    ],
  ] as const)('is not %s', async (_what, tool, input) => {
    // Act
    await calls('session-a', tool, input);

    // Assert
    expect(standing('session-a')).toBe('nobody');
  });

  it('is not a call that failed', async () => {
    // Act
    await calls(
      'session-a',
      'mcp__lilcaddie__evidence_add',
      {kind: 'note'},
      'post-tool-failure'
    );

    // Assert
    expect(standing('session-a')).toBe('nobody');
  });
});
