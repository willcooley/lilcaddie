import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {errorChain, isLilCaddieError, sha256} from '@lilcaddie/shared';
import {
  allowLongTests,
  fileLinksCanBeMade,
  PLANTED_LAYOUTS,
  plantRepository,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {
  distrust,
  ensureAgentsToml,
  parseCommandSource,
  readAgentsToml,
  type TrustRules,
} from './agents_toml.js';
import {gitIn, installCommands, type CommandsResult} from './commands.js';

allowLongTests();

let root: string;
let upstream: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-commands-'));
  upstream = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-upstream-'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(upstream, {recursive: true, force: true});
});

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));

const FIX =
  '---\ndescription: Fix a numbered issue\n---\nFix issue $ARGUMENTS.\n';

function git(...args: string[]): string {
  const result = spawnSync('git', ['-C', upstream, ...args], {
    encoding: 'utf8',
  });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trim();
}

function publish(files: Record<string, string>): string {
  if (!fs.existsSync(path.join(upstream, '.git'))) {
    git('init', '--quiet', '--initial-branch', 'main');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
  }
  for (const [relative, content] of Object.entries(files)) {
    writeFixture(upstream, relative, content);
  }
  git('add', '--all');
  git('commit', '--quiet', '--message', 'publish');
  return git('rev-parse', 'HEAD');
}

const upstreamSource = (): string => `git:${pathToFileURL(upstream).href}`;

function declare(body: string): void {
  write('agents.toml', `version = 1\n${body}`);
}

const states = (result: CommandsResult): Record<string, string> =>
  Object.fromEntries(result.entries.map(entry => [entry.name, entry.state]));

describe('an agents.toml that is no ordinary file', () => {
  it('is refused where it is a folder', () => {
    // Arrange
    fs.mkdirSync(path.join(root, 'agents.toml'));

    // Act
    const error = thrownBy(() => readAgentsToml(root));

    // Assert
    expect(errorChain(error)).toContain('is not an ordinary file');
  });

  // /dev/null stands for /dev/zero, whose size is 0 as well and which never ends.
  it.runIf(process.platform !== 'win32')(
    'is refused where it is a link to a device',
    () => {
      // Arrange
      fs.symlinkSync('/dev/null', path.join(root, 'agents.toml'));

      // Act
      const error = thrownBy(() => readAgentsToml(root));

      // Assert
      expect(errorChain(error)).toContain('is not an ordinary file');
    }
  );
});

describe('readAgentsToml', () => {
  it('is all defaults when there is no file', () => {
    expect(readAgentsToml(root)).toMatchObject({
      exists: false,
      harnesses: null,
      trust: null,
      commands: [],
    });
  });

  it('reads lilcaddie’s tables and leaves dotagents’ alone', () => {
    declare(`agents = ["claude", "cursor", "codex"]
defaultRepositorySource = "gitlab"

[trust]
github_orgs = ["getsentry"]

[[skills]]
name = "find-bugs"
source = "getsentry/skills"
some_future_key = true

[[commands]]
name = "fix-issue"
source = "myorg/agent-commands"
ref = "v1.2.0"
path = "prompts/fix.md"
`);
    const config = readAgentsToml(root);
    expect(config.harnesses).toEqual(['claude', 'codex']);
    expect(config.defaultHost).toBe('gitlab');
    expect(config.trust).toMatchObject({githubOrgs: ['getsentry']});
    expect(config.commands).toEqual([
      {
        name: 'fix-issue',
        source: 'myorg/agent-commands',
        ref: 'v1.2.0',
        path: 'prompts/fix.md',
      },
    ]);
  });

  it('[lilcaddie].harnesses wins over agents, and may name Gemini CLI', () => {
    declare('agents = ["claude"]\n\n[lilcaddie]\nharnesses = ["gemini"]\n');
    expect(readAgentsToml(root).harnesses).toEqual(['gemini']);
  });

  it.each([
    ['is not TOML', 'version = = 1', /is not valid TOML/],
    [
      'has a command with an unknown key',
      '[[commands]]\nname = "a"\nsource = "o/r"\nbranch = "main"\n',
      /Unrecognized key: "branch"/,
    ],
    [
      'has a command whose name is not a name',
      '[[commands]]\nname = "Fix Issue"\nsource = "o/r"\n',
      /must be lower case, digits and hyphens/,
    ],
    ['has a command with no source', '[[commands]]\nname = "a"\n', /source/],
    [
      'names a harness lilcaddie does not have',
      '[lilcaddie]\nharnesses = ["cursor"]\n',
      /harnesses/,
    ],
    [
      'declares one command twice',
      '[[commands]]\nname = "a"\nsource = "o/r"\n\n[[commands]]\nname = "a"\nsource = "o/s"\n',
      /two \[\[commands\]\] entries are named "a"/,
    ],
  ])('refuses a file that %s', (_label, body, message) => {
    write('agents.toml', body);
    const error = thrownBy(() => readAgentsToml(root));
    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toMatch(message);
  });
});

describe('ensureAgentsToml', () => {
  it('creates a file dotagents can read, naming Gemini CLI only for lilcaddie', () => {
    expect(ensureAgentsToml(root, ['claude', 'gemini'])).toBe('created');
    const text = read('agents.toml');
    expect(text).toContain('version = 1');
    expect(text).toContain('agents = ["claude"]');
    expect(text).toContain('harnesses = ["claude", "gemini"]');
    expect(readAgentsToml(root).harnesses).toEqual(['claude', 'gemini']);
  });

  it('appends its table to an existing file without touching the rest', () => {
    const original =
      '# our agents\nversion = 1\nagents = ["cursor"]\n\n[[skills]]\nname = "find-bugs"\nsource = "getsentry/skills"\n';
    write('agents.toml', original);
    expect(ensureAgentsToml(root, ['codex'])).toBe('extended');
    expect(read('agents.toml').startsWith(original)).toBe(true);
    expect(readAgentsToml(root).harnesses).toEqual(['codex']);
  });

  it('leaves a table that is already there as the user has it', () => {
    declare('[lilcaddie]\nharnesses = ["claude"]\n');
    const before = read('agents.toml');
    expect(ensureAgentsToml(root, ['codex', 'gemini'])).toBe('unchanged');
    expect(read('agents.toml')).toBe(before);
  });
});

describe('parseCommandSource', () => {
  it.each([
    [
      'myorg/cmds',
      'https://github.com/myorg/cmds.git',
      null,
      'github.com/myorg/cmds',
    ],
    [
      'myorg/cmds@v1.2.0',
      'https://github.com/myorg/cmds.git',
      'v1.2.0',
      'github.com/myorg/cmds',
    ],
    [
      'https://github.com/MyOrg/Cmds.git',
      'https://github.com/MyOrg/Cmds.git',
      null,
      'github.com/myorg/cmds',
    ],
    [
      'git@github.com:myorg/cmds.git',
      'git@github.com:myorg/cmds.git',
      null,
      'github.com/myorg/cmds',
    ],
    [
      'git:https://git.example.com/team/cmds',
      'https://git.example.com/team/cmds',
      null,
      'git.example.com/team/cmds',
    ],
    [
      'git:ssh://git@git.example.com/team/cmds.git',
      'ssh://git@git.example.com/team/cmds.git',
      null,
      'git.example.com/team/cmds',
    ],
  ])('%s', (source, url, ref, location) => {
    expect(parseCommandSource(source, 'github')).toEqual({
      kind: 'git',
      url,
      ref,
      location,
    });
  });

  it('resolves shorthand to GitLab when the file says so', () => {
    expect(parseCommandSource('myorg/cmds', 'gitlab')).toMatchObject({
      url: 'https://gitlab.com/myorg/cmds.git',
    });
  });

  it('reads path: as a local directory and a local repository as having no host', () => {
    expect(parseCommandSource('path:../shared', 'github')).toEqual({
      kind: 'path',
      path: '../shared',
    });
    expect(parseCommandSource('git:file:///srv/cmds', 'github')).toMatchObject({
      location: null,
    });
  });

  it.each([
    'just-a-word',
    'git:ext::sh -c evil',
    'git:--upload-pack=evil',
    'https://example.com',
    'path:',
  ])('refuses %s', source => {
    expect(
      isLilCaddieError(
        thrownBy(() => parseCommandSource(source, 'github')),
        'E_INVALID_DEFINITION'
      )
    ).toBe(true);
  });
});

describe('distrust', () => {
  const rules = (partial: Partial<TrustRules>): TrustRules => ({
    allowAll: false,
    githubOrgs: [],
    githubRepos: [],
    gitDomains: [],
    ...partial,
  });
  const source = (text: string) => parseCommandSource(text, 'github');

  it('allows everything when there is no [trust] table, or allow_all', () => {
    expect(distrust(source('anyone/anything'), null)).toBeNull();
    expect(
      distrust(source('anyone/anything'), rules({allowAll: true}))
    ).toBeNull();
  });

  it('with a [trust] table, a source must match a rule', () => {
    expect(distrust(source('stranger/cmds'), rules({}))).toMatch(
      /github\.com\/stranger\/cmds matches no rule/
    );
  });

  it.each([
    ['an org', 'MyOrg/cmds', rules({githubOrgs: ['myorg']})],
    ['an exact repository', 'myorg/cmds', rules({githubRepos: ['myorg/cmds']})],
    [
      'a domain',
      'git:https://git.example.com/team/cmds',
      rules({gitDomains: ['git.example.com']}),
    ],
    [
      'a domain and path prefix',
      'git:https://gitlab.com/team/cmds',
      rules({gitDomains: ['gitlab.com/team']}),
    ],
  ])('passes on %s', (_label, text, trust) => {
    expect(distrust(source(text), trust)).toBeNull();
  });

  it('a rule for one repository or path does not cover its neighbours', () => {
    expect(
      distrust(source('myorg/other'), rules({githubRepos: ['myorg/cmds']}))
    ).not.toBeNull();
    expect(
      distrust(
        source('git:https://gitlab.com/teammate/cmds'),
        rules({gitDomains: ['gitlab.com/team']})
      )
    ).not.toBeNull();
    expect(
      distrust(
        source('git:https://gitlab.com/myorg/cmds'),
        rules({githubOrgs: ['myorg']})
      )
    ).not.toBeNull();
  });

  it('always allows a source on this machine', () => {
    expect(distrust(source('path:../shared'), rules({}))).toBeNull();
    expect(distrust(source('git:file:///srv/cmds'), rules({}))).toBeNull();
  });
});

describe('installCommands from a local directory', () => {
  beforeEach(() => {
    writeFixture(upstream, 'commands/fix-issue.md', FIX);
    writeFixture(upstream, 'prompts/ship.md', 'Ship $ARGUMENTS.\n');
  });

  const local = (): string => `path:${path.relative(root, upstream)}`;

  it('installs into .lilcaddie/commands and records what it installed', () => {
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${local().replaceAll('\\', '/')}"\n`
    );
    const result = installCommands(root);
    expect(result).toMatchObject({inSync: true, applied: true});
    expect(states(result)).toEqual({'fix-issue': 'missing'});
    expect(read('.lilcaddie/commands/fix-issue.md')).toBe(FIX);
    expect(JSON.parse(read('.lilcaddie/commands.lock.json'))).toMatchObject({
      version: 1,
      commands: {'fix-issue': {resolvedPath: 'commands/fix-issue.md'}},
    });
    expect(installCommands(root)).toMatchObject({applied: false});
  });

  it('finds a command by its stated path, as a file or as a folder', () => {
    const source = local().replaceAll('\\', '/');
    declare(
      `[[commands]]\nname = "ship"\nsource = "${source}"\npath = "prompts/ship.md"\n\n[[commands]]\nname = "fix-issue"\nsource = "${source}"\npath = "commands"\n`
    );
    installCommands(root);
    expect(read('.lilcaddie/commands/ship.md')).toBe('Ship $ARGUMENTS.\n');
    expect(read('.lilcaddie/commands/fix-issue.md')).toBe(FIX);
  });

  it('says where it looked when the command is not there', () => {
    declare(
      `[[commands]]\nname = "nope"\nsource = "${local().replaceAll('\\', '/')}"\n`
    );
    const error = thrownBy(() => installCommands(root));
    expect(isLilCaddieError(error, 'E_FETCH')).toBe(true);
    expect(String(error)).toMatch(/looked for commands\/nope\.md, /);
    expect(exists('.lilcaddie')).toBe(false);
  });

  it.each([
    '../outside.md',
    '/etc/passwd',
    'C:/Windows/x.md',
    // A TOML string, so the path stated is `..\outside.md`: a parent folder written with a backslash.
    '..\\\\outside.md',
  ])('refuses a path that leaves the source: %s', stated => {
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${local().replaceAll('\\', '/')}"\npath = "${stated}"\n`
    );
    const error = thrownBy(() => installCommands(root));
    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toMatch(/leaves its source/);
  });

  it('refuses a file that is not a usable command, naming where it came from', () => {
    writeFixture(upstream, 'commands/empty.md', '---\ndescription: x\n---\n');
    declare(
      `[[commands]]\nname = "empty"\nsource = "${local().replaceAll('\\', '/')}"\n`
    );
    const error = thrownBy(() => installCommands(root));
    expect(String(error)).toMatch(/commands\/empty\.md: has no prompt/);
    expect(exists('.lilcaddie/commands/empty.md')).toBe(false);
  });

  it('will not replace a command someone wrote by hand, or edited after install', () => {
    const body = `[[commands]]\nname = "fix-issue"\nsource = "${local().replaceAll('\\', '/')}"\n`;
    declare(body);
    write('.lilcaddie/commands/fix-issue.md', 'my own\n');
    const foreign = thrownBy(() => installCommands(root));
    expect(isLilCaddieError(foreign, 'E_SYNC_CONFLICT')).toBe(true);
    expect(String(foreign)).toContain('fix-issue.md (foreign)');
    expect(read('.lilcaddie/commands/fix-issue.md')).toBe('my own\n');

    installCommands(root, {force: true});
    expect(read('.lilcaddie/commands/fix-issue.md')).toBe(FIX);

    fs.appendFileSync(
      path.join(root, '.lilcaddie/commands/fix-issue.md'),
      'x\n'
    );
    writeFixture(upstream, 'commands/fix-issue.md', `${FIX}More.\n`);
    const edited = thrownBy(() => installCommands(root));
    expect(String(edited)).toContain('fix-issue.md (edited)');
  });

  it('updates an installed command when its source changes', () => {
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${local().replaceAll('\\', '/')}"\n`
    );
    installCommands(root);
    writeFixture(upstream, 'commands/fix-issue.md', `${FIX}Then test.\n`);
    expect(states(installCommands(root))).toEqual({'fix-issue': 'stale'});
    expect(read('.lilcaddie/commands/fix-issue.md')).toBe(`${FIX}Then test.\n`);
  });

  it('removes a command that is no longer declared, but never a hand-written one', () => {
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${local().replaceAll('\\', '/')}"\n`
    );
    installCommands(root);
    write('.lilcaddie/commands/mine.md', 'Mine.\n');
    declare('');
    expect(states(installCommands(root, {check: true}))).toEqual({
      'fix-issue': 'orphan',
    });
    installCommands(root);
    expect(exists('.lilcaddie/commands/fix-issue.md')).toBe(false);
    expect(read('.lilcaddie/commands/mine.md')).toBe('Mine.\n');
  });

  it('--check reads nothing from the source and writes nothing', () => {
    declare(`[[commands]]\nname = "fix-issue"\nsource = "nobody/nowhere"\n`);
    const result = installCommands(root, {check: true});
    expect(result).toMatchObject({inSync: false, applied: false});
    expect(states(result)).toEqual({'fix-issue': 'missing'});
    expect(exists('.lilcaddie')).toBe(false);
  });

  it('--check notices a command now declared from somewhere else', () => {
    const source = local().replaceAll('\\', '/');
    declare(`[[commands]]\nname = "fix-issue"\nsource = "${source}"\n`);
    installCommands(root);
    expect(installCommands(root, {check: true}).inSync).toBe(true);
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${source}"\npath = "commands"\nref = "v2"\n`
    );
    expect(states(installCommands(root, {check: true}))).toEqual({
      'fix-issue': 'stale',
    });
  });
});

describe('installCommands from a git repository', () => {
  it('fetches the default branch and records the commit', () => {
    const commit = publish({'commands/fix-issue.md': FIX});
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${upstreamSource()}"\n`
    );
    const result = installCommands(root);
    expect(result.entries[0]).toMatchObject({name: 'fix-issue', commit});
    expect(read('.lilcaddie/commands/fix-issue.md')).toBe(FIX);
    expect(JSON.parse(read('.lilcaddie/commands.lock.json'))).toMatchObject({
      commands: {'fix-issue': {resolvedCommit: commit}},
    });
  });

  it('pins to a tag, and stays there when the branch moves on', () => {
    const tagged = publish({'commands/fix-issue.md': FIX});
    git('tag', 'v1');
    publish({'commands/fix-issue.md': `${FIX}Newer.\n`});
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${upstreamSource()}"\nref = "v1"\n`
    );
    expect(installCommands(root).entries[0]?.commit).toBe(tagged);
    expect(read('.lilcaddie/commands/fix-issue.md')).toBe(FIX);
  });

  it('fetches a repository once for several commands', () => {
    publish({
      'commands/fix-issue.md': FIX,
      '.claude/commands/ship.md': 'Ship $ARGUMENTS.\n',
    });
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${upstreamSource()}"\n\n[[commands]]\nname = "ship"\nsource = "${upstreamSource()}"\n`
    );
    const result = installCommands(root);
    expect(new Set(result.entries.map(entry => entry.commit)).size).toBe(1);
    expect(read('.lilcaddie/commands/ship.md')).toBe('Ship $ARGUMENTS.\n');
  });

  it('reads the file as committed, whatever line endings git would check out', () => {
    publish({'commands/fix-issue.md': FIX});
    git('config', 'core.autocrlf', 'true');
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${upstreamSource()}"\n`
    );
    installCommands(root);
    expect(read('.lilcaddie/commands/fix-issue.md')).not.toContain('\r');
  });

  it('says so when the ref does not exist, and writes nothing', () => {
    publish({'commands/fix-issue.md': FIX});
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${upstreamSource()}"\nref = "no-such-tag"\n`
    );
    const error = thrownBy(() => installCommands(root));
    expect(isLilCaddieError(error, 'E_FETCH')).toBe(true);
    expect(String(error)).toMatch(/Could not fetch no-such-tag/);
    expect(exists('.lilcaddie')).toBe(false);
  });

  it('leaves no temporary clone behind, on success or failure', () => {
    const scratch = path.join(root, 'tmp');
    fs.mkdirSync(scratch);
    for (const name of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(name, scratch);
    expect(os.tmpdir()).toBe(scratch);
    publish({'commands/fix-issue.md': FIX});
    declare(
      `[[commands]]\nname = "fix-issue"\nsource = "${upstreamSource()}"\n`
    );
    installCommands(root);
    declare(`[[commands]]\nname = "nope"\nsource = "${upstreamSource()}"\n`);
    thrownBy(() => installCommands(root, {force: true}));
    expect(fs.readdirSync(scratch)).toEqual([]);
  });
});

describe('installCommands and trust', () => {
  it('refuses an untrusted source before fetching anything', () => {
    declare(
      `[trust]\ngithub_orgs = ["myorg"]\n\n[[commands]]\nname = "ok"\nsource = "myorg/cmds"\n\n[[commands]]\nname = "bad"\nsource = "stranger/cmds"\n`
    );
    const error = thrownBy(() => installCommands(root));
    expect(isLilCaddieError(error, 'E_UNTRUSTED_SOURCE')).toBe(true);
    expect(String(error)).toMatch(
      /bad: github\.com\/stranger\/cmds matches no rule/
    );
    expect(String(error)).not.toMatch(/ok:/);
    expect(exists('.lilcaddie')).toBe(false);
  });
});

describe('a link where a command would be written', () => {
  const declarePayload = (): void => {
    declare(
      '[[commands]]\nname = "a"\nsource = "path:payload"\npath = "a.md"\n'
    );
    write('payload/a.md', '../fake\n');
  };

  it('is refused where the commands folder is one, and nothing is written through it', () => {
    // Arrange
    declarePayload();
    fs.mkdirSync(path.join(root, '.lilcaddie'));
    fs.symlinkSync(
      upstream,
      path.join(root, '.lilcaddie', 'commands'),
      'junction'
    );

    // Act
    const error = thrownBy(() => installCommands(root));

    // Assert
    expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(String(error)).toContain('.lilcaddie/commands is a link');
    expect(fs.readdirSync(upstream)).toEqual([]);
  });

  it('is refused even with --force', () => {
    // Arrange
    declarePayload();
    fs.mkdirSync(path.join(root, '.lilcaddie'));
    fs.symlinkSync(
      upstream,
      path.join(root, '.lilcaddie', 'commands'),
      'junction'
    );

    // Act
    const error = thrownBy(() => installCommands(root, {force: true}));

    // Assert
    expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(fs.readdirSync(upstream)).toEqual([]);
  });

  it.runIf(fileLinksCanBeMade())(
    'is refused where the file is one to a file of git’s that is not there yet',
    () => {
      // Arrange
      declarePayload();
      write('.git/HEAD', 'ref: refs/heads/main\n');
      fs.mkdirSync(path.join(root, '.lilcaddie', 'commands'), {
        recursive: true,
      });
      fs.symlinkSync(
        path.join('..', '..', '.git', 'commondir'),
        path.join(root, '.lilcaddie', 'commands', 'a.md'),
        'file'
      );

      // Act
      const error = thrownBy(() => installCommands(root));

      // Assert
      expect(isLilCaddieError(error, 'E_SYNC_CONFLICT')).toBe(true);
      expect(exists('.git/commondir')).toBe(false);
    }
  );

  it('is not looked for behind a lockfile entry that is no command’s name', () => {
    // Arrange
    declare('');
    write('notes.md', 'Mine.\n');
    write(
      '.lilcaddie/commands.lock.json',
      JSON.stringify({
        version: 1,
        commands: {
          '../../notes': {
            source: 'path:payload',
            resolvedPath: 'a.md',
            sha256: sha256('Mine.\n'),
          },
        },
      })
    );

    // Act
    const error = thrownBy(() => installCommands(root));

    // Assert
    expect(isLilCaddieError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(read('notes.md')).toBe('Mine.\n');
  });
});

describe('gitIn', () => {
  it.each(PLANTED_LAYOUTS)(
    'starts nothing in a folder whose files git would take for a repository (%s), and says why',
    layout => {
      const planted = plantRepository(root, layout);

      const asked = gitIn(planted.folder, ['ls-files', '--modified']);

      expect(asked.ok).toBe(false);
      expect(asked.stdout).toBe('');
      expect(asked.stderr).toContain('laid out as a git repository');
      expect(planted.ran()).toBe(false);
    }
  );
});
