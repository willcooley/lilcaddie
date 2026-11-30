// Gate: work with a user interface is checked by an accessibility tool, and
// the tool finds nothing.
//
//   {"type": "custom", "name": "accessibility-check", "options": {
//     "command": "npx playwright test a11y",   optional: the tool's command
//     "timeoutMs": 1200000                     optional; twenty minutes
//   }}
//
// Whether the work has an interface is the run's `has_ui` output. Without one
// this gate passes: there is nothing for a person to see, hear or operate.
//
// WITH A COMMAND looprig runs the tool itself (a person writes the command in
// the loop file) and requires it to exit 0. The tools QA teams use for this
// all exit non-zero when they find a violation: axe-core through a test
// runner (`@axe-core/playwright`, `cypress-axe`, `jest-axe`) or its own
// command line (`@axe-core/cli` with `--exit`), Pa11y (`pa11y`, `pa11y-ci`),
// and Lighthouse CI (`lhci autorun` with an assertion on the accessibility
// category). The result says `basis: "command"`.
//
// A tool that is not installed fails the gate, and is never taken as "no
// violations". When that is all that is wrong the gate reports that it could
// not be judged (`evaluated: false`): the agent cannot install a tool by
// doing the work again, so looprig sends the run to a person.
//
// WITHOUT A COMMAND the gate has nothing to run. It passes, and says that the
// check rests on the agent's word (`basis: "report"`): the phase's document
// and its verdict are then the only record.
import {couldNotStart, tail} from './lib/commands.mjs';

const TWENTY_MINUTES = 20 * 60 * 1000;

export default async (context, gate) => {
  const hasUi = context.outputs().has_ui;
  if (hasUi === false) {
    return {
      pass: true,
      message: 'No user interface, so there is nothing to check.',
    };
  }
  if (hasUi !== true) {
    return {
      pass: false,
      message:
        'Whether this work has a user interface is not recorded. It is the `has_ui` output, set in an earlier phase.',
    };
  }
  const command =
    typeof gate.options.command === 'string' ? gate.options.command.trim() : '';
  if (command === '') {
    return {
      pass: true,
      message:
        "No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.",
      evidence: {basis: 'report'},
    };
  }
  const result = await context.exec(command, {
    timeoutMs: Number(gate.options.timeoutMs ?? TWENTY_MINUTES),
  });
  const evidence = {basis: 'command', command, code: result.code};
  if (result.timedOut) {
    return {
      pass: false,
      message: `\`${command}\` did not finish in time. Find what hangs.\n${tail(result.output, 20)}`,
      evidence,
    };
  }
  if (couldNotStart(result)) {
    return {
      pass: false,
      // Nothing to fix in the work: only a person can install the tool.
      evaluated: false,
      message: `The accessibility tool is not installed, or not on the PATH (\`${command}\` could not start). Ask the user to install it, or to clear the command in the loop file to do without it; looprig does not install tools.`,
      evidence,
    };
  }
  return result.code === 0
    ? {
        pass: true,
        message: `\`${command}\` found no accessibility violation.`,
        evidence,
      }
    : {
        pass: false,
        message: `\`${command}\` reports accessibility violations (exit ${result.code}). Fix each one in the interface. Do not switch a rule off, lower the standard it checks, or leave a screen out to make it pass: a person decides that. Below is only the end of its output; run the command yourself to read every violation:\n${tail(result.output, 30)}`,
        evidence,
      };
};
