import {
  findProjectRoot,
  gatesPass,
  rehearsePhase,
  testGate,
  trustProblem,
} from '@lilcaddie/core';
import {LilCaddieError} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  required,
  requiresTrust,
  resultLine,
  text,
  type CliIo,
  type Command,
} from '../command.js';
import {evaluatedGateJson, printJson, wantsJson} from '../json.js';

function assertMayRun(io: CliIo): void {
  if (!requiresTrust(io)) return;
  const problem = trustProblem(findProjectRoot(io.cwd));
  if (problem === null) return;
  throw new LilCaddieError(`Nothing was run. ${problem}`, {
    code: 'E_UNTRUSTED',
    hint: 'A person reads what its loops, gates and gate cases would run, then runs `lilcaddie trust` in their own terminal.',
  });
}

export const GATE_COMMANDS: Readonly<Record<string, Command>> = {
  rehearse: {
    usage: 'lilcaddie rehearse <loop> [--phase <phase-id>]',
    summary:
      "Judge one phase's gates on the working tree as a run would now, without a run. Runs the phase's commands; records no run.",
    options: {phase: {type: 'string'}},
    needs: 'nothing',
    json: true,
    run: async ({io, args}) => {
      const loop = required(args, 0, 'the loop name');
      assertMayRun(io);
      const rehearsal = await rehearsePhase(io.cwd, loop, text(args, 'phase'));
      const pass = gatesPass(rehearsal.results);
      if (wantsJson(args)) {
        printJson(io, 'rehearsal', {
          loop: rehearsal.loop,
          phase: rehearsal.phase,
          pass,
          gates: rehearsal.results.map(evaluatedGateJson),
          skipped: rehearsal.skipped,
        });
        return pass ? EXIT_OK : EXIT_NOT_YET;
      }
      io.out(
        `Rehearsal of ${rehearsal.loop}/${rehearsal.phase}, on the working tree as it is. No run, gate result or evidence was recorded.`
      );
      if (rehearsal.results.length === 0) io.out('It has no gates to judge.');
      for (const result of rehearsal.results) io.out(resultLine(result));
      for (const gate of rehearsal.skipped) {
        io.out(
          `· ${gate} — left out: it judges a file rendered from a run's record, and a rehearsal has none.`
        );
      }
      io.out(
        'A gate that asks for evidence, an output or an approval fails here: those belong to a run. Its message is what a run will be asked for.'
      );
      return pass ? EXIT_OK : EXIT_NOT_YET;
    },
  },

  'gate test': {
    usage: 'lilcaddie gate test <gate> [<case>]',
    summary:
      'Try a custom gate on its cases (.lilcaddie/gate-tests/<gate>/<case>.json), without a run. Records no result.',
    needs: 'nothing',
    json: true,
    run: async ({io, args}) => {
      const gate = required(args, 0, 'the gate name');
      assertMayRun(io);
      const outcomes = await testGate(io.cwd, gate, args.positionals[1]);
      const unmet = outcomes.filter(outcome => outcome.met === false);
      const code = unmet.length === 0 ? EXIT_OK : EXIT_NOT_YET;
      if (wantsJson(args)) {
        printJson(io, 'gate-test', {
          gate,
          ok: unmet.length === 0,
          cases: outcomes.map(outcome => ({
            name: outcome.name,
            description: outcome.description,
            met: outcome.met,
            why: outcome.why,
            result: evaluatedGateJson(outcome.result),
          })),
        });
        return code;
      }
      for (const outcome of outcomes) {
        const mark = outcome.met === null ? '·' : outcome.met ? '✓' : '✗';
        io.out(
          `${mark} ${outcome.name}${outcome.description === null ? '' : ` — ${outcome.description}`}`
        );
        io.out(`    ${resultLine(outcome.result)}`);
        if (outcome.why !== null) io.out(`    ${outcome.why}`);
      }
      io.out(
        unmet.length === 0
          ? `${outcomes.length} case(s); none answered other than expected. Nothing was recorded.`
          : `${unmet.length} of ${outcomes.length} case(s) did not answer as expected. Nothing was recorded.`
      );
      return code;
    },
  },
};
