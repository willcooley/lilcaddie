import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLooprigError} from '@looprig/shared';
import {
  allowLongTests,
  exitWith,
  printFileIgnoringArguments,
  writeFixture,
} from '@looprig/testing';

import {
  OPENCODE_PLUGIN_FILE,
  OPENCODE_PLUGIN_MARK,
  opencodePlugin,
  opencodePluginText,
} from './opencode_plugin.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-opencode-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

type Hook = (input: unknown, output: unknown) => Promise<void>;

const isHook = (value: unknown): value is Hook => typeof value === 'function';

async function hooksOf(command: string): Promise<{before: Hook; system: Hook}> {
  const file = path.join(root, `plugin-${fs.readdirSync(root).length}.mjs`);
  fs.writeFileSync(file, opencodePluginText(command));
  const loaded: unknown = await import(pathToFileURL(file).href);
  const make: unknown =
    typeof loaded === 'object' && loaded !== null && 'LooprigPlugin' in loaded
      ? loaded.LooprigPlugin
      : undefined;
  if (typeof make !== 'function') throw new Error('no LooprigPlugin export');
  const made: unknown = await Reflect.apply(make, undefined, [
    {directory: root},
  ]);
  const hooks =
    typeof made === 'object' && made !== null
      ? (made as Readonly<Record<string, unknown>>)
      : {};
  const before = hooks['tool.execute.before'];
  const system = hooks['experimental.chat.system.transform'];
  if (!isHook(before) || !isHook(system)) throw new Error('hooks missing');
  return {before, system};
}

function answering(reply: unknown): string {
  writeFixture(root, 'reply.json', reply);
  return printFileIgnoringArguments(path.join(root, 'reply.json'));
}

const CALL = [
  {tool: 'bash', sessionID: 's1'},
  {args: {command: 'ls'}},
] as const;

describe('opencodePlugin', () => {
  it('is one file with no dependency, marked as looprig’s and as never run', () => {
    const plugin = opencodePlugin('node /opt/looprig/looprig.js');

    expect(plugin).toMatchObject({file: OPENCODE_PLUGIN_FILE, verified: false});
    expect(plugin.text.startsWith(OPENCODE_PLUGIN_MARK)).toBe(true);
    expect(plugin.text).toContain(
      'const LOOPRIG = "node /opt/looprig/looprig.js";'
    );
    expect(plugin.text).toContain('not yet run in OpenCode');
    expect(plugin.text.match(/^import .*$/gm)).toEqual([
      "import {spawnSync} from 'node:child_process';",
    ]);
  });

  it('refuses a command a shell would read as more than a program', () => {
    for (const command of ['', 'looprig; rm -rf .', 'looprig && x', '$(x)']) {
      let thrown: unknown;
      try {
        opencodePlugin(command);
      } catch (error) {
        thrown = error;
      }
      expect(isLooprigError(thrown, 'E_INVALID_INPUT')).toBe(true);
    }
  });

  it('refuses a tool call looprig denies, with looprig’s reason', async () => {
    const {before} = await hooksOf(
      answering({decision: 'deny', reason: 'Not in this phase.'})
    );

    await expect(before(...CALL)).rejects.toThrow('Not in this phase.');
  });

  it('lets a call go ahead when looprig only advises, says nothing, or cannot be run', async () => {
    const advised = await hooksOf(
      answering({hookSpecificOutput: {additionalContext: 'Mind the gate.'}})
    );
    const silent = await hooksOf(exitWith(0));
    const failing = await hooksOf(exitWith(3));
    const absent = await hooksOf('no-such-program-looprig-test');

    for (const {before} of [advised, silent, failing, absent]) {
      await expect(before(...CALL)).resolves.toBeUndefined();
    }
  });

  it('adds where the work stands to the model’s instructions, and nothing when there is nothing', async () => {
    const told = await hooksOf(
      answering({
        hookSpecificOutput: {
          hookEventName: 'SessionStart',
          additionalContext: '# looprig — change',
        },
      })
    );
    const silent = await hooksOf(exitWith(0));
    const system: string[] = ['You are a coding agent.'];
    const untouched: string[] = [];

    await told.system({}, {system});
    await told.system({}, {system});
    await silent.system({}, {system: untouched});

    expect(system).toEqual([
      'You are a coding agent.',
      '# looprig — change',
      '# looprig — change',
    ]);
    expect(untouched).toEqual([]);
  });
});
