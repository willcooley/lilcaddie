import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

import {desc, eq} from 'drizzle-orm';

import {
  LilCaddieError,
  canonicalJson,
  compileGlob,
  hashTextFile,
  isInside,
  isLilCaddieError,
  realPathOf,
  sha256,
} from '@lilcaddie/shared';

import {readGraph, type Graph, type SourceFile} from '../architecture/graph.js';
import {brokenRules, namedRules} from '../architecture/rule_output.js';
import {
  RULE_COMMANDS,
  readPackRules,
  readRules,
  type Rule,
  type RuleCommand,
  type RulesFiles,
} from '../architecture/rules.js';
import {
  RULE_COMMAND_MINUTES,
  checkedRulesSchema,
  commandsPassed,
  type CheckedRules,
  type CommandProblem,
  type ProjectRules,
  type RuleCheck,
} from '../architecture/view.js';
import {packageFolders, refreshCodeMap} from '../codemap/codemap.js';
import {didRun, execCommand, type ExecResult} from '../loop/gates.js';
import {readDependencyNames, readScripts} from '../profile/manifests.js';
import {
  PACKAGE_MANAGERS,
  readProfile,
  type AppProfile,
  type PackageManager,
} from '../profile/profile.js';
import {readProjectPacks} from '../standards/project.js';
import type {Signoff} from '../standards/record.js';
import {parsePayload} from '../store/ledger.js';
import {events} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {assertAgreed, emit, type EngineContext} from './context.js';
import {signoffsInForce} from './standards.js';
import {INDEX_COMMAND} from './wording.js';

const COMMAND_TIMEOUT_MS = RULE_COMMAND_MINUTES * 60_000;
/** The most places a check records, past the first of each broken rule. */
const MAX_PLACES = 1_000;

const READ_CHUNK_BYTES = 64 * 1024;
/**
 * The largest file that is measured. For one over `MAX_PARSE_BYTES`, or one that took too long to parse, the index has no
 * hash of the content, so it is read at each request.
 */
const MAX_MEASURED_BYTES = 20_000_000;
/** As many as the code map indexes. */
const MAX_KEPT_LENGTHS = 50_000;
const NEWLINE = 0x0a;

export interface IndexedSource {
  readonly graph: Graph;
  readonly profile: AppProfile | null;
  /** What `packageFolders` gives. */
  readonly packageFolders: readonly string[] | null;
}

interface NodePackage {
  readonly dir: string;
  readonly manifest: string;
}

/** The packages in TypeScript or JavaScript, each with where its manifest is. */
function nodePackages(
  root: string,
  packages: AppProfile['packages']
): readonly NodePackage[] {
  return packages
    .filter(({ecosystem}) => ecosystem === 'node')
    .map(({dir, manifest}) => ({dir, manifest: path.join(root, manifest)}))
    .filter(({manifest}) => isInside(root, manifest));
}

/** The names of the dependencies that the manifests of packages in TypeScript or JavaScript list, without those that come from a folder. */
function dependenciesOf(
  root: string,
  packages: AppProfile['packages']
): string[] {
  const names = nodePackages(root, packages).flatMap(({manifest}) =>
    readDependencyNames(manifest)
  );
  return [...new Set(names)];
}

/**
 * The indexed source with the profile of the application, or null where it was
 * never indexed. Without `root` no manifest is read, and an import of a
 * dependency then counts as one that could lead anywhere.
 */
export function readSource(conn: Conn, root?: string): IndexedSource | null {
  const profile = readProfile(conn)?.profile ?? null;
  const packages = profile?.packages ?? [];
  const dependencies = root === undefined ? [] : dependenciesOf(root, packages);
  const graph = readGraph(conn, packages, dependencies);
  return graph === null
    ? null
    : {graph, profile, packageFolders: packageFolders(conn)};
}

export function requireSource(conn: Conn, root?: string): IndexedSource {
  const source = readSource(conn, root);
  if (source === null) {
    throw new LilCaddieError('The source has not been indexed yet.', {
      code: 'E_NOT_FOUND',
      hint: `Run \`${INDEX_COMMAND}\`, then try again.`,
    });
  }
  return source;
}

/**
 * One hash over the hashes the index keeps of files; it changes when one of them changes, comes or goes. For a file over
 * `MAX_PARSE_BYTES`, or one that took too long to parse, that hash is of its size and the time it was last written: it
 * also changes when such a file is written again with the same content.
 */
export function fingerprintOf(
  graph: Graph,
  files: Iterable<string> = graph.files.keys()
): string {
  return sha256(
    canonicalJson(
      [...new Set(files)]
        .sort()
        .map(file => [file, graph.files.get(file)?.sha256 ?? null])
    )
  );
}

/** The lengths of files in lines, by the hash of their content. */
const keptLengths = new Map<string, number>();

function keepLength(hash: string, lines: number): void {
  if (keptLengths.size >= MAX_KEPT_LENGTHS) {
    const [oldest] = keptLengths.keys();
    if (oldest !== undefined) keptLengths.delete(oldest);
  }
  keptLengths.set(hash, lines);
}

interface Measured {
  readonly lines: number;
  readonly sha256: string;
}

/** Reads a file a piece at a time, no further than the `size` it had, which one that is being written to may pass. */
function measure(absolute: string, size: number): Measured {
  const descriptor = fs.openSync(absolute, 'r');
  try {
    const hash = createHash('sha256');
    const chunk = Buffer.alloc(Math.min(size, READ_CHUNK_BYTES));
    let lines = 0;
    let last = NEWLINE;
    for (let left = size; left > 0;) {
      const wanted = Math.min(left, chunk.length);
      const count = fs.readSync(descriptor, chunk, 0, wanted, null);
      if (count === 0) break;
      const read = chunk.subarray(0, count);
      hash.update(read);
      let at = read.indexOf(NEWLINE);
      while (at !== -1) {
        lines += 1;
        at = read.indexOf(NEWLINE, at + 1);
      }
      last = read.at(-1) ?? last;
      left -= count;
    }
    return {
      lines: last === NEWLINE ? lines : lines + 1,
      sha256: hash.digest('hex'),
    };
  } finally {
    fs.closeSync(descriptor);
  }
}

/** What `measure` says of a file, or null for a link, for what is no file, and for one that is too large or cannot be read. */
function measuredFile(absolute: string): Measured | null {
  try {
    // Not followed where it is a link: a link could lead out of the repository.
    const stat = fs.lstatSync(absolute);
    if (!stat.isFile() || stat.size > MAX_MEASURED_BYTES) return null;
    return measure(absolute, stat.size);
  } catch {
    // Gone or locked since it was listed: the caller is told it could not be measured.
    return null;
  }
}

function lengthOf(root: string, file: SourceFile): number | null {
  const kept = keptLengths.get(file.sha256);
  if (kept !== undefined) return kept;
  const measured = measuredFile(path.join(root, file.path));
  if (measured === null) return null;
  if (measured.sha256 === file.sha256) keepLength(file.sha256, measured.lines);
  return measured.lines;
}

/** How many lines each file has on disk, by its path, without those that cannot be measured. */
export function lengthsOf(
  root: string,
  files: readonly SourceFile[]
): ReadonlyMap<string, number> {
  const lines = new Map<string, number>();
  const insideRoot = new Map<string, boolean>();
  for (const file of files) {
    const folder = path.dirname(path.join(root, file.path));
    const inside =
      insideRoot.get(folder) ?? (folder === root || isInside(root, folder));
    insideRoot.set(folder, inside);
    const length = inside ? lengthOf(root, file) : null;
    if (length !== null) lines.set(file.path, length);
  }
  return lines;
}

interface PackApprovals {
  readonly signoffs: readonly Signoff[];
  /** The packs whose approvals are not taken for a person's, each with why. */
  readonly unread: RulesFiles['unread'];
}

/** The approvals of rule packs. They are asked for, which starts git, only where there is a pack to approve. */
function packApprovals(
  ctx: EngineContext,
  documents: ReturnType<typeof readProjectPacks>
): PackApprovals {
  const packs = documents.filter(({ok}) => ok);
  if (packs.length === 0) return {signoffs: [], unread: []};
  try {
    return {signoffs: signoffsInForce(ctx), unread: []};
  } catch (error) {
    // Only the packs need approvals, so the other rules are still given, and the reader is told why these are not.
    if (!isLilCaddieError(error, 'E_UNTRUSTED_SOURCE')) throw error;
    const {message: problem} = error;
    return {
      signoffs: [],
      unread: packs.map(({path: file}) => ({file, problem})),
    };
  }
}

/** The rules of the project's files with those of its rule packs, and the files whose rules are not among them. */
export function projectRules(ctx: EngineContext): ProjectRules {
  const written = readRules(ctx.root);
  const documents = readProjectPacks(ctx.root);
  const {signoffs, unread} = packApprovals(ctx, documents);
  const packs = readPackRules(ctx.root, signoffs, documents);
  return {
    ...written,
    unread: [...written.unread, ...packs.unread, ...unread],
    packRules: packs.rules,
  };
}

type BrokenPlace = CheckedRules['broken'][number];
type RecordedCommand = CheckedRules['commands'][number];

/** The places to record: the first of each broken rule, then as many others as there is room for. */
function boundedPlaces(all: readonly BrokenPlace[]): BrokenPlace[] {
  const seen = new Set<string>();
  const first: BrokenPlace[] = [];
  const others: BrokenPlace[] = [];
  for (const place of all) {
    (seen.has(place.rule) ? others : first).push(place);
    seen.add(place.rule);
  }
  return [...first, ...others.slice(0, Math.max(0, MAX_PLACES - first.length))];
}

type EnforcedRules = ReadonlyArray<Pick<Rule, 'enforcedBy' | 'tools'>>;

/** The scripts of a package by their names. */
type Scripts = ReadonlyMap<string, string>;

const ROOT_FOLDER = '.';
const NODE_MANIFEST = 'package.json';
/** What may stand between a package manager and the name of a script. */
const RUN_WORDS: ReadonlySet<string> = new Set(['run', 'run-script']);
/** The programs that run the scripts of the packages, by the names of those scripts. */
const TASK_RUNNERS = ['lerna', 'nx', 'turbo'] as const;
/** The options with which a package manager does. */
const IN_EACH_PACKAGE: Readonly<Record<string, readonly string[]>> = {
  npm: ['--workspaces', '-ws'],
  pnpm: ['--recursive', '-r'],
};
/** Ends one of several commands on a line. */
const COMMAND_END = /[;&|\n]+/;
/** Parts the words of a command, and a name from its option, as in `--target=lint`. */
const BETWEEN_WORDS = /[\s=,"']+/;

function handsOn(words: readonly string[]): boolean {
  return (
    TASK_RUNNERS.some(runner => words.includes(runner)) ||
    Object.entries(IN_EACH_PACKAGE).some(
      ([manager, options]) =>
        words.includes(manager) &&
        options.some(option => words.includes(option))
    )
  );
}

/** The name after a package manager, which is that of a script where the package has one of that name. */
function scriptAfterManager(words: readonly string[]): string | undefined {
  const manager = words.findIndex(word =>
    (PACKAGE_MANAGERS as readonly string[]).includes(word)
  );
  return manager === -1
    ? undefined
    : words
        .slice(manager + 1)
        .find(word => !word.startsWith('-') && !RUN_WORDS.has(word));
}

/** The scripts that a command leads to, by the package they are of. */
type Followed = ReadonlyMap<Scripts, Scripts>;

/** The names of scripts that a text leads to from a package, each with the package it is looked for in. */
type LeadsTo = (
  text: string,
  home: Scripts
) => Iterable<readonly [Scripts, string]>;

/** Each script that a command of the root leads to, and those that they lead to in turn. */
function follow(run: string, rootScripts: Scripts, leadsTo: LeadsTo): Followed {
  const followed = new Map<Scripts, Map<string, string>>();
  const ahead: Array<{readonly text: string; readonly home: Scripts}> = [
    {text: run, home: rootScripts},
  ];
  // It grows while it is read; no script is followed twice, so it ends.
  for (const {text, home} of ahead) {
    for (const [scripts, name] of leadsTo(text, home)) {
      const script = scripts.get(name);
      const texts = followed.get(scripts) ?? new Map<string, string>();
      if (script === undefined || texts.has(name)) continue;
      followed.set(scripts, texts.set(name, script));
      ahead.push({text: script, home: scripts});
    }
  }
  return followed;
}

/** The texts of all that a command leads to. */
interface AllThatRuns {
  /** The command itself, and each script of the root. */
  readonly ofRoot: readonly string[];
  /** The scripts of each package that has one of those it hands on to. */
  readonly ofPackages: ReadonlyArray<readonly string[]>;
}

/**
 * A command with each script it leads to: one it runs by name, and where it hands on to the packages, those of the
 * packages that it names.
 */
function allThatRuns(
  run: string,
  rootScripts: Scripts,
  ofPackages: readonly Scripts[]
): AllThatRuns {
  const followed = follow(run, rootScripts, function* (text, home) {
    for (const command of text.split(COMMAND_END)) {
      const words = command.split(BETWEEN_WORDS);
      if (handsOn(words)) {
        for (const scripts of ofPackages) {
          for (const word of words) yield [scripts, word];
        }
      } else {
        const name = scriptAfterManager(words);
        if (name !== undefined) yield [home, name];
      }
    }
  });
  const textsOf = (home: Scripts): readonly string[] => [
    ...(followed.get(home)?.values() ?? []),
  ];
  return {
    ofRoot: [run, ...textsOf(rootScripts)],
    ofPackages: ofPackages.map(textsOf).filter(texts => texts.length > 0),
  };
}

/** The programs that run scripts or tasks by their names. */
const RUNNERS = [
  ...PACKAGE_MANAGERS,
  ...TASK_RUNNERS,
  'lage',
  'wsrun',
  'wireit',
  'run-s',
  'run-p',
  'npm-run-all',
  'concurrently',
];
/** Finds one of them however it is written, as in `turbo@2`, `.bin/turbo` and `turbo.cmd`. */
const NAMES_RUNNER = new RegExp(
  String.raw`(?<![\w.-])(?:${RUNNERS.join('|')})(?![\w-])`,
  'i'
);
const CHANGES_FOLDER = /(?<![\w./-])(?:cd|pushd|chdir)(?![\w-])/i;
/** The scripts that a package manager starts without `run`. Any other name may be a command of its own, as in `npm ci`. */
const STARTED_WITHOUT_RUN = ['test', 'start'];
/** The package managers that do: `bun test` is a command of bun. */
const START_WITHOUT_RUN: readonly PackageManager[] = ['npm', 'pnpm', 'yarn'];
const BEFORE_SCRIPT = [
  String.raw`(?:${PACKAGE_MANAGERS.join('|')})\s+(?:${[...RUN_WORDS].join('|')})\s+`,
  String.raw`node\s+--run\s+`,
  String.raw`(?:${START_WITHOUT_RUN.join('|')})\s+(?=(?:${STARTED_WITHOUT_RUN.join('|')})(?:\s|$))`,
];
/** A command that starts one script and does nothing else, with what it hands to that script. */
const STARTS_ONE = new RegExp(
  String.raw`^(?:${BEFORE_SCRIPT.join('|')})(?<script>\S+)(?:\s+--(?:\s+(?<handedOn>.*))?)?$`
);
/** The shell takes these away, wherever in a word they stand. */
const QUOTES = /["'`]/g;
/** What stands before or after a name that is only a part of a path, a file or an option. */
const PART_BEFORE = /[\w./-]/;
const PART_AFTER = /^(?:[\w/-]|\.\w)/;
/** Begins what the shell or a runner puts something else in place of. A bracket that opens a word only groups commands. */
const PATTERN_START = /[!+@]\(|(?!^)\(|[*?[{$%^]/;
/** Each place in a word where a name can begin: its start, and after a package or a program, as in `api:lint`. */
const NAME_START = /(?<=^|[:#])/g;

function mentions(command: string, name: string): boolean {
  let at = command.indexOf(name);
  while (at !== -1) {
    const end = at + name.length;
    if (
      !PART_BEFORE.test(command.charAt(at - 1)) &&
      !PART_AFTER.test(command.slice(end, end + 2))
    ) {
      return true;
    }
    at = command.indexOf(name, at + 1);
  }
  return false;
}

/** The beginnings of names that the patterns in a command leave open. */
function openNames(command: string): string[] {
  return command.split(BETWEEN_WORDS).flatMap(word => {
    const at = word.search(PATTERN_START);
    if (at === -1) return [];
    const start = word.slice(0, at);
    return [...start.matchAll(NAME_START)].map(({index}) => start.slice(index));
  });
}

/** Whether a command can start none of the scripts with these names. */
function startsNone(command: string, names: readonly string[]): boolean {
  if (NAMES_RUNNER.test(command)) return false;
  const open = openNames(command);
  return !names.some(
    name =>
      mentions(command, name) || open.some(start => name.startsWith(start))
  );
}

/** The commands in a text, as the shell sees their words. */
function commandsIn(text: string): readonly string[] {
  return text.replace(QUOTES, '').split(COMMAND_END);
}

/** The scripts of its own package that a text starts, or null where it may start any script of any package. */
function scriptsStarted(
  text: string,
  home: Scripts,
  names: readonly string[]
): readonly string[] | null {
  const commands = commandsIn(text);
  if (commands.some(command => CHANGES_FOLDER.test(command))) return null;
  const started: string[] = [];
  for (const command of commands) {
    const {script, handedOn = ''} =
      STARTS_ONE.exec(command.trim())?.groups ?? {};
    const receiver = script === undefined ? undefined : home.get(script);
    if (script !== undefined && receiver !== undefined) {
      // What is handed on can change what a runner in the script starts, as `--workspaces` does for npm.
      const together =
        handedOn === '' ? [] : [handedOn, ...commandsIn(receiver)];
      if (!together.every(part => startsNone(part, names))) return null;
      started.push(script);
    } else if (!startsNone(command, names)) {
      return null;
    }
  }
  return started;
}

/** The scripts of packages, each package by its folder. */
type ScriptsByFolder = ReadonlyMap<string, Scripts>;

/**
 * The scripts that a command of the root may rest on: those it is known to start, with the ones that run before and
 * after them, or every script of every package. A result that is marked as out of date too often is a small loss; one
 * that is shown as current too long is untrue.
 */
function scriptsBeneath(run: string, every: ScriptsByFolder): ScriptsByFolder {
  const rootScripts: Scripts = every.get(ROOT_FOLDER) ?? new Map();
  const names = [
    ...new Set([...every.values()].flatMap(scripts => [...scripts.keys()])),
  ]
    .map(name => name.replace(QUOTES, ''))
    .filter(name => name !== '');
  const followed = new Map<string, string>();
  const ahead = [run];
  // It grows while it is read; no script is followed twice, so it ends.
  for (const text of ahead) {
    const started = scriptsStarted(text, rootScripts, names);
    if (started === null) return every;
    for (const name of started.flatMap(one => [
      `pre${one}`,
      one,
      `post${one}`,
    ])) {
      const script = rootScripts.get(name);
      if (script === undefined || followed.has(name)) continue;
      followed.set(name, script);
      ahead.push(script);
    }
  }
  return new Map([[ROOT_FOLDER, followed]]);
}

/** Whether a command names a tool as a word of its own, and not as a part of a path or of another name. */
function namesTool(text: string, tool: string): boolean {
  // The tool is one of a fixed list, and nothing in the pattern repeats.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  return new RegExp(String.raw`(?<![\w.-])${tool}(?![\w/-]|\.\w)`, 'i').test(
    text
  );
}

/** Whether the root runs a tool, or else every package that the command hands on to: one that does not is not checked by it. */
function runsTool({ofRoot, ofPackages}: AllThatRuns, tool: string): boolean {
  const named = (texts: readonly string[]): boolean =>
    texts.some(text => namesTool(text, tool));
  return named(ofRoot) || (ofPackages.length > 0 && ofPackages.every(named));
}

interface RuleCommandToRun {
  readonly kind: RuleCommand;
  readonly run: string;
  /** The scripts it may rest on by their names, for the folder of each package that has one. */
  readonly scripts: ReadonlyArray<
    readonly [string, ReadonlyArray<readonly [string, string]>]
  >;
  /** The tools that rules name for it and that were not seen among what it runs. Absent where no rule names one. */
  readonly unseen?: string[];
}

/** The packages whose scripts a command may start: those the last refresh found, or where that is not known the profile's. */
function packagesFound(
  root: string,
  folders: readonly string[] | null,
  members: readonly NodePackage[]
): readonly NodePackage[] {
  const known = new Set(members.map(({manifest}) => manifest));
  return (
    folders
      ?.map(dir => ({dir, manifest: path.join(root, dir, NODE_MANIFEST)}))
      .filter(
        ({manifest}) => known.has(manifest) || isInside(root, manifest)
      ) ?? members
  );
}

function commandsFor(
  root: string,
  rules: EnforcedRules,
  {profile, packageFolders: folders}: Omit<IndexedSource, 'graph'>
): readonly RuleCommandToRun[] {
  const named = new Set(rules.flatMap(rule => rule.enforcedBy));
  const tools = rules.flatMap(rule => rule.tools ?? []);
  const members = nodePackages(root, profile?.packages ?? []);
  const kept = new Map<string, Scripts>();
  const scriptsOf = ({manifest}: NodePackage): Scripts => {
    const scripts = kept.get(manifest) ?? readScripts(manifest);
    kept.set(manifest, scripts);
    return scripts;
  };
  const [rootScripts = new Map()] = members
    .filter(({dir}) => dir === ROOT_FOLDER)
    .map(scriptsOf);
  const ofPackages = members
    .filter(({dir}) => dir !== ROOT_FOLDER)
    .map(scriptsOf);
  // One without scripts is left out, so that a manifest that is gone counts the same before and after the next refresh.
  const every: ScriptsByFolder = new Map(
    packagesFound(root, folders, members)
      .map(one => [one.dir, scriptsOf(one)] as const)
      .filter(([, scripts]) => scripts.size > 0)
      .sort(([one], [other]) => (one < other ? -1 : 1))
  );
  const restsOn = (run: string): RuleCommandToRun['scripts'] =>
    [...scriptsBeneath(run, every)].map(([dir, scripts]) => [
      dir,
      [...scripts],
    ]);
  const unseenBy = (
    kind: RuleCommand,
    run: string
  ): Pick<RuleCommandToRun, 'unseen'> => {
    const wanted = tools
      .filter(({command}) => command === kind)
      .map(({name}) => name);
    if (wanted.length === 0) return {};
    const runs = allThatRuns(run, rootScripts, ofPackages);
    const unseen = [...new Set(wanted)]
      .filter(tool => !runsTool(runs, tool))
      .sort();
    return {unseen};
  };
  return RULE_COMMANDS.filter(kind => named.has(kind)).flatMap(kind =>
    (profile?.commands ?? [])
      .filter(({purpose}) => purpose === kind)
      .map(({run}) => ({
        kind,
        run,
        scripts: restsOn(run),
        ...unseenBy(kind, run),
      }))
  );
}

/** The files in which linters and type checkers are configured. What one of them extends elsewhere is not followed. */
const TOOL_CONFIGURATIONS = [
  'eslint.config.*',
  '.eslintrc*',
  '.oxlintrc.json',
  'biome.json',
  'biome.jsonc',
  'tsconfig*.json',
  'jsconfig.json',
  'deno.json',
  'deno.jsonc',
  'pyproject.toml',
  'setup.cfg',
  'ruff.toml',
  '.ruff.toml',
  '.flake8',
  '.pylintrc',
  'mypy.ini',
  '.mypy.ini',
  'pyrightconfig.json',
  '.golangci.*',
  'clippy.toml',
  '.clippy.toml',
  '.rubocop.yml',
  '.stylelintrc*',
  'checkstyle.xml',
  'detekt.yml',
  '.editorconfig',
].map(name => compileGlob(name));

/** The hash of a configuration, read where a link inside the repository leads; null for one that cannot be read. */
function configurationHash(root: string, absolute: string): string | null {
  return isInside(root, absolute)
    ? (measuredFile(realPathOf(absolute, root))?.sha256 ?? null)
    : null;
}

type ConfigurationHashes = ReadonlyArray<readonly [string, string | null]>;

/** The configurations of tools in a folder by their names, or null where the folder cannot be listed. */
function configurationsIn(
  root: string,
  dir: string
): ConfigurationHashes | null {
  const folder = path.join(root, dir);
  let names: string[];
  try {
    names = fs.readdirSync(folder);
  } catch {
    // Gone since it was indexed: null is told apart from a folder that holds none.
    return null;
  }
  return names
    .filter(name => TOOL_CONFIGURATIONS.some(known => known.test(name)))
    .sort()
    .map(name => [name, configurationHash(root, path.join(folder, name))]);
}

/** The configurations of tools in the root and in the folder of each package in TypeScript or JavaScript. */
function toolConfigurations(
  root: string,
  profile: AppProfile | null
): ReadonlyArray<readonly [string, ConfigurationHashes | null]> {
  const folders = nodePackages(root, profile?.packages ?? []).map(
    ({dir}) => dir
  );
  return [...new Set([ROOT_FOLDER, ...folders])]
    .sort()
    .map(dir => [dir, configurationsIn(root, dir)]);
}

/**
 * The fingerprint of all that the result of a rule check rests on: it changes with the source, a rules file, a
 * command, a script it may rest on or the configuration of a tool.
 */
export function checkFingerprint(
  root: string,
  {graph, ...indexed}: IndexedSource,
  {files, rules}: Pick<RulesFiles, 'files'> & {readonly rules: EnforcedRules}
): string {
  return sha256(
    canonicalJson({
      source: fingerprintOf(graph),
      rulesFiles: files.map(file => [
        file,
        hashTextFile(path.join(root, file)),
      ]),
      commands: commandsFor(root, rules, indexed),
      configurations: toolConfigurations(root, indexed.profile),
    })
  );
}

function problemOf(result: ExecResult): CommandProblem | null {
  if (!didRun(result)) return 'not-run';
  if (result.timedOut) return 'timed-out';
  return result.cut === true ? 'cut' : null;
}

/**
 * Runs the project's own commands that its rules name as what enforces them,
 * one after the other, and records what they found. Where nobody has agreed to
 * run them it refuses before anything is read, run or recorded.
 */
export async function checkRules(ctx: EngineContext): Promise<RuleCheck> {
  await assertAgreed(ctx);
  await refreshCodeMap(ctx);
  const indexed = requireSource(ctx.store.db, ctx.root);
  const {graph, profile} = indexed;
  const written = readRules(ctx.root);
  const {rules} = written;
  const known = {
    root: ctx.root,
    rules: new Set(rules.map(rule => rule.id)),
    files: new Set(graph.files.keys()),
    packages: profile?.packages ?? [],
  };
  const source = checkFingerprint(ctx.root, indexed, written);

  const commands: RecordedCommand[] = [];
  const found: BrokenPlace[] = [];
  for (const {kind, run, unseen} of commandsFor(ctx.root, rules, indexed)) {
    const result = await execCommand(ctx.root, run, {
      timeoutMs: COMMAND_TIMEOUT_MS,
      projectCommand: true,
    });
    const {code} = result;
    const problem = problemOf(result);
    commands.push({
      kind,
      run,
      code,
      ...(problem === null ? {} : {problem}),
      named: [...namedRules(result.output, known.rules, rules)],
      ...(unseen === undefined ? {} : {unseen}),
    });
    const failed = code !== 0;
    for (const place of brokenRules(result.output, {...known, failed})) {
      found.push({...place, by: kind});
    }
  }

  const broken = new Set(found.map(place => place.rule));
  const checkedCommands = commands.map(
    ({named = [], ...command}): RecordedCommand => {
      const unplaced = named.filter(id => !broken.has(id));
      return unplaced.length === 0 ? command : {...command, named: unplaced};
    }
  );
  const named = new Set(checkedCommands.flatMap(one => one.named ?? []));
  const toolsSeen = ({tools = []}: Rule): boolean =>
    tools.every(({command, name}) =>
      commands.some(
        one => one.kind === command && one.unseen?.includes(name) === false
      )
    );
  const met = rules
    .filter(
      rule =>
        !rule.partly &&
        toolsSeen(rule) &&
        commandsPassed(rule, commands) &&
        !broken.has(rule.id) &&
        !named.has(rule.id)
    )
    .map(({id}) => id);
  const checked: CheckedRules = {
    commands: checkedCommands,
    broken: boundedPlaces(found),
    met: [...new Set(met)],
    ...(named.size === 0 ? {} : {named: [...named]}),
    source,
  };
  const event = ctx.store.write(tx =>
    emit(ctx, tx, 'rules.checked', {...checked})
  );
  return {
    at: event.createdAt,
    commands: checked.commands.map(({kind, run, code, problem}) => ({
      kind,
      run,
      code,
      ...(problem === undefined ? {} : {problem}),
    })),
    broken: checked.broken.map(({rule, file, line}) => ({rule, file, line})),
    met: checked.met,
  };
}

/** What the newest rule check recorded, or null where none has run. */
export function lastRuleCheck(
  conn: Conn
): (CheckedRules & {readonly at: string}) | null {
  const last = conn
    .select({payload: events.payload, at: events.createdAt})
    .from(events)
    .where(eq(events.kind, 'rules.checked'))
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  if (last === undefined) return null;
  const checked = checkedRulesSchema.safeParse(parsePayload(last.payload));
  if (!checked.success) {
    throw new LilCaddieError(
      `What the rule check of ${last.at} found cannot be read from the ledger.`,
      {
        code: 'E_INVARIANT',
        hint: 'Check the rules again with `lilcaddie map check`: the newest check is the one that counts.',
      }
    );
  }
  return {...checked.data, at: last.at};
}
