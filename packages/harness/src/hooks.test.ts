import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, type ActivityRow, type Engine} from '@looprig/core';
import {ENV, HARNESS_IDS} from '@looprig/shared';
import {clearLooprigEnv, writeFixture} from '@looprig/testing';

import {hookConfig} from './config.js';
import {handleHook, targetPaths} from './hooks.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-hooks-'));
  clearLooprigEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Fails on Windows if a hook left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

/** reproduce (needs evidence) → fix (tests are protected). */
function writeProject(): void {
  write('.looprig/loops/bugfix.json', {
    name: 'bugfix',
    phases: [
      {
        id: 'reproduce',
        instructions: 'Write a failing test that reproduces the bug.',
        gates: [{type: 'evidence', kind: 'reproduction'}],
      },
      {
        id: 'fix',
        instructions: 'Make the test pass.',
        protect: ['test/**'],
        gates: [{type: 'file', path: 'FIXED'}],
      },
    ],
  });
}

function withEngine<T>(use: (engine: Engine) => T): T {
  const session = openProject(root, {actor: 'test'});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

const recorded = (): ActivityRow[] => withEngine(engine => engine.activity());

const hook = (
  harness: (typeof HARNESS_IDS)[number],
  event: Parameters<typeof handleHook>[1],
  payload: Record<string, unknown> = {}
) =>
  handleHook(harness, event, JSON.stringify({cwd: root, ...payload}), {
    cwd: root,
  });

/** Starts bugfix and moves it into the "fix" phase. */
async function intoFixPhase(): Promise<void> {
  writeProject();
  write('test/login.test.ts', 'expect(login()).toBe(true)');
  // Not `withEngine`: it closes the store when its callback returns, which
  // for an async callback is before the work has finished.
  const session = openProject(root, {actor: 'test'});
  try {
    session.engine.startRun('bugfix', {goal: 'Fix login'});
    session.engine.addEvidence({
      kind: 'reproduction',
      summary: 'seen it fail',
    });
    await session.engine.advance();
  } finally {
    session.close();
  }
}

describe('session-start', () => {
  it('injects the current phase as context', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix', {goal: 'Fix login'}));
    const reply = await hook('claude', 'session-start');
    expect(reply.output).toMatchObject({
      hookSpecificOutput: {hookEventName: 'SessionStart'},
    });
    const context = JSON.stringify(reply.output);
    expect(context).toContain('bugfix · phase 1/2');
    expect(context).toContain('Write a failing test that reproduces the bug.');
    expect(context).toContain('Fix login');
  });

  it('says nothing when there is no run and nothing remembered', async () => {
    writeProject();
    expect(await hook('claude', 'session-start')).toEqual({output: null});
  });

  it('offers memory even when no run is active', async () => {
    writeProject();
    withEngine(engine =>
      engine.writeMemory({content: 'Run the migration before deploying.'})
    );
    const reply = await hook('claude', 'session-start');
    expect(JSON.stringify(reply.output)).toContain('Run the migration');
  });
});

describe('stop', () => {
  it('sends the agent back when a gate fails, with the reason', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    const reply = await hook('claude', 'stop');
    expect(reply.output).toMatchObject({decision: 'block'});
    const reason = String(reply.output?.['reason']);
    expect(reason).toMatch(/^looprig: you are not done/);
    expect(reason).toContain('Why you are not done yet');
    expect(reason).toMatch(/evidence:reproduction/);
  });

  it('uses each harness’s own word for "keep going"', async () => {
    for (const harness of HARNESS_IDS) {
      fs.rmSync(path.join(root, '.looprig'), {recursive: true, force: true});
      writeProject();
      withEngine(engine => engine.startRun('bugfix'));
      const reply = await hook(harness, 'stop');
      expect(reply.output?.['decision']).toBe(
        harness === 'gemini' ? 'deny' : 'block'
      );
    }
  });

  it('moves to the next phase and keeps the agent working on it', async () => {
    writeProject();
    withEngine(engine => {
      engine.startRun('bugfix');
      engine.addEvidence({kind: 'reproduction', summary: 'seen it fail'});
    });
    const reply = await hook('claude', 'stop');
    expect(reply.output).toMatchObject({decision: 'block'});
    const reason = String(reply.output?.['reason']);
    expect(reason).toMatch(/Continue with the next phase/);
    expect(reason).toContain('phase 2/2');
    expect(reason).toContain('Make the test pass.');
  });

  it('lets the agent stop when the run completes', async () => {
    await intoFixPhase();
    write('FIXED', 'yes');
    expect(await hook('claude', 'stop')).toEqual({output: null});
    expect(withEngine(engine => engine.currentRun()?.status)).toBe('completed');
  });

  it('lets the agent stop when there is no active run', async () => {
    writeProject();
    expect(await hook('claude', 'stop')).toEqual({output: null});
  });

  it('cannot hold the agent forever: the budget escalates and releases it', async () => {
    writeProject();
    write('.looprig/config.json', {policy: {retry: 2}});
    withEngine(engine => engine.startRun('bugfix'));
    const decisions: unknown[] = [];
    for (let attempt = 0; attempt < 10; attempt++) {
      const reply = await hook('claude', 'stop');
      decisions.push(reply.output?.['decision'] ?? 'allowed');
      if (reply.output === null) break;
    }
    // Two retries are refused, the third failure escalates and lets it stop.
    expect(decisions).toEqual(['block', 'block', 'allowed']);
    expect(withEngine(engine => engine.currentRun()?.status)).toBe('escalated');
    // And it stays released: an escalated run is not re-evaluated.
    expect(await hook('claude', 'stop')).toEqual({output: null});
  });

  it('starts the next loop when the orchestrator routes to one', async () => {
    write('.looprig/loops/first.json', {name: 'first', phases: [{id: 'a'}]});
    write('.looprig/loops/second.json', {
      name: 'second',
      phases: [
        {
          id: 'b',
          instructions: 'Do the second thing.',
          gates: [{type: 'approval'}],
        },
      ],
    });
    write('.looprig/orchestrator.json', {
      routes: [
        {id: 'next', when: {run: 'first', status: 'completed'}, to: 'second'},
      ],
    });
    withEngine(engine => engine.startRun('first'));
    const reply = await hook('claude', 'stop');
    expect(reply.output).toMatchObject({decision: 'block'});
    expect(String(reply.output?.['reason'])).toContain(
      'the orchestrator started "second"'
    );
    expect(String(reply.output?.['reason'])).toContain('Do the second thing.');
  });

  it('stands aside inside a driven iteration', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    vi.stubEnv(ENV.driver, '1');
    expect(await hook('claude', 'stop')).toEqual({output: null});
    // The gates were not evaluated by the hook.
    expect(withEngine(engine => engine.currentRun()?.iteration)).toBe(0);
  });
});

describe('pre-tool', () => {
  it('refuses an edit to a protected path, in each harness’s shape', async () => {
    await intoFixPhase();
    const edit = {
      tool_name: 'Edit',
      tool_input: {file_path: 'test/login.test.ts'},
    };
    const claude = await hook('claude', 'pre-tool', edit);
    const reason =
      '"test/login.test.ts" is protected during phase "fix" of loop "bugfix"';
    expect(claude.output).toMatchObject({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: expect.stringContaining(reason) as string,
      },
    });
    const gemini = await hook('gemini', 'pre-tool', edit);
    expect(gemini.output).toMatchObject({
      decision: 'deny',
      reason: expect.stringContaining(reason) as string,
    });
  });

  it('allows edits elsewhere, and reads of protected files', async () => {
    await intoFixPhase();
    expect(
      await hook('claude', 'pre-tool', {
        tool_name: 'Edit',
        tool_input: {file_path: 'src/login.ts'},
      })
    ).toEqual({output: null});
    // A shell command is not parsed; the `unchanged` gate catches it later.
    expect(
      await hook('claude', 'pre-tool', {
        tool_name: 'Bash',
        tool_input: {command: 'cat test/login.test.ts'},
      })
    ).toEqual({output: null});
  });

  it('sees through absolute paths and ".." to the same file', async () => {
    await intoFixPhase();
    for (const target of [
      path.join(root, 'test', 'login.test.ts'),
      'src/../test/login.test.ts',
      './test/nested/deep.test.ts',
    ]) {
      const reply = await hook('claude', 'pre-tool', {
        tool_name: 'Write',
        tool_input: {file_path: target},
      });
      expect(reply.output).not.toBeNull();
    }
  });

  it('does not protect anything in a phase that protects nothing', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    expect(
      await hook('claude', 'pre-tool', {
        tool_name: 'Edit',
        tool_input: {file_path: 'test/login.test.ts'},
      })
    ).toEqual({output: null});
  });

  it('finds the files named inside a Codex patch', () => {
    const patch =
      '*** Begin Patch\n*** Update File: test/a.test.ts\n@@\n*** Add File: src/new.ts\n*** End Patch';
    expect(targetPaths({patch}, root, root)).toEqual([
      'test/a.test.ts',
      'src/new.ts',
    ]);
    expect(
      targetPaths({edits: [{file_path: 'test/b.ts'}]}, root, root)
    ).toEqual(['test/b.ts']);
    // Outside the repository, or not a recognizable tool input: no targets.
    expect(targetPaths({file_path: '../elsewhere.ts'}, root, root)).toEqual([]);
    expect(targetPaths('rm -rf', root, root)).toEqual([]);
    expect(targetPaths(null, root, root)).toEqual([]);
  });
});

describe('post-tool', () => {
  it('records the harness’s own tool call', async () => {
    writeProject();
    const runId = withEngine(engine => engine.startRun('bugfix').id);
    const reply = await hook('claude', 'post-tool', {
      tool_name: 'Bash',
      tool_input: {command: 'pnpm test', description: 'Run the tests'},
      tool_response: {stdout: 'ok'},
    });
    expect(reply).toEqual({output: null});
    expect(recorded()[0]).toMatchObject({
      source: 'harness',
      name: 'Bash',
      ok: true,
      actor: 'harness:claude',
      runId,
      args: '{"command":"pnpm test","description":"Run the tests"}',
    });
  });

  it('records a failed tool call with what the harness said went wrong', async () => {
    writeProject();
    await hook('claude', 'post-tool-failure', {
      tool_name: 'Bash',
      tool_input: {command: 'pnpm tset'},
      error: 'Command failed with exit code 1\nmore detail',
    });
    expect(recorded()[0]).toMatchObject({
      source: 'harness',
      name: 'Bash',
      ok: false,
      errorMessage: 'Command failed with exit code 1',
    });
  });

  it('still records a failure the harness did not explain', async () => {
    writeProject();
    await hook('codex', 'post-tool-failure', {tool_name: 'apply_patch'});
    expect(recorded()[0]).toMatchObject({
      name: 'apply_patch',
      ok: false,
      actor: 'harness:codex',
      errorMessage: 'The harness reported that this tool call failed.',
    });
  });

  it('records while the project definitions are broken', async () => {
    writeProject();
    write('.looprig/loops/broken.json', '{ not json');
    await hook('claude', 'post-tool', {
      tool_name: 'Read',
      tool_input: {file_path: 'a.ts'},
    });
    fs.rmSync(path.join(root, '.looprig/loops/broken.json'));
    expect(recorded()[0]).toMatchObject({name: 'Read', ok: true});
  });

  it('does nothing, and says why, when the payload names no tool', async () => {
    writeProject();
    const reply = await hook('claude', 'post-tool', {});
    expect(reply.output).toBeNull();
    expect(reply.note).toMatch(/named no tool/);
    expect(recorded()).toEqual([]);
  });
});

describe('failing open', () => {
  it.each(['session-start', 'stop', 'pre-tool', 'post-tool'] as const)(
    '%s does nothing where there is no project',
    async event => {
      const reply = await hook('claude', event, {tool_name: 'Bash'});
      expect(reply).toEqual({output: null});
      expect(fs.readdirSync(root)).toEqual([]);
    }
  );

  it.each(['session-start', 'stop', 'pre-tool'] as const)(
    '%s lets the agent carry on when the project is broken, and records that',
    async event => {
      writeProject();
      withEngine(engine => engine.startRun('bugfix'));
      write('.looprig/loops/broken.json', '{ not json');
      const reply = await hook('claude', event, {
        tool_name: 'Edit',
        tool_input: {file_path: 'test/x.ts'},
      });
      expect(reply.output).toBeNull();
      expect(reply.note).toMatch(
        /did nothing: .*broken\.json: is not valid JSON/
      );
      fs.rmSync(path.join(root, '.looprig/loops/broken.json'));
      expect(recorded()[0]).toMatchObject({
        source: 'harness',
        name: `hook:${event}`,
        ok: false,
        errorCode: 'E_INVALID_DEFINITION',
      });
    }
  );

  it.each([
    ['empty input', ''],
    ['text that is not JSON', 'not json at all'],
    ['a JSON array', '[1,2,3]'],
    ['JSON null', 'null'],
    ['fields of the wrong type', '{"cwd": 42, "tool_name": ["x"]}'],
  ])('tolerates a payload that is %s', async (_, raw) => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    // No usable cwd in the payload: the option's cwd is used instead.
    const reply = await handleHook('claude', 'stop', raw, {cwd: root});
    expect(reply.output).toMatchObject({decision: 'block'});
  });

  it('uses the payload’s cwd in preference to the process’s', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-else-'));
    try {
      const reply = await handleHook(
        'claude',
        'stop',
        JSON.stringify({cwd: root}),
        {cwd: elsewhere}
      );
      expect(reply.output).toMatchObject({decision: 'block'});
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });
});

describe('hookConfig', () => {
  it('wires every event for Claude Code, guarding only tools that write', () => {
    const config = hookConfig('claude', 'looprig');
    expect(config?.file).toBe('.claude/settings.json');
    const hooks = config?.content['hooks'] as Record<string, unknown[]>;
    expect(Object.keys(hooks).sort()).toEqual([
      'PostToolUse',
      'PostToolUseFailure',
      'PreToolUse',
      'SessionStart',
      'Stop',
    ]);
    expect(hooks['Stop']).toEqual([
      {hooks: [{type: 'command', command: 'looprig hook claude stop'}]},
    ]);
    expect(hooks['PreToolUse']).toEqual([
      {
        matcher: 'Edit|Write|MultiEdit|NotebookEdit',
        hooks: [{type: 'command', command: 'looprig hook claude pre-tool'}],
      },
    ]);
  });

  it('uses each harness’s own event names and the given command', () => {
    const gemini = hookConfig('gemini', 'node cli.js');
    expect(gemini?.file).toBe('.gemini/settings.json');
    expect(Object.keys(gemini?.content['hooks'] as object).sort()).toEqual([
      'AfterAgent',
      'AfterTool',
      'BeforeTool',
      'SessionStart',
    ]);
    expect(JSON.stringify(gemini?.content)).toContain(
      'node cli.js hook gemini stop'
    );
    expect(hookConfig('codex', 'looprig')?.file).toBe('.codex/hooks.json');
  });

  it('claims no shape is verified, and has none for OpenCode', () => {
    expect(hookConfig('opencode', 'looprig')).toBeNull();
    for (const harness of ['claude', 'codex', 'gemini'] as const) {
      expect(hookConfig(harness, 'looprig')?.verified).toBe(false);
    }
  });
});
