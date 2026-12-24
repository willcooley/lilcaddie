import {couldNotStart, neverRan, notRun, tail} from './lib/commands.mjs';
import {
  BASIS_EXIT_CODE,
  BASIS_REPORTED,
  notApplicableByOutput,
} from './lib/work.mjs';

const TWENTY_MINUTES = 20 * 60 * 1000;

export default async (context, gate) => {
  const hasUi = context.outputs().has_ui;
  if (hasUi === false) {
    return notApplicableByOutput(
      'No user interface, so there is nothing to check.',
      'has_ui',
      hasUi
    );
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
      evidence: {basis: BASIS_REPORTED},
    };
  }
  const result = await context.exec(command, {
    timeoutMs: Number(gate.options.timeoutMs ?? TWENTY_MINUTES),
  });
  const evidence = {basis: BASIS_EXIT_CODE, command, code: result.code};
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
      evaluated: false,
      message: `The accessibility tool is not installed, or not on the PATH (\`${command}\` could not start). Ask the user to install it, or to clear the command in the loop file to do without it; lilcaddie does not install tools.`,
      evidence,
    };
  }
  if (neverRan(result)) return notRun(command, result);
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
