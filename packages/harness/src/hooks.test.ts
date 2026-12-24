import nodeFs, * as fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  loadProject,
  openProject,
  type ActivityRow,
  type Engine,
} from '@lilcaddie/core';
import {ENV, HARNESS_IDS} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  writeFixture,
} from '@lilcaddie/testing';

import {hookConfig} from './config.js';
import {handleHook, parsePayload, targetPaths} from './hooks.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function writeProject(): void {
  write('.lilcaddie/loops/bugfix.json', {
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

async function intoFixPhase(): Promise<void> {
  writeProject();
  write('test/login.test.ts', 'expect(login()).toBe(true)');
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

  it('says a decision from an earlier run is no longer shown, and does not show it', async () => {
    // Arrange
    writeProject();
    withEngine(engine => {
      engine.startRun('bugfix', {goal: 'Fix login'});
      vi.stubEnv(ENV.now, '2026-01-02T03:00:00.000Z');
      engine.recordDecision({
        question: 'Which retry strategy?',
        chosen: 'exponential backoff',
        rationale: 'Matches the client default.',
        reversibility: 'two-way',
        confidence: 0.9,
      });
      for (let later = 1; later <= 4; later++) {
        vi.stubEnv(ENV.now, `2026-01-02T03:00:0${later}.000Z`);
        engine.abort();
        engine.startRun('bugfix', {goal: 'Fix login'});
      }
    });

    // Act
    const reply = await hook('claude', 'session-start');

    // Assert
    const context = JSON.stringify(reply.output);
    expect(context).toContain(
      '1 decision from earlier runs is no longer shown here.'
    );
    expect(context).not.toContain('Which retry strategy?');
  });

  it('does not record a decision it left out as shown to the session', async () => {
    // Arrange
    writeProject();
    const faded = withEngine(engine => {
      engine.startRun('bugfix', {goal: 'Fix login'});
      vi.stubEnv(ENV.now, '2026-01-02T03:00:00.000Z');
      engine.recordDecision({
        question: 'Which retry strategy?',
        chosen: 'exponential backoff',
        rationale: 'Matches the client default.',
        reversibility: 'two-way',
        confidence: 0.9,
      });
      for (let later = 1; later <= 4; later++) {
        vi.stubEnv(ENV.now, `2026-01-02T03:00:0${later}.000Z`);
        engine.abort();
        engine.startRun('bugfix', {goal: 'Fix login'});
      }
      return engine.recall({kind: 'decision'}).map(memory => memory.id);
    });

    // Act
    await hook('claude', 'session-start');

    // Assert
    const exposures = recorded().filter(row => row.name === 'exposure');
    expect(faded).toHaveLength(1);
    expect(exposures).toHaveLength(1);
    expect(exposures[0]?.args ?? '').not.toContain(faded[0]);
  });

  it('says nothing when there is no run and nothing remembered', async () => {
    writeProject();
    expect(await hook('claude', 'session-start')).toEqual({output: null});
  });

  it('says what the application is once its profile is built, with no run and nothing remembered', async () => {
    writeProject();
    write('package.json', {name: 'acme', scripts: {test: 'vitest run'}});
    const session = openProject(root, {actor: 'test'});
    try {
      await session.engine.refreshCodeMap();
    } finally {
      session.close();
    }

    const reply = await hook('claude', 'session-start');

    const context = JSON.stringify(reply.output);
    expect(context).toContain('## This application');
    expect(context).toContain('**acme** — one package (npm).');
    expect(context).toContain('Commands: test `npm run test`.');
    expect(context).toContain('The `onboard` loop surveys it');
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
  it('holds the agent once when a gate fails, saying what fails, and spends nothing', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    const reply = await hook('claude', 'stop');
    expect(reply.output).toMatchObject({decision: 'block'});
    const reason = String(reply.output?.['reason']);
    expect(reason).toMatch(/^lilcaddie: this phase's gates do not pass yet/);
    expect(reason).toContain('Stopping spent no attempt');
    expect(reason).toMatch(/evidence:reproduction/);
    expect(withEngine(engine => engine.currentRun())).toMatchObject({
      status: 'active',
      phase: 'reproduce',
      attempt: 0,
      iteration: 0,
    });
  });

  it('lets the next stop through, and holds again only once the run has been judged to move', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    const said: unknown[] = [];
    for (let stop = 0; stop < 4; stop++) {
      said.push((await hook('claude', 'stop')).output?.['decision'] ?? 'let');
    }
    expect(said).toEqual(['block', 'let', 'let', 'let']);
    expect(withEngine(engine => engine.currentRun())).toMatchObject({
      status: 'active',
      attempt: 0,
    });

    const session = openProject(root, {actor: 'test'});
    try {
      await session.engine.advance();
    } finally {
      session.close();
    }

    expect((await hook('claude', 'stop')).output).toMatchObject({
      decision: 'block',
    });
    expect((await hook('claude', 'stop')).output).toBeNull();
    expect(withEngine(engine => engine.currentRun())).toMatchObject({
      attempt: 1,
      iteration: 1,
    });
  });

  it('lets a stop through where the harness says the turn goes on because a stop hook held it', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    expect(
      (await hook('claude', 'stop', {stop_hook_active: true})).output
    ).toBeNull();
    expect(withEngine(engine => engine.currentRun()?.attempt)).toBe(0);
  });

  it('holds each session once on its own', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    const decision = async (session: string): Promise<unknown> =>
      (await hook('claude', 'stop', {session_id: session})).output?.[
        'decision'
      ] ?? 'let';
    expect(await decision('one')).toBe('block');
    expect(await decision('two')).toBe('block');
    expect(await decision('one')).toBe('let');
  });

  it('hands a phase that waits on a person to the person, rather than holding', async () => {
    write('.lilcaddie/loops/ship.json', {
      name: 'ship',
      phases: [{id: 'ship', gates: [{type: 'approval'}]}],
    });
    withEngine(engine => engine.startRun('ship'));
    expect((await hook('claude', 'stop')).output).toBeNull();
    expect(withEngine(engine => engine.currentRun()?.status)).toBe('escalated');
  });

  it('judges the project the session was started in, not one the agent made and walked into', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    fs.mkdirSync(path.join(root, 'scratch', '.lilcaddie'), {recursive: true});
    const from = JSON.stringify({cwd: path.join(root, 'scratch')});

    const held = await handleHook('claude', 'stop', from, {
      cwd: root,
      sessionRoot: root,
    });
    expect(held.output).toMatchObject({decision: 'block'});

    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-else-'));
    try {
      const reply = await handleHook('claude', 'stop', from, {
        cwd: root,
        sessionRoot: other,
      });
      expect(reply.output).toBeNull();
    } finally {
      fs.rmSync(other, {recursive: true, force: true});
    }
  });

  it('uses each harness’s own word for "keep going"', async () => {
    for (const harness of HARNESS_IDS) {
      fs.rmSync(path.join(root, '.lilcaddie'), {recursive: true, force: true});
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

  it('starts the next loop when the orchestrator routes to one', async () => {
    write('.lilcaddie/loops/first.json', {name: 'first', phases: [{id: 'a'}]});
    write('.lilcaddie/loops/second.json', {
      name: 'second',
      phases: [
        {
          id: 'b',
          instructions: 'Do the second thing.',
          gates: [{type: 'approval'}],
        },
      ],
    });
    write('.lilcaddie/orchestrator.json', {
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
    expect(withEngine(engine => engine.currentRun()?.iteration)).toBe(0);
  });

  it('does nothing at all in a harness that a gate’s own command started', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    vi.stubEnv(ENV.gate, '1');

    expect(await hook('claude', 'session-start')).toEqual({output: null});
    expect(await hook('claude', 'stop')).toEqual({output: null});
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

  it('sees through a link to the protected folder it leads to', async () => {
    await intoFixPhase();
    fs.mkdirSync(path.join(root, 'test'), {recursive: true});
    fs.symlinkSync(path.join(root, 'test'), path.join(root, 't'), 'junction');
    try {
      const reply = await hook('claude', 'pre-tool', {
        tool_name: 'Edit',
        tool_input: {file_path: 't/login.test.ts'},
      });
      expect(reply.output).toMatchObject({
        hookSpecificOutput: {permissionDecision: 'deny'},
      });
    } finally {
      fs.rmSync(path.join(root, 't'), {recursive: true, force: true});
    }
  });

  it('reads where a patch moves a file to, not only the file it starts from', async () => {
    await intoFixPhase();
    const reply = await hook('codex', 'pre-tool', {
      tool_name: 'apply_patch',
      tool_input: {
        input: [
          '*** Begin Patch',
          '*** Update File: scratch.txt',
          '*** Move to: test/login.test.ts',
          '@@',
          '-old',
          '+new',
          '*** End Patch',
        ].join('\n'),
      },
    });
    expect(JSON.stringify(reply.output)).toContain('test/login.test.ts');
    expect(JSON.stringify(reply.output)).toContain('is protected');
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

  it('refuses an edit to an invariant path, in a phase that protects nothing', async () => {
    writeProject();
    write('.env', 'SECRET=1\n');
    write('.lilcaddie/config.json', {invariants: {protect: ['.env']}});
    withEngine(engine => engine.startRun('bugfix'));
    const reply = await hook('claude', 'pre-tool', {
      tool_name: 'Edit',
      tool_input: {file_path: '.env'},
    });
    expect(reply.output).toMatchObject({
      hookSpecificOutput: {
        permissionDecision: 'deny',
        permissionDecisionReason: expect.stringContaining(
          '".env" is protected by this project\'s invariants'
        ) as string,
      },
    });
    expect(JSON.stringify(reply.output)).toContain('lilcaddie break-glass');
    expect(
      await hook('claude', 'pre-tool', {
        tool_name: 'Edit',
        tool_input: {file_path: 'src/login.ts'},
      })
    ).toEqual({output: null});
  });

  it('lets an edit to an invariant path through while a break-glass covers it', async () => {
    writeProject();
    write('.env', 'SECRET=1\n');
    write('.lilcaddie/config.json', {invariants: {protect: ['.env']}});
    withEngine(engine => {
      engine.startRun('bugfix');
      engine.breakGlass({
        reason: 'Rotating the secret is the point of this run.',
      });
    });
    expect(
      await hook('claude', 'pre-tool', {
        tool_name: 'Edit',
        tool_input: {file_path: '.env'},
      })
    ).toEqual({output: null});
  });

  function wantingObservedTests(): void {
    write('.lilcaddie/loops/tested.json', {
      name: 'tested',
      phases: [
        {
          id: 'test',
          gates: [
            {
              type: 'evidence',
              kind: 'test-run',
              observed: true,
              commands: ['npm test'],
            },
          ],
        },
      ],
    });
    withEngine(engine => engine.startRun('tested'));
  }

  it('sends a run a gate wants observed through lilcaddie, in each harness’s shape', async () => {
    wantingObservedTests();
    const instead = 'lilcaddie observe --kind test-run -- npm test';
    const claude = await hook('claude', 'pre-tool', {
      tool_name: 'Bash',
      tool_input: {command: 'cd app && npm test -- --run'},
    });
    expect(claude.output).toMatchObject({
      hookSpecificOutput: {
        permissionDecision: 'deny',
        permissionDecisionReason: expect.stringContaining(instead) as string,
      },
    });
    const codex = await hook('codex', 'pre-tool', {
      tool_name: 'shell',
      tool_input: {command: ['bash', '-lc', 'npm test']},
    });
    expect(JSON.stringify(codex.output)).toContain(instead);
    const gemini = await hook('gemini', 'pre-tool', {
      tool_name: 'run_shell_command',
      tool_input: {command: 'npm test'},
    });
    expect(gemini.output).toMatchObject({
      decision: 'deny',
      reason: expect.stringContaining(instead) as string,
    });
    expect(
      withEngine(engine => engine.queryLedger({kind: 'evidence.added'}).events)
    ).toEqual([]);
  });

  it('names lilcaddie the way this repository’s hooks run it', async () => {
    wantingObservedTests();
    const runner = 'node "C:/tools/lilcaddie/bin.js"';
    write('.claude/settings.json', {
      hooks: {
        PreToolUse: [
          {hooks: [{type: 'command', command: 'other-tool check'}]},
          {
            matcher: 'Bash',
            hooks: [
              {type: 'command', command: `${runner} hook claude pre-tool`},
            ],
          },
        ],
      },
    });
    const run = {tool_name: 'Bash', tool_input: {command: 'npm test'}};
    const instead = `${runner} observe --kind test-run -- npm test`;
    expect(
      JSON.stringify((await hook('claude', 'pre-tool', run)).output)
    ).toContain(JSON.stringify(instead).slice(1, -1));
    expect(
      await hook('claude', 'pre-tool', {
        tool_name: 'Bash',
        tool_input: {command: instead},
      })
    ).toEqual({output: null});
    expect(
      JSON.stringify(
        (
          await hook('gemini', 'pre-tool', {
            tool_name: 'run_shell_command',
            tool_input: {command: 'npm test'},
          })
        ).output
      )
    ).toContain('this instead: lilcaddie observe');
    write('.claude/settings.json', '{not json');
    expect(
      JSON.stringify((await hook('claude', 'pre-tool', run)).output)
    ).toContain('this instead: lilcaddie observe');
  });

  it('leaves alone other commands, the run through lilcaddie, and lilcaddie’s own tool', async () => {
    wantingObservedTests();
    for (const payload of [
      {tool_name: 'Bash', tool_input: {command: 'git status'}},
      {
        tool_name: 'Bash',
        tool_input: {command: 'lilcaddie observe --kind test-run -- npm test'},
      },
      {
        tool_name: 'mcp__lilcaddie__evidence_observe',
        tool_input: {kind: 'test-run', command: 'npm test'},
      },
    ]) {
      expect(await hook('claude', 'pre-tool', payload)).toEqual({output: null});
    }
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
    expect(targetPaths({file_path: '../elsewhere.ts'}, root, root)).toEqual([]);
    expect(targetPaths('rm -rf', root, root)).toEqual([]);
    expect(targetPaths(null, root, root)).toEqual([]);
  });
});

describe('pre-search', () => {
  function writeCode(): void {
    writeProject();
    write(
      'src/auth.ts',
      'export function login() { return check(); }\nexport function check() { return true; }\n'
    );
    write('src/app.ts', "import {login} from './auth.js';\nlogin();\n");
  }

  const grep = (pattern: string) => ({
    tool_name: 'Grep',
    tool_input: {pattern},
  });

  it('answers a search for a name the map knows, alongside the search', async () => {
    writeCode();

    const reply = await hook('claude', 'pre-search', grep('login'));

    const context = (
      reply.output as {hookSpecificOutput?: {additionalContext?: string}}
    ).hookSpecificOutput?.additionalContext;
    expect(reply.output).toMatchObject({
      hookSpecificOutput: {hookEventName: 'PreToolUse'},
    });
    expect(context).toContain('"login" is defined at:');
    expect(context).toContain('function login — src/auth.ts:1');
    expect(context).toContain('src/app.ts:2 calls');
  });

  it('never refuses or changes the search', async () => {
    writeCode();
    for (const pattern of ['login', 'TODO.*later', 'nothingCalledThis']) {
      for (const harness of ['claude', 'gemini'] as const) {
        const reply = await hook(harness, 'pre-search', grep(pattern));
        const text = JSON.stringify(reply.output ?? {});
        expect(text).not.toMatch(/deny|block|permissionDecision|updatedInput/);
      }
    }
  });

  it('points at the map a few times, then goes quiet', async () => {
    writeCode();
    const pointers: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      const reply = await hook('claude', 'pre-search', grep('TODO.*later'));
      pointers.push(JSON.stringify(reply.output ?? {}).includes('map_search'));
    }
    expect(pointers).toEqual([true, true, true, false, false]);
  });

  it('stays quiet once the agent has used the map', async () => {
    writeCode();
    withEngine(engine =>
      engine.recordActivity({
        source: 'mcp',
        name: 'map_search',
        ok: true,
        durationMs: 1,
      })
    );

    const reply = await hook('claude', 'pre-search', grep('TODO.*later'));

    expect(reply.output).toBeNull();
  });

  it('works with no loop running: the map does not depend on one', async () => {
    writeCode();
    expect(
      JSON.stringify((await hook('claude', 'pre-search', grep('check'))).output)
    ).toContain('function check — src/auth.ts:2');
  });

  it('fails open outside a project', async () => {
    const reply = await hook('claude', 'pre-search', grep('login'));
    expect(reply.output).toBeNull();
  });
});

describe('the code map without hooks', () => {
  it('reaches the agent in the status: what the goal names, and what depends on what changed', async () => {
    writeProject();
    write(
      'src/auth.ts',
      'export function validateSession() { return true; }\n'
    );
    write(
      'src/app.ts',
      "import {validateSession} from './auth.js';\nvalidateSession();\n"
    );
    const session = openProject(root, {actor: 'test'});
    try {
      session.engine.startRun('bugfix', {
        goal: 'validateSession accepts an expired token',
      });
    } finally {
      session.close();
    }

    const reply = await hook('claude', 'session-start');
    const context = (
      reply.output as {hookSpecificOutput?: {additionalContext?: string}}
    ).hookSpecificOutput?.additionalContext;

    expect(context).toContain('## From the code map');
    expect(context).toContain('function validateSession — src/auth.ts:1');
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
    write('.lilcaddie/loops/broken.json', '{ not json');
    await hook('claude', 'post-tool', {
      tool_name: 'Read',
      tool_input: {file_path: 'a.ts'},
    });
    fs.rmSync(path.join(root, '.lilcaddie/loops/broken.json'));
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
      write('.lilcaddie/loops/broken.json', '{ not json');
      const reply = await hook('claude', event, {
        tool_name: 'Edit',
        tool_input: {file_path: 'test/x.ts'},
      });
      expect(reply.output).toBeNull();
      expect(reply.note).toMatch(
        /did nothing: .*broken\.json: is not valid JSON/
      );
      fs.rmSync(path.join(root, '.lilcaddie/loops/broken.json'));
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
    const reply = await handleHook('claude', 'stop', raw, {cwd: root});
    expect(reply.output).toMatchObject({decision: 'block'});
  });

  it('uses the payload’s cwd in preference to the process’s', async () => {
    writeProject();
    withEngine(engine => engine.startRun('bugfix'));
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-else-'));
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

describe('a payload with a field of a wrong kind', () => {
  const SENT = {
    cwd: '/work/shop',
    tool_name: 'Edit',
    prompt: 'Fix login',
    transcript_path: '/logs/a.jsonl',
    session_id: 'session-a',
    tool_use_id: 'use-1',
    stop_hook_active: true,
  };

  it.each([
    ['cwd', 42],
    ['cwd', ''],
    ['tool_name', ['Edit']],
    ['prompt', {text: 'Fix login'}],
    ['transcript_path', 42],
    ['session_id', null],
    ['tool_use_id', 7],
    ['stop_hook_active', 'yes'],
  ] as const)('loses %s alone where that is %j', (field, wrong) => {
    // Arrange
    const raw = JSON.stringify({...SENT, [field]: wrong});

    // Act
    const payload = parsePayload(raw);

    // Assert
    expect(payload).toEqual({...SENT, [field]: undefined});
  });

  it.each([
    ['toolName', ['edit']],
    ['transcriptPath', 42],
    ['sessionId', {id: 'a'}],
  ] as const)(
    'loses %s alone where Copilot CLI’s names are used',
    (field, wrong) => {
      // Arrange
      const raw = JSON.stringify({
        toolName: 'edit',
        toolArgs: '{"path":"src/a.ts"}',
        toolResult: 'done',
        transcriptPath: '/logs/a.jsonl',
        sessionId: 'session-a',
        [field]: wrong,
      });

      // Act
      const payload = parsePayload(raw);

      // Assert
      expect([
        payload.tool_name,
        payload.tool_input,
        payload.tool_response,
        payload.transcript_path,
        payload.session_id,
      ]).toEqual([
        field === 'toolName' ? undefined : 'edit',
        {path: 'src/a.ts'},
        'done',
        field === 'transcriptPath' ? undefined : '/logs/a.jsonl',
        field === 'sessionId' ? undefined : 'session-a',
      ]);
    }
  );

  it('is still judged: an edit to a protected file is refused', async () => {
    // Arrange
    await intoFixPhase();

    // Act
    const reply = await hook('claude', 'pre-tool', {
      tool_name: 'Edit',
      tool_input: {file_path: 'test/login.test.ts'},
      stop_hook_active: 'no',
    });

    // Assert
    expect(JSON.stringify(reply.output)).toContain('is protected during phase');
  });

  it('is still judged by Copilot CLI’s names: an edit to a protected file is refused', async () => {
    // Arrange
    await intoFixPhase();

    // Act
    const reply = await hook('copilot', 'pre-tool', {
      toolName: 'edit',
      toolArgs: '{"path":"test/login.test.ts"}',
      sessionId: 42,
    });

    // Assert
    expect(JSON.stringify(reply.output)).toContain('is protected during phase');
  });
});

describe('pre-tool, for the files that hold the settings', () => {
  const writing = (toolInput: Record<string, unknown>, cwd = root) =>
    hook('claude', 'pre-tool', {
      cwd,
      tool_name: 'Write',
      tool_input: toolInput,
    });

  it.each(['enforce', 'monitor'])(
    'refuses a write to what says where the record is, whether it is there or not: %s',
    async mode => {
      // Arrange
      writeProject();
      write('.lilcaddie/config.json', {guard: {mode}});
      const file = '.lilcaddie/sandbox.json';
      const absent = await writing({file_path: file});
      write(file, {state: 'volume'});

      // Act
      const present = await writing({file_path: file});

      // Assert
      for (const {output} of [absent, present]) {
        expect(output).toMatchObject({
          hookSpecificOutput: {permissionDecision: 'deny'},
        });
        expect(JSON.stringify(output)).toContain('.lilcaddie/sandbox.json');
        expect(JSON.stringify(output)).toContain('only a person changes it');
      }
    }
  );

  it('refuses it in the text of a patch, by the name OpenCode gives that', async () => {
    // Arrange
    writeProject();
    const patchText =
      '*** Begin Patch\n*** Update File: .lilcaddie/config.json\n@@\n-a\n+b\n*** End Patch';

    // Act
    const reply = await writing({patchText});

    // Assert
    expect(JSON.stringify(reply.output)).toContain('only a person changes it');
  });

  it.runIf(process.platform === 'win32').each([
    ['in capitals', (file: string) => file.toUpperCase()],
    ['by its long form', (file: string) => `\\\\?\\${file}`],
    ['by its device form', (file: string) => `\\\\.\\${file}`],
    ['by its data stream', (file: string) => `${file}::$DATA`],
    ['with a dot behind', (file: string) => `${file}.`],
    ['with spaces behind', (file: string) => `${file}  `],
    [
      'with dots and spaces behind its folder',
      (file: string) =>
        path.join(`${path.dirname(file)}. .`, path.basename(file)),
    ],
  ])('refuses it on Windows where the file is named %s', async (_, named) => {
    // Arrange
    writeProject();
    write('.lilcaddie/config.json', {invariants: {protect: ['secret/**']}});
    withEngine(engine => engine.startRun('bugfix'));
    const files = ['.lilcaddie/config.json', 'secret/a.txt'].map(file =>
      named(path.join(root, file))
    );

    // Act
    const replies = await Promise.all(
      files.map(file => writing({file_path: file}))
    );

    // Assert
    const denied = {hookSpecificOutput: {permissionDecision: 'deny'}};
    expect(replies.map(({output}) => output)).toMatchObject([denied, denied]);
  });

  it.runIf(process.platform === 'win32')(
    'takes the long form of a path on a share for the path itself',
    () => {
      // Arrange
      const root = '\\\\localhost\\no-such-share\\shop';
      const file = '\\\\?\\UNC\\localhost\\no-such-share\\shop\\src\\a.ts';

      // Act
      const targets = targetPaths({file_path: file}, root, root);

      // Assert
      expect(targets).toEqual(['src/a.ts']);
    }
  );

  it('reads a name of many dots in time that does not grow with their square', async () => {
    // Arrange
    writeProject();
    const file = `${'.'.repeat(500_000)}x`;
    const began = performance.now();

    // Act
    const reply = await writing({file_path: file});

    // Assert
    expect(performance.now() - began).toBeLessThan(5_000);
    expect(reply.output).toBeNull();
  });

  it.each([
    [
      'refuses it in the sandbox, whose files lie on the disk of the host',
      true,
    ],
    ['lets it through on Linux, where it is another file', false],
  ])('where a file is named in other letters: %s', async (_, sandboxed) => {
    // Arrange
    writeProject();
    write('.lilcaddie/config.json', {invariants: {protect: ['secret/**']}});
    withEngine(engine => engine.startRun('bugfix'));
    vi.stubGlobal(
      'process',
      Object.create(process, {platform: {value: 'linux'}})
    );
    if (sandboxed) standInSandbox();

    // Act
    const replies = await Promise.all(
      ['.lilcaddie/SANDBOX.json', 'Secret/a.txt'].map(file =>
        writing({file_path: file})
      )
    );

    // Assert
    expect(replies.map(({output}) => output !== null)).toEqual([
      sandboxed,
      sandboxed,
    ]);
  });

  it('goes by no project where the folder it was called in has none and no session is named', async () => {
    // Arrange
    writeProject();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-out-'));
    try {
      // Act
      const reply = await writing(
        {
          file_path: path.join(root, '.lilcaddie', 'config.json'),
        },
        outside
      );

      // Assert
      expect(reply.output).toBeNull();
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it.runIf(['win32', 'darwin'].includes(process.platform))(
    'refuses to make the settings by a name in capitals',
    async () => {
      // Arrange
      writeProject();

      // Act
      const reply = await writing({file_path: '.LILCADDIE/CONFIG.JSON'});

      // Assert
      expect(JSON.stringify(reply.output)).toContain(
        'only a person changes it'
      );
    }
  );
});

describe('a hook that fails, where the record is kept in the sandbox', () => {
  const broken = async (): Promise<void> => {
    write('.lilcaddie/loops/bugfix.json', '{');
    await hook('claude', 'stop');
  };

  it('is recorded in the sandbox', async () => {
    // Arrange
    writeProject();
    write('.lilcaddie/sandbox.json', {state: 'volume'});
    standInSandbox();

    // Act
    await broken();

    // Assert
    writeProject();
    expect(recorded()).toMatchObject([
      {name: 'hook:stop', ok: false, errorCode: 'E_INVALID_DEFINITION'},
    ]);
  });

  it.each([
    ['as it should be', {state: 'volume'}],
    ['broken', '{'],
  ])('makes no record outside it, with the setting %s', async (_, setting) => {
    // Arrange
    writeProject();
    write('.lilcaddie/sandbox.json', setting);

    // Act
    await broken();

    // Assert
    expect(fs.existsSync(path.join(root, '.lilcaddie/state'))).toBe(false);
  });
});

describe('pre-tool, where the whole folder of the settings is a link', () => {
  /** Moves the folder of the settings to `elsewhere` and puts a link to it in its place. */
  function moveSettings(elsewhere: string): void {
    fs.renameSync(path.join(root, '.lilcaddie'), elsewhere);
    fs.symlinkSync(elsewhere, path.join(root, '.lilcaddie'), 'junction');
  }

  it.each(['enforce', 'monitor'])(
    'refuses a write to the settings by either path to them: %s',
    async mode => {
      // Arrange
      writeProject();
      write('.lilcaddie/config.json', {guard: {mode}});
      moveSettings(path.join(root, 'moved'));

      // Act
      const replies = await Promise.all(
        ['.lilcaddie/config.json', 'moved/config.json'].map(file =>
          hook('claude', 'pre-tool', {
            tool_name: 'Write',
            tool_input: {file_path: file},
          })
        )
      );

      // Assert
      expect(
        replies.map(({output}) =>
          JSON.stringify(output).includes('only a person changes it')
        )
      ).toEqual([true, true]);
    }
  );

  it('refuses it where the link leads out of the repository', async () => {
    // Arrange
    writeProject();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-out-'));
    try {
      moveSettings(path.join(outside, 'moved'));

      // Act
      const reply = await hook('claude', 'pre-tool', {
        tool_name: 'Write',
        tool_input: {file_path: '.lilcaddie/config.json'},
      });

      // Assert
      expect(JSON.stringify(reply.output)).toContain(
        'only a person changes it'
      );
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});

describe('pre-tool, where a link keeps the project from loading', () => {
  const PROTECTED = {
    invariants: {protect: ['secret/**']},
    guard: {mode: 'enforce'},
  };

  const writing = (tool: string, file: string) =>
    hook('claude', 'pre-tool', {
      tool_name: tool,
      tool_input: {file_path: file},
    });

  /** Puts a link to an empty folder elsewhere in the repository in the place of a definition. */
  function linkIn(place: string): void {
    fs.mkdirSync(path.join(root, 'elsewhere'));
    fs.symlinkSync(
      path.join(root, 'elsewhere'),
      path.join(root, '.lilcaddie', place),
      'junction'
    );
  }

  it.each([
    ['approvers.json', 'secret/a.txt'],
    ['orchestrator.json', 'secret/a.txt'],
    ['artifacts', 'secret/a.txt'],
    ['gates', 'src/login.ts'],
    ['artifacts', '.lilcaddie/artifacts/plan.json'],
  ])(
    'refuses a write it could not check, naming the link: %s, writing %s',
    async (place, file) => {
      // Arrange
      writeProject();
      write('.lilcaddie/config.json', PROTECTED);
      withEngine(engine => engine.startRun('bugfix'));
      linkIn(place);

      // Act
      const reply = await writing('Write', file);

      // Assert
      expect(reply.output).toMatchObject({
        hookSpecificOutput: {permissionDecision: 'deny'},
      });
      expect(JSON.stringify(reply.output)).toContain(
        `.lilcaddie/${place} is a link`
      );
    }
  );

  it('still lets a read through', async () => {
    // Arrange
    writeProject();
    write('.lilcaddie/config.json', PROTECTED);
    linkIn('artifacts');

    // Act
    const reply = await writing('Read', 'secret/a.txt');

    // Assert
    expect(reply.output).toBeNull();
  });

  it('refuses nothing where the guard only watches', async () => {
    // Arrange
    writeProject();
    write('.lilcaddie/config.json', {...PROTECTED, guard: {mode: 'monitor'}});
    linkIn('artifacts');

    // Act
    const reply = await writing('Write', 'secret/a.txt');

    // Assert
    expect(reply.output).toBeNull();
  });

  const running = (command: string) =>
    hook('claude', 'pre-tool', {tool_name: 'Bash', tool_input: {command}});

  it.each([
    ['throws changes away', 'git checkout -- src/login.ts'],
    ['changes the name of the session', `${ENV.agent}=other pnpm test`],
  ])('refuses a command that %s', async (_, command) => {
    // Arrange
    writeProject();
    linkIn('artifacts');

    // Act
    const reply = await running(command);

    // Assert
    expect(reply.output).toMatchObject({
      hookSpecificOutput: {permissionDecision: 'deny'},
    });
  });

  it('names the git command it refuses and why it could not check it', async () => {
    // Arrange
    writeProject();
    linkIn('artifacts');

    // Act
    const reply = await running('git checkout -- src/login.ts');

    // Assert
    const said = JSON.stringify(reply.output);
    expect(said).toContain('git checkout --');
    expect(said).toContain('.lilcaddie/artifacts is a link');
    expect(said).toContain('tell the user');
  });

  it('lets a git command that throws changes away through where it only watches', async () => {
    // Arrange
    writeProject();
    write('.lilcaddie/config.json', {guard: {mode: 'monitor'}});
    linkIn('artifacts');

    // Act
    const reply = await running('git checkout -- src/login.ts');

    // Assert
    expect(reply.output).toBeNull();
  });

  it('refuses a change of the session’s name, even where it only watches', async () => {
    // Arrange
    writeProject();
    write('.lilcaddie/config.json', {guard: {mode: 'monitor'}});
    linkIn('artifacts');

    // Act
    const reply = await running(`${ENV.agent}=other pnpm test`);

    // Assert
    expect(reply.output).toMatchObject({
      hookSpecificOutput: {permissionDecision: 'deny'},
    });
  });

  it('lets any other command through', async () => {
    // Arrange
    writeProject();
    linkIn('artifacts');

    // Act
    const reply = await running('git status');

    // Assert
    expect(reply.output).toBeNull();
  });

  it('refuses a write to a definition that a link leads out of the repository', async () => {
    // Arrange
    writeProject();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-out-'));
    try {
      fs.symlinkSync(
        outside,
        path.join(root, '.lilcaddie/artifacts'),
        'junction'
      );

      // Act
      const reply = await writing('Write', '.lilcaddie/artifacts/plan.json');

      // Assert
      expect(JSON.stringify(reply.output)).toContain(
        '\\".lilcaddie/artifacts/plan.json\\" was not written'
      );
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it('lets the agent mend a broken file beside a link that does not keep the project from loading', async () => {
    // Arrange
    writeProject();
    write('.lilcaddie/loops/bad.json', '{');
    linkIn('skills');

    // Act
    const reply = await writing('Write', '.lilcaddie/loops/bad.json');

    // Assert
    expect(reply.output).toBeNull();
  });

  it('refuses a write to the settings, even where the guard only watches', async () => {
    // Arrange
    writeProject();
    write('.lilcaddie/config.json', {guard: {mode: 'monitor'}});
    linkIn('artifacts');

    // Act
    const reply = await writing('Write', '.lilcaddie/config.json');

    // Assert
    expect(reply.output).toMatchObject({
      hookSpecificOutput: {permissionDecision: 'deny'},
    });
    expect(JSON.stringify(reply.output)).toContain('only a person changes it');
  });

  it('refuses where the settings that say how it guards are broken as well', async () => {
    // Arrange
    writeProject();
    write('.lilcaddie/config.json', '{');
    linkIn('artifacts');

    // Act
    const reply = await writing('Write', 'src/login.ts');

    // Assert
    expect(reply.output).toMatchObject({
      hookSpecificOutput: {permissionDecision: 'deny'},
    });
  });

  it('refuses a write that a shell outside the repository gives by a path from where it stands', async () => {
    // Arrange
    writeProject();
    linkIn('artifacts');
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-out-'));
    const cwd = path.join(outside, 'deeper');
    try {
      fs.mkdirSync(cwd);

      // Act
      const reply = await handleHook(
        'claude',
        'pre-tool',
        JSON.stringify({
          cwd,
          tool_name: 'Write',
          tool_input: {
            file_path: path.relative(cwd, path.join(root, 'src/login.ts')),
          },
        }),
        {cwd: root, sessionRoot: root}
      );

      // Assert
      expect(JSON.stringify(reply.output)).toContain(
        '\\"src/login.ts\\" was not written'
      );
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it('refuses where the settings that say how it guards are the link', async () => {
    // Arrange
    writeProject();
    linkIn('config.json');

    // Act
    const reply = await writing('Write', 'src/login.ts');

    // Assert
    expect(reply.output).toMatchObject({
      hookSpecificOutput: {permissionDecision: 'deny'},
    });
  });
});

describe('hookConfig', () => {
  it('wires every event for Claude Code, guarding tools that write or run a shell', () => {
    const config = hookConfig('claude', 'lilcaddie');
    expect(config?.file).toBe('.claude/settings.json');
    const hooks = config?.content['hooks'] as Record<string, unknown[]>;
    expect(Object.keys(hooks).sort()).toEqual([
      'PostToolUse',
      'PostToolUseFailure',
      'PreToolUse',
      'SessionStart',
      'Stop',
      'UserPromptSubmit',
    ]);
    expect(hooks['Stop']).toEqual([
      {hooks: [{type: 'command', command: 'lilcaddie hook claude stop'}]},
    ]);
    expect(hooks['PreToolUse']).toEqual([
      {
        matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell',
        hooks: [{type: 'command', command: 'lilcaddie hook claude pre-tool'}],
      },
      {
        matcher: 'Grep|Glob',
        hooks: [{type: 'command', command: 'lilcaddie hook claude pre-search'}],
      },
    ]);
  });

  it('without the recorders, still hears Claude Code call the lilcaddie tools that work on a run', () => {
    const hooks = hookConfig('claude', 'lilcaddie', {perToolCall: false})
      ?.content['hooks'] as Record<string, Array<{matcher?: string}>>;
    expect(Object.keys(hooks)).not.toContain('PostToolUseFailure');
    expect(hooks['PostToolUse']).toHaveLength(1);
    const heard = new RegExp(hooks['PostToolUse']?.[0]?.matcher ?? '^$');

    expect(heard.test('mcp__lilcaddie__loop_advance')).toBe(true);
    expect(heard.test('mcp__plugin_lilcaddie_lilcaddie__evidence_add')).toBe(
      true
    );
    expect(heard.test('mcp__lilcaddie__loop_status')).toBe(false);
    expect(heard.test('mcp__other__loop_advance')).toBe(false);
    expect(heard.test('Bash')).toBe(false);
  });

  it('gives a stop the same ten minutes where a harness would cut it off sooner', () => {
    expect(hookConfig('copilot', 'lilcaddie')?.content['hooks']).toMatchObject({
      agentStop: [{command: 'lilcaddie hook copilot stop', timeoutSec: 600}],
    });
    expect(hookConfig('gemini', 'lilcaddie')?.content['hooks']).toMatchObject({
      AfterAgent: [
        {
          hooks: [{command: 'lilcaddie hook gemini stop', timeout: 600_000}],
        },
      ],
    });
  });

  it('uses each harness’s own event names and the given command', () => {
    const gemini = hookConfig('gemini', 'node cli.js');
    expect(gemini?.file).toBe('.gemini/settings.json');
    expect(Object.keys(gemini?.content['hooks'] as object).sort()).toEqual([
      'AfterAgent',
      'AfterTool',
      'BeforeAgent',
      'BeforeTool',
      'SessionStart',
    ]);
    expect(JSON.stringify(gemini?.content)).toContain(
      'node cli.js hook gemini stop'
    );
    expect(hookConfig('codex', 'lilcaddie')?.file).toBe('.codex/hooks.json');
  });

  it('claims only the Claude Code shape has been run, and has none for OpenCode', () => {
    expect(hookConfig('opencode', 'lilcaddie')).toBeNull();
    for (const harness of ['claude', 'codex', 'gemini'] as const) {
      expect(hookConfig(harness, 'lilcaddie')?.verified).toBe(
        harness === 'claude'
      );
    }
  });
});

describe('pre-tool, where the guard used to look away', () => {
  it('lets a read tool read a file the phase protects', async () => {
    await intoFixPhase();

    const reply = await hook('opencode', 'pre-tool', {
      tool_name: 'read',
      tool_input: {filePath: 'test/login.test.ts'},
    });

    expect(reply.output).toBeNull();
  });

  it('still guards the session’s repository when the shell has walked out of it', async () => {
    await intoFixPhase();
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-out-'));
    try {
      const reply = await handleHook(
        'claude',
        'pre-tool',
        JSON.stringify({
          cwd: elsewhere,
          tool_name: 'Write',
          tool_input: {file_path: path.join(root, 'test', 'login.test.ts')},
        }),
        {cwd: root, sessionRoot: root}
      );

      expect(JSON.stringify(reply.output)).toContain(
        'is protected during phase'
      );
    } finally {
      fs.rmSync(elsewhere, {recursive: true, force: true});
    }
  });

  it('refuses a write it could not check, and still lets a read through', async () => {
    await intoFixPhase();
    fs.writeFileSync(loadProject(root).storeFile, 'not a database');
    const unchecked = (tool: string) =>
      handleHook(
        'claude',
        'pre-tool',
        JSON.stringify({
          cwd: root,
          tool_name: tool,
          tool_input: {file_path: 'src/login.ts'},
        }),
        {cwd: root}
      );

    const written = await unchecked('Edit');
    const read = await unchecked('Read');
    const discarded = await hook('claude', 'pre-tool', {
      tool_name: 'Bash',
      tool_input: {command: 'git checkout -- src/login.ts'},
    });

    expect(JSON.stringify(written.output)).toContain(
      'could not check this write'
    );
    expect(written.note).toContain('refused a write it could not check');
    expect(read.output).toBeNull();
    expect(read.note).toContain('did nothing');
    expect(discarded.output).toMatchObject({
      hookSpecificOutput: {permissionDecision: 'deny'},
    });
  });
});

describe.runIf(process.platform === 'win32')(
  'a write in a project behind a link to a share',
  () => {
    const SHARE = String.raw`\\host\share\project`;
    let door: string;

    /** Has the project lie on `SHARE`, with `door` leading there. What is asked of the share is answered by `root`. */
    beforeEach(() => {
      root = fs.realpathSync(root);
      fs.mkdirSync(path.join(root, 'test'));
      fs.symlinkSync(
        path.join(root, 'test'),
        path.join(root, 'alias'),
        'junction'
      );
      door = `${root}-door`;
      fs.symlinkSync(root, door, 'junction');
      const answered =
        (real: (file: string) => unknown) =>
        (file: unknown): unknown =>
          real(String(file).replace(SHARE, () => root));
      const {lstatSync, readlinkSync, realpathSync} = nodeFs;
      vi.spyOn(nodeFs, 'lstatSync').mockImplementation(
        answered(file => lstatSync(file)) as typeof lstatSync
      );
      vi.spyOn(nodeFs, 'readlinkSync').mockImplementation(
        answered(file =>
          file === door ? SHARE : readlinkSync(file)
        ) as typeof readlinkSync
      );
      vi.spyOn(nodeFs, 'realpathSync').mockImplementation(
        answered(file => realpathSync(file).replace(root, () => SHARE)) as never
      );
      syncBuiltinESMExports();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      syncBuiltinESMExports();
      fs.rmSync(door, {force: true, recursive: true});
    });

    it('is judged by where the file really lies', () => {
      // Act
      const targets = targetPaths({file_path: 'alias/a.ts'}, door, door);

      // Assert
      expect(targets).toEqual(['test/a.ts']);
    });

    it('is refused where a link leads to what says where the record is', async () => {
      // Arrange
      writeProject();
      fs.symlinkSync(
        path.join(root, '.lilcaddie'),
        path.join(root, 'settings'),
        'junction'
      );

      // Act
      const {output} = await hook('claude', 'pre-tool', {
        cwd: door,
        tool_name: 'Write',
        tool_input: {file_path: 'settings/sandbox.json'},
      });

      // Assert
      expect(output).toMatchObject({
        hookSpecificOutput: {permissionDecision: 'deny'},
      });
      expect(JSON.stringify(output)).toContain(
        '\\".lilcaddie/sandbox.json\\" was not written'
      );
    });
  }
);
