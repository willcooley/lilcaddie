/**
 * `sync`: one source of skills and commands in `.looprig/`, written out in
 * the layout each harness reads.
 *
 *   .looprig/skills/<name>/SKILL.md (+ files)  →  .claude/skills/<name>/…
 *                                                 .agents/skills/<name>/…
 *   .looprig/commands/<name>.md                →  .claude/commands/<name>.md
 *                                                 .opencode/commands/<name>.md
 *                                                 .gemini/commands/<name>.toml
 *
 * `.agents/skills` is read by Codex, Gemini CLI and OpenCode, so two skill
 * locations cover all four harnesses. Codex has no project command format
 * looprig knows of; a skill reaches it instead.
 *
 * A lockfile, `.looprig/sync.lock.json`, records the hash of every file sync
 * wrote. It is what lets sync tell its own output from a file a person wrote
 * or edited, and what makes drift a check that can fail.
 *
 * How much to trust the layouts: Claude Code's follow its documentation. The
 * others follow their vendors' documentation as read on 2026-11-27 and have
 * not been run in those harnesses.
 *
 * The same is done for the person instead of a repository: `~/.looprig/skills`
 * and `~/.looprig/commands` are written into each harness's own folders in
 * the home directory, which it reads in every repository. The layouts are
 * the ones above, except that OpenCode keeps a person's commands in
 * `~/.config/opencode/commands`. None of the home layouts has been run in
 * its harness.
 *
 * FAILURE DIRECTION: closed, and all or nothing. Every problem is found
 * before the first file is written. sync never overwrites or deletes a file
 * it did not write, or one that was edited since it wrote it, unless forced.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  HARNESS_IDS,
  LooprigError,
  NAME_PATTERN,
  PROJECT_DIR,
  assertNever,
  errorChain,
  isDirectory,
  isInside,
  lf,
  sha256,
  stripBom,
  toPosix,
  walkFiles,
  type HarnessId,
} from '@looprig/shared';

import {type InstallScope} from './scope.js';

export const SKILLS_DIR = 'skills';
export const COMMANDS_DIR = 'commands';
export const SKILL_FILE = 'SKILL.md';
const LOCK_FILE = 'sync.lock.json';
const COMMAND_EXTENSION = '.md';
/** What a command file writes where the user's arguments go. */
const ARGUMENTS_TOKEN = '$ARGUMENTS';

const lockSchema = z.strictObject({
  version: z.literal(1),
  /** Repository-relative path → hash of what sync wrote there. */
  files: z.record(z.string(), z.string()),
});

/** What sync would do with one target file. */
export const SYNC_STATES = [
  /** On disk and exactly as generated. */
  'current',
  /** Not on disk yet. */
  'missing',
  /** On disk as sync last wrote it; the source has changed since. */
  'stale',
  /** Written by sync, then changed by someone else. */
  'edited',
  /** On disk, and sync never wrote it. */
  'foreign',
  /** Written by sync for a source that no longer exists. */
  'orphan',
] as const;
export type SyncState = (typeof SYNC_STATES)[number];

export interface SyncEntry {
  /** Repository-relative, forward slashes. */
  readonly path: string;
  readonly state: SyncState;
}

export interface SyncResult {
  readonly entries: readonly SyncEntry[];
  readonly skills: readonly string[];
  readonly commands: readonly string[];
  /** True when every target matches its source and nothing is left over. */
  readonly inSync: boolean;
  /** True when files were written or removed by this call. */
  readonly applied: boolean;
}

export interface SyncOptions {
  /** Harnesses to write for. Defaults to all of them. */
  readonly harnesses?: readonly HarnessId[];
  /** Report only; write nothing. */
  readonly check?: boolean;
  /** Replace or remove files sync did not write, or that were edited. */
  readonly force?: boolean;
  /**
   * Whose folders `root` holds: a repository's, or the home directory's.
   * Defaults to the repository's.
   */
  readonly scope?: InstallScope;
  /**
   * The folder holding `skills/`, `commands/` and the lockfile, when it is
   * not `<root>/.looprig`: the person's own looprig directory, for `user`.
   */
  readonly sources?: string;
}

/**
 * Hash used to compare a target with what sync generated. Line endings are
 * ignored, because git on Windows checks text out with CRLF.
 */
function contentHash(content: string): string {
  return sha256(lf(content));
}

function invalid(label: string, problem: string, hint: string): never {
  throw new LooprigError(`${label}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

function requireName(name: string, label: string): void {
  if (!NAME_PATTERN.test(name)) {
    invalid(
      label,
      `"${name}" cannot be a skill or command name.`,
      'Use lower case, digits and hyphens, e.g. code-review.'
    );
  }
}

/** A command's description and prompt, from an optional front-matter block. */
export function parseCommand(
  text: string,
  label: string
): {description: string; prompt: string} {
  const source = lf(stripBom(text));
  let body = source;
  let description = '';
  if (source.startsWith('---\n')) {
    const end = source.indexOf('\n---\n', 3);
    if (end < 0) {
      invalid(
        label,
        'starts a front-matter block with "---" and never closes it.',
        'Close it with a line holding only "---", or remove the first line.'
      );
    }
    const found = /^description:[ \t]*(.*)$/m.exec(source.slice(4, end));
    description = (found?.[1] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');
    body = source.slice(end + '\n---\n'.length);
  }
  const prompt = body.trim();
  if (prompt === '') {
    invalid(
      label,
      'has no prompt.',
      'Write what the agent should do below the front matter.'
    );
  }
  return {description, prompt};
}

/** A Gemini CLI custom command: TOML with a description and a prompt. */
function geminiCommand(description: string, prompt: string): string {
  const body = prompt
    .replaceAll(ARGUMENTS_TOKEN, '{{args}}')
    // A TOML multi-line basic string: escape its escape character, and any
    // run of quotes that would end it early.
    .replaceAll('\\', '\\\\')
    .replaceAll('"""', '""\\"');
  return [
    `description = ${JSON.stringify(description)}`,
    `prompt = """`,
    body,
    `"""`,
    '',
  ].join('\n');
}

/** Where each harness reads skills and commands from. */
function targetsOf(
  harness: HarnessId,
  scope: InstallScope
): {
  skills: string;
  /** The directory its commands are written to, or null if it has none. */
  commands: string | null;
  command:
    | ((
        name: string,
        source: string,
        label: string
      ) => {
        path: string;
        content: string;
      })
    | null;
} {
  const verbatim =
    (directory: string) =>
    (name: string, source: string): {path: string; content: string} => ({
      path: `${directory}/${name}.md`,
      content: lf(stripBom(source)),
    });
  switch (harness) {
    case 'claude':
      return {
        skills: '.claude/skills',
        commands: '.claude/commands',
        command: verbatim('.claude/commands'),
      };
    case 'codex':
      return {skills: '.agents/skills', commands: null, command: null};
    case 'gemini':
      return {
        skills: '.agents/skills',
        commands: '.gemini/commands',
        command: (name, source, label) => {
          const {description, prompt} = parseCommand(source, label);
          return {
            path: `.gemini/commands/${name}.toml`,
            content: geminiCommand(description, prompt),
          };
        },
      };
    case 'opencode': {
      const commands =
        scope === 'user' ? '.config/opencode/commands' : '.opencode/commands';
      return {skills: '.agents/skills', commands, command: verbatim(commands)};
    }
    default:
      return assertNever(harness, 'harness');
  }
}

interface Sources {
  /** Skill name → its files, by path relative to the skill's folder. */
  readonly skills: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** Command name → its source text. */
  readonly commands: ReadonlyMap<string, string>;
}

function readSources(projectDir: string): Sources {
  const skills = new Map<string, Map<string, string>>();
  const skillsDir = path.join(projectDir, SKILLS_DIR);
  if (isDirectory(skillsDir)) {
    for (const entry of fs.readdirSync(skillsDir, {withFileTypes: true})) {
      if (!entry.isDirectory()) continue;
      const label = `${PROJECT_DIR}/${SKILLS_DIR}/${entry.name}`;
      requireName(entry.name, label);
      const folder = path.join(skillsDir, entry.name);
      const files = new Map<string, string>();
      for (const relative of walkFiles(folder)) {
        const content = fs.readFileSync(path.join(folder, relative), 'utf8');
        // Files are copied as text; a binary one would be damaged by that.
        if (content.includes('\u0000')) {
          invalid(
            `${label}/${toPosix(relative)}`,
            'is not a text file.',
            'sync copies text files only. Keep binary files out of the skill, or refer to them by path.'
          );
        }
        files.set(toPosix(relative), content);
      }
      if (!files.has(SKILL_FILE)) {
        invalid(
          label,
          `has no ${SKILL_FILE}.`,
          `A skill is a folder holding ${SKILL_FILE}. Add it, or remove the folder.`
        );
      }
      skills.set(entry.name, files);
    }
  }
  const commands = new Map<string, string>();
  const commandsDir = path.join(projectDir, COMMANDS_DIR);
  if (isDirectory(commandsDir)) {
    for (const entry of fs.readdirSync(commandsDir, {withFileTypes: true})) {
      if (!entry.isFile() || !entry.name.endsWith(COMMAND_EXTENSION)) continue;
      const name = entry.name.slice(0, -COMMAND_EXTENSION.length);
      const label = `${PROJECT_DIR}/${COMMANDS_DIR}/${entry.name}`;
      requireName(name, label);
      const source = fs.readFileSync(
        path.join(commandsDir, entry.name),
        'utf8'
      );
      // Parsed here so a broken command is reported whichever harnesses run.
      parseCommand(source, label);
      commands.set(name, source);
    }
  }
  return {skills, commands};
}

/** Every file sync should produce: repository-relative path → content. */
function plan(
  sources: Sources,
  harnesses: readonly HarnessId[],
  scope: InstallScope
): Map<string, string> {
  const files = new Map<string, string>();
  for (const harness of harnesses) {
    const targets = targetsOf(harness, scope);
    for (const [name, skillFiles] of sources.skills) {
      for (const [relative, content] of skillFiles) {
        files.set(`${targets.skills}/${name}/${relative}`, content);
      }
    }
    if (targets.command === null) continue;
    for (const [name, source] of sources.commands) {
      const label = `${PROJECT_DIR}/${COMMANDS_DIR}/${name}${COMMAND_EXTENSION}`;
      const target = targets.command(name, source, label);
      files.set(target.path, target.content);
    }
  }
  return files;
}

/**
 * Reads the lockfile. It is checked in and so arrives with a clone: its paths
 * are untrusted, and sync deletes what they name. One that is absolute or
 * climbs out of the repository is refused, never followed.
 */
function readLock(file: string, root: string): Record<string, string> {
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
        hint: 'Restore it from git. Deleting it makes sync treat every generated file as someone else’s.',
        cause: error,
      }
    );
  }
  const parsed = lockSchema.safeParse(json);
  if (!parsed.success) {
    invalid(
      label,
      'is not a sync lockfile.',
      'Restore it from git. It is written by `looprig sync`, never by hand.'
    );
  }
  for (const relative of Object.keys(parsed.data.files)) {
    if (
      path.isAbsolute(relative) ||
      relative.includes('\\') ||
      !isInside(root, path.join(root, relative))
    ) {
      invalid(
        label,
        `names "${relative}", which is not a path inside this repository.`,
        'sync would delete or overwrite that file. Restore the lockfile from git, or remove that entry; sync writes only repository-relative paths with forward slashes.'
      );
    }
  }
  return parsed.data.files;
}

function readTarget(root: string, relative: string): string | null {
  const file = path.join(root, relative);
  try {
    return fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : null;
  } catch {
    return null;
  }
}

/**
 * Removes the directories a deleted file leaves empty, from its own up to,
 * but not including, `stopAt`. Both are repository-relative.
 */
function pruneEmptyDirectories(
  root: string,
  relative: string,
  stopAt: string
): void {
  let directory = path.posix.dirname(relative);
  while (directory.startsWith(`${stopAt}/`)) {
    try {
      // Refuses a directory that still holds something, which ends the walk.
      fs.rmdirSync(path.join(root, directory));
    } catch {
      return;
    }
    directory = path.posix.dirname(directory);
  }
}

/**
 * Compares the harness layouts with their source and, unless `check` is set,
 * brings them into line.
 *
 * @param root The repository root (the parent of `.looprig`), or the home
 *     directory with `scope: 'user'`.
 * @throws LooprigError `E_INVALID_DEFINITION` for a source that cannot be
 *     used, and `E_SYNC_CONFLICT` when applying would overwrite or delete a
 *     file sync does not own. Nothing is written in either case.
 */
export function syncHarnesses(
  root: string,
  options: SyncOptions = {}
): SyncResult {
  const projectDir = options.sources ?? path.join(root, PROJECT_DIR);
  const lockFile = path.join(projectDir, LOCK_FILE);
  const sources = readSources(projectDir);
  const scope = options.scope ?? 'project';
  const wanted = plan(sources, options.harnesses ?? HARNESS_IDS, scope);
  // The directories this call answers for. A file anywhere else belongs to a
  // harness it was not asked about, and is neither checked nor removed. Asked
  // about every harness, it answers for everything the lockfile records.
  const skillDirs = [
    ...new Set(HARNESS_IDS.map(harness => targetsOf(harness, scope).skills)),
  ];
  const ownDirs =
    options.harnesses === undefined
      ? null
      : options.harnesses.flatMap(harness => {
          const targets = targetsOf(harness, scope);
          return targets.commands === null
            ? [targets.skills]
            : [targets.skills, targets.commands];
        });
  const inScope = (relative: string): boolean =>
    ownDirs === null ||
    ownDirs.some(directory => relative.startsWith(`${directory}/`));
  const lock = readLock(lockFile, root);
  // Every folder sync ever writes into, for any harness. The lockfile comes
  // with a clone, and sync removes what it names: a name anywhere else (a
  // source file, `.git/HEAD`) with the right hash beside it would be a file
  // of the person's deleted as a leftover.
  const everyDir = HARNESS_IDS.flatMap(harness => {
    const targets = targetsOf(harness, scope);
    return targets.commands === null
      ? [targets.skills]
      : [targets.skills, targets.commands];
  });
  for (const relative of Object.keys(lock)) {
    if (!everyDir.some(directory => relative.startsWith(`${directory}/`))) {
      invalid(
        `${PROJECT_DIR}/${LOCK_FILE}`,
        `names "${relative}", which is not in a folder sync writes skills or commands to.`,
        'sync would remove that file as a leftover. Restore the lockfile from git, or remove that entry.'
      );
    }
  }
  // Nor through a link: a skills folder that is really a link to somewhere
  // else (`.git/hooks`, a folder in the home directory) would have sync
  // write a repository's files there.
  for (const relative of wanted.keys()) {
    if (!isInside(root, path.join(root, relative))) {
      throw new LooprigError(
        `sync would write "${relative}" through a link that leads out of ${root}.`,
        {
          code: 'E_SYNC_CONFLICT',
          hint: 'A folder on the way to it is a link. Look at where it points and remove it: sync makes ordinary folders. If you did not put it there, treat the repository as tampered with. Nothing was written.',
        }
      );
    }
  }

  const entries: SyncEntry[] = [];
  for (const [relative, content] of wanted) {
    const onDisk = readTarget(root, relative);
    const recorded = Object.hasOwn(lock, relative) ? lock[relative] : undefined;
    let state: SyncState;
    if (onDisk === null) state = 'missing';
    else if (contentHash(onDisk) === contentHash(content)) state = 'current';
    else if (recorded === undefined) state = 'foreign';
    else state = contentHash(onDisk) === recorded ? 'stale' : 'edited';
    entries.push({path: relative, state});
  }
  for (const [relative, written] of Object.entries(lock)) {
    if (wanted.has(relative) || !inScope(relative)) continue;
    const onDisk = readTarget(root, relative);
    // A leftover that is already gone needs nothing but forgetting.
    if (onDisk === null) continue;
    entries.push({
      path: relative,
      state: contentHash(onDisk) === written ? 'orphan' : 'edited',
    });
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const summary = {
    entries,
    skills: [...sources.skills.keys()].sort(),
    commands: [...sources.commands.keys()].sort(),
  };
  const inSync = entries.every(entry => entry.state === 'current');
  if (options.check === true) return {...summary, inSync, applied: false};

  const conflicts = entries.filter(
    entry => entry.state === 'edited' || entry.state === 'foreign'
  );
  if (conflicts.length > 0 && options.force !== true) {
    throw new LooprigError(
      `sync would replace or remove ${conflicts.length} file(s) it does not own:\n${conflicts
        .map(entry => `  ${entry.path} (${entry.state})`)
        .join('\n')}`,
      {
        code: 'E_SYNC_CONFLICT',
        hint: 'A "foreign" file was not written by sync; an "edited" one was changed after sync wrote it. Move the change into .looprig/skills or .looprig/commands, or run sync with --force to replace them. Nothing was written.',
      }
    );
  }

  for (const [relative, content] of wanted) {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, content);
  }
  for (const entry of entries) {
    if (wanted.has(entry.path)) continue;
    fs.rmSync(path.join(root, entry.path), {force: true});
    // A removed skill would otherwise leave its empty folder in each layout.
    const skillDir = skillDirs.find(directory =>
      entry.path.startsWith(`${directory}/`)
    );
    if (skillDir !== undefined) {
      pruneEmptyDirectories(root, entry.path, skillDir);
    }
  }
  const recorded = new Map<string, string>();
  for (const [relative, hash] of Object.entries(lock)) {
    // Kept as recorded: another harness's file, which this call left alone.
    if (!inScope(relative)) {
      recorded.set(relative, hash);
    }
  }
  for (const [relative, content] of wanted) {
    recorded.set(relative, contentHash(content));
  }
  const files = Object.fromEntries(
    [...recorded].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  );
  // Written last: a lock that claims files which were never written would
  // make the next sync trust what it should not.
  if (recorded.size > 0 || fs.existsSync(lockFile)) {
    fs.writeFileSync(
      lockFile,
      `${JSON.stringify({version: 1, files}, null, 2)}\n`
    );
  }
  return {...summary, inSync: true, applied: !inSync};
}
