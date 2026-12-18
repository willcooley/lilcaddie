import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, PROMPT_ACTIVITY} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {hookConfig, mcpConfig} from './config.js';
import {CONTEXT_FILE} from './context_file.js';
import {detectHarnesses} from './detect.js';
import {driverCommand, HARNESS_ACP, trialCommand} from './driver.js';
import {handleHook} from './hooks.js';
import {
  hasLilCaddieHooks,
  installHooks,
  installedHookCommand,
  uninstallHooks,
} from './install.js';
import {hasMcpEntry, installMcp, uninstallMcp} from './install_mcp.js';
import {syncHarnesses} from './sync.js';

allowLongTests();

const HOOK_FILE = '.github/hooks/lilcaddie.json';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-copilot-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const exists = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));
const json = (relative: string): unknown =>
  JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));

function writeProject(): void {
  writeFixture(root, '.lilcaddie/loops/bugfix.json', {
    name: 'bugfix',
    phases: [
      {
        id: 'fix',
        instructions: 'Make the test pass.',
        protect: ['test/**'],
        gates: [{type: 'file', path: 'FIXED'}],
      },
    ],
  });
  writeFixture(root, 'test/login.test.ts', 'expect(login()).toBe(true)');
  const session = openProject(root, {actor: 'test'});
  try {
    session.engine.startRun('bugfix', {goal: 'Fix login'});
  } finally {
    session.close();
  }
}

const hook = (
  event: Parameters<typeof handleHook>[1],
  payload: Record<string, unknown> = {}
) =>
  handleHook('copilot', event, JSON.stringify({cwd: root, ...payload}), {
    cwd: root,
  });

describe('hookConfig for Copilot CLI', () => {
  it('is a hooks file of its own, version 1, with the command on each entry', () => {
    const config = hookConfig('copilot', 'lilcaddie', {scope: 'project'});

    expect(config?.file).toBe(HOOK_FILE);
    expect(config?.verified).toBe(false);
    expect(config?.content).toEqual({
      version: 1,
      hooks: {
        sessionStart: [
          {type: 'command', command: 'lilcaddie hook copilot session-start'},
        ],
        userPromptSubmitted: [
          {type: 'command', command: 'lilcaddie hook copilot prompt'},
        ],
        agentStop: [
          {
            type: 'command',
            command: 'lilcaddie hook copilot stop',
            timeoutSec: 600,
          },
        ],
        preToolUse: [
          {
            type: 'command',
            command: 'lilcaddie hook copilot pre-tool',
            matcher:
              'create|edit|str_replace_editor|apply_patch|bash|powershell',
          },
        ],
        postToolUse: [
          {type: 'command', command: 'lilcaddie hook copilot post-tool'},
        ],
        postToolUseFailure: [
          {
            type: 'command',
            command: 'lilcaddie hook copilot post-tool-failure',
          },
        ],
      },
    });
  });

  it('goes under ~/.copilot for a person', () => {
    expect(hookConfig('copilot', 'lilcaddie', {scope: 'user'})?.file).toBe(
      '.copilot/hooks/lilcaddie.json'
    );
  });
});

describe('installHooks for Copilot CLI', () => {
  it('writes the file with its version, and changes nothing the second time', () => {
    const first = installHooks(root, 'copilot', 'lilcaddie');
    const second = installHooks(root, 'copilot', 'lilcaddie');

    expect(first.changed).toEqual([
      'sessionStart',
      'userPromptSubmitted',
      'agentStop',
      'preToolUse',
    ]);
    expect(first.recordsToolCalls).toBe(false);
    expect(second.changed).toEqual([]);
    expect(json(HOOK_FILE)).toMatchObject({
      version: 1,
      hooks: {
        agentStop: [{type: 'command', command: 'lilcaddie hook copilot stop'}],
      },
    });
    expect(hasLilCaddieHooks(root, 'copilot')).toBe(true);
  });

  it('installed again under another invocation, rewrites its entries and keeps what a person added to them', () => {
    writeFixture(root, HOOK_FILE, {
      version: 1,
      hooks: {
        agentStop: [
          {
            type: 'command',
            command: 'lilcaddie hook copilot stop',
            timeoutSec: 90,
          },
          {type: 'command', command: 'echo mine'},
        ],
      },
    });

    installHooks(root, 'copilot', 'node C:/tools/lilcaddie.js');

    expect(json(HOOK_FILE)).toMatchObject({
      hooks: {
        agentStop: [
          {
            type: 'command',
            command: 'node C:/tools/lilcaddie.js hook copilot stop',
            timeoutSec: 90,
          },
          {type: 'command', command: 'echo mine'},
        ],
      },
    });
    expect(installedHookCommand(root, 'copilot')).toBe(
      'node C:/tools/lilcaddie.js'
    );
  });

  it('removed, takes the file with it when nothing else is in it', () => {
    installHooks(root, 'copilot', 'lilcaddie', {perToolCall: true});

    const change = uninstallHooks(root, 'copilot');

    expect(change.changed).toHaveLength(6);
    expect(exists(HOOK_FILE)).toBe(false);
  });

  it('removed, leaves a person’s own entries in the file', () => {
    installHooks(root, 'copilot', 'lilcaddie');
    const installed = json(HOOK_FILE) as {
      hooks: Record<string, unknown[]>;
    };
    writeFixture(root, HOOK_FILE, {
      ...installed,
      hooks: {
        ...installed.hooks,
        agentStop: [
          ...(installed.hooks['agentStop'] ?? []),
          {type: 'command', command: 'echo mine'},
        ],
      },
    });

    uninstallHooks(root, 'copilot');

    expect(json(HOOK_FILE)).toEqual({
      version: 1,
      hooks: {agentStop: [{type: 'command', command: 'echo mine'}]},
    });
  });
});

describe('the MCP entry for Copilot CLI', () => {
  it('is a local server in .github/mcp.json, beside the servers already there', () => {
    writeFixture(root, '.github/mcp.json', {
      mcpServers: {other: {type: 'http', url: 'https://example.com/mcp'}},
    });

    const change = installMcp(root, 'copilot', 'node', ['/opt/mcp.js']);

    expect(change).toEqual({
      file: '.github/mcp.json',
      change: 'added',
      verified: false,
    });
    expect(json('.github/mcp.json')).toEqual({
      mcpServers: {
        other: {type: 'http', url: 'https://example.com/mcp'},
        lilcaddie: {
          type: 'local',
          command: 'node',
          args: ['/opt/mcp.js'],
          tools: ['*'],
        },
      },
    });
    expect(hasMcpEntry(root, 'copilot')).toBe(true);
    expect(uninstallMcp(root, 'copilot').change).toBe('removed');
    expect(hasMcpEntry(root, 'copilot')).toBe(false);
  });

  it('is in ~/.copilot/mcp-config.json for a person', () => {
    expect(mcpConfig('copilot', 'lilcaddie-mcp', [], 'user').file).toBe(
      '.copilot/mcp-config.json'
    );
  });
});

describe('hooks called by Copilot CLI', () => {
  it('gives the status at session start as context with no wrapper', async () => {
    writeProject();

    const reply = await hook('session-start', {
      sessionId: 's-1',
      source: 'startup',
    });

    expect(Object.keys(reply.output ?? {})).toEqual(['additionalContext']);
    expect(JSON.stringify(reply.output)).toContain('Make the test pass.');
  });

  it('refuses a write to a protected file, reading the tool’s name and arguments in camel case', async () => {
    writeProject();

    const reply = await hook('pre-tool', {
      sessionId: 's-1',
      toolName: 'edit',
      toolArgs: {path: 'test/login.test.ts', old_str: 'true', new_str: 'false'},
    });

    expect(reply.output).toEqual({
      permissionDecision: 'deny',
      permissionDecisionReason: expect.stringContaining(
        '"test/login.test.ts" is protected during phase "fix"'
      ) as unknown,
    });
  });

  it('reads arguments given as JSON text', async () => {
    writeProject();

    const reply = await hook('pre-tool', {
      toolName: 'create',
      toolArgs: JSON.stringify({path: 'test/new.test.ts', file_text: 'x'}),
    });

    expect(reply.output).toMatchObject({permissionDecision: 'deny'});
  });

  it('lets a write to an unprotected file through with no reply', async () => {
    writeProject();

    const reply = await hook('pre-tool', {
      toolName: 'create',
      toolArgs: {path: 'src/login.ts', file_text: 'x'},
    });

    expect(reply.output).toBeNull();
  });

  it('sends the agent back at stop while a gate fails', async () => {
    writeProject();

    const reply = await hook('stop', {
      sessionId: 's-1',
      stopReason: 'end_turn',
    });

    expect(reply.output).toMatchObject({decision: 'block'});
    expect(JSON.stringify(reply.output)).toContain('you are not done');
  });

  it('records a prompt and prints nothing, since Copilot CLI drops what a prompt hook prints', async () => {
    writeProject();

    const reply = await hook('prompt', {
      sessionId: 's-1',
      prompt: 'Where is login defined?',
    });

    expect(reply.output).toBeNull();
    const session = openProject(root, {actor: 'test'});
    try {
      expect(
        session.engine.activity({name: PROMPT_ACTIVITY, session: 's-1'})
      ).toHaveLength(1);
    } finally {
      session.close();
    }
  });

  it('records a tool call under the name Copilot CLI gives it', async () => {
    writeProject();

    await hook('post-tool', {
      toolName: 'bash',
      toolArgs: {command: 'ls'},
      toolResult: {resultType: 'success', textResultForLlm: 'a.txt'},
    });

    const session = openProject(root, {actor: 'test'});
    try {
      expect(session.engine.activity({name: 'bash'})).toHaveLength(1);
    } finally {
      session.close();
    }
  });
});

describe('Copilot CLI elsewhere', () => {
  it('is found by its files and reads AGENTS.md', () => {
    writeFixture(root, '.github/copilot-instructions.md', 'Be brief.');

    expect(detectHarnesses(root, {searchPath: ''})).toEqual([
      {
        harness: 'copilot',
        because: '.github/copilot-instructions.md is in this repository',
      },
    ]);
    expect(CONTEXT_FILE.copilot).toBe('AGENTS.md');
  });

  it('gets skills in .agents/skills and no command files', () => {
    writeFixture(
      root,
      '.lilcaddie/skills/review/SKILL.md',
      '---\nname: review\ndescription: Review a change.\n---\nRead the diff.\n'
    );
    writeFixture(
      root,
      '.lilcaddie/commands/ship.md',
      '---\ndescription: Ship it.\n---\nShip $ARGUMENTS.\n'
    );

    syncHarnesses(root, {harnesses: ['copilot']});

    expect(exists('.agents/skills/review/SKILL.md')).toBe(true);
    expect(exists('.github')).toBe(false);
    expect(exists('.claude')).toBe(false);
  });

  it('is started with its prompt flag last, and over ACP with --acp', () => {
    expect(driverCommand('copilot')).toMatch(
      /^copilot --allow-all --no-ask-user -p '/
    );
    expect(trialCommand('copilot')).toMatch(
      /^copilot --allow-tool=write --allow-tool=lilcaddie --no-ask-user -p '/
    );
    expect(trialCommand('copilot')).not.toMatch(/allow-all|yolo/);
    expect(HARNESS_ACP.copilot.start).toEqual(['copilot', '--acp']);
  });
});
