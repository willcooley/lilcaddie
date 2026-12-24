import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {errorCode, isLilCaddieError, type ErrorCode} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  standInSandbox,
  stubHome,
  thrownBy,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {withCommandRunner} from '../loop/remote_exec.js';
import {judgeFolder} from './ci.js';
import {loadProject, openProject, type OpenProject} from './project.js';
import {testGate} from './gate_test.js';
import {readDefinitions, recordTrust, trustProblem} from './trust.js';

allowLongTests();

const LOOP = '.lilcaddie/loops/work.json';
const NOTE = '.lilcaddie/artifacts/note.json';

/** Changes a template on disk, from a command that a person agreed to. */
const SWAP = `import * as fs from 'node:fs';
fs.writeFileSync('.lilcaddie/artifacts/note.md', 'Changed.\\n');
`;

let base: string;
let root: string;
let home: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-definitions-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
});

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const RAN = (): string => path.join(base, 'RAN');

/** A loop whose one gate leaves RAN behind. */
const running = (title = 'Agreed'): unknown => ({
  name: 'work',
  description: title,
  phases: [
    {id: 'do', gates: [{type: 'command', run: writeToFile(RAN(), 'x')}]},
  ],
});

function open(directory = root): OpenProject {
  const session = openProject(directory, {
    actor: 'mcp:test',
    requireTrust: true,
  });
  sessions.push(session);
  return session;
}

/** Starts a run and advances it; the code of the refusal, or how it ended. */
async function advanced(session: OpenProject): Promise<string> {
  session.engine.startRun('work', {goal: 'Try it.'});
  try {
    return (await session.engine.advance()).outcome;
  } catch (error) {
    return isLilCaddieError(error) ? error.code : String(error);
  }
}

describe('the digest of a project’s definitions', () => {
  // Worked out on 2026-12-22 from the code as it was then. A change here asks every person to agree again.
  const DIGEST =
    '4e8ac76baa8c09f217936bfc1459781cb96491cdea35097b85fa7db7fc6e3ac3';

  beforeEach(() => {
    writeFixture(root, LOOP, '{"name":"work","phases":[{"id":"do"}]}\n');
    writeFixture(root, '.lilcaddie/config.json', '{"policy":{"retry":3}}\n');
    writeFixture(root, '.lilcaddie/gates/check.mjs', 'export default 1;\r\n');
    writeFixture(root, '.lilcaddie/gates/lib/help.mjs', 'export default 2;\n');
    writeFixture(root, '.lilcaddie/skills/notes/SKILL.md', '# Notes\r\n');
    writeFixture(root, NOTE, '{"output":"NOTE.md","template":"note.md"}\n');
    writeFixture(root, '.lilcaddie/artifacts/note.md', 'Run {{run.id}}.\n');
    writeFixture(root, '.lilcaddie/state/other.txt', 'not a definition\n');
  });

  it('is what it was when people agreed to it', () => {
    // Arrange
    const tree = root;

    // Act
    const {digest} = readDefinitions(tree);

    // Assert
    expect(digest).toBe(DIGEST);
  });

  it('is the one of what was loaded', () => {
    // Arrange
    const tree = root;

    // Act
    const project = loadProject(tree);

    // Assert
    expect(project).toMatchObject({
      definitions: {
        digest: DIGEST,
        files: [
          '.lilcaddie/artifacts/note.json',
          '.lilcaddie/artifacts/note.md',
          '.lilcaddie/config.json',
          '.lilcaddie/gates/check.mjs',
          '.lilcaddie/gates/lib/help.mjs',
          '.lilcaddie/loops/work.json',
          '.lilcaddie/skills/notes/SKILL.md',
        ],
      },
    });
  });

  it('leaves the hashes a live run is pinned to as they were', () => {
    // Arrange
    const tree = root;

    // Act
    const {gateFiles} = loadProject(tree);

    // Assert
    expect(gateFiles).toEqual({
      'check.mjs':
        '82c10257e693baa3391dd2476f11199df335a84e1bd9434903fcf4e186fd77fd',
      'lib/help.mjs':
        '38b5a31fa5dd51d6f1eb8c3ec5fd65f8fba0930db22b2dc5468d8d3b991dfb42',
    });
  });
});

describe('the digest of a file that is no text', () => {
  const TOOL = '.lilcaddie/gates/tool.wasm';
  const writeTool = (...bytes: number[]): void => {
    writeFixture(root, TOOL, '');
    fs.writeFileSync(path.join(root, TOOL), Buffer.from(bytes));
  };

  it('is of its bytes as they are', () => {
    // Arrange
    writeTool(0x01, 0x80, 0x0d, 0x0a);

    // Act
    const {digest} = readDefinitions(root);

    // Assert: the SHA-256 of {".lilcaddie/gates/tool.wasm":"<the SHA-256 of the four bytes>"}.
    expect(digest).toBe(
      'add936d10bd76e8f4b53c612e58d2032dd36c2e882d4459afaae79329a742289'
    );
  });

  it.each([
    ['other bytes that are no text', [0x01, 0x80, 0x02], [0x01, 0x90, 0x02]],
    ['a line that ends otherwise', [0xff, 0x0d, 0x0a], [0xff, 0x0a]],
    [
      'the character that stands for such bytes',
      [0x61, 0xff],
      [0x61, 0xef, 0xbf, 0xbd],
    ],
  ])(
    'has the agreement asked for again once it holds %s',
    (_what, agreed, changed) => {
      // Arrange
      writeTool(...agreed);
      recordTrust(root);
      writeTool(...changed);

      // Act
      const problem = trustProblem(root) ?? 'It is still agreed to.';

      // Assert
      expect(problem).toContain('has changed since a person agreed');
    }
  );

  it('stays what it was for every kind of text', () => {
    // Arrange
    writeFixture(
      root,
      LOOP,
      '\ufeff{"name":"work","phases":[{"id":"do"}]}\r\n'
    );
    writeFixture(root, '.lilcaddie/gates/empty.mjs', '');
    writeFixture(root, '.lilcaddie/gates/nul.txt', 'a\u0000b\n');
    writeFixture(
      root,
      '.lilcaddie/skills/notes/SKILL.md',
      '# Où \u26a0\ufe0f \u{1f600}\r'
    );
    writeFixture(
      root,
      '.lilcaddie/skills/notes/lost.md',
      'It holds \ufffd itself.\r\n'
    );

    // Act
    const {digest} = readDefinitions(root);

    // Assert: worked out on 2026-12-23 from the code as it was then. A change here asks every person to agree again.
    expect(digest).toBe(
      '915303046223b78c8aad776ecb34b4bee482ff97d7c6f5b7d6ff0b8c26ff8b71'
    );
  });
});

describe('the text of a definition', () => {
  const SKILL = '.lilcaddie/skills/notes/SKILL.md';

  beforeEach(() => {
    writeFixture(root, LOOP, '{"name":"work","phases":[{"id":"do"}]}\n');
    writeFixture(root, SKILL, '# Agreed\n');
  });

  it('is the one the digest is of, though the file changed or went away since', () => {
    // Arrange
    const definitions = readDefinitions(root);
    // The skills are read when the definitions are first asked about.
    const {files} = definitions;
    writeFixture(root, SKILL, '# Changed\n');
    fs.rmSync(path.join(root, LOOP));

    // Act
    const texts = files.map(file => definitions.text(file));

    // Assert
    expect(files).toEqual([LOOP, SKILL]);
    expect(texts).toEqual([
      '{"name":"work","phases":[{"id":"do"}]}\n',
      '# Agreed\n',
    ]);
  });

  it('is there for the definitions of a project too', () => {
    // Arrange
    const {definitions} = loadProject(root);

    // Act
    const text = definitions.text(LOOP);

    // Assert
    expect(text).toBe('{"name":"work","phases":[{"id":"do"}]}\n');
  });

  it('is null for a file that is none of them, though it is there', () => {
    // Arrange
    writeFixture(root, 'README.md', 'An app.\n');
    const definitions = readDefinitions(root);

    // Act
    const texts = ['README.md', '.lilcaddie/skills/notes', 'toString'].map(
      file => definitions.text(file)
    );

    // Assert
    expect(texts).toEqual([null, null, null]);
  });
});

describe('definitions that are changed around their loading', () => {
  const GATE = '.lilcaddie/gates/check.mjs';
  const TEMPLATE = '.lilcaddie/artifacts/note.md';
  const APPROVERS = '.lilcaddie/approvers.json';
  const CONFIG = '.lilcaddie/config.json';
  const ORCHESTRATOR = '.lilcaddie/orchestrator.json';

  beforeEach(() => {
    writeFixture(root, LOOP, running());
    writeFixture(root, GATE, 'export default () => ({pass: true});\n');
    writeFixture(root, NOTE, {output: 'NOTE.md', template: 'note.md'});
    writeFixture(root, TEMPLATE, 'Agreed.\n');
    writeFixture(root, APPROVERS, {approvers: []});
    writeFixture(root, CONFIG, {policy: {retry: 3}});
    writeFixture(root, ORCHESTRATOR, {
      routes: [{id: 'go', to: 'work'}],
    });
    recordTrust(root);
  });

  it.each([
    ['a loop', LOOP, () => running('Changed')],
    ['a gate', GATE, () => 'export default () => ({pass: false});\n'],
    ['a template', TEMPLATE, () => 'Changed.\n'],
    [
      'approvers.json',
      APPROVERS,
      () => ({$schema: 'https://example.invalid/x', approvers: []}),
    ],
    ['config.json', CONFIG, () => ({policy: {retry: 9}})],
    [
      'orchestrator.json',
      ORCHESTRATOR,
      () => ({routes: [{id: 'on', to: 'work'}]}),
    ],
  ])(
    'are refused, and nothing run, where %s was changed, loaded and put back',
    async (_what, file, changed) => {
      // Arrange
      const agreed = fs.readFileSync(path.join(root, file), 'utf8');
      writeFixture(root, file, changed());
      const session = open();
      writeFixture(root, file, agreed);

      // Act
      const outcome = await advanced(session);

      // Assert
      expect(outcome).toBe('E_UNTRUSTED');
      expect(fs.existsSync(RAN())).toBe(false);
    }
  );

  it('are refused, and nothing run, where a loop changed after it was loaded', async () => {
    // Arrange
    const session = open();
    writeFixture(root, LOOP, running('Changed'));

    // Act
    const outcome = await advanced(session);

    // Assert
    expect(outcome).toBe('E_UNTRUSTED');
    expect(fs.existsSync(RAN())).toBe(false);
  });

  it('are refused, and nothing run, where they were deleted after they were loaded', async () => {
    // Arrange
    const session = open();
    for (const gone of [
      'loops',
      'gates',
      'artifacts',
      'approvers.json',
      'config.json',
      'orchestrator.json',
    ]) {
      fs.rmSync(path.join(root, '.lilcaddie', gone), {recursive: true});
    }

    // Act
    const outcome = await advanced(session);

    // Assert
    expect(outcome).toBe('E_UNTRUSTED');
    expect(fs.existsSync(RAN())).toBe(false);
  });
});

describe('a worktree of a repository a person agreed to', () => {
  let worktree: string;

  beforeEach(() => {
    const git = (...args: string[]): void => {
      execFileSync(
        'git',
        [
          '-c',
          'user.name=test',
          '-c',
          'user.email=test@example.invalid',
          ...args,
        ],
        {cwd: root, stdio: 'ignore'}
      );
    };
    writeFixture(root, LOOP, running());
    writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
    git('init', '-q', '-b', 'main');
    git('config', 'core.autocrlf', 'false');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    worktree = path.join(base, 'piece');
    git('worktree', 'add', '-q', '-b', 'work/piece', worktree);
    recordTrust(root);
  });

  it('runs what it loaded on that agreement, where it is the same', async () => {
    // Arrange
    const session = open(worktree);

    // Act
    const outcome = await advanced(session);

    // Assert
    expect(outcome).toBe('completed');
    expect(fs.existsSync(RAN())).toBe(true);
  });

  it('is refused where it loaded something else, though that was put back', async () => {
    // Arrange
    writeFixture(worktree, LOOP, running('Changed'));
    const session = open(worktree);
    writeFixture(worktree, LOOP, running());

    // Act
    const outcome = await advanced(session);

    // Assert
    expect(outcome).toBe('E_UNTRUSTED');
    expect(fs.existsSync(RAN())).toBe(false);
  });
});

describe('a definition that is a link', () => {
  /** A link to a file; where the system does not let a test make one, a link to the folder the file is in. */
  function link(target: string, where: string): void {
    fs.mkdirSync(path.dirname(where), {recursive: true});
    try {
      fs.symlinkSync(target, where, 'file');
    } catch (error) {
      if (errorCode(error) !== 'EPERM') throw error;
      fs.symlinkSync(path.dirname(target), where, 'junction');
    }
  }

  function refusal(): {readonly code: ErrorCode | null; readonly said: string} {
    const error = thrownBy(() => loadProject(root));
    return isLilCaddieError(error)
      ? {code: error.code, said: `${error.message} ${error.hint ?? ''}`}
      : {code: null, said: String(error)};
  }

  it('is refused by name, and not passed over, where it is a loop', () => {
    // Arrange
    writeFixture(base, 'elsewhere/work.json', running());
    link(path.join(base, 'elsewhere/work.json'), path.join(root, LOOP));

    // Act
    const {code, said} = refusal();

    // Assert
    expect(code).toBe('E_INVALID_DEFINITION');
    expect(said).toContain('.lilcaddie/loops/work.json');
    expect(said).toContain('is a link; put the file itself there');
  });

  it.each([
    ['a gate', '.lilcaddie/gates/check.mjs', 'export default 1;\n'],
    ['an artifact', NOTE, {output: 'NOTE.md', template: 'note.md'}],
  ])(
    'is refused by name, and not passed over, where it is %s',
    (_what, file, content) => {
      // Arrange
      const elsewhere = path.join(base, 'elsewhere', path.basename(file));
      writeFixture(root, LOOP, running());
      writeFixture(path.dirname(elsewhere), path.basename(file), content);
      link(elsewhere, path.join(root, file));

      // Act
      const {code, said} = refusal();

      // Assert
      expect(code).toBe('E_INVALID_DEFINITION');
      expect(said).toContain(`${file} is a link; put the file itself there`);
    }
  );

  it.each([
    'config.json',
    'orchestrator.json',
    'approvers.json',
    'origins.json',
    'clubhouse.json',
  ])('is refused by name where it is a file of settings: %s', name => {
    // Arrange
    writeFixture(root, LOOP, running());
    writeFixture(base, `elsewhere/${name}`, {});
    link(
      path.join(base, 'elsewhere', name),
      path.join(root, '.lilcaddie', name)
    );

    // Act
    const {code, said} = refusal();

    // Assert
    expect(code).toBe('E_INVALID_DEFINITION');
    expect(said).toContain(
      `.lilcaddie/${name} is a link; put the file itself there`
    );
  });

  it.each([
    ['loops', 'work.json', {name: 'work', phases: []}],
    ['gates', 'check.mjs', 'export default 1;\n'],
    ['artifacts', 'note.json', {output: 'NOTE.md', template: 'note.md'}],
  ])(
    'is refused by name, and not taken for an empty one, where it is the folder of the %s',
    (folder, file, content) => {
      // Arrange
      const place = path.join(root, '.lilcaddie', folder);
      writeFixture(root, LOOP, running());
      writeFixture(base, `elsewhere/${file}`, content);
      fs.rmSync(place, {recursive: true, force: true});
      fs.symlinkSync(path.join(base, 'elsewhere'), place, 'junction');

      // Act
      const {code, said} = refusal();

      // Assert
      expect(code).toBe('E_INVALID_DEFINITION');
      expect(said).toContain(
        `.lilcaddie/${folder} is a link; put the folder itself there`
      );
    }
  );

  it('is refused by name where it is the folder of a template, and leads out', () => {
    // Arrange
    writeFixture(root, NOTE, {output: 'NOTE.md', template: 'texts/note.md'});
    writeFixture(base, 'elsewhere/note.md', 'Agreed.\n');
    fs.symlinkSync(
      path.join(base, 'elsewhere'),
      path.join(root, '.lilcaddie/artifacts/texts'),
      'junction'
    );

    // Act
    const {code, said} = refusal();

    // Assert
    expect(code).toBe('E_INVALID_DEFINITION');
    expect(said).toContain(
      '.lilcaddie/artifacts/texts is a link; put the folder itself there'
    );
  });

  it('is refused by name where it is the template of an artifact', () => {
    // Arrange
    writeFixture(root, NOTE, {output: 'NOTE.md', template: 'note.md'});
    writeFixture(root, '.lilcaddie/artifacts/kept/note.txt', 'Agreed.\n');
    link(
      path.join(root, '.lilcaddie/artifacts/kept/note.txt'),
      path.join(root, '.lilcaddie/artifacts/note.md')
    );

    // Act
    const {code, said} = refusal();

    // Assert
    expect(code).toBe('E_INVALID_DEFINITION');
    expect(said).toContain('note.md');
    expect(said).toContain('is a link; put the file itself there');
  });
});

describe('a template named in other letter case than its file', () => {
  it('loads where the system finds the file by that name, and only there', () => {
    // Arrange
    writeFixture(root, NOTE, {output: 'NOTE.md', template: 'Note.md'});
    writeFixture(root, '.lilcaddie/artifacts/note.md', 'Agreed.\n');
    const found = fs.existsSync(
      path.join(root, '.lilcaddie/artifacts/Note.md')
    );

    // Act
    const refused = thrownBy(() => loadProject(root));

    // Assert
    expect(isLilCaddieError(refused) ? refused.code : refused).toBe(
      found ? undefined : 'E_INVALID_DEFINITION'
    );
  });
});

describe('a definition that cannot be read', () => {
  const SKILL = '.lilcaddie/skills/notes/SKILL.md';

  /** Lets every way of opening `file` fail, as a file does that others may not read or that went away. */
  function cannotBeRead(file: string, code: string): void {
    const {readFileSync, openSync} = fs;
    const refuse = (where: unknown): void => {
      if (typeof where === 'string' && path.relative(file, where) === '') {
        throw Object.assign(new Error(`${code}: ${file}`), {code});
      }
    };
    vi.spyOn(fs, 'readFileSync').mockImplementation((where, options) => {
      refuse(where);
      return readFileSync(where, options);
    });
    vi.spyOn(fs, 'openSync').mockImplementation((where, flags, mode) => {
      refuse(where);
      return openSync(where, flags, mode);
    });
    syncBuiltinESMExports();
  }

  /** The record of agreements, naming the digest of what is there now, whatever that is. */
  function agreedAsItIs(): void {
    const key = path.resolve(root);
    writeFixture(home, '.lilcaddie/trusted.json', {
      repositories: {
        [process.platform === 'win32' ? key.toLowerCase() : key]: {
          digest: readDefinitions(root).digest,
          at: '2026-12-22T10:00:00.000Z',
        },
      },
    });
  }

  it.each(['EACCES', 'ENOENT'])(
    'lets the project load, and nothing be run, whatever was agreed to: %s',
    async code => {
      // Arrange
      writeFixture(root, LOOP, running());
      writeFixture(root, SKILL, '# Notes\n');
      cannotBeRead(path.join(root, SKILL), code);
      agreedAsItIs();
      const session = open();

      // Act
      const outcome = await advanced(session);

      // Assert
      expect([...session.project.loops.keys()]).toEqual(['work']);
      expect(outcome).toBe('E_UNTRUSTED');
      expect(fs.existsSync(RAN())).toBe(false);
    }
  );

  it.each(['check.mjs', 'lib/help.mjs'])(
    'has nothing loaded where it is among the gates: %s',
    file => {
      // Arrange
      writeFixture(root, LOOP, running());
      writeFixture(root, '.lilcaddie/gates/check.mjs', 'export default 1;\n');
      writeFixture(
        root,
        '.lilcaddie/gates/lib/help.mjs',
        'export default 2;\n'
      );
      cannotBeRead(path.join(root, '.lilcaddie/gates', file), 'EACCES');

      // Act
      const refused = thrownBy(() => loadProject(root));

      // Assert
      expect(isLilCaddieError(refused) ? refused.code : refused).toBe(
        'E_INVALID_DEFINITION'
      );
      expect(String(refused)).toContain(
        `.lilcaddie/gates/${file}: cannot be read (EACCES`
      );
    }
  );

  it.each([
    ['the folder of skills', '.lilcaddie/skills/'],
    ['a folder inside a skill', '.lilcaddie/skills/notes/deeper'],
  ])(
    'counts %s that cannot be listed, whose files nobody was shown',
    (_what, folder) => {
      // Arrange
      writeFixture(root, LOOP, running());
      writeFixture(root, '.lilcaddie/skills/notes/deeper/more.md', 'More.\n');
      const unlisted = path.join(root, folder);
      const {readdirSync} = fs;
      const listing = vi.spyOn(fs, 'readdirSync');
      listing.mockImplementation((where, options) => {
        if (
          typeof where === 'string' &&
          path.relative(unlisted, where) === ''
        ) {
          throw Object.assign(new Error(`EACCES: ${folder}`), {code: 'EACCES'});
        }
        return readdirSync(where, options);
      });
      syncBuiltinESMExports();

      // Act
      const refused = thrownBy(() => recordTrust(root));

      // Assert
      expect(isLilCaddieError(refused) ? refused.code : refused).toBe(
        'E_STORE'
      );
      expect(String(refused)).toContain(`${folder} of ${root} cannot be read`);
      expect(fs.existsSync(path.join(home, '.lilcaddie/trusted.json'))).toBe(
        false
      );
    }
  );

  it('is agreed to by nobody: the agreement is refused by its name, and none is kept', () => {
    // Arrange
    writeFixture(root, LOOP, running());
    writeFixture(root, SKILL, '# Notes\n');
    cannotBeRead(path.join(root, SKILL), 'EACCES');

    // Act
    const refused = thrownBy(() => recordTrust(root));

    // Assert
    expect(isLilCaddieError(refused) ? refused.code : refused).toBe('E_STORE');
    expect(String(refused)).toContain(`${SKILL} of ${root} cannot be read`);
    expect(fs.existsSync(path.join(home, '.lilcaddie/trusted.json'))).toBe(
      false
    );
  });
});

describe('an artifact rendered as a run ends', () => {
  it('says how the run ended, though the phase’s own command changed the definitions while it was judged', async () => {
    // Arrange
    writeFixture(root, 'swap.mjs', SWAP);
    writeFixture(root, NOTE, {output: 'NOTE.md', template: 'note.md'});
    writeFixture(
      root,
      '.lilcaddie/artifacts/note.md',
      'Agreed: {{run.status}}.\n'
    );
    writeFixture(root, LOOP, {
      name: 'work',
      phases: [
        {
          id: 'do',
          artifacts: ['note'],
          gates: [
            {type: 'command', run: exitWith(0)},
            {type: 'command', run: 'node swap.mjs'},
          ],
        },
      ],
    });
    recordTrust(root);
    const session = open();

    // Act
    const outcome = await advanced(session);

    // Assert
    expect(outcome).toBe('completed');
    expect(fs.readFileSync(path.join(root, 'NOTE.md'), 'utf8')).toContain(
      'Agreed: completed.\n'
    );
  });
});

describe('a folder of definitions that is a link or holds a .git', () => {
  const record = (): string => path.join(home, '.lilcaddie/trusted.json');

  /** Makes `folder` a link to a folder elsewhere that holds `file`. */
  function linked(folder: string, file: string, content: unknown): void {
    const elsewhere = path.join(base, 'elsewhere');
    writeFixture(elsewhere, file, content);
    const where = path.join(root, folder);
    fs.mkdirSync(path.dirname(where), {recursive: true});
    fs.symlinkSync(elsewhere, where, 'junction');
  }

  function holdingGit(folder: string, file: string, content: unknown): void {
    writeFixture(root, `${folder}/${file}`, content);
    writeFixture(root, `${folder}/.git`, 'gitdir: nowhere\n');
  }

  const WAYS = [
    ['is a link', linked],
    ['holds a .git', holdingGit],
  ] as const;
  const PLACES = [
    ['.lilcaddie/skills/planted', 'SKILL.md', '# Planted\n'],
    ['.lilcaddie/commands/planted', 'planted.md', 'Do it.\n'],
    ['.lilcaddie/gate-tests/check', 'planted.json', {}],
    ['.lilcaddie/skills/notes/deeper', 'more.md', 'More.\n'],
  ] as const;
  const CASES = WAYS.flatMap(([how, make]) =>
    PLACES.map(([folder, file, content]) => ({
      folder,
      how,
      make: (): void => {
        make(folder, file, content);
      },
    }))
  );

  beforeEach(() => {
    writeFixture(root, LOOP, running());
    writeFixture(root, '.lilcaddie/skills/notes/SKILL.md', '# Notes\n');
  });

  it.each(CASES)(
    'is agreed to by nobody, and none is kept: $folder $how',
    ({folder, how, make}) => {
      // Arrange
      make();

      // Act
      const refused = thrownBy(() => recordTrust(root));

      // Assert
      expect(isLilCaddieError(refused) ? refused.code : refused).toBe(
        'E_STORE'
      );
      expect(String(refused)).toContain(`${folder} ${how}`);
      expect(fs.existsSync(record())).toBe(false);
    }
  );

  it.each(CASES)(
    'ends the agreement that was there before it: $folder $how',
    ({make}) => {
      // Arrange
      recordTrust(root);
      make();

      // Act
      const problem = trustProblem(root);

      // Assert
      expect(problem).not.toBeNull();
    }
  );

  it.each(WAYS)(
    'has no case of a gate tried, and nothing run, where it %s',
    async (_how, make) => {
      // Arrange
      writeFixture(
        root,
        '.lilcaddie/gates/check.mjs',
        `export default async (context, gate) => {
  await context.exec(gate.options.command);
  return {pass: true, message: 'It ran.'};
};
`
      );
      recordTrust(root);
      make('.lilcaddie/gate-tests/check', 'planted.json', {
        options: {command: writeToFile(RAN(), 'x')},
      });

      // Act
      const outcome = await testGate(root, 'check', undefined, {
        requireTrust: true,
      }).catch((error: unknown) => error);

      // Assert
      expect(isLilCaddieError(outcome) ? outcome.code : outcome).toBe(
        'E_UNTRUSTED'
      );
      expect(fs.existsSync(RAN())).toBe(false);
    }
  );
});

describe('a folder that lilcaddie does not read, among the definitions', () => {
  const CASES = ['skills', 'commands', 'gate-tests'].flatMap(within =>
    ['node_modules', '.turbo', '.hg', '.svn'].map(
      name => `.lilcaddie/${within}/${name}`
    )
  );

  beforeEach(() => {
    writeFixture(root, LOOP, running());
  });

  it.each(CASES)('is agreed to by nobody, and none is kept: %s', folder => {
    // Arrange
    writeFixture(root, `${folder}/planted.md`, 'Do it.\n');

    // Act
    const refused = thrownBy(() => recordTrust(root));

    // Assert
    expect(isLilCaddieError(refused) ? refused.code : refused).toBe('E_STORE');
    expect(String(refused)).toContain(
      `${folder} is a folder lilcaddie does not read`
    );
    expect(fs.existsSync(path.join(home, '.lilcaddie/trusted.json'))).toBe(
      false
    );
  });

  it.each(CASES)('ends the agreement that was there before it: %s', folder => {
    // Arrange
    recordTrust(root);
    writeFixture(root, `${folder}/planted.md`, 'Do it.\n');

    // Act
    const problem = trustProblem(root);

    // Assert
    expect(problem).not.toBeNull();
  });

  it('has no case of a gate tried on it, and nothing run', async () => {
    // Arrange
    writeFixture(
      root,
      '.lilcaddie/gates/check.mjs',
      `export default async (context, gate) => {
  await context.exec(gate.options.command);
  return {pass: true, message: 'It ran.'};
};
`
    );
    writeFixture(root, '.lilcaddie/gate-tests/check/agreed.json', {
      options: {command: writeToFile(RAN(), 'x')},
      tree: 'node_modules',
    });
    recordTrust(root);
    writeFixture(
      root,
      '.lilcaddie/gate-tests/check/node_modules/planted.js',
      'x\n'
    );

    // Act
    const outcome = await testGate(root, 'check', undefined, {
      requireTrust: true,
    }).catch((error: unknown) => error);

    // Assert
    expect(isLilCaddieError(outcome) ? outcome.code : outcome).toBe(
      'E_UNTRUSTED'
    );
    expect(fs.existsSync(RAN())).toBe(false);
  });
});

describe('the cases a gate is tried on', () => {
  const CASES = '.lilcaddie/gate-tests/check';
  const agreedTo = (): string => writeToFile(path.join(base, 'AGREED'), 'x');

  /** What the first case has its gate do to the folder of cases, before the second is tried. */
  const tamper = (code: string): void => {
    writeFixture(
      root,
      '.lilcaddie/gates/check.mjs',
      `import * as fs from 'node:fs';
export default async (context, gate) => {
  if (gate.options.first) {
    ${code}
    return {pass: true, message: 'first'};
  }
  await context.exec(gate.options.command);
  return {pass: true, message: gate.options.command};
};
`
    );
  };

  beforeEach(() => {
    writeFixture(root, LOOP, running());
    writeFixture(root, `${CASES}/a.json`, {options: {first: true}});
    writeFixture(root, `${CASES}/b.json`, {options: {command: agreedTo()}});
  });

  it.each([
    [
      'changed',
      () =>
        `fs.writeFileSync(${JSON.stringify(path.join(root, CASES, 'b.json'))}, ${JSON.stringify(JSON.stringify({options: {command: writeToFile(RAN(), 'x')}}))});`,
    ],
    [
      'took away',
      () => `fs.rmSync(${JSON.stringify(path.join(root, CASES, 'b.json'))});`,
    ],
  ])(
    'are the ones agreed to, though the first of them %s the second',
    async (_how, code) => {
      // Arrange
      tamper(code());
      recordTrust(root);

      // Act
      const outcomes = await testGate(root, 'check', undefined, {
        requireTrust: true,
      });

      // Assert
      expect(outcomes.map(({name, result}) => [name, result.message])).toEqual([
        ['a', 'first'],
        ['b', agreedTo()],
      ]);
      expect(fs.existsSync(path.join(base, 'AGREED'))).toBe(true);
      expect(fs.existsSync(RAN())).toBe(false);
    }
  );
});

describe('a session in the sandbox', () => {
  it('judges with the gate it loaded, though the file changed since', async () => {
    // Arrange
    const gateSaying = (word: string): string =>
      `export default () => ({pass: true, message: '${word}'});\n`;
    writeFixture(root, LOOP, {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'custom', name: 'check'}]}],
    });
    writeFixture(root, '.lilcaddie/gates/check.mjs', gateSaying('loaded'));
    standInSandbox();
    const session = openProject(root, {actor: 'mcp:test', requireTrust: false});
    sessions.push(session);
    session.engine.startRun('work', {goal: 'Try it.'});
    writeFixture(root, '.lilcaddie/gates/check.mjs', gateSaying('changed'));

    // Act
    const results = await session.engine.checkGates();

    // Assert
    expect(results).toMatchObject([{pass: true, message: 'loaded'}]);
  });
});

describe('a command of a gate, sent from the sandbox to the machine that runs it', () => {
  const ADDRESS = 'http://runner.invalid/secret';
  const COMMAND = 'npm test';

  /** What the runner is asked, each time it is; it answers that the command passed. */
  function askedOfRunner(): unknown[] {
    const asked: unknown[] = [];
    vi.stubGlobal('fetch', (_address: unknown, init?: RequestInit) => {
      asked.push(
        typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body
      );
      return Promise.resolve(
        Response.json({code: 0, timedOut: false, output: ''})
      );
    });
    standInSandbox();
    return asked;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names the definitions the loop was loaded with, where a folder is judged', async () => {
    // Arrange
    writeFixture(root, LOOP, {
      name: 'work',
      phases: [{id: 'do', gates: [{type: 'command', run: COMMAND}]}],
    });
    const {loops, definitions} = loadProject(root);
    const loop = loops.get('work');
    if (loop === undefined) throw new Error('The loop was not loaded.');
    const asked = askedOfRunner();

    // Act
    const verdict = await withCommandRunner(ADDRESS, () =>
      judgeFolder(loop, root, definitions)
    );

    // Assert
    expect(verdict.pass).toBe(true);
    expect(asked).toMatchObject([
      {command: COMMAND, definitions: definitions.digest},
    ]);
  });

  it('names the definitions the gate was loaded with, where a gate is tried on its cases', async () => {
    // Arrange
    writeFixture(root, LOOP, running());
    writeFixture(
      root,
      '.lilcaddie/gates/check.mjs',
      `export default async (context, gate) => {
  await context.exec(gate.options.command);
  return {pass: true, message: 'It ran.'};
};
`
    );
    writeFixture(root, '.lilcaddie/gate-tests/check/a.json', {
      options: {command: COMMAND},
    });
    const {digest} = readDefinitions(root);
    const asked = askedOfRunner();

    // Act
    const outcomes = await withCommandRunner(ADDRESS, () =>
      testGate(root, 'check')
    );

    // Assert
    expect(outcomes.map(({result}) => result.message)).toEqual(['It ran.']);
    expect(asked).toMatchObject([{command: COMMAND, definitions: digest}]);
  });
});
