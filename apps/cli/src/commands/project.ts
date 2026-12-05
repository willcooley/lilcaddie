import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  DEFINITION_KINDS,
  ONBOARD_LOOP,
  PROJECT_DIR,
  buildProfile,
  definitionJsonSchema,
  findProjectRoot,
  gateTypeDeclarations,
  listSourceTree,
  loadProject,
  type DefinitionKind,
} from '@lilcaddie/core';
import {
  SKILLS_DIR,
  SKILL_FILE,
  installFlow,
  listFlows,
} from '@lilcaddie/harness';
import {isLilCaddieError} from '@lilcaddie/shared';
import {reportMissingPrograms} from './flow.js';
import {printJson, statusJson, wantsJson} from '../json.js';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  printStatus,
  recordStatusShown,
  type CliIo,
  type Command,
} from '../command.js';

export const DEFAULT_FLOW = 'feature';

const TEST_VARIABLES = ['test_command', 'integration_command'] as const;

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

const GATE_TYPES_FILE = 'gate.d.ts';

function writeSchemas(directory: string): string[] {
  const written = DEFINITION_KINDS.map(kind => {
    const relative = `${SCHEMA_DIR}/${schemaFile(kind)}`;
    writeJson(path.join(directory, relative), definitionJsonSchema(kind));
    return `${PROJECT_DIR}/${relative}`;
  });
  fs.writeFileSync(
    path.join(directory, SCHEMA_DIR, GATE_TYPES_FILE),
    gateTypeDeclarations()
  );
  return [...written, `${PROJECT_DIR}/${SCHEMA_DIR}/${GATE_TYPES_FILE}`];
}

function isDefinitionKind(value: string): value is DefinitionKind {
  return DEFINITION_KINDS.some(kind => kind === value);
}

export interface Scaffolded {
  readonly variables: Readonly<Record<string, string>>;
  readonly testCommand: string | null;
}

export const ONBOARD_STATES = [
  'added',
  'present',
  'differs',
  'unavailable',
] as const;
export type OnboardState = (typeof ONBOARD_STATES)[number];

export function ensureOnboardFlow(root: string): OnboardState {
  const loop = path.join(root, PROJECT_DIR, 'loops', `${ONBOARD_LOOP}.json`);
  if (fs.existsSync(loop)) return 'present';
  const flow = listFlows().find(found => found.manifest.name === ONBOARD_LOOP);
  if (flow === undefined) return 'unavailable';
  try {
    installFlow(root, flow);
    return 'added';
  } catch (error) {
    if (!isLilCaddieError(error, 'E_SYNC_CONFLICT')) throw error;
    return 'differs';
  }
}

export function scaffoldProject(directory: string): Scaffolded | null {
  if (fs.existsSync(directory)) return null;
  const root = path.dirname(directory);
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
  fs.writeFileSync(path.join(directory, '.gitignore'), 'state/\n');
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
  ensureOnboardFlow(root);
  return {variables: installed?.variables ?? {}, testCommand};
}

export function reportDefaultFlowTools(
  io: CliIo,
  scaffolded: Scaffolded
): void {
  reportMissingPrograms(io, DEFAULT_FLOW, scaffolded.variables);
}

export function reportTestCommand(io: CliIo, scaffolded: Scaffolded): void {
  const runs = scaffolded.variables[TEST_VARIABLES[0]];
  if (runs === undefined) return;
  io.out(
    `Its test gates run \`${runs}\`, ${
      scaffolded.testCommand === null
        ? 'the default, because no test command could be read from this repository'
        : 'read from this repository’s manifests'
    }. Change that with: lilcaddie flow install ${DEFAULT_FLOW} --force --set ${TEST_VARIABLES[0]}="<your command>"`
  );
}

function validateJson(io: CliIo): number {
  const project = loadProject(io.cwd);
  const problems: Array<{loop: string; phase: string; problem: string}> = [];
  for (const loop of project.loops.values()) {
    for (const phase of loop.phases) {
      for (const gate of phase.gates) {
        if (
          gate.type === 'custom' &&
          !Object.hasOwn(project.gates, gate.name)
        ) {
          problems.push({
            loop: loop.name,
            phase: phase.id,
            problem: `custom gate "${gate.name}" has no file; create ${PROJECT_DIR}/gates/${gate.name}.mjs.`,
          });
        }
      }
    }
  }
  printJson(io, 'validate', {
    valid: problems.length === 0,
    loops: [...project.loops.keys()].sort(),
    routes: project.orchestrator?.routes.length ?? null,
    artifacts: project.artifacts.size,
    customGates: Object.keys(project.gates).sort(),
    problems,
  });
  return problems.length === 0 ? EXIT_OK : EXIT_NOT_YET;
}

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
    usage: 'lilcaddie init',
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
      io.out('Next: lilcaddie start example');
      io.out(
        'To connect an agent, index the code and write the context files: lilcaddie setup'
      );
      return EXIT_OK;
    },
  },

  validate: {
    usage: 'lilcaddie validate',
    summary: 'Check every definition without starting or changing anything.',
    needs: 'nothing',
    json: true,
    run: ({io, args}) => (wantsJson(args) ? validateJson(io) : validate(io)),
  },

  schema: {
    usage: `lilcaddie schema <${DEFINITION_KINDS.join('|')}> | lilcaddie schema --write`,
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
        io.out(
          `Type a custom gate with: /** @type {import('../${SCHEMA_DIR}/gate').Gate} */ above its export default.`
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
    kept: true,
    usage: 'lilcaddie status [--kept <run-id>]',
    summary: 'Where things stand: cursor, run, phase, gates.',
    needs: 'project',
    json: true,
    run: async ({io, args, engine}) => {
      if (wantsJson(args)) {
        recordStatusShown(engine);
        printJson(io, 'status', statusJson(engine));
        return EXIT_OK;
      }
      await printStatus(io, engine);
      return EXIT_OK;
    },
  },

  loops: {
    usage: 'lilcaddie loops',
    summary: 'List the loops this project defines.',
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const names = engine.loopNames();
      if (wantsJson(args)) {
        printJson(io, 'loops', {
          loops: names.map(name => {
            const loop = engine.loop(name);
            return {
              name,
              description: loop.description,
              hash: loop.hash,
              phases: loop.phases.map(phase => ({
                id: phase.id,
                title: phase.title,
                gates: phase.gates.map(gate => gate.type),
              })),
            };
          }),
        });
        return EXIT_OK;
      }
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
