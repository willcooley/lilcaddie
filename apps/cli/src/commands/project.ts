/** Setting up a project and seeing what it holds. */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  DEFINITION_KINDS,
  ONBOARD_LOOP,
  PROJECT_DIR,
  buildProfile,
  definitionJsonSchema,
  findProjectRoot,
  listSourceTree,
  loadProject,
  type DefinitionKind,
} from '@looprig/core';
import {SKILLS_DIR, SKILL_FILE, installFlow, listFlows} from '@looprig/harness';
import {isLooprigError} from '@looprig/shared';
import {reportMissingPrograms} from './flow.js';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  printStatus,
  type CliIo,
  type Command,
} from '../command.js';

/** The flow every new project starts with. */
export const DEFAULT_FLOW = 'feature';

/** The flow variables that hold the command that runs the project's tests. */
const TEST_VARIABLES = ['test_command', 'integration_command'] as const;

/** Where the JSON Schemas are written, inside the project directory. */
const SCHEMA_DIR = 'schema';

const schemaFile = (kind: DefinitionKind): string => `${kind}.schema.json`;

const EXAMPLE_LOOP = {
  $schema: `../${SCHEMA_DIR}/${schemaFile('loop')}`,
  name: 'example',
  description: 'A starting point. Replace it with your own loop.',
  phases: [
    {
      id: 'work',
      instructions: 'Do the work, then record evidence of what you observed.',
      artifacts: ['report'],
      gates: [{type: 'evidence', kind: 'done'}],
    },
  ],
};

const EXAMPLE_ARTIFACT = {
  $schema: `../${SCHEMA_DIR}/${schemaFile('artifact')}`,
  output: `${PROJECT_DIR}/reports/{{run.id}}.md`,
  template: 'report.md',
  description: 'What a run did, rendered from the ledger.',
};

const EXAMPLE_TEMPLATE = `# {{loop.name}} — {{run.id}}

**Goal:** {{run.goal}}

**Status:** {{run.status}}

## Phases

{{#each phases}}- [{{state}}] {{title}}
{{#each gates}}  - {{gate}}: {{pass | passfail}}
{{/each}}{{/each}}
## Evidence

{{#each evidence}}- {{kind}}: {{summary}}
{{else}}None recorded.
{{/each}}`;

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** Writes the JSON Schema of every definition kind into the project. */
function writeSchemas(directory: string): string[] {
  return DEFINITION_KINDS.map(kind => {
    const relative = `${SCHEMA_DIR}/${schemaFile(kind)}`;
    writeJson(path.join(directory, relative), definitionJsonSchema(kind));
    return `${PROJECT_DIR}/${relative}`;
  });
}

function isDefinitionKind(value: string): value is DefinitionKind {
  return DEFINITION_KINDS.some(kind => kind === value);
}

/** What `scaffoldProject` set up beyond the files every project gets. */
export interface Scaffolded {
  /** The values the default flow was installed with, by variable. */
  readonly variables: Readonly<Record<string, string>>;
  /**
   * The command that runs the tests, as read from the repository's own
   * manifests, or null when none was found and the flow's default stands.
   */
  readonly testCommand: string | null;
}

/** What `ensureOnboardFlow` found or did. */
export const ONBOARD_STATES = [
  /** Its files were written by this call. */
  'added',
  /** Its loop was already in the project. */
  'present',
  /** Files it shares with other flows differ here, so it was not installed. */
  'differs',
  /** This looprig does not ship it. */
  'unavailable',
] as const;
export type OnboardState = (typeof ONBOARD_STATES)[number];

/**
 * Makes sure the project has the flow that records what the application is.
 * Adds files only: one that is already there and differs is left as it is,
 * and then nothing is written.
 *
 * @param root The repository root.
 */
export function ensureOnboardFlow(root: string): OnboardState {
  const loop = path.join(root, PROJECT_DIR, 'loops', `${ONBOARD_LOOP}.json`);
  if (fs.existsSync(loop)) return 'present';
  const flow = listFlows().find(found => found.manifest.name === ONBOARD_LOOP);
  if (flow === undefined) return 'unavailable';
  try {
    installFlow(root, flow);
    return 'added';
  } catch (error) {
    if (!isLooprigError(error, 'E_SYNC_CONFLICT')) throw error;
    return 'differs';
  }
}

/**
 * Creates a project directory with an example loop, a report template and
 * the JSON Schemas. Never touches one that already exists.
 *
 * The default flow's test gates are pointed at the command the repository's
 * own manifests give for its tests, where they give one.
 *
 * @param directory The project directory to create (`<root>/.looprig`).
 * @returns null, having changed nothing, if it already exists.
 */
export function scaffoldProject(directory: string): Scaffolded | null {
  if (fs.existsSync(directory)) return null;
  const root = path.dirname(directory);
  // Read before anything is written here, so the tree is the user's own.
  const testCommand =
    buildProfile(root, listSourceTree(root)).commands.find(
      command => command.purpose === 'test'
    )?.run ?? null;
  writeJson(path.join(directory, 'loops', 'example.json'), EXAMPLE_LOOP);
  writeJson(path.join(directory, 'artifacts', 'report.json'), EXAMPLE_ARTIFACT);
  fs.writeFileSync(
    path.join(directory, 'artifacts', 'report.md'),
    EXAMPLE_TEMPLATE
  );
  writeSchemas(directory);
  // The store is local state, not something to commit.
  fs.writeFileSync(path.join(directory, '.gitignore'), 'state/\n');
  // A new project comes with the default flow, ready to run and to edit.
  const flow = listFlows().find(found => found.manifest.name === DEFAULT_FLOW);
  const installed =
    flow === undefined
      ? null
      : installFlow(root, flow, {
          variables:
            testCommand === null
              ? {}
              : Object.fromEntries(
                  TEST_VARIABLES.filter(variable =>
                    Object.hasOwn(flow.manifest.variables, variable)
                  ).map(variable => [variable, testCommand])
                ),
        });
  // And with the flow that records what the application is.
  ensureOnboardFlow(root);
  return {variables: installed?.variables ?? {}, testCommand};
}

/**
 * Says which programs the default flow's gates run that are not installed
 * here. Call it with what `scaffoldProject` returned.
 */
export function reportDefaultFlowTools(
  io: CliIo,
  scaffolded: Scaffolded
): void {
  reportMissingPrograms(io, DEFAULT_FLOW, scaffolded.variables);
}

/** Says which command the default flow's test gates run, and how to change it. */
export function reportTestCommand(io: CliIo, scaffolded: Scaffolded): void {
  const runs = scaffolded.variables[TEST_VARIABLES[0]];
  // The default flow is not shipped here, so no gate runs anything.
  if (runs === undefined) return;
  io.out(
    `Its test gates run \`${runs}\`, ${
      scaffolded.testCommand === null
        ? 'the default, because no test command could be read from this repository'
        : 'read from this repository’s manifests'
    }. Change that with: looprig flow install ${DEFAULT_FLOW} --force --set ${TEST_VARIABLES[0]}="<your command>"`
  );
}

/** Reports what a loaded project holds, and what in it cannot work. */
function validate(io: CliIo): number {
  const project = loadProject(io.cwd);
  const gates = Object.keys(project.gates).sort();
  io.out(
    `✓ ${project.loops.size} loop(s): ${[...project.loops.keys()].sort().join(', ') || 'none'}`
  );
  io.out(
    project.orchestrator === null
      ? '· no orchestrator: loops are started by name'
      : `✓ ${project.orchestrator.routes.length} route(s)`
  );
  io.out(`✓ ${project.artifacts.size} artifact template(s)`);
  io.out(
    `✓ ${gates.length} custom gate(s)${gates.length === 0 ? '' : `: ${gates.join(', ')}`}`
  );
  let problems = 0;
  for (const loop of project.loops.values()) {
    for (const phase of loop.phases) {
      for (const gate of phase.gates) {
        if (
          gate.type === 'custom' &&
          !Object.hasOwn(project.gates, gate.name)
        ) {
          problems++;
          io.out(
            `✗ ${loop.source} phase "${phase.id}": custom gate "${gate.name}" has no file. Create ${PROJECT_DIR}/gates/${gate.name}.mjs; until then this gate always fails.`
          );
        }
      }
      if (
        phase.skill !== undefined &&
        !fs.existsSync(
          path.join(
            project.root,
            PROJECT_DIR,
            SKILLS_DIR,
            phase.skill,
            SKILL_FILE
          )
        )
      ) {
        io.out(
          `· ${loop.source} phase "${phase.id}" names the skill "${phase.skill}", which is not in ${PROJECT_DIR}/${SKILLS_DIR}/. That is fine if the harness provides it.`
        );
      }
    }
  }
  if (problems > 0) return EXIT_NOT_YET;
  io.out('Every definition is valid.');
  return EXIT_OK;
}

export const PROJECT_COMMANDS: Readonly<Record<string, Command>> = {
  init: {
    usage: 'looprig init',
    summary: `Create ${PROJECT_DIR}/ here, with an example loop.`,
    needs: 'nothing',
    run: ({io}) => {
      const directory = path.join(io.cwd, PROJECT_DIR);
      const scaffolded = scaffoldProject(directory);
      if (scaffolded === null) {
        io.out(`${PROJECT_DIR}/ already exists here. Nothing was changed.`);
        return EXIT_OK;
      }
      io.out(`Created ${PROJECT_DIR}/loops/example.json.`);
      io.out(
        `Also: a report template in ${PROJECT_DIR}/artifacts/, and JSON Schemas in ${PROJECT_DIR}/${SCHEMA_DIR}/ so an editor can check your loop files.`
      );
      io.out(
        `And the \`${DEFAULT_FLOW}\` flow: a loop that takes a feature from idea to shipping approval, with its skills and commands.`
      );
      reportTestCommand(io, scaffolded);
      io.out(
        `And the \`${ONBOARD_LOOP}\` flow: an agent surveys this application and records what it is, so every later session starts with that.`
      );
      reportDefaultFlowTools(io, scaffolded);
      io.out('Next: looprig start example');
      io.out(
        'To connect an agent, index the code and write the context files: looprig setup'
      );
      return EXIT_OK;
    },
  },

  validate: {
    usage: 'looprig validate',
    summary: 'Check every definition without starting or changing anything.',
    needs: 'nothing',
    run: ({io}) => validate(io),
  },

  schema: {
    usage: `looprig schema <${DEFINITION_KINDS.join('|')}> | looprig schema --write`,
    summary:
      'Print the JSON Schema of a definition file, or write them all into the project.',
    options: {write: {type: 'boolean'}},
    needs: 'nothing',
    run: ({io, args}) => {
      if (args.values['write'] === true) {
        const root = findProjectRoot(io.cwd);
        for (const file of writeSchemas(path.join(root, PROJECT_DIR))) {
          io.out(`Wrote ${file}`);
        }
        io.out(
          `Point a file at one with "$schema", e.g. "$schema": "../${SCHEMA_DIR}/${schemaFile('loop')}" in a loop.`
        );
        return EXIT_OK;
      }
      const kind = args.positionals[0];
      if (kind === undefined || !isDefinitionKind(kind)) {
        throw new UsageError(
          `Say which schema: ${DEFINITION_KINDS.join(', ')}. Or pass --write to write them all.`
        );
      }
      io.out(JSON.stringify(definitionJsonSchema(kind), null, 2));
      return EXIT_OK;
    },
  },

  status: {
    usage: 'looprig status',
    summary: 'Where things stand: cursor, run, phase, gates.',
    needs: 'project',
    run: async ({io, engine}) => {
      await printStatus(io, engine);
      return EXIT_OK;
    },
  },

  loops: {
    usage: 'looprig loops',
    summary: 'List the loops this project defines.',
    needs: 'project',
    run: ({io, engine}) => {
      const names = engine.loopNames();
      if (names.length === 0) {
        io.out(`No loops. Add one under ${PROJECT_DIR}/loops/.`);
        return EXIT_OK;
      }
      for (const name of names) {
        const loop = engine.loop(name);
        io.out(
          `${name}  (${loop.phases.map(phase => phase.id).join(' → ')})${loop.description === '' ? '' : `  ${loop.description}`}`
        );
      }
      return EXIT_OK;
    },
  },
};
