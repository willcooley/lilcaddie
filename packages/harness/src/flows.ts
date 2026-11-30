/**
 * Flows: ready-made bundles of loops, gates, skills, commands and artifact
 * templates that looprig can install into a project.
 *
 * A flow is a folder:
 *
 *   <flow>/
 *     flow.json                 name, description, variables
 *     loops/<name>.json         ┐
 *     gates/<name>.mjs          │ installed, at the same relative path,
 *     skills/<name>/SKILL.md    │ into the project's .looprig/
 *     commands/<name>.md        │
 *     artifacts/<name>.json     ┘
 *
 * looprig ships one, `feature`, in this package's `flows/` folder. A flow may
 * equally be a folder anywhere on disk, which is how a team shares its own.
 *
 * AFTER INSTALLING, THE FILES ARE THE PROJECT'S. A flow is a starting point,
 * not a dependency: nothing links back to it, and editing an installed file
 * is the intended way to customize it. Installing again therefore never
 * replaces a file that differs from the flow's, unless forced.
 *
 * FAILURE DIRECTION: closed, and all or nothing. Every problem is found
 * before the first file is written.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';

import {
  LooprigError,
  NAME_PATTERN,
  PROJECT_DIR,
  errorChain,
  isDirectory,
  lf,
  stripBom,
  toPosix,
  walkFiles,
} from '@looprig/shared';

import {findProgram} from './detect.js';

const MANIFEST = 'flow.json';
/** Files in a flow's folder that describe it and are not installed. */
const NOT_INSTALLED: ReadonlySet<string> = new Set([MANIFEST, 'README.md']);
/** A file of a flow that is code: a custom gate, or what one imports. */
const CODE_FILE = /\.[cm]?[jt]s$/;
/** The parts of a project a flow may write into. */
const FLOW_FOLDERS = ['loops', 'gates', 'skills', 'commands', 'artifacts'];

/**
 * What every skill and command looprig ships is named with: `looprig-<name>`.
 * They are written into a person's own harness folders, beside their skills
 * and commands and other tools', so a bare `feature` or `bug` would take a
 * name that is someone else's. The flow scripts apply the same prefix
 * (`scripts/flows/lib.cjs`), and `flows_generated.test.ts` holds them to it.
 */
export const SHIPPED_PREFIX = 'looprig-';

/** The slash command a harness runs a shipped command by: `/looprig-<name>`. */
export function shippedCommand(name: string): string {
  return `/${SHIPPED_PREFIX}${name}`;
}

/**
 * Shipped commands whose name changed with more than the prefix: the name
 * each had before, when it was `/loop-next` and so on.
 */
const RENAMED: Readonly<Record<string, string>> = {
  'looprig-next': 'loop-next',
  'looprig-status': 'loop-status',
  'looprig-audit': 'loop-audit',
  'looprig-create': 'loop-create',
};

/**
 * Where an earlier looprig installed a shipped file, before skills and
 * commands carried the prefix: `skills/looprig-feature-spec/SKILL.md` was
 * `skills/feature-spec/SKILL.md`. Null for a file that never moved.
 *
 * @param relative A path inside a project's `.looprig/`, forward slashes.
 */
export function earlierName(relative: string): string | null {
  const [folder, name, ...rest] = relative.split('/');
  if (
    (folder !== 'skills' && folder !== 'commands') ||
    name?.startsWith(SHIPPED_PREFIX) !== true
  ) {
    return null;
  }
  const extension = folder === 'commands' ? '.md' : '';
  const bare = name.slice(0, name.length - extension.length);
  // looprig's help was always called this.
  if (bare === `${SHIPPED_PREFIX}help`) return null;
  const before = RENAMED[bare] ?? bare.slice(SHIPPED_PREFIX.length);
  return [folder, `${before}${extension}`, ...rest].join('/');
}

/**
 * Where the built-in flows may be, relative to this file: beside the package
 * when it runs from its own files, or beside the file when everything has
 * been bundled into one.
 */
const FLOW_LOCATIONS = ['../flows', './flows'] as const;

const manifestSchema = z.strictObject({
  name: z.string().regex(NAME_PATTERN),
  description: z.string().min(1),
  /** Values substituted into the flow's files when it is installed. */
  variables: z
    .record(
      z.string().regex(/^[a-z][a-z0-9_]*$/),
      z.strictObject({description: z.string().min(1), default: z.string()})
    )
    .default({}),
  /**
   * Other folders whose files are installed with this flow, relative to the
   * flow's own folder. looprig's flows share their gates this way. A file the
   * flow has itself wins over an included one of the same path.
   */
  include: z.array(z.string().min(1)).default([]),
  /** What to tell the user to do once it is installed. */
  next: z.string().optional(),
});
export type FlowManifest = Readonly<z.infer<typeof manifestSchema>>;

export interface Flow {
  readonly manifest: FlowManifest;
  /** Absolute path of the flow's folder. */
  readonly directory: string;
  /** True for a flow that ships with looprig. */
  readonly builtIn: boolean;
}

export interface FlowInstall {
  readonly flow: FlowManifest;
  /** Files written, relative to the repository root. */
  readonly written: readonly string[];
  /** Files that were already exactly as the flow has them. */
  readonly unchanged: readonly string[];
  /** The value each variable took. */
  readonly variables: Readonly<Record<string, string>>;
  /**
   * Files an earlier looprig installed under a name without the prefix,
   * relative to the repository root. Removed when the install was forced;
   * otherwise still there, beside the new ones.
   */
  readonly earlier: readonly string[];
}

function invalid(label: string, problem: string, hint: string): never {
  throw new LooprigError(`${label}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

/** The folder of built-in flows, or null if this installation has none. */
export function builtInFlowsDir(): string | null {
  const found = FLOW_LOCATIONS.map(location =>
    fileURLToPath(new URL(location, import.meta.url))
  ).find(isDirectory);
  return found ?? null;
}

function readFlow(directory: string, builtIn: boolean): Flow {
  const label = path.join(directory, MANIFEST);
  let raw: unknown;
  try {
    raw = JSON.parse(stripBom(fs.readFileSync(label, 'utf8')));
  } catch (error) {
    invalid(
      label,
      `cannot be read as JSON (${errorChain(error)}).`,
      `A flow is a folder holding ${MANIFEST}: { "name": "...", "description": "..." }.`
    );
  }
  const parsed = manifestSchema.safeParse(raw);
  if (!parsed.success) {
    invalid(
      label,
      `is not a flow manifest.\n${z.prettifyError(parsed.error)}`,
      `${MANIFEST} is { "name": "my-flow", "description": "what it is for", "variables": { "test_command": { "description": "...", "default": "npm test" } } }.`
    );
  }
  return {manifest: parsed.data, directory, builtIn};
}

/** The flows that ship with looprig, by name. */
export function listFlows(): Flow[] {
  const directory = builtInFlowsDir();
  if (directory === null) return [];
  return fs
    .readdirSync(directory, {withFileTypes: true})
    .filter(
      entry =>
        entry.isDirectory() &&
        fs.existsSync(path.join(directory, entry.name, MANIFEST))
    )
    .map(entry => readFlow(path.join(directory, entry.name), true))
    .sort((a, b) => (a.manifest.name < b.manifest.name ? -1 : 1));
}

/**
 * Finds a flow by the name of a built-in one, or by the path of a folder.
 *
 * @param cwd What a relative path is relative to.
 * @throws LooprigError `E_NOT_FOUND`, naming the flows that do exist.
 */
export function findFlow(nameOrPath: string, cwd: string): Flow {
  const builtIn = listFlows().find(flow => flow.manifest.name === nameOrPath);
  if (builtIn !== undefined) return builtIn;
  const directory = path.resolve(cwd, nameOrPath);
  if (fs.existsSync(path.join(directory, MANIFEST))) {
    return readFlow(directory, false);
  }
  const known = listFlows()
    .map(flow => flow.manifest.name)
    .join(', ');
  throw new LooprigError(`There is no flow "${nameOrPath}".`, {
    code: 'E_NOT_FOUND',
    hint: `Built-in flows: ${known || '(none)'}. Or give the path of a folder that holds ${MANIFEST}.`,
  });
}

/** The token a variable is written as inside a flow's files. */
function tokenOf(variable: string): string {
  return `__${variable.toUpperCase()}__`;
}

/**
 * Installs a flow into a project's `.looprig/`.
 *
 * @param root The repository root.
 * @param options.variables Values for the flow's variables; the rest take
 *     their defaults.
 * @param options.force Replace files that differ from the flow's, and
 *     remove the files an earlier looprig installed for a built-in flow
 *     under its names before they carried the prefix.
 * @throws LooprigError `E_INVALID_INPUT` for a variable the flow does not
 *     have, `E_INVALID_DEFINITION` for a flow that holds something it may
 *     not install, and `E_SYNC_CONFLICT` when files already there differ.
 *     Nothing is written in any of those cases.
 */
export function installFlow(
  root: string,
  flow: Flow,
  options: {
    readonly variables?: Readonly<Record<string, string>>;
    readonly force?: boolean;
  } = {}
): FlowInstall {
  const declared = flow.manifest.variables;
  const given = options.variables ?? {};
  const unknown = Object.keys(given).filter(
    key => !Object.hasOwn(declared, key)
  );
  if (unknown.length > 0) {
    throw new LooprigError(
      `Flow "${flow.manifest.name}" has no variable ${unknown.map(key => `"${key}"`).join(', ')}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Its variables: ${Object.keys(declared).join(', ') || '(none)'}.`,
      }
    );
  }
  const variables: Record<string, string> = {};
  for (const [key, spec] of Object.entries(declared)) {
    variables[key] = Object.hasOwn(given, key)
      ? (given[key] ?? '')
      : spec.default;
  }

  // Included folders first, so the flow's own files replace theirs.
  const sources = [
    ...flow.manifest.include.map(included => {
      const directory = path.resolve(flow.directory, included);
      if (!isDirectory(directory)) {
        invalid(
          path.join(flow.directory, MANIFEST),
          `includes "${included}", which is not a folder (${directory}).`,
          'An include is a folder path relative to the flow, holding gates, skills, commands, loops or artifacts.'
        );
      }
      return directory;
    }),
    flow.directory,
  ];
  /** Target path relative to the repository root → content. */
  const planned = new Map<string, string>();
  for (const source of sources) {
    for (const relative of walkFiles(source)) {
      const posix = toPosix(relative);
      if (NOT_INSTALLED.has(posix)) continue;
      const [folder] = posix.split('/');
      if (folder === undefined || !FLOW_FOLDERS.includes(folder)) {
        invalid(
          path.join(source, relative),
          'is not something a flow can install.',
          `A flow holds ${MANIFEST} and the folders ${FLOW_FOLDERS.join(', ')}.`
        );
      }
      let content = lf(fs.readFileSync(path.join(source, relative), 'utf8'));
      if (content.includes('\u0000')) {
        invalid(
          path.join(source, relative),
          'is not a text file.',
          'A flow holds text files only.'
        );
      }
      for (const [key, value] of Object.entries(variables)) {
        // Inside JSON a value must be escaped as JSON. Inside code it is
        // escaped for a string literal of any kind, so a value stays a
        // value: without that, one holding a quote would end the string
        // it was put into and the rest would be run as the gate's code.
        // Elsewhere (a skill, a template) it is literal.
        const written = posix.endsWith('.json')
          ? JSON.stringify(value).slice(1, -1)
          : CODE_FILE.test(posix)
            ? JSON.stringify(value)
                .slice(1, -1)
                .replaceAll("'", "\\'")
                .replaceAll('`', '\\`')
                .replaceAll('${', '\\${')
            : value;
        content = content.replaceAll(tokenOf(key), written);
      }
      planned.set(`${PROJECT_DIR}/${posix}`, content);
    }
  }
  if (planned.size === 0) {
    invalid(
      flow.directory,
      'holds nothing to install.',
      `Add a loop: ${path.join(flow.directory, 'loops', `${flow.manifest.name}.json`)}.`
    );
  }

  const written: string[] = [];
  const unchanged: string[] = [];
  const conflicts: string[] = [];
  for (const [relative, content] of planned) {
    const file = path.join(root, relative);
    if (!fs.existsSync(file)) written.push(relative);
    else if (lf(fs.readFileSync(file, 'utf8')) === content)
      unchanged.push(relative);
    else if (options.force === true) written.push(relative);
    else conflicts.push(relative);
  }
  if (conflicts.length > 0) {
    throw new LooprigError(
      `Installing "${flow.manifest.name}" would replace ${conflicts.length} file(s) that differ from the flow's:\n${conflicts
        .map(file => `  ${file}`)
        .join('\n')}`,
      {
        code: 'E_SYNC_CONFLICT',
        hint: "They may hold your own changes. Keep them and do nothing, or pass --force to replace them with the flow's versions. Nothing was written.",
      }
    );
  }
  const earlier = earlierFiles(root, flow, [...planned.keys()]);
  for (const relative of written) {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, planned.get(relative) ?? '');
  }
  if (options.force === true) {
    for (const relative of earlier) {
      fs.rmSync(path.join(root, relative), {force: true});
      removeEmptyFolders(root, relative);
    }
  }
  return {flow: flow.manifest, written, unchanged, variables, earlier};
}

/**
 * The files of `flow` that an earlier looprig installed into this project
 * under their names before the prefix, and that are still there. Only
 * looprig's own flows ever had such names.
 *
 * @param planned The flow's files, as paths relative to the repository
 *     root; every file it holds when not given.
 */
function earlierFiles(
  root: string,
  flow: Flow,
  planned?: readonly string[]
): string[] {
  if (!flow.builtIn) return [];
  const paths =
    planned ??
    [
      ...flow.manifest.include.map(included =>
        path.resolve(flow.directory, included)
      ),
      flow.directory,
    ].flatMap(source =>
      isDirectory(source)
        ? walkFiles(source).map(
            relative => `${PROJECT_DIR}/${toPosix(relative)}`
          )
        : []
    );
  return [
    ...new Set(
      paths.flatMap(relative => {
        const before = earlierName(relative.slice(PROJECT_DIR.length + 1));
        return before === null ? [] : [`${PROJECT_DIR}/${before}`];
      })
    ),
  ]
    .filter(relative => fs.existsSync(path.join(root, relative)))
    .sort();
}

/**
 * Whether this project still holds `flow` as an earlier looprig installed
 * it, with its skills and commands under their names before the prefix.
 */
export function hasEarlierNames(root: string, flow: Flow): boolean {
  return earlierFiles(root, flow).length > 0;
}

/**
 * Removes the folders a removed file leaves empty, up to the folder of
 * skills or commands it was in.
 */
function removeEmptyFolders(root: string, relative: string): void {
  let folder = path.posix.dirname(relative);
  while (folder.split('/').length > 2) {
    try {
      // Refuses a folder that still holds something, which ends the walk.
      fs.rmdirSync(path.join(root, folder));
    } catch {
      return;
    }
    folder = path.posix.dirname(folder);
  }
}

/** A program a flow's gates will run that is not on this machine. */
export interface MissingProgram {
  /** The flow variable whose command names it. */
  readonly variable: string;
  readonly program: string;
}

/** Commands a shell runs itself, so there is no program to look for. */
const SHELL_BUILT_INS: ReadonlySet<string> = new Set([
  'cd',
  'echo',
  'exit',
  'false',
  'if',
  'set',
  'test',
  'true',
  'type',
]);

/** How a flow names a variable that holds a command a gate runs. */
const COMMAND_SUFFIX = '_command';

/** A flow's variables that hold security-scanner commands. */
export const SCANNER_VARIABLES: readonly string[] = [
  'sast_command',
  'sca_command',
  'secrets_command',
  'deps_command',
  'dast_command',
];

/**
 * Finds the programs a flow's commands start that are not installed here, so
 * a person learns it when they install the flow and not when a gate first
 * fails. Runs nothing: it looks for each command's first word on the PATH.
 *
 * @param variables The values a flow was installed with.
 * @param searchPath The PATH to search. Only tests pass it.
 * @param root The repository root, where gates run their commands: a
 *     command given as a relative path is looked for from there.
 */
export function missingPrograms(
  variables: Readonly<Record<string, string>>,
  searchPath?: string,
  root = '.'
): MissingProgram[] {
  return Object.entries(variables).flatMap(([variable, command]) => {
    // Only a variable that holds a command starts a program. A flow also
    // has variables that hold paths, such as where a report is written.
    if (!variable.endsWith(COMMAND_SUFFIX)) return [];
    const first = /^\s*(?:"([^"]+)"|(\S+))/.exec(command);
    const program = first?.[1] ?? first?.[2];
    if (program === undefined || SHELL_BUILT_INS.has(program)) return [];
    // A path is taken as given; only a bare name is looked up.
    if (/[\\/]/.test(program)) {
      return fs.existsSync(path.resolve(root, program))
        ? []
        : [{variable, program}];
    }
    return findProgram(program, {searchPath}) === null
      ? [{variable, program}]
      : [];
  });
}

/**
 * Starts a flow of the user's own in a project: one loop with three phases, a
 * skill for the first, and a command that starts it. Small on purpose: it is
 * there to be edited.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a name that cannot be a loop
 *     name, and `E_SYNC_CONFLICT` if any of its files already exists.
 */
export function scaffoldFlow(root: string, name: string): string[] {
  if (!NAME_PATTERN.test(name)) {
    throw new LooprigError(`"${name}" cannot be a flow name.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Use lower case, digits and hyphens, e.g. bugfix.',
    });
  }
  const loop = {
    $schema: '../schema/loop.schema.json',
    name,
    description: 'Describe what this flow is for.',
    phases: [
      {
        id: 'plan',
        title: 'Plan',
        skill: `${name}-plan`,
        instructions:
          'Say what you will do and how you will know it worked. Record the plan as evidence of kind `plan`.',
        gates: [{type: 'evidence', kind: 'plan'}],
      },
      {
        id: 'build',
        title: 'Build',
        instructions:
          'Do the work. Set `summary` to one sentence saying what changed.',
        outputs: {summary: {description: 'One sentence: what changed.'}},
      },
      {
        id: 'verify',
        title: 'Verify',
        instructions:
          'Show that it works. Replace the gate below with a command gate that runs your tests.',
        gates: [{type: 'evidence', kind: 'verification'}],
      },
    ],
  };
  const files = new Map<string, string>([
    [`${PROJECT_DIR}/loops/${name}.json`, `${JSON.stringify(loop, null, 2)}\n`],
    [
      `${PROJECT_DIR}/skills/${name}-plan/SKILL.md`,
      `---\nname: ${name}-plan\ndescription: "Use when a looprig ${name} run is in its plan phase."\n---\n\n# Plan\n\nSay how to do this phase well: the steps, what good looks like, and what\nto hand to the next phase. The agent reads this when the phase begins.\n`,
    ],
    [
      `${PROJECT_DIR}/commands/${name}.md`,
      `---\ndescription: "Start a ${name} run through looprig"\n---\nStart a looprig run of the \`${name}\` loop for: $ARGUMENTS\n\nCall \`loop_status\` first. If no run is live, call \`loop_start\` with loop\n\`${name}\` and that goal, then do each phase and call \`loop_advance\`.\n`,
    ],
  ]);
  const existing = [...files.keys()].filter(file =>
    fs.existsSync(path.join(root, file))
  );
  if (existing.length > 0) {
    throw new LooprigError(
      `A flow named "${name}" would replace: ${existing.join(', ')}.`,
      {
        code: 'E_SYNC_CONFLICT',
        hint: 'Choose another name, or edit those files directly. Nothing was written.',
      }
    );
  }
  for (const [relative, content] of files) {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, content);
  }
  return [...files.keys()];
}
