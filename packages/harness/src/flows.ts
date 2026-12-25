import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';

import {
  LilCaddieError,
  NAME_PATTERN,
  PROJECT_DIR,
  errorChain,
  isDirectory,
  lf,
  linkOnTheWay,
  stripBom,
  toPosix,
  walkFiles,
} from '@lilcaddie/shared';

import {findProgram} from './detect.js';

const MANIFEST = 'flow.json';
const NOT_INSTALLED: ReadonlySet<string> = new Set([MANIFEST, 'README.md']);
const CODE_FILE = /\.[cm]?[jt]s$/;
const FLOW_FOLDERS = ['loops', 'gates', 'skills', 'commands', 'artifacts'];

export const SHIPPED_PREFIX = 'lilcaddie-';

export function shippedCommand(name: string): string {
  return `/${SHIPPED_PREFIX}${name}`;
}

const RENAMED: Readonly<Record<string, string>> = {
  'lilcaddie-next': 'loop-next',
  'lilcaddie-status': 'loop-status',
  'lilcaddie-audit': 'loop-audit',
  'lilcaddie-create': 'loop-create',
};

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
  if (bare === `${SHIPPED_PREFIX}help`) return null;
  const before = RENAMED[bare] ?? bare.slice(SHIPPED_PREFIX.length);
  return [folder, `${before}${extension}`, ...rest].join('/');
}

const FLOW_LOCATIONS = ['../flows', './flows'] as const;

const manifestSchema = z.strictObject({
  name: z.string().regex(NAME_PATTERN),
  description: z.string().min(1),
  variables: z
    .record(
      z.string().regex(/^[a-z][a-z0-9_]*$/),
      z.strictObject({description: z.string().min(1), default: z.string()})
    )
    .default({}),
  include: z.array(z.string().min(1)).default([]),
  next: z.string().optional(),
});
export type FlowManifest = Readonly<z.infer<typeof manifestSchema>>;

export interface Flow {
  readonly manifest: FlowManifest;
  readonly directory: string;
  readonly builtIn: boolean;
}

export interface FlowInstall {
  readonly flow: FlowManifest;
  readonly written: readonly string[];
  readonly unchanged: readonly string[];
  readonly variables: Readonly<Record<string, string>>;
  readonly earlier: readonly string[];
}

function invalid(label: string, problem: string, hint: string): never {
  throw new LilCaddieError(`${label}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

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
  throw new LilCaddieError(`There is no flow "${nameOrPath}".`, {
    code: 'E_NOT_FOUND',
    hint: `Built-in flows: ${known || '(none)'}. Or give the path of a folder that holds ${MANIFEST}.`,
  });
}

function tokenOf(variable: string): string {
  return `__${variable.toUpperCase()}__`;
}

/** Refuses to write or remove a file behind a link below the project's folder; that folder may be a link itself. */
function assertNoLinks(root: string, files: Iterable<string>): void {
  for (const file of files) {
    const link = linkOnTheWay(
      path.join(root, PROJECT_DIR),
      path.posix.relative(PROJECT_DIR, file)
    );
    if (link === null) continue;
    throw new LilCaddieError(
      `${PROJECT_DIR}/${toPosix(link)} is a link, so no flow is written there: it would be written to where the link leads.`,
      {
        code: 'E_SYNC_CONFLICT',
        hint: 'Look at where it points and remove it: lilcaddie makes ordinary files and folders. If you did not put it there, treat the repository as tampered with. Nothing was written.',
      }
    );
  }
}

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
    throw new LilCaddieError(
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
        const written = posix.endsWith('.json')
          ? JSON.stringify(value).slice(1, -1)
          : CODE_FILE.test(posix)
            ? JSON.stringify(value)
                .slice(1, -1)
                .replaceAll("'", "\\'")
                .replaceAll('`', '\\`')
                .replaceAll('${', '\\${')
            : value;
        // A function, so that `$&` and the like in a value are written as they are and not read as a pattern.
        content = content.replaceAll(tokenOf(key), () => written);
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

  assertNoLinks(root, planned.keys());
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
    throw new LilCaddieError(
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
  if (options.force === true) assertNoLinks(root, earlier);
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

export function hasEarlierNames(root: string, flow: Flow): boolean {
  return earlierFiles(root, flow).length > 0;
}

function removeEmptyFolders(root: string, relative: string): void {
  let folder = path.posix.dirname(relative);
  while (folder.split('/').length > 2) {
    try {
      fs.rmdirSync(path.join(root, folder));
    } catch {
      return;
    }
    folder = path.posix.dirname(folder);
  }
}

export interface MissingProgram {
  readonly variable: string;
  readonly program: string;
}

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

const COMMAND_SUFFIX = '_command';

export const SCANNER_VARIABLES: readonly string[] = [
  'sast_command',
  'sca_command',
  'secrets_command',
  'deps_command',
  'dast_command',
];

// A command that begins with a placeholder is started by whatever fills it in.
const PLACEHOLDER = /^\{[a-z]+\}$/;

export function missingPrograms(
  variables: Readonly<Record<string, string>>,
  searchPath?: string,
  root = '.'
): MissingProgram[] {
  return Object.entries(variables).flatMap(([variable, command]) => {
    if (!variable.endsWith(COMMAND_SUFFIX)) return [];
    const first = /^\s*(?:"([^"]+)"|(\S+))/.exec(command);
    const program = first?.[1] ?? first?.[2];
    if (program === undefined || SHELL_BUILT_INS.has(program)) return [];
    if (PLACEHOLDER.test(program)) return [];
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

export function scaffoldFlow(root: string, name: string): string[] {
  if (!NAME_PATTERN.test(name)) {
    throw new LilCaddieError(`"${name}" cannot be a flow name.`, {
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
      `---\nname: ${name}-plan\ndescription: "Use when a lilcaddie ${name} run is in its plan phase."\n---\n\n# Plan\n\nSay how to do this phase well: the steps, what good looks like, and what\nto hand to the next phase. The agent reads this when the phase begins.\n`,
    ],
    [
      `${PROJECT_DIR}/commands/${name}.md`,
      `---\ndescription: "Start a ${name} run through lilcaddie"\n---\nStart a lilcaddie run of the \`${name}\` loop for: $ARGUMENTS\n\nCall \`loop_status\` first. If no run is live, call \`loop_start\` with loop\n\`${name}\` and that goal, then do each phase and call \`loop_advance\`.\n`,
    ],
  ]);
  assertNoLinks(root, files.keys());
  const existing = [...files.keys()].filter(file =>
    fs.existsSync(path.join(root, file))
  );
  if (existing.length > 0) {
    throw new LilCaddieError(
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
