// Gate: security scanners run, and (in "clean" mode) find nothing that fails.
//
//   {"type": "custom", "name": "security-scan", "options": {
//     "tools": [
//       {"name": "semgrep", "command": "semgrep scan --config p/default --error --metrics=off ."},
//       {"name": "trivy",   "command": "trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress ."},
//       {"name": "gitleaks","command": "gitleaks dir ."}
//     ],
//     "mode": "clean" | "ran",
//     "timeoutMs": 1800000
//   }}
//
// "clean": every tool must exit 0. Use it where findings must block.
// "ran":   every tool must exit 0 or 1, the usual codes for "no findings" and
//          "findings". Use it where the point is to collect the findings.
//
// The commands are written in the loop file, which a person owns. A tool with
// an empty command is not run, and the gate says so: that is how a person
// decides, in the loop file, to do without one.
//
// A tool that is not installed fails the gate with a message saying so. It is
// never treated as "no findings". When that is all that is wrong, the gate
// reports that it could not be judged (`evaluated: false`): the agent cannot
// install a scanner by doing the work again, so looprig sends the run to a
// person instead of spending the phase's retries.
import {notApplicable} from './lib/work.mjs';

const HALF_AN_HOUR = 30 * 60 * 1000;
/** Exit codes a shell gives for a command it cannot find. */
const NOT_FOUND_CODES = new Set([127, 9009]);
const NOT_FOUND_TEXT =
  /command not found|is not recognized as an internal or external command|not found$/im;

/** Colour codes a tool prints for a terminal; noise to a reader of text. */
const COLOUR = /\u001b\[[0-9;]*m/g;

function tail(output, lines) {
  return output
    .replace(COLOUR, '')
    .trimEnd()
    .split(/\r?\n/)
    .slice(-lines)
    .join('\n');
}

export default async (context, gate) => {
  const skip = notApplicable(context, gate);
  if (skip !== null) return {pass: true, message: skip};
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
    } else if (
      NOT_FOUND_CODES.has(result.code) ||
      (result.code !== 0 && NOT_FOUND_TEXT.test(result.output))
    ) {
      missing.push(name);
      problems.push(
        `${name} is not installed, or not on the PATH (\`${command}\` could not start). Ask the user to install it; looprig does not install tools`
      );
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
      evidence: {notRun},
    };
  }
  return problems.length === 0
    ? {
        pass: true,
        message: `${results.map(result => result.name).join(', ')} ${mode === 'clean' ? 'found nothing that blocks' : 'ran'}.${skipped}`,
        evidence: {results, notRun},
      }
    : {
        pass: false,
        // Nothing but missing tools: there is no finding to fix, so nothing
        // the agent does in this phase would change the result.
        evaluated: missing.length < problems.length,
        message: `Security scan: ${problems.join(' | ')}${skipped}`,
        evidence: {results, notRun, missing},
      };
};
