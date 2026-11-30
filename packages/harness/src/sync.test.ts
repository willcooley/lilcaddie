import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLooprigError, sha256} from '@looprig/shared';
import {thrownBy, writeFixture} from '@looprig/testing';

import {syncHarnesses, type SyncResult} from './sync.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-sync-'));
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

const SKILL =
  '---\nname: review\ndescription: Review a change.\n---\n\nRead the diff.\n';
const COMMAND =
  '---\ndescription: Fix a numbered issue\n---\nFix issue $ARGUMENTS.\n';

function writeSources(): void {
  write('.looprig/skills/review/SKILL.md', SKILL);
  write('.looprig/skills/review/checklist.md', '- tests\n');
  write('.looprig/commands/fix-issue.md', COMMAND);
}

/** Path → state, for the entries that are not simply current. */
function drift(result: SyncResult): Record<string, string> {
  return Object.fromEntries(
    result.entries
      .filter(entry => entry.state !== 'current')
      .map(entry => [entry.path, entry.state])
  );
}

describe('sync', () => {
  it('writes each skill and command where each harness reads it', () => {
    writeSources();
    const result = syncHarnesses(root);
    expect(result).toMatchObject({
      skills: ['review'],
      commands: ['fix-issue'],
      inSync: true,
      applied: true,
    });
    expect(result.entries.map(entry => entry.path)).toEqual([
      '.agents/skills/review/SKILL.md',
      '.agents/skills/review/checklist.md',
      '.claude/commands/fix-issue.md',
      '.claude/skills/review/SKILL.md',
      '.claude/skills/review/checklist.md',
      '.gemini/commands/fix-issue.toml',
      '.opencode/commands/fix-issue.md',
    ]);
    expect(read('.claude/skills/review/SKILL.md')).toBe(SKILL);
    expect(read('.agents/skills/review/checklist.md')).toBe('- tests\n');
    expect(read('.claude/commands/fix-issue.md')).toBe(COMMAND);
  });

  it('translates a command for Gemini CLI: TOML, with its own argument token', () => {
    write(
      '.looprig/commands/fix-issue.md',
      '---\ndescription: "Fix a numbered issue"\n---\nFix $ARGUMENTS in C:\\tmp, then say """done""".\n'
    );
    syncHarnesses(root);
    expect(read('.gemini/commands/fix-issue.toml')).toBe(
      'description = "Fix a numbered issue"\nprompt = """\nFix {{args}} in C:\\\\tmp, then say ""\\"done""\\".\n"""\n'
    );
  });

  it('a command with no front matter is all prompt', () => {
    write('.looprig/commands/deploy.md', 'Deploy $ARGUMENTS.\n');
    syncHarnesses(root);
    expect(read('.gemini/commands/deploy.toml')).toBe(
      'description = ""\nprompt = """\nDeploy {{args}}.\n"""\n'
    );
  });

  it('is in sync straight afterwards, and a second run writes nothing', () => {
    writeSources();
    syncHarnesses(root);
    expect(syncHarnesses(root, {check: true})).toMatchObject({
      inSync: true,
      applied: false,
    });
    const lock = read('.looprig/sync.lock.json');
    expect(syncHarnesses(root)).toMatchObject({inSync: true, applied: false});
    expect(read('.looprig/sync.lock.json')).toBe(lock);
  });

  it('--check reports what is missing and writes nothing', () => {
    writeSources();
    const result = syncHarnesses(root, {check: true});
    expect(result.inSync).toBe(false);
    expect(new Set(Object.values(drift(result)))).toEqual(new Set(['missing']));
    expect(exists('.claude')).toBe(false);
    expect(exists('.looprig/sync.lock.json')).toBe(false);
  });

  it('updates a target when its source changes', () => {
    writeSources();
    syncHarnesses(root);
    write('.looprig/skills/review/checklist.md', '- tests\n- docs\n');
    expect(drift(syncHarnesses(root, {check: true}))).toEqual({
      '.agents/skills/review/checklist.md': 'stale',
      '.claude/skills/review/checklist.md': 'stale',
    });
    syncHarnesses(root);
    expect(read('.claude/skills/review/checklist.md')).toBe(
      '- tests\n- docs\n'
    );
  });

  it('removes what it wrote for a source that is gone, and forgets it', () => {
    writeSources();
    syncHarnesses(root);
    fs.rmSync(path.join(root, '.looprig/commands/fix-issue.md'));
    expect(drift(syncHarnesses(root, {check: true}))).toEqual({
      '.claude/commands/fix-issue.md': 'orphan',
      '.gemini/commands/fix-issue.toml': 'orphan',
      '.opencode/commands/fix-issue.md': 'orphan',
    });
    syncHarnesses(root);
    expect(exists('.gemini/commands/fix-issue.toml')).toBe(false);
    expect(read('.looprig/sync.lock.json')).not.toContain('fix-issue');
    expect(syncHarnesses(root, {check: true}).inSync).toBe(true);
  });

  it('will not overwrite a file that was edited after it wrote it', () => {
    writeSources();
    syncHarnesses(root);
    fs.appendFileSync(
      path.join(root, '.claude/skills/review/SKILL.md'),
      'mine\n'
    );
    const error = thrownBy(() => syncHarnesses(root));
    expect(isLooprigError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(String(error)).toContain('.claude/skills/review/SKILL.md (edited)');
    expect(read('.claude/skills/review/SKILL.md')).toBe(`${SKILL}mine\n`);
  });

  it('will not overwrite a file it never wrote, and writes nothing else either', () => {
    writeSources();
    write('.claude/commands/fix-issue.md', 'my own command\n');
    const error = thrownBy(() => syncHarnesses(root));
    expect(isLooprigError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(String(error)).toContain('.claude/commands/fix-issue.md (foreign)');
    expect(read('.claude/commands/fix-issue.md')).toBe('my own command\n');
    // All or nothing: no other target was written before the refusal.
    expect(exists('.agents')).toBe(false);
    expect(exists('.looprig/sync.lock.json')).toBe(false);
  });

  it('--force replaces both', () => {
    writeSources();
    write('.claude/commands/fix-issue.md', 'my own command\n');
    syncHarnesses(root, {force: true});
    expect(read('.claude/commands/fix-issue.md')).toBe(COMMAND);
    expect(syncHarnesses(root, {check: true}).inSync).toBe(true);
  });

  it('treats a file checked out with CRLF as unchanged', () => {
    writeSources();
    syncHarnesses(root);
    write('.claude/skills/review/SKILL.md', SKILL.replaceAll('\n', '\r\n'));
    expect(syncHarnesses(root, {check: true}).inSync).toBe(true);
  });

  it('removes the folder of a skill that is gone, not just its files', () => {
    writeSources();
    write('.looprig/skills/review/notes/deep.md', 'x\n');
    write('.looprig/skills/other/SKILL.md', SKILL);
    syncHarnesses(root);
    fs.rmSync(path.join(root, '.looprig/skills/review'), {recursive: true});

    syncHarnesses(root);

    expect(exists('.claude/skills/review')).toBe(false);
    expect(exists('.agents/skills/review')).toBe(false);
    // Its neighbour, and the directory skills live in, are untouched.
    expect(exists('.claude/skills/other/SKILL.md')).toBe(true);
  });

  it('keeps a removed skill’s folder when a person put a file in it', () => {
    writeSources();
    syncHarnesses(root);
    write('.claude/skills/review/mine.md', 'my own notes\n');
    fs.rmSync(path.join(root, '.looprig/skills/review'), {recursive: true});

    syncHarnesses(root);

    expect(read('.claude/skills/review/mine.md')).toBe('my own notes\n');
    expect(exists('.claude/skills/review/SKILL.md')).toBe(false);
  });

  it('asked about one harness, leaves another harness’s leftovers alone', () => {
    writeSources();
    syncHarnesses(root);
    fs.rmSync(path.join(root, '.looprig/commands/fix-issue.md'));

    const result = syncHarnesses(root, {harnesses: ['claude']});

    expect(drift(result)).toEqual({'.claude/commands/fix-issue.md': 'orphan'});
    expect(exists('.claude/commands/fix-issue.md')).toBe(false);
    // Gemini's and OpenCode's are still there, and still recorded, so the
    // sync that is asked about them can remove them.
    expect(exists('.gemini/commands/fix-issue.toml')).toBe(true);
    expect(drift(syncHarnesses(root, {check: true}))).toEqual({
      '.gemini/commands/fix-issue.toml': 'orphan',
      '.opencode/commands/fix-issue.md': 'orphan',
    });
  });

  it('asked about one harness, is not blocked by an edit to another harness’s leftover', () => {
    writeSources();
    syncHarnesses(root);
    fs.rmSync(path.join(root, '.looprig/commands/fix-issue.md'));
    write('.gemini/commands/fix-issue.toml', 'edited by hand\n');

    expect(syncHarnesses(root, {harnesses: ['claude']}).applied).toBe(true);
    expect(read('.gemini/commands/fix-issue.toml')).toBe('edited by hand\n');
  });

  it('asked about some harnesses, leaves the others’ files and records alone', () => {
    writeSources();
    syncHarnesses(root);
    write('.looprig/commands/deploy.md', 'Deploy $ARGUMENTS.\n');
    const result = syncHarnesses(root, {harnesses: ['gemini']});
    expect(result.entries.map(entry => entry.path)).toEqual([
      '.agents/skills/review/SKILL.md',
      '.agents/skills/review/checklist.md',
      '.gemini/commands/deploy.toml',
      '.gemini/commands/fix-issue.toml',
    ]);
    // Claude Code's files are still there and still recorded as sync's own.
    expect(read('.claude/commands/fix-issue.md')).toBe(COMMAND);
    expect(read('.looprig/sync.lock.json')).toContain(
      '.claude/commands/fix-issue.md'
    );
    expect(exists('.claude/commands/deploy.md')).toBe(false);
    // The full sync then only has the new command left to write.
    expect(drift(syncHarnesses(root, {check: true}))).toEqual({
      '.claude/commands/deploy.md': 'missing',
      '.opencode/commands/deploy.md': 'missing',
    });
  });

  it('with nothing to sync, does nothing and creates nothing', () => {
    fs.mkdirSync(path.join(root, '.looprig'), {recursive: true});
    expect(syncHarnesses(root)).toMatchObject({
      entries: [],
      inSync: true,
      applied: false,
    });
    expect(fs.readdirSync(path.join(root, '.looprig'))).toEqual([]);
  });

  it.each([
    [
      'a skill folder with no SKILL.md',
      '.looprig/skills/other/notes.md',
      'x',
      /skills\/other: has no SKILL\.md/,
    ],
    [
      'a skill whose name is not a name',
      '.looprig/skills/Bad_Name/SKILL.md',
      'x',
      /"Bad_Name" cannot be a skill or command name/,
    ],
    [
      'a command with no prompt',
      '.looprig/commands/empty.md',
      '---\ndescription: nothing\n---\n',
      /commands\/empty\.md: has no prompt/,
    ],
    [
      'a command whose front matter never closes',
      '.looprig/commands/open.md',
      '---\ndescription: oops\nDo it.\n',
      /never closes it/,
    ],
    [
      'a binary file in a skill',
      '.looprig/skills/review/logo.png',
      'PNG\0\0data',
      /logo\.png: is not a text file/,
    ],
  ])('refuses %s, and writes nothing', (_label, file, content, message) => {
    writeSources();
    write(file, content);
    const error = thrownBy(() => syncHarnesses(root));
    expect(isLooprigError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toMatch(message);
    expect(exists('.claude')).toBe(false);
  });

  it('accepts a command whose front matter is empty', () => {
    write('.looprig/commands/review.md', '---\n---\nReview the diff.\n');

    syncHarnesses(root);

    expect(read('.gemini/commands/review.toml')).toContain('Review the diff.');
  });

  it('is itself a text file: no raw NUL byte in the source', () => {
    // A NUL in a string literal made git treat sync.ts as binary, so its
    // diffs could not be read or merged. The check is written as an escape.
    const source = fs.readFileSync(
      new URL('./sync.ts', import.meta.url),
      'utf8'
    );
    expect(source.includes('\0')).toBe(false);
  });

  it.each([
    ['a path that climbs out of the repository', '../outside.txt'],
    ['a path that climbs out after going in', '.claude/../../outside.txt'],
    ['an absolute path', path.resolve(os.tmpdir(), 'looprig-outside.txt')],
    ['a path written with backslashes', '..\\outside.txt'],
  ])('refuses a lockfile naming %s, and deletes nothing', (_label, entry) => {
    // The file a hostile lockfile points at, with the hash it claims.
    const outside = path.join(root, '..', `${path.basename(root)}-outside.txt`);
    fs.writeFileSync(outside, 'not yours\n');
    try {
      writeSources();
      write(
        '.looprig/sync.lock.json',
        JSON.stringify({
          version: 1,
          files: {
            [entry.replace('outside.txt', path.basename(outside))]:
              sha256('not yours\n'),
          },
        })
      );

      const error = thrownBy(() => syncHarnesses(root));

      expect(isLooprigError(error, 'E_INVALID_DEFINITION')).toBe(true);
      expect(String(error)).toMatch(/is not a path inside this repository/);
      expect(fs.readFileSync(outside, 'utf8')).toBe('not yours\n');
      expect(exists('.claude')).toBe(false);
    } finally {
      fs.rmSync(outside, {force: true});
    }
  });

  it('refuses a lockfile naming a file of the repository that sync never wrote, and deletes nothing', () => {
    // Inside the repository, so the path itself is fine, and with the
    // right hash beside it: sync would have removed it as a leftover.
    writeSources();
    write('src/main.ts', 'export {};\n');
    write(
      '.looprig/sync.lock.json',
      JSON.stringify({
        version: 1,
        files: {'src/main.ts': sha256('export {};\n')},
      })
    );

    const error = thrownBy(() => syncHarnesses(root));

    expect(isLooprigError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toMatch(/not in a folder sync writes skills/);
    expect(read('src/main.ts')).toBe('export {};\n');
    expect(exists('.claude')).toBe(false);
  });

  it('refuses to write through a link that leads out of the repository', () => {
    // What a cloned repository would carry: its skills folder for a harness
    // is really a folder of the person's, and sync would fill it.
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-hooks-'));
    try {
      writeSources();
      fs.mkdirSync(path.join(root, '.claude'), {recursive: true});
      // A junction on Windows, a symbolic link elsewhere.
      fs.symlinkSync(outside, path.join(root, '.claude', 'skills'), 'junction');

      const error = thrownBy(() => syncHarnesses(root));

      expect(isLooprigError(error, 'E_SYNC_CONFLICT')).toBe(true);
      expect(String(error)).toMatch(/through a link that leads out of/);
      expect(fs.readdirSync(outside)).toEqual([]);
    } finally {
      fs.rmSync(path.join(root, '.claude', 'skills'), {
        recursive: true,
        force: true,
      });
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it('refuses a lockfile it did not write, rather than trusting it', () => {
    writeSources();
    write('.looprig/sync.lock.json', '{"files": "everything"}');
    const error = thrownBy(() => syncHarnesses(root));
    expect(String(error)).toMatch(/sync\.lock\.json: is not a sync lockfile/);
    expect(exists('.claude')).toBe(false);
  });
});
