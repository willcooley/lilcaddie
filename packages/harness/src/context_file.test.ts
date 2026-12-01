import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as prettier from 'prettier';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import type {AppContext} from '@lilcaddie/core';
import {isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy, writeFixture} from '@lilcaddie/testing';

import {contextBlock, writeContextFiles} from './context_file.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-context-file-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));

const CONTEXT: AppContext = {
  profile: {
    version: 1,
    name: 'acme',
    packageManager: 'pnpm',
    packages: [],
    commands: [
      {purpose: 'test', run: 'pnpm run test', source: 'script'},
      {purpose: 'lint', run: 'cargo clippy', source: 'convention'},
    ],
    docs: [],
  },
  builtAt: '2026-01-01T00:00:00.000Z',
  shapeChangedAt: '2026-01-01T00:00:00.000Z',
  languages: [],
  links: [],
  hubs: [],
  notes: [],
  knowledge: 'missing',
};

describe('writeContextFiles', () => {
  it('creates the context file of each harness, once per file', () => {
    const results = writeContextFiles(
      root,
      ['claude', 'codex', 'gemini', 'opencode'],
      CONTEXT
    );

    expect(results).toEqual([
      {file: 'AGENTS.md', change: 'created'},
      {file: 'CLAUDE.md', change: 'created'},
      {file: 'GEMINI.md', change: 'created'},
    ]);
    expect(read('AGENTS.md')).toBe(`${contextBlock(CONTEXT)}\n`);
  });

  it('says to ask lilcaddie first, and gives the commands as a dated copy', () => {
    const block = contextBlock(CONTEXT);

    expect(block).toContain('1. Call `loop_status` first');
    expect(block).toContain('2. Call `app_context` before working on the code');
    expect(block).toContain('- test: `pnpm run test`\n');
    expect(block).toContain(
      '- lint: `cargo clippy` (the usual one; not declared in this repository)'
    );
    expect(contextBlock(null)).not.toContain('Commands, as they stood');
  });

  it('appends the block to a file that has none, and changes nothing above it', () => {
    write('AGENTS.md', '# Rules\n\nBe careful.');

    const results = writeContextFiles(root, ['codex'], CONTEXT);

    expect(results).toEqual([{file: 'AGENTS.md', change: 'added'}]);
    expect(read('AGENTS.md')).toBe(
      `# Rules\n\nBe careful.\n\n${contextBlock(CONTEXT)}\n`
    );
  });

  it('replaces only its own block, wherever a person has moved it', () => {
    write(
      'AGENTS.md',
      `# Rules\n\n${contextBlock(null)}\n\n## After\n\nKept.\n`
    );

    const results = writeContextFiles(root, ['codex'], CONTEXT);

    expect(results).toEqual([{file: 'AGENTS.md', change: 'updated'}]);
    expect(read('AGENTS.md')).toBe(
      `# Rules\n\n${contextBlock(CONTEXT)}\n\n## After\n\nKept.\n`
    );
  });

  it('writes a block a Markdown formatter leaves exactly as it is', async () => {
    const file = `# Rules\n\nBe careful.\n\n${contextBlock(CONTEXT)}\n`;

    expect(await prettier.format(file, {parser: 'markdown'})).toBe(file);
  });

  it('a block a formatter has re-wrapped is still current, and is left as the formatter put it', () => {
    const wrapped = contextBlock(CONTEXT)
      .replaceAll('. It says', '.\n   It says')
      .replace('## Working', '\n## Working');
    write('AGENTS.md', `# Rules\n\n${wrapped}\n`);

    const results = writeContextFiles(root, ['codex'], CONTEXT);

    expect(wrapped).not.toBe(contextBlock(CONTEXT));
    expect(results).toEqual([{file: 'AGENTS.md', change: 'current'}]);
    expect(read('AGENTS.md')).toBe(`# Rules\n\n${wrapped}\n`);
  });

  it('is idempotent: a second run reports the block as current and writes nothing', () => {
    writeContextFiles(root, ['gemini'], CONTEXT);
    const file = path.join(root, 'GEMINI.md');
    const before = fs.statSync(file).mtimeMs;

    const results = writeContextFiles(root, ['gemini'], CONTEXT);

    expect(results).toEqual([{file: 'GEMINI.md', change: 'current'}]);
    expect(fs.statSync(file).mtimeMs).toBe(before);
  });

  it('keeps the line endings the file already has', () => {
    write('AGENTS.md', '# Rules\r\n\r\nBe careful.\r\n');

    writeContextFiles(root, ['codex'], CONTEXT);

    const text = read('AGENTS.md');
    expect(
      text.startsWith('# Rules\r\n\r\nBe careful.\r\n\r\n<!-- lilcaddie')
    ).toBe(true);
    expect(text.replaceAll('\r\n', '')).not.toContain('\n');
    expect(writeContextFiles(root, ['codex'], CONTEXT)).toEqual([
      {file: 'AGENTS.md', change: 'current'},
    ]);
  });

  it('leaves alone a file that only imports another one it writes', () => {
    write('CLAUDE.md', '@AGENTS.md\n');
    write('AGENTS.md', '# Rules\n');

    const results = writeContextFiles(root, ['claude', 'codex'], CONTEXT);

    expect(results).toEqual([{file: 'AGENTS.md', change: 'added'}]);
    expect(read('CLAUDE.md')).toBe('@AGENTS.md\n');
  });

  it('writes the importing file when the imported one is not being written', () => {
    write('CLAUDE.md', '@AGENTS.md\n');

    const results = writeContextFiles(root, ['claude'], CONTEXT);

    expect(results).toEqual([{file: 'CLAUDE.md', change: 'added'}]);
  });

  it('with check, reports what it would do and writes nothing', () => {
    write('AGENTS.md', '# Rules\n');

    const results = writeContextFiles(root, ['codex', 'gemini'], CONTEXT, {
      check: true,
    });

    expect(results).toEqual([
      {file: 'AGENTS.md', change: 'added'},
      {file: 'GEMINI.md', change: 'created'},
    ]);
    expect(read('AGENTS.md')).toBe('# Rules\n');
    expect(exists('GEMINI.md')).toBe(false);
  });

  it('with existingOnly, keeps the blocks that are there in line and adds none', () => {
    write('AGENTS.md', `# Rules\n\n${contextBlock(null)}\n`);
    write('GEMINI.md', '# Notes\n');

    const results = writeContextFiles(
      root,
      ['claude', 'codex', 'gemini'],
      CONTEXT,
      {existingOnly: true}
    );

    expect(results).toEqual([{file: 'AGENTS.md', change: 'updated'}]);
    expect(read('GEMINI.md')).toBe('# Notes\n');
    expect(exists('CLAUDE.md')).toBe(false);
  });

  it('refuses a file with one marker and not the other, and then writes no file at all', () => {
    write('GEMINI.md', '# Notes\n\n<!-- lilcaddie:begin -->\nhalf a block\n');

    const error = thrownBy(() =>
      writeContextFiles(root, ['codex', 'gemini'], CONTEXT)
    );

    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toContain('GEMINI.md');
    expect(exists('AGENTS.md')).toBe(false);
    expect(read('GEMINI.md')).toBe(
      '# Notes\n\n<!-- lilcaddie:begin -->\nhalf a block\n'
    );
  });

  it('refuses a file with two blocks, because it cannot tell which is its own', () => {
    write('AGENTS.md', `${contextBlock(null)}\n\n${contextBlock(null)}\n`);

    const error = thrownBy(() => writeContextFiles(root, ['codex'], CONTEXT));

    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toContain('more than one lilcaddie block');
  });
});
