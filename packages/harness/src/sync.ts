import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {linkRefused, type Definitions} from '@lilcaddie/core';
import {
  HARNESS_IDS,
  LilCaddieError,
  NAME_PATTERN,
  PROJECT_DIR,
  assertNever,
  errorChain,
  isDirectory,
  isInside,
  lf,
  seenLine,
  realPathOf,
  sha256,
  stripBom,
  walkFiles,
  writeFileWhole,
  type HarnessId,
} from '@lilcaddie/shared';

import {type InstallScope} from './scope.js';

export const SKILLS_DIR = 'skills';
export const COMMANDS_DIR = 'commands';
export const SKILL_FILE = 'SKILL.md';
const LOCK_FILE = 'sync.lock.json';
const COMMAND_EXTENSION = '.md';
const ARGUMENTS_TOKEN = '$ARGUMENTS';

const lockSchema = z.strictObject({
  version: z.literal(1),
  files: z.record(z.string(), z.string()),
});

export const SYNC_STATES = [
  'current',
  'missing',
  'stale',
  'edited',
  'foreign',
  'orphan',
] as const;
export type SyncState = (typeof SYNC_STATES)[number];

export interface SyncEntry {
  readonly path: string;
  readonly state: SyncState;
}

export interface SyncResult {
  readonly entries: readonly SyncEntry[];
  readonly skills: readonly string[];
  readonly commands: readonly string[];
  readonly inSync: boolean;
  readonly applied: boolean;
}

export interface SyncOptions {
  readonly harnesses?: readonly HarnessId[];
  readonly check?: boolean;
  readonly force?: boolean;
  readonly scope?: InstallScope;
  readonly sources?: string;
  /** Skills and commands are taken from these, as they were read, and not from the disk. */
  readonly definitions?: Definitions;
}

function contentHash(content: string): string {
  return sha256(lf(content));
}

function invalid(label: string, problem: string, hint: string): never {
  throw new LilCaddieError(seenLine(`${label}: ${problem}`), {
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

function geminiCommand(description: string, prompt: string): string {
  const body = prompt
    .replaceAll(ARGUMENTS_TOKEN, '{{args}}')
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

function targetsOf(
  harness: HarnessId,
  scope: InstallScope
): {
  skills: string;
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
    case 'copilot':
      // Copilot CLI has no command files of its own: a skill is what it
      // offers as a slash command. It reads `.agents/skills` in a repository
      // and in the home directory, as Codex does.
      return {skills: '.agents/skills', commands: null, command: null};
    default:
      return assertNever(harness, 'harness');
  }
}

interface Sources {
  readonly skills: ReadonlyMap<string, ReadonlyMap<string, string>>;
  readonly commands: ReadonlyMap<string, string>;
}

/** What the two folders hold, unchecked: a skill's files by its folder's name, a command by its file's name. */
interface FoundSources {
  readonly skills: Map<string, Map<string, string>>;
  readonly commands: Map<string, string>;
}

function foundOnDisk(projectDir: string): FoundSources {
  const skills = new Map<string, Map<string, string>>();
  const skillsDir = path.join(projectDir, SKILLS_DIR);
  if (isDirectory(skillsDir)) {
    for (const entry of fs.readdirSync(skillsDir, {withFileTypes: true})) {
      if (!entry.isDirectory()) continue;
      const folder = path.join(skillsDir, entry.name);
      const files = new Map<string, string>();
      for (const relative of walkFiles(folder)) {
        files.set(
          relative,
          fs.readFileSync(path.join(folder, relative), 'utf8')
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
      commands.set(
        entry.name,
        fs.readFileSync(path.join(commandsDir, entry.name), 'utf8')
      );
    }
  }
  return {skills, commands};
}

/** Refuses a link among the sources: nothing behind it is read, so all that was written out of it would seem left over. */
function assertNoLinks(root: string, {links}: Definitions): void {
  const folders = [SKILLS_DIR, COMMANDS_DIR].map(
    folder => `${PROJECT_DIR}/${folder}`
  );
  const linked = links.find(link =>
    folders.some(folder => link === folder || link.startsWith(`${folder}/`))
  );
  if (linked === undefined) return;
  throw linkRefused(
    seenLine(linked),
    isDirectory(path.join(root, linked)) ? 'folder' : 'file'
  );
}

function foundInDefinitions(
  root: string,
  definitions: Definitions
): FoundSources {
  assertNoLinks(root, definitions);
  const skills = new Map<string, Map<string, string>>();
  const commands = new Map<string, string>();
  const unread = new Set(definitions.unread);
  for (const file of definitions.files) {
    const [top, folder, name = '', ...deeper] = file.split('/');
    if (top !== PROJECT_DIR) continue;
    const isOfSkill = folder === SKILLS_DIR && deeper.length > 0;
    const isCommand =
      folder === COMMANDS_DIR &&
      deeper.length === 0 &&
      name.endsWith(COMMAND_EXTENSION);
    if (!isOfSkill && !isCommand) continue;
    if (unread.has(file)) {
      invalid(
        file,
        'could not be read.',
        'Make the file readable or delete it, then run the command again.'
      );
    }
    const content = definitions.text(file);
    // A folder that is not looked into is listed too, and has no text.
    if (content === null) continue;
    if (isCommand) {
      commands.set(name, content);
      continue;
    }
    const files = skills.get(name) ?? new Map<string, string>();
    files.set(deeper.join('/'), content);
    skills.set(name, files);
  }
  return {skills, commands};
}

function readSources(found: FoundSources): Sources {
  for (const [name, files] of found.skills) {
    const label = `${PROJECT_DIR}/${SKILLS_DIR}/${name}`;
    requireName(name, label);
    for (const [relative, content] of files) {
      if (content.includes('\u0000')) {
        invalid(
          `${label}/${relative}`,
          'is not a text file.',
          'sync copies text files only. Keep binary files out of the skill, or refer to them by path.'
        );
      }
    }
    if (!files.has(SKILL_FILE)) {
      invalid(
        label,
        `has no ${SKILL_FILE}.`,
        `A skill is a folder holding ${SKILL_FILE}. Add it, or remove the folder.`
      );
    }
  }
  const commands = new Map<string, string>();
  for (const [file, source] of found.commands) {
    const name = file.slice(0, -COMMAND_EXTENSION.length);
    const label = `${PROJECT_DIR}/${COMMANDS_DIR}/${file}`;
    requireName(name, label);
    parseCommand(source, label);
    commands.set(name, source);
  }
  return {skills: found.skills, commands};
}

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

function readLock(file: string, root: string): Record<string, string> {
  if (!fs.existsSync(file)) return {};
  const label = `${PROJECT_DIR}/${LOCK_FILE}`;
  let json: unknown;
  try {
    json = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
  } catch (error) {
    throw new LilCaddieError(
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
      'Restore it from git. It is written by `lilcaddie sync`, never by hand.'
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

/** Whether a path leads into a folder of git's own, whose files decide what git runs. */
function leadsIntoGit(root: string, file: string): boolean {
  return path
    .relative(realPathOf(root, root), realPathOf(file, root))
    .split(path.sep)
    .some(part => part.toLowerCase() === '.git');
}

function readTarget(root: string, relative: string): string | null {
  const file = path.join(root, relative);
  try {
    return fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : null;
  } catch {
    return null;
  }
}

function pruneEmptyDirectories(
  root: string,
  relative: string,
  stopAt: string
): void {
  let directory = path.posix.dirname(relative);
  while (directory.startsWith(`${stopAt}/`)) {
    try {
      fs.rmdirSync(path.join(root, directory));
    } catch {
      return;
    }
    directory = path.posix.dirname(directory);
  }
}

export function syncHarnesses(
  root: string,
  options: SyncOptions = {}
): SyncResult {
  const projectDir = options.sources ?? path.join(root, PROJECT_DIR);
  const lockFile = path.join(projectDir, LOCK_FILE);
  const sources = readSources(
    options.definitions === undefined
      ? foundOnDisk(projectDir)
      : foundInDefinitions(root, options.definitions)
  );
  const scope = options.scope ?? 'project';
  const wanted = plan(sources, options.harnesses ?? HARNESS_IDS, scope);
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
  for (const relative of wanted.keys()) {
    const file = path.join(root, relative);
    const out = !isInside(root, file);
    if (out || leadsIntoGit(root, file)) {
      throw new LilCaddieError(
        `sync would write "${seenLine(relative)}" through a link that leads ${out ? 'out of' : 'into git’s own folder in'} ${root}.`,
        {
          code: 'E_SYNC_CONFLICT',
          hint: 'It, or a folder on the way to it, is a link. Look at where it points and remove it: sync makes ordinary folders. If you did not put it there, treat the repository as tampered with. Nothing was written.',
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
    throw new LilCaddieError(
      `sync would replace or remove ${conflicts.length} file(s) it does not own:\n${conflicts
        .map(entry => `  ${seenLine(entry.path)} (${entry.state})`)
        .join('\n')}`,
      {
        code: 'E_SYNC_CONFLICT',
        hint: 'A "foreign" file was not written by sync; an "edited" one was changed after sync wrote it. Move the change into .lilcaddie/skills or .lilcaddie/commands, or run sync with --force to replace them. Nothing was written.',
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
    const skillDir = skillDirs.find(directory =>
      entry.path.startsWith(`${directory}/`)
    );
    if (skillDir !== undefined) {
      pruneEmptyDirectories(root, entry.path, skillDir);
    }
  }
  const recorded = new Map<string, string>();
  for (const [relative, hash] of Object.entries(lock)) {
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
  if (recorded.size > 0 || fs.existsSync(lockFile)) {
    writeFileWhole(
      lockFile,
      `${JSON.stringify({version: 1, files}, null, 2)}\n`
    );
  }
  return {...summary, inSync: true, applied: !inSync};
}
