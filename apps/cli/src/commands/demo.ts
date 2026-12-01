import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {PROJECT_DIR, openProject} from '@lilcaddie/core';

import {EXIT_ERROR, EXIT_OK, resultLine, type Command} from '../command.js';

const DEMO_LOOP = {
  name: 'demo',
  description: 'Two steps, each with a check lilcaddie makes itself.',
  phases: [
    {
      id: 'write',
      instructions: 'Write NOTES.md, then say what you checked.',
      gates: [
        {type: 'file', path: 'NOTES.md'},
        {type: 'evidence', kind: 'checked'},
      ],
    },
    {
      id: 'tidy',
      instructions: 'Leave no TODO behind.',
      gates: [{type: 'grep', path: 'NOTES.md', pattern: 'TODO', absent: true}],
    },
  ],
};

export const DEMO_COMMANDS: Readonly<Record<string, Command>> = {
  demo: {
    usage: 'lilcaddie demo [--keep]',
    summary:
      'See a loop run, start to finish, in a temporary folder: nothing here is touched. --keep leaves the folder to look at.',
    options: {keep: {type: 'boolean'}},
    needs: 'nothing',
    unrecorded: true,
    run: async ({io, args}) => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-demo-'));
      const typed = (line: string): void => {
        io.out('');
        io.out(`$ ${line}`);
      };
      try {
        const loops = path.join(root, PROJECT_DIR, 'loops');
        fs.mkdirSync(loops, {recursive: true});
        fs.writeFileSync(
          path.join(loops, 'demo.json'),
          `${JSON.stringify(DEMO_LOOP, null, 2)}\n`
        );
        io.out(
          `A loop is a file. This one has two phases, and each ends at checks lilcaddie makes itself: ${PROJECT_DIR}/loops/demo.json`
        );
        const session = openProject(root, {actor: 'cli:demo'});
        try {
          const {engine} = session;
          typed('lilcaddie start demo --goal "Write the notes"');
          const run = engine.startRun('demo', {goal: 'Write the notes'});
          io.out(`Started ${run.id}. Phase "write": write NOTES.md.`);

          typed('lilcaddie advance        # too early: nothing is written yet');
          const early = await engine.advance();
          if (early.outcome !== 'retry') return EXIT_ERROR;
          io.out(`${early.outcome}: ${early.decision.reason}`);
          for (const result of early.results) io.out(resultLine(result));
          io.out(
            'The agent is not asked whether it is done. lilcaddie looked, and sent it back with what is missing.'
          );

          typed('echo "Notes. TODO: finish." > NOTES.md');
          fs.writeFileSync(
            path.join(root, 'NOTES.md'),
            'Notes. TODO: finish.\n'
          );
          typed('lilcaddie evidence add checked "Read it through once"');
          engine.addEvidence({
            kind: 'checked',
            summary: 'Read it through once',
          });
          typed('lilcaddie advance');
          const moved = await engine.advance();
          if (moved.outcome !== 'advanced') return EXIT_ERROR;
          io.out(`${moved.outcome}: ${moved.decision.reason}`);
          for (const result of moved.results) io.out(resultLine(result));

          typed(
            'lilcaddie advance        # phase "tidy": a TODO is still there'
          );
          const untidy = await engine.advance();
          if (untidy.outcome !== 'retry') return EXIT_ERROR;
          for (const result of untidy.results) io.out(resultLine(result));

          typed('echo "Notes. Finished." > NOTES.md');
          fs.writeFileSync(path.join(root, 'NOTES.md'), 'Notes. Finished.\n');
          typed('lilcaddie advance');
          const finished = await engine.advance();
          if (finished.outcome !== 'completed') return EXIT_ERROR;
          io.out(`${finished.outcome}: ${finished.decision.reason}`);

          typed('lilcaddie ledger verify');
          const verdict = engine.verifyLedger();
          io.out(
            verdict.ok
              ? `✓ ${verdict.count} events; the chain is intact. Every step above is in it, the two refusals included.`
              : `✗ The ledger is broken at event #${verdict.brokenAt}.`
          );
          if (!verdict.ok) return EXIT_ERROR;
        } finally {
          session.close();
        }
        io.out('');
        io.out(
          'That is the whole model: phases, checks lilcaddie makes, and a record. In your own repository: lilcaddie setup'
        );
        return EXIT_OK;
      } finally {
        if (args.values['keep'] === true) {
          io.out(`Kept: ${root}`);
        } else {
          fs.rmSync(root, {recursive: true, force: true});
        }
      }
    },
  },
};
