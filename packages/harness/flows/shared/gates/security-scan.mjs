import {
  couldNotStart,
  neverRan,
  notRun as neverJudged,
  tail,
  whyNotRun,
} from './lib/commands.mjs';
import {
  BASIS_EXIT_CODE,
  BASIS_REPORTED,
  notApplicableOutcome,
} from './lib/work.mjs';

const HALF_AN_HOUR = 30 * 60 * 1000;

export default async (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const tools = Array.isArray(gate.options.tools) ? gate.options.tools : [];
  const mode = gate.options.mode === 'ran' ? 'ran' : 'clean';
  if (tools.length === 0) {
    return {
      pass: false,
      message:
        'This gate names no security tools. A person must list them in the loop file. Stop and tell the user.',
    };
  }
  const timeoutMs = Number(gate.options.timeoutMs ?? HALF_AN_HOUR);
  const results = [];
  const problems = [];
  const notRun = [];
  const missing = [];
  const unanswered = [];
  for (const tool of tools) {
    const name = String(tool.name ?? 'tool');
    const command = typeof tool.command === 'string' ? tool.command.trim() : '';
    if (command === '') {
      notRun.push(name);
      continue;
    }
    const result = await context.exec(command, {timeoutMs});
    results.push({name, command, code: result.code, timedOut: result.timedOut});
    if (result.timedOut) {
      problems.push(`${name}: \`${command}\` did not finish in time`);
    } else if (couldNotStart(result)) {
      missing.push(name);
      problems.push(
        `${name} is not installed, or not on the PATH (\`${command}\` could not start). Ask the user to install it; lilcaddie does not install tools`
      );
    } else if (neverRan(result)) {
      unanswered.push(neverJudged(command, result));
      problems.push(`${name}: ${whyNotRun(command, result)}`);
    } else if (mode === 'clean' && result.code !== 0) {
      problems.push(
        `${name} reports findings (exit ${result.code}). Fix each one, or record why it is a false positive and change nothing else. Below is only the end of its output; run the command yourself to read every finding:\n${tail(result.output, 25)}`
      );
    } else if (mode === 'ran' && result.code !== 0 && result.code !== 1) {
      problems.push(
        `${name} failed to run (exit ${result.code}):\n${tail(result.output, 15)}`
      );
    }
  }
  const skipped =
    notRun.length === 0
      ? ''
      : ` Not run, by the loop file's choice: ${notRun.join(', ')}.`;
  if (results.length === 0) {
    return {
      pass: true,
      message: `No security tool is set to run in this phase.${skipped} The review in the phase's document is the only check.`,
      evidence: {basis: BASIS_REPORTED, notRun},
    };
  }
  if (unanswered.length > 0 && unanswered.length === problems.length) {
    return unanswered[0];
  }
  return problems.length === 0
    ? {
        pass: true,
        message: `${results.map(result => result.name).join(', ')} ${mode === 'clean' ? 'found nothing that blocks' : 'ran'}.${skipped}`,
        evidence: {basis: BASIS_EXIT_CODE, results, notRun},
      }
    : {
        pass: false,
        evaluated: missing.length + unanswered.length < problems.length,
        message: `Security scan: ${problems.join(' | ')}${skipped}`,
        evidence: {basis: BASIS_EXIT_CODE, results, notRun, missing},
      };
};
