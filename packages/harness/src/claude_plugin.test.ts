import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {writeFixture} from '@lilcaddie/testing';

import {claudePluginEnabled, claudePluginFiles} from './claude_plugin.js';
import {hookConfig, mcpConfig} from './config.js';
import {parseCommand} from './sync.js';

const PACKAGE: unknown = JSON.parse(
  fs.readFileSync(
    fileURLToPath(new URL('../../../apps/cli/package.json', import.meta.url)),
    'utf8'
  )
);
const files = claudePluginFiles(PACKAGE);
const text = (file: string): string => files.get(file) ?? '';
const read = (file: string): unknown => JSON.parse(text(file));

describe('claudePluginFiles', () => {
  it('gives the plugin the version of the package it is in', () => {
    expect(read('.claude-plugin/plugin.json')).toMatchObject({
      name: 'lilcaddie',
      version: (PACKAGE as {readonly version: unknown}).version,
      author: {name: expect.any(String) as unknown},
      repository: 'https://github.com/willcooley/lilcaddie',
    });
  });

  it('has the hooks and the server `lilcaddie install` writes, started from the plugin’s folder', () => {
    expect(read('hooks/hooks.json')).toEqual(
      hookConfig(
        'claude',
        'node "${CLAUDE_PLUGIN_ROOT}/dist/lilcaddie-plugin.js"',
        {perToolCall: false}
      )?.content
    );
    expect(read('.mcp.json')).toEqual(
      JSON.parse(
        mcpConfig('claude', 'node', [
          '${CLAUDE_PLUGIN_ROOT}/dist/lilcaddie-mcp.js',
        ]).text
      )
    );
  });

  it('names commands and skills without lilcaddie’s prefix, which Claude Code adds', () => {
    const names = [...files.keys()].filter(file =>
      /^(commands|skills)\//.test(file)
    );
    expect(names).toContain('commands/status.md');
    expect(names).toContain('commands/setup.md');
    expect(names).toContain('commands/update.md');
    expect(names).toContain('skills/visual-review/SKILL.md');
    expect(names.filter(name => name.includes('lilcaddie-'))).toEqual([]);
    expect(text('skills/visual-review/SKILL.md')).toMatch(
      /^name: visual-review$/m
    );
    expect(text('commands/visual.md')).toContain('`lilcaddie:visual-review`');
  });

  it('gives a name to a skill or a command, never to both', () => {
    expect(files.has('skills/help/SKILL.md')).toBe(true);
    expect(files.has('commands/help.md')).toBe(false);
  });

  it('tells the agent how to run lilcaddie wherever a text has it run one', () => {
    for (const [file, content] of files) {
      if (!file.endsWith('.md') || !/`lilcaddie [a-z]/.test(content)) continue;
      expect(content, file).toContain(
        '${CLAUDE_PLUGIN_ROOT}/dist/lilcaddie-plugin.js'
      );
      expect(parseCommand(content, file).description, file).not.toBe('');
    }
  });

  it('refuses a package.json that lacks what the manifest needs, and names it', () => {
    expect(() => claudePluginFiles({version: '1.0.0'})).toThrow(/author/);
  });
});

describe('claudePluginEnabled', () => {
  let home: string;
  let root: string;

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-plugin-home-'));
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-plugin-root-'));
  });

  afterEach(() => {
    fs.rmSync(home, {recursive: true, force: true});
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('is so when the person’s settings turn it on, from any marketplace', () => {
    expect(claudePluginEnabled(home, root)).toBe(false);
    writeFixture(home, '.claude/settings.json', {
      enabledPlugins: {'other@lilcaddie': true, 'lilcaddie@theirs': true},
    });
    expect(claudePluginEnabled(home, root)).toBe(true);
  });

  it('is not so where the repository turns it off', () => {
    writeFixture(home, '.claude/settings.json', {
      enabledPlugins: {'lilcaddie@lilcaddie': true},
    });
    writeFixture(root, '.claude/settings.local.json', {
      enabledPlugins: {'lilcaddie@lilcaddie': false},
    });
    expect(claudePluginEnabled(home, root)).toBe(false);
    expect(claudePluginEnabled(home)).toBe(true);
  });

  it('takes settings it cannot read as turning nothing on', () => {
    writeFixture(home, '.claude/settings.json', '{not json');
    expect(claudePluginEnabled(home, root)).toBe(false);
  });
});
