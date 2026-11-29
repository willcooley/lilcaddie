/**
 * Installing the commands `agents.toml` declares.
 *
 *   [[commands]] in agents.toml
 *        │  parse the source, check it against [trust]     (no network yet)
 *        ▼
 *   fetch each one: a local directory, or a git repository read without a
 *   working tree
 *        ▼
 *   .looprig/commands/<name>.md          ← the same place a hand-written
 *        │                                  command lives
 *        ▼
 *   `looprig sync` writes it out for each harness, as it does any command
 *
 * A lockfile, `.looprig/commands.lock.json`, records what was installed: the
 * source, the commit it resolved to and the hash of the file. It is what
 * lets an installed command be told from one a person wrote, and what makes
 * `--check` work offline.
 *
 * WHAT IS RUN: only `git`, to fetch. Nothing from a fetched repository is
 * executed; a command is text. Sources are restricted to named transports,
 * git's `ext` transport is switched off, and no working tree is checked out.
 *
 * FAILURE DIRECTION: closed, and all or nothing. Trust is checked for every
 * command before anything is fetched; everything is fetched before anything
 * is written; and a command file looprig did not install, or that was edited
 * since, is never replaced or removed unless forced.
 */
import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LooprigError,
  PROJECT_DIR,
  childEnv,
  errorChain,
  isDirectory,
  isInside,
  lf,
  resolveProgram,
  sha256,
  stripBom,
  tailLines,
  toPosix,
} from '@looprig/shared';

import {
  AGENTS_TOML,
  distrust,
  parseCommandSource,
  readAgentsToml,
  type CommandDeclaration,
  type CommandSource,
} from './agents_toml.js';
import {COMMANDS_DIR, parseCommand, type SyncState} from './sync.js';

const LOCK_FILE = 'commands.lock.json';
const COMMAND_EXTENSION = '.md';
const GIT_TIMEOUT_MS = 120_000;
const GIT_MAX_BUFFER_BYTES = 64 * 1024 * 1024;
/** A command is a prompt. Anything this large is not one. */
const MAX_COMMAND_BYTES = 256 * 1024;

const lockSchema = z.strictObject({
  version: z.literal(1),
  commands: z.record(
    z.string(),
    z.strictObject({
      /** The `source` and `ref` as declared when it was installed. */
      source: z.string(),
      ref: z.string().optional(),
      /** Where it was found inside the source. */
      resolvedPath: z.string(),
      /** The commit a git source resolved to. Absent for a local source. */
      resolvedCommit: z.string().optional(),
      /** Hash of the installed file, line endings ignored. */
      sha256: z.string(),
    })
  ),
});
type LockedCommand = z.infer<typeof lockSchema>['commands'][string];

export interface CommandEntry {
  readonly name: string;
  readonly state: SyncState;
  /** The source it is declared with, or was installed from. */
  readonly source: string;
  /** The commit it resolved to, when this call fetched it from git. */
  readonly commit?: string | undefined;
}

export interface CommandsResult {
  readonly entries: readonly CommandEntry[];
  readonly inSync: boolean;
  /** True when files were written or removed by this call. */
  readonly applied: boolean;
}

export interface CommandsOptions {
  /** Report only, without fetching or writing. */
  readonly check?: boolean;
  /** Replace or remove command files looprig does not own. */
  readonly force?: boolean;
}

const contentHash = (content: string): string => sha256(lf(content));

function fetchError(problem: string, hint: string, cause?: unknown): never {
  throw new LooprigError(problem, {code: 'E_FETCH', hint, cause});
}

/** Where a command may be inside a source, most specific first. */
function candidatePaths(declaration: CommandDeclaration): string[] {
  const file = `${declaration.name}${COMMAND_EXTENSION}`;
  if (declaration.path !== undefined) {
    const stated = toPosix(declaration.path).replace(/^\.\//, '');
    if (
      path.posix.isAbsolute(stated) ||
      stated.split('/').includes('..') ||
      /^[A-Za-z]:/.test(stated)
    ) {
      throw new LooprigError(
        `${AGENTS_TOML}: command "${declaration.name}" has path "${declaration.path}", which leaves its source.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: 'Give a path inside the source, e.g. prompts/fix-issue.md.',
        }
      );
    }
    return stated.endsWith(COMMAND_EXTENSION)
      ? [stated]
      : [`${stated.replace(/\/+$/, '')}/${file}`];
  }
  return [
    `commands/${file}`,
    `${PROJECT_DIR}/${COMMANDS_DIR}/${file}`,
    `.agents/commands/${file}`,
    `.claude/commands/${file}`,
    file,
  ];
}

interface Fetched {
  readonly content: string;
  readonly resolvedPath: string;
  readonly resolvedCommit?: string;
}

function notFound(
  declaration: CommandDeclaration,
  candidates: readonly string[]
): never {
  fetchError(
    `Command "${declaration.name}" was not found in ${declaration.source} (looked for ${candidates.join(', ')}).`,
    `Add path = "<file>.md" to its [[commands]] entry in ${AGENTS_TOML}, or fix the name.`
  );
}

function readLocal(
  root: string,
  declaration: CommandDeclaration,
  source: Extract<CommandSource, {kind: 'path'}>
): Fetched {
  const base = path.resolve(root, source.path);
  if (!isDirectory(base)) {
    fetchError(
      `Command "${declaration.name}": ${declaration.source} is not a directory (resolved to ${base}).`,
      'A path: source is a directory, relative to the repository root.'
    );
  }
  const candidates = candidatePaths(declaration);
  for (const candidate of candidates) {
    const file = path.join(base, candidate);
    if (
      isInside(base, file) &&
      fs.existsSync(file) &&
      fs.statSync(file).isFile()
    ) {
      return {content: fs.readFileSync(file, 'utf8'), resolvedPath: candidate};
    }
  }
  return notFound(declaration, candidates);
}

/** A fetched git repository: its object store, with no working tree. */
interface Repository {
  readonly directory: string;
  readonly commit: string;
  /** Every file path in the fetched commit. */
  readonly files: ReadonlySet<string>;
}

function git(
  directory: string,
  args: readonly string[]
): {ok: boolean; stdout: string; stderr: string} {
  const program = resolveProgram('git', directory);
  if (program === null) {
    return {ok: false, stdout: '', stderr: 'git is not installed'};
  }
  const result = spawnSync(
    program,
    // `ext::` would let a URL name a command to run; nothing here needs it.
    ['-c', 'protocol.ext.allow=never', '-C', directory, ...args],
    {
      encoding: 'utf8',
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_BUFFER_BYTES,
      windowsHide: true,
      // Never stop to ask for a password: fail, and say so.
      env: {...childEnv(), GIT_TERMINAL_PROMPT: '0'},
    }
  );
  // Typed as strings, but null when git could not be started.
  const stdout: unknown = result.stdout;
  const stderr: unknown = result.stderr;
  return {
    ok: result.status === 0,
    stdout: typeof stdout === 'string' ? stdout : '',
    stderr:
      typeof stderr === 'string' && stderr !== ''
        ? stderr
        : (result.error?.message ?? ''),
  };
}

/**
 * Fetches one commit of a repository into `directory`, without checking out
 * a working tree: files are read straight from git's object store, so no
 * line-ending conversion, symlink or filter in the repository takes effect.
 */
function fetchRepository(
  directory: string,
  url: string,
  ref: string | null,
  what: string
): Repository {
  const run = (args: readonly string[], doing: string): string => {
    const result = git(directory, args);
    if (!result.ok) {
      fetchError(
        `Could not ${doing} for ${what}: ${tailLines(result.stderr.trim(), 6) || 'git failed without a message'}`,
        'Check the source and ref, that git is installed, and that this machine may read the repository without being asked for a password.'
      );
    }
    return result.stdout;
  };
  run(['init', '--quiet'], 'prepare a place to fetch into');
  run(
    ['fetch', '--quiet', '--depth', '1', '--no-tags', '--', url, ref ?? 'HEAD'],
    `fetch ${ref ?? 'the default branch'}`
  );
  const commit = run(
    ['rev-parse', 'FETCH_HEAD'],
    'read what was fetched'
  ).trim();
  const listing = run(
    ['ls-tree', '-r', '--name-only', '-z', 'FETCH_HEAD'],
    'list what was fetched'
  );
  return {
    directory,
    commit,
    files: new Set(listing.split('\0').filter(name => name !== '')),
  };
}

function readFromRepository(
  repository: Repository,
  declaration: CommandDeclaration
): Fetched {
  const candidates = candidatePaths(declaration);
  const found = candidates.find(candidate => repository.files.has(candidate));
  if (found === undefined) return notFound(declaration, candidates);
  const shown = git(repository.directory, ['show', `FETCH_HEAD:${found}`]);
  if (!shown.ok) {
    fetchError(
      `Could not read ${found} from ${declaration.source}: ${shown.stderr.trim()}`,
      'The repository was fetched but the file could not be read. Try again.'
    );
  }
  return {
    content: shown.stdout,
    resolvedPath: found,
    resolvedCommit: repository.commit,
  };
}

function readLock(file: string): Record<string, LockedCommand> {
  if (!fs.existsSync(file)) return {};
  const label = `${PROJECT_DIR}/${LOCK_FILE}`;
  let json: unknown;
  try {
    json = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
  } catch (error) {
    throw new LooprigError(
      `${label} is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Restore it from git. It is written by `looprig commands install`, never by hand.',
        cause: error,
      }
    );
  }
  const parsed = lockSchema.safeParse(json);
  if (!parsed.success) {
    throw new LooprigError(`${label} is not a commands lockfile.`, {
      code: 'E_INVALID_DEFINITION',
      hint: 'Restore it from git. It is written by `looprig commands install`, never by hand.',
    });
  }
  return parsed.data.commands;
}

interface Planned {
  readonly declaration: CommandDeclaration;
  readonly source: CommandSource;
}

/** Fetches every declared command. Temporary clones are removed on every path. */
function fetchAll(root: string, planned: readonly Planned[]): Fetched[] {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-fetch-'));
  try {
    /** One fetch per repository and ref, however many commands come from it. */
    const repositories = new Map<string, Repository>();
    return planned.map(({declaration, source}) => {
      if (source.kind === 'path') return readLocal(root, declaration, source);
      const ref = declaration.ref ?? source.ref;
      const key = `${source.url}\n${ref ?? ''}`;
      let repository = repositories.get(key);
      if (repository === undefined) {
        const directory = path.join(scratch, String(repositories.size));
        fs.mkdirSync(directory);
        repository = fetchRepository(
          directory,
          source.url,
          ref,
          `command "${declaration.name}" (${declaration.source})`
        );
        repositories.set(key, repository);
      }
      return readFromRepository(repository, declaration);
    });
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}

/**
 * Installs the commands `agents.toml` declares into `.looprig/commands/`,
 * or with `check` reports, offline, how they differ from what is declared.
 *
 * @param root The repository root.
 * @throws LooprigError `E_INVALID_DEFINITION` for a declaration that cannot
 *     be used, `E_UNTRUSTED_SOURCE` for a source `[trust]` does not allow,
 *     `E_FETCH` when a source or a command in it cannot be read, and
 *     `E_SYNC_CONFLICT` when installing would replace or remove a command
 *     file looprig does not own. Nothing is written in any of those cases.
 */
export function installCommands(
  root: string,
  options: CommandsOptions = {}
): CommandsResult {
  const config = readAgentsToml(root);
  const commandsDir = path.join(root, PROJECT_DIR, COMMANDS_DIR);
  const lockFile = path.join(root, PROJECT_DIR, LOCK_FILE);
  const lock = readLock(lockFile);
  const fileOf = (name: string): string =>
    path.join(commandsDir, `${name}${COMMAND_EXTENSION}`);
  const onDisk = (name: string): string | null =>
    fs.existsSync(fileOf(name)) ? fs.readFileSync(fileOf(name), 'utf8') : null;
  const lockedAs = (name: string): LockedCommand | undefined =>
    Object.hasOwn(lock, name) ? lock[name] : undefined;

  const planned: Planned[] = config.commands.map(declaration => ({
    declaration,
    source: parseCommandSource(declaration.source, config.defaultHost),
  }));
  // Checked for every command before any of them is fetched.
  const refused = planned.flatMap(({declaration, source}) => {
    const why = distrust(source, config.trust);
    return why === null ? [] : [`  ${declaration.name}: ${why}`];
  });
  if (refused.length > 0) {
    throw new LooprigError(
      `${AGENTS_TOML} does not trust the source of ${refused.length} command(s):\n${refused.join('\n')}`,
      {
        code: 'E_UNTRUSTED_SOURCE',
        hint: `Add the owner to github_orgs, the repository to github_repos, or its host to git_domains under [trust] in ${AGENTS_TOML}. Nothing was fetched.`,
      }
    );
  }
  const declared = new Set(planned.map(plan => plan.declaration.name));

  /** Commands looprig installed that are no longer declared. */
  const leftovers: CommandEntry[] = Object.entries(lock).flatMap(
    ([name, locked]) => {
      if (declared.has(name)) return [];
      const content = onDisk(name);
      // Already gone: nothing to do but forget it.
      if (content === null) return [];
      return [
        {
          name,
          source: locked.source,
          state:
            contentHash(content) === locked.sha256
              ? ('orphan' as const)
              : ('edited' as const),
        },
      ];
    }
  );

  if (options.check === true) {
    const entries = planned.map(({declaration}): CommandEntry => {
      const content = onDisk(declaration.name);
      const locked = lockedAs(declaration.name);
      let state: SyncState;
      if (content === null) state = 'missing';
      else if (locked === undefined) state = 'foreign';
      else if (contentHash(content) !== locked.sha256) state = 'edited';
      else if (
        locked.source !== declaration.source ||
        locked.ref !== declaration.ref
      ) {
        // Installed from somewhere else than is now declared.
        state = 'stale';
      } else state = 'current';
      return {name: declaration.name, source: declaration.source, state};
    });
    const all = [...entries, ...leftovers];
    return {
      entries: all,
      inSync: all.every(entry => entry.state === 'current'),
      applied: false,
    };
  }

  const fetched = fetchAll(root, planned);
  const entries: CommandEntry[] = planned.map(({declaration}, index) => {
    const incoming = fetched[index];
    if (incoming === undefined) {
      throw new LooprigError(`Command "${declaration.name}" was not fetched.`, {
        code: 'E_FETCH',
        hint: 'This is a bug in looprig: every declared command should have been fetched.',
      });
    }
    if (Buffer.byteLength(incoming.content) > MAX_COMMAND_BYTES) {
      fetchError(
        `Command "${declaration.name}" from ${declaration.source} is larger than ${MAX_COMMAND_BYTES} bytes.`,
        'A command is a prompt. Check that path names the right file.'
      );
    }
    // A command that sync could not use is refused here, naming its source.
    parseCommand(
      incoming.content,
      `${declaration.source} ${incoming.resolvedPath}`
    );
    const content = onDisk(declaration.name);
    const locked = lockedAs(declaration.name);
    let state: SyncState;
    if (content === null) state = 'missing';
    else if (contentHash(content) === contentHash(incoming.content)) {
      state = 'current';
    } else if (locked === undefined) state = 'foreign';
    else state = contentHash(content) === locked.sha256 ? 'stale' : 'edited';
    return {
      name: declaration.name,
      source: declaration.source,
      state,
      commit: incoming.resolvedCommit,
    };
  });
  const all = [...entries, ...leftovers];
  const conflicts = all.filter(
    entry => entry.state === 'edited' || entry.state === 'foreign'
  );
  if (conflicts.length > 0 && options.force !== true) {
    throw new LooprigError(
      `Installing would replace or remove ${conflicts.length} command(s) looprig does not own:\n${conflicts
        .map(
          entry =>
            `  ${PROJECT_DIR}/${COMMANDS_DIR}/${entry.name}${COMMAND_EXTENSION} (${entry.state})`
        )
        .join('\n')}`,
      {
        code: 'E_SYNC_CONFLICT',
        hint: `A "foreign" command was written by hand; an "edited" one was changed after it was installed. Rename it, remove its [[commands]] entry from ${AGENTS_TOML}, or pass --force to replace it. Nothing was written.`,
      }
    );
  }

  const commands: Record<string, LockedCommand> = {};
  planned.forEach(({declaration}, index) => {
    const incoming = fetched[index];
    if (incoming === undefined) return;
    const content = lf(stripBom(incoming.content));
    fs.mkdirSync(commandsDir, {recursive: true});
    fs.writeFileSync(fileOf(declaration.name), content);
    commands[declaration.name] = {
      source: declaration.source,
      ...(declaration.ref === undefined ? {} : {ref: declaration.ref}),
      resolvedPath: incoming.resolvedPath,
      ...(incoming.resolvedCommit === undefined
        ? {}
        : {resolvedCommit: incoming.resolvedCommit}),
      sha256: contentHash(content),
    };
  });
  for (const leftover of leftovers)
    fs.rmSync(fileOf(leftover.name), {force: true});
  // Written last: a lock that claims a command which was never written would
  // make the next install treat someone's own file as looprig's.
  if (planned.length > 0 || fs.existsSync(lockFile)) {
    fs.mkdirSync(path.dirname(lockFile), {recursive: true});
    const sorted = Object.fromEntries(
      Object.entries(commands).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    );
    fs.writeFileSync(
      lockFile,
      `${JSON.stringify({version: 1, commands: sorted}, null, 2)}\n`
    );
  }
  return {
    entries: all,
    inSync: true,
    applied: all.some(entry => entry.state !== 'current'),
  };
}
