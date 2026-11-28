/** Setting up a project and seeing what it holds. */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  DEFINITION_KINDS,
  PROJECT_DIR,
  definitionJsonSchema,
  findProjectRoot,
  loadProject,
  type DefinitionKind,
} from '@looprig/core';
import {SKILLS_DIR, SKILL_FILE} from '@looprig/harness';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  printStatus,
  type CliIo,
  type Command,
} from '../command.js';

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

/**
 * Creates a project directory with an example loop, a report template and
 * the JSON Schemas. Never touches one that already exists.
 *
 * @param directory The project directory to create (`<root>/.looprig`).
 * @returns false, having changed nothing, if it already exists.
 */
export function scaffoldProject(directory: string): boolean {
  if (fs.existsSync(directory)) return false;
  writeJson(path.join(directory, 'loops', 'example.json'), EXAMPLE_LOOP);
  writeJson(path.join(directory, 'artifacts', 'report.json'), EXAMPLE_ARTIFACT);
  fs.writeFileSync(
    path.join(directory, 'artifacts', 'report.md'),
    EXAMPLE_TEMPLATE
  );
  writeSchemas(directory);
  // The store is local state, not something to commit.
  fs.writeFileSync(path.join(directory, '.gitignore'), 'state/\n');
  return true;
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
      if (!scaffoldProject(directory)) {
        io.out(`${PROJECT_DIR}/ already exists here. Nothing was changed.`);
        return EXIT_OK;
      }
      io.out(`Created ${PROJECT_DIR}/loops/example.json.`);
      io.out(
        `Also: a report template in ${PROJECT_DIR}/artifacts/, and JSON Schemas in ${PROJECT_DIR}/${SCHEMA_DIR}/ so an editor can check your loop files.`
      );
      io.out('Next: looprig start example');
      io.out('To connect an agent: looprig setup');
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
    run: ({io, engine}) => {
      printStatus(io, engine);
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
