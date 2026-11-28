/** Setting up a project and seeing what it holds. */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {PROJECT_DIR} from '@looprig/core';
import {EXIT_OK, printStatus, type Command} from '../command.js';

const EXAMPLE_LOOP = {
  name: 'example',
  description: 'A starting point. Replace it with your own loop.',
  phases: [
    {
      id: 'work',
      instructions: 'Do the work, then record evidence of what you observed.',
      gates: [{type: 'evidence', kind: 'done'}],
    },
  ],
};

export const PROJECT_COMMANDS: Readonly<Record<string, Command>> = {
  init: {
    usage: 'looprig init',
    summary: `Create ${PROJECT_DIR}/ here, with an example loop.`,
    needs: 'nothing',
    run: ({io}) => {
      const directory = path.join(io.cwd, PROJECT_DIR);
      if (fs.existsSync(directory)) {
        io.out(`${PROJECT_DIR}/ already exists here. Nothing was changed.`);
        return EXIT_OK;
      }
      fs.mkdirSync(path.join(directory, 'loops'), {recursive: true});
      fs.writeFileSync(
        path.join(directory, 'loops', 'example.json'),
        `${JSON.stringify(EXAMPLE_LOOP, null, 2)}\n`
      );
      // The store is local state, not something to commit.
      fs.writeFileSync(path.join(directory, '.gitignore'), 'state/\n');
      io.out(`Created ${PROJECT_DIR}/loops/example.json.`);
      io.out('Next: looprig start example');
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
