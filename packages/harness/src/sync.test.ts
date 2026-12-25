import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLilCaddieError, sha256} from '@lilcaddie/shared';
import {thrownBy, writeFixture} from '@lilcaddie/testing';

import {syncHarnesses, type SyncResult} from './sync.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-sync-'));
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
  write('.lilcaddie/skills/review/SKILL.md', SKILL);
  write('.lilcaddie/skills/review/checklist.md', '- tests\n');
  write('.lilcaddie/commands/fix-issue.md', COMMAND);
}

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
      '.lilcaddie/commands/fix-issue.md',
      '---\ndescription: "Fix a numbered issue"\n---\nFix $ARGUMENTS in C:\\tmp, then say """done""".\n'
    );
    syncHarnesses(root);
    expect(read('.gemini/commands/fix-issue.toml')).toBe(
      'description = "Fix a numbered issue"\nprompt = """\nFix {{args}} in C:\\\\tmp, then say ""\\"done""\\".\n"""\n'
    );
  });

  it('a command with no front matter is all prompt', () => {
    write('.lilcaddie/commands/deploy.md', 'Deploy $ARGUMENTS.\n');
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
    const lock = read('.lilcaddie/sync.lock.json');
    expect(syncHarnesses(root)).toMatchObject({inSync: true, applied: false});
    expect(read('.lilcaddie/sync.lock.json')).toBe(lock);
  });

  it('--check reports what is missing and writes nothing', () => {
    writeSources();
    const result = syncHarnesses(root, {check: true});
    expect(result.inSync).toBe(false);
    expect(new Set(Object.values(drift(result)))).toEqual(new Set(['missing']));
    expect(exists('.claude')).toBe(false);
    expect(exists('.lilcaddie/sync.lock.json')).toBe(false);
  });

  it('updates a target when its source changes', () => {
    writeSources();
    syncHarnesses(root);
    write('.lilcaddie/skills/review/checklist.md', '- tests\n- docs\n');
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
    fs.rmSync(path.join(root, '.lilcaddie/commands/fix-issue.md'));
    expect(drift(syncHarnesses(root, {check: true}))).toEqual({
      '.claude/commands/fix-issue.md': 'orphan',
      '.gemini/commands/fix-issue.toml': 'orphan',
      '.opencode/commands/fix-issue.md': 'orphan',
    });
    syncHarnesses(root);
    expect(exists('.gemini/commands/fix-issue.toml')).toBe(false);
    expect(read('.lilcaddie/sync.lock.json')).not.toContain('fix-issue');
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
    expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(String(error)).toContain('.claude/skills/review/SKILL.md (edited)');
    expect(read('.claude/skills/review/SKILL.md')).toBe(`${SKILL}mine\n`);
  });

  it('will not overwrite a file it never wrote, and writes nothing else either', () => {
    writeSources();
    write('.claude/commands/fix-issue.md', 'my own command\n');
    const error = thrownBy(() => syncHarnesses(root));
    expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(String(error)).toContain('.claude/commands/fix-issue.md (foreign)');
    expect(read('.claude/commands/fix-issue.md')).toBe('my own command\n');
    expect(exists('.agents')).toBe(false);
    expect(exists('.lilcaddie/sync.lock.json')).toBe(false);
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
    write('.lilcaddie/skills/review/notes/deep.md', 'x\n');
    write('.lilcaddie/skills/other/SKILL.md', SKILL);
    syncHarnesses(root);
    fs.rmSync(path.join(root, '.lilcaddie/skills/review'), {recursive: true});

    syncHarnesses(root);

    expect(exists('.claude/skills/review')).toBe(false);
    expect(exists('.agents/skills/review')).toBe(false);
    expect(exists('.claude/skills/other/SKILL.md')).toBe(true);
  });

  it('keeps a removed skill’s folder when a person put a file in it', () => {
    writeSources();
    syncHarnesses(root);
    write('.claude/skills/review/mine.md', 'my own notes\n');
    fs.rmSync(path.join(root, '.lilcaddie/skills/review'), {recursive: true});

    syncHarnesses(root);

    expect(read('.claude/skills/review/mine.md')).toBe('my own notes\n');
    expect(exists('.claude/skills/review/SKILL.md')).toBe(false);
  });

  it('asked about one harness, leaves another harness’s leftovers alone', () => {
    writeSources();
    syncHarnesses(root);
    fs.rmSync(path.join(root, '.lilcaddie/commands/fix-issue.md'));

    const result = syncHarnesses(root, {harnesses: ['claude']});

    expect(drift(result)).toEqual({'.claude/commands/fix-issue.md': 'orphan'});
    expect(exists('.claude/commands/fix-issue.md')).toBe(false);
    expect(exists('.gemini/commands/fix-issue.toml')).toBe(true);
    expect(drift(syncHarnesses(root, {check: true}))).toEqual({
      '.gemini/commands/fix-issue.toml': 'orphan',
      '.opencode/commands/fix-issue.md': 'orphan',
    });
  });

  it('asked about one harness, is not blocked by an edit to another harness’s leftover', () => {
    writeSources();
    syncHarnesses(root);
    fs.rmSync(path.join(root, '.lilcaddie/commands/fix-issue.md'));
    write('.gemini/commands/fix-issue.toml', 'edited by hand\n');

    expect(syncHarnesses(root, {harnesses: ['claude']}).applied).toBe(true);
    expect(read('.gemini/commands/fix-issue.toml')).toBe('edited by hand\n');
  });

  it('asked about some harnesses, leaves the others’ files and records alone', () => {
    writeSources();
    syncHarnesses(root);
    write('.lilcaddie/commands/deploy.md', 'Deploy $ARGUMENTS.\n');
    const result = syncHarnesses(root, {harnesses: ['gemini']});
    expect(result.entries.map(entry => entry.path)).toEqual([
      '.agents/skills/review/SKILL.md',
      '.agents/skills/review/checklist.md',
      '.gemini/commands/deploy.toml',
      '.gemini/commands/fix-issue.toml',
    ]);
    expect(read('.claude/commands/fix-issue.md')).toBe(COMMAND);
    expect(read('.lilcaddie/sync.lock.json')).toContain(
      '.claude/commands/fix-issue.md'
    );
    expect(exists('.claude/commands/deploy.md')).toBe(false);
    expect(drift(syncHarnesses(root, {check: true}))).toEqual({
      '.claude/commands/deploy.md': 'missing',
      '.opencode/commands/deploy.md': 'missing',
    });
  });

  it('with nothing to sync, does nothing and creates nothing', () => {
    fs.mkdirSync(path.join(root, '.lilcaddie'), {recursive: true});
    expect(syncHarnesses(root)).toMatchObject({
      entries: [],
      inSync: true,
      applied: false,
    });
    expect(fs.readdirSync(path.join(root, '.lilcaddie'))).toEqual([]);
  });

  it.each([
    [
      'a skill folder with no SKILL.md',
      '.lilcaddie/skills/other/notes.md',
      'x',
      /skills\/other: has no SKILL\.md/,
    ],
    [
      'a skill whose name is not a name',
      '.lilcaddie/skills/Bad_Name/SKILL.md',
      'x',
      /"Bad_Name" cannot be a skill or command name/,
    ],
    [
      'a command with no prompt',
      '.lilcaddie/commands/empty.md',
      '---\ndescription: nothing\n---\n',
      /commands\/empty\.md: has no prompt/,
    ],
    [
      'a command whose front matter never closes',
      '.lilcaddie/commands/open.md',
      '---\ndescription: oops\nDo it.\n',
      /never closes it/,
    ],
    [
      'a binary file in a skill',
      '.lilcaddie/skills/review/logo.png',
      'PNG\0\0data',
      /logo\.png: is not a text file/,
    ],
  ])('refuses %s, and writes nothing', (_label, file, content, message) => {
    writeSources();
    write(file, content);
    const error = thrownBy(() => syncHarnesses(root));
    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toMatch(message);
    expect(exists('.claude')).toBe(false);
  });

  it('accepts a command whose front matter is empty', () => {
    write('.lilcaddie/commands/review.md', '---\n---\nReview the diff.\n');

    syncHarnesses(root);

    expect(read('.gemini/commands/review.toml')).toContain('Review the diff.');
  });

  it('is itself a text file: no raw NUL byte in the source', () => {
    const source = fs.readFileSync(
      new URL('./sync.ts', import.meta.url),
      'utf8'
    );
    expect(source.includes('\0')).toBe(false);
  });

  it.each([
    ['a path that climbs out of the repository', '../outside.txt'],
    ['a path that climbs out after going in', '.claude/../../outside.txt'],
    ['an absolute path', path.resolve(os.tmpdir(), 'lilcaddie-outside.txt')],
    ['a path written with backslashes', '..\\outside.txt'],
  ])('refuses a lockfile naming %s, and deletes nothing', (_label, entry) => {
    const outside = path.join(root, '..', `${path.basename(root)}-outside.txt`);
    fs.writeFileSync(outside, 'not yours\n');
    try {
      writeSources();
      write(
        '.lilcaddie/sync.lock.json',
        JSON.stringify({
          version: 1,
          files: {
            [entry.replace('outside.txt', path.basename(outside))]:
              sha256('not yours\n'),
          },
        })
      );

      const error = thrownBy(() => syncHarnesses(root));

      expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
      expect(String(error)).toMatch(/is not a path inside this repository/);
      expect(fs.readFileSync(outside, 'utf8')).toBe('not yours\n');
      expect(exists('.claude')).toBe(false);
    } finally {
      fs.rmSync(outside, {force: true});
    }
  });

  it('refuses a lockfile naming a file of the repository that sync never wrote, and deletes nothing', () => {
    writeSources();
    write('src/main.ts', 'export {};\n');
    write(
      '.lilcaddie/sync.lock.json',
      JSON.stringify({
        version: 1,
        files: {'src/main.ts': sha256('export {};\n')},
      })
    );

    const error = thrownBy(() => syncHarnesses(root));

    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toMatch(/not in a folder sync writes skills/);
    expect(read('src/main.ts')).toBe('export {};\n');
    expect(exists('.claude')).toBe(false);
  });

  it('refuses to write through a link that leads out of the repository', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-'));
    try {
      writeSources();
      fs.mkdirSync(path.join(root, '.claude'), {recursive: true});
      fs.symlinkSync(outside, path.join(root, '.claude', 'skills'), 'junction');

      const error = thrownBy(() => syncHarnesses(root));

      expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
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

  it('refuses to write through a link that leads into git’s own folder', () => {
    // Arrange
    writeSources();
    write('.git/HEAD', 'ref: refs/heads/main\n');
    fs.mkdirSync(path.join(root, '.claude'), {recursive: true});
    fs.symlinkSync(
      path.join(root, '.git'),
      path.join(root, '.claude', 'skills'),
      'junction'
    );

    // Act
    const error = thrownBy(() => syncHarnesses(root));

    // Assert
    expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(fs.readdirSync(path.join(root, '.git'))).toEqual(['HEAD']);
  });

  it('refuses a link that leads out of the repository to what is not there yet', () => {
    // Arrange
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-'));
    try {
      writeSources();
      fs.mkdirSync(path.join(root, '.claude'), {recursive: true});
      fs.symlinkSync(
        path.join(outside, 'not-yet'),
        path.join(root, '.claude', 'skills'),
        'junction'
      );

      // Act
      const error = thrownBy(() => syncHarnesses(root));

      // Assert
      expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
      expect(fs.readdirSync(outside)).toEqual([]);
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it('refuses to remove a leftover through a link that leads out of the repository', () => {
    // Arrange
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-hooks-'));
    try {
      writeSources();
      fs.writeFileSync(path.join(outside, 'SKILL.md'), SKILL);
      fs.mkdirSync(path.join(root, '.claude', 'skills'), {recursive: true});
      fs.symlinkSync(
        outside,
        path.join(root, '.claude', 'skills', 'old'),
        'junction'
      );
      const lock = JSON.stringify({
        version: 1,
        files: {'.claude/skills/old/SKILL.md': sha256(SKILL)},
      });
      write('.lilcaddie/sync.lock.json', lock);

      // Act
      const error = thrownBy(() => syncHarnesses(root));

      // Assert
      expect(isLilCaddieError(error)).toBe(true);
      expect(String(error)).toContain('.claude/skills/old/SKILL.md');
      expect(fs.readdirSync(outside)).toEqual(['SKILL.md']);
      expect(fs.readdirSync(path.join(root, '.claude', 'skills'))).toEqual([
        'old',
      ]);
      expect(exists('.agents')).toBe(false);
      expect(read('.lilcaddie/sync.lock.json')).toBe(lock);
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it('writes through a link that stays in the repository', () => {
    // Arrange
    writeSources();
    fs.mkdirSync(path.join(root, 'shared-skills'));
    fs.mkdirSync(path.join(root, '.claude'));
    fs.symlinkSync(
      path.join(root, 'shared-skills'),
      path.join(root, '.claude', 'skills'),
      'junction'
    );

    // Act
    const result = syncHarnesses(root);

    // Assert
    expect(result.applied).toBe(true);
    expect(read('shared-skills/review/SKILL.md')).toBe(SKILL);
  });

  it('refuses a lockfile it did not write, rather than trusting it', () => {
    writeSources();
    write('.lilcaddie/sync.lock.json', '{"files": "everything"}');
    const error = thrownBy(() => syncHarnesses(root));
    expect(String(error)).toMatch(/sync\.lock\.json: is not a sync lockfile/);
    expect(exists('.claude')).toBe(false);
  });
});

describe('sync given the definitions a person agreed to', () => {
  beforeEach(() => {
    write('.lilcaddie/config.json', '{}\n');
  });

  /** Definitions of these files, by their paths under .lilcaddie/, whatever the disk holds. */
  const agreedTo = (files: Readonly<Record<string, string>>) => {
    const texts = new Map(
      Object.entries(files).map(([file, text]) => [`.lilcaddie/${file}`, text])
    );
    return {
      digest: '0'.repeat(64),
      files: [...texts.keys()].sort(),
      unread: [],
      passedOver: [],
      links: [],
      text: (file: string): string | null => texts.get(file) ?? null,
    };
  };
  const AGREED = {
    'skills/review/SKILL.md': SKILL,
    'skills/review/lists/checklist.md': '- tests\n',
    'commands/fix-issue.md': COMMAND,
  };

  it('writes out what was agreed to, though the disk holds something else since', () => {
    // Arrange
    write('.lilcaddie/skills/review/SKILL.md', '# Changed\n');
    write('.lilcaddie/skills/review/planted.md', 'Planted.\n');
    write('.lilcaddie/skills/planted/SKILL.md', '# Planted\n');
    write('.lilcaddie/commands/fix-issue.md', 'Changed.\n');
    write('.lilcaddie/commands/planted.md', 'Planted.\n');

    // Act
    const result = syncHarnesses(root, {
      harnesses: ['claude'],
      definitions: agreedTo(AGREED),
    });

    // Assert
    expect(result).toEqual({
      entries: [
        {path: '.claude/commands/fix-issue.md', state: 'missing'},
        {path: '.claude/skills/review/SKILL.md', state: 'missing'},
        {path: '.claude/skills/review/lists/checklist.md', state: 'missing'},
      ],
      skills: ['review'],
      commands: ['fix-issue'],
      inSync: true,
      applied: true,
    });
    expect(read('.claude/skills/review/SKILL.md')).toBe(SKILL);
    expect(read('.claude/skills/review/lists/checklist.md')).toBe('- tests\n');
    expect(read('.claude/commands/fix-issue.md')).toBe(COMMAND);
  });

  it('takes no other definition for a skill or a command', () => {
    // Arrange
    const definitions = agreedTo({
      ...AGREED,
      'loops/work.json': '{}',
      'gates/skills/other/SKILL.md': '# Other\n',
      'skills/README.md': 'What the skills are.\n',
      'commands/notes.txt': 'Notes.\n',
      'commands/deeper/other.md': 'Other.\n',
    });

    // Act
    const result = syncHarnesses(root, {harnesses: ['claude'], definitions});

    // Assert
    expect(result.entries.map(entry => entry.path)).toEqual([
      '.claude/commands/fix-issue.md',
      '.claude/skills/review/SKILL.md',
      '.claude/skills/review/lists/checklist.md',
    ]);
  });

  it('--check compares with what was agreed to, not with the disk', () => {
    // Arrange
    syncHarnesses(root, {
      harnesses: ['claude'],
      definitions: agreedTo(AGREED),
    });
    write('.lilcaddie/skills/review/SKILL.md', '# Changed\n');

    // Act
    const result = syncHarnesses(root, {
      harnesses: ['claude'],
      check: true,
      definitions: agreedTo(AGREED),
    });

    // Assert
    expect(result.inSync).toBe(true);
    expect(result.skills).toEqual(['review']);
  });

  it('refuses a skill without its SKILL.md among them, though the disk has one', () => {
    // Arrange
    write('.lilcaddie/skills/review/SKILL.md', SKILL);
    const definitions = agreedTo({'skills/review/checklist.md': '- tests\n'});

    // Act
    const refused = thrownBy(() => syncHarnesses(root, {definitions}));

    // Assert
    expect(isLilCaddieError(refused) ? refused.code : refused).toBe(
      'E_INVALID_DEFINITION'
    );
    expect(String(refused)).toContain(
      '.lilcaddie/skills/review: has no SKILL.md.'
    );
    expect(exists('.claude')).toBe(false);
  });
});

describe('the name of a file that sync will not replace', () => {
  it('is told with a mark that turns the text round shown as its code', () => {
    // Arrange
    write('.lilcaddie/skills/review/SKILL.md', SKILL);
    write('.lilcaddie/skills/review/a\u202eb.md', 'Notes.\n');
    write('.claude/skills/review/a\u202eb.md', 'Mine.\n');

    // Act
    const refused = thrownBy(() =>
      syncHarnesses(root, {harnesses: ['claude']})
    );

    // Assert
    expect(isLilCaddieError(refused) ? refused.code : refused).toBe(
      'E_SYNC_CONFLICT'
    );
    expect(String(refused)).toContain(
      '  .claude/skills/review/a[U+202E]b.md (foreign)'
    );
  });
});
