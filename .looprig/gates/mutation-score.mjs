// Gate: the tests have been shown to notice when the code is wrong.
//
//   {"type": "custom", "name": "mutation-score", "options": {
//     "key": "mutation_score",        the output holding the score, 0 to 100
//     "min": 80,                      the lowest score that passes
//     "notBelow": "mutation_score",   optional: another output it may not drop under
//     "command": "npx stryker run"    optional: a mutation run that must exit 0
//   }}
//
// Mutation testing changes the code in small ways, one at a time, and runs
// the tests against each change. A change the tests catch is "killed"; one
// they miss "survives". The score is killed / total, as a percentage. A test
// suite with a low score would not notice a migration or a refactoring going
// wrong, however green it is.
//
// When a command is set, a person chose it in the loop file and this gate
// runs it. Otherwise the score is what the agent recorded, and the gate also
// requires mutation.md to say how it was measured and what survived.
import {readDoc, sectionBody} from './lib/work.mjs';

const SECTIONS = ['Tool and command', 'Score', 'Surviving mutants'];
const AN_HOUR = 60 * 60 * 1000;

export default async (context, gate) => {
  const options = gate.options;
  const key = String(options.key ?? 'mutation_score');
  const min = Number(options.min ?? 80);
  const outputs = context.outputs();
  const problems = [];

  const doc = readDoc(context, gate, 'mutation');
  if (!doc.ok) return {pass: false, message: doc.message};
  for (const section of SECTIONS) {
    const body = sectionBody(doc.text, section);
    if (body === null)
      problems.push(`add a "## ${section}" section to ${doc.rel}`);
    else if (body === '') problems.push(`"${section}" in ${doc.rel} is empty`);
  }

  const score = outputs[key];
  if (typeof score !== 'number' || Number.isNaN(score)) {
    problems.push(
      `set the "${key}" output to the mutation score, a number from 0 to 100`
    );
  } else if (score < 0 || score > 100) {
    problems.push(
      `"${key}" is ${score}, which is not a percentage from 0 to 100`
    );
  } else if (score < min) {
    problems.push(
      `the mutation score is ${score}%, and ${min}% is required: for each surviving mutant in ${doc.rel}, add a test that fails when that change is made, then measure again`
    );
  }
  if (typeof options.notBelow === 'string' && typeof score === 'number') {
    const before = outputs[options.notBelow];
    if (typeof before === 'number' && score < before) {
      problems.push(
        `the mutation score fell from ${before}% ("${options.notBelow}") to ${score}%: the changed code is less well tested than the code it replaced. Find what the tests no longer catch`
      );
    }
  }

  let evidence = {score, min};
  if (typeof options.command === 'string' && options.command.trim() !== '') {
    const result = await context.exec(options.command, {
      timeoutMs: Number(options.timeoutMs ?? AN_HOUR),
    });
    evidence = {
      ...evidence,
      command: options.command,
      code: result.code,
      timedOut: result.timedOut,
    };
    if (result.timedOut) {
      problems.push(`\`${options.command}\` did not finish in time`);
    } else if (result.code !== 0) {
      problems.push(
        `\`${options.command}\` exited ${result.code}: the mutation run itself reports too many survivors, or failed. Its last lines:\n${result.output.trimEnd().split(/\r?\n/).slice(-15).join('\n')}`
      );
    }
  }

  return problems.length === 0
    ? {
        pass: true,
        message: `Mutation score ${score}% (at least ${min}% required).`,
        evidence,
      }
    : {
        pass: false,
        message: `The tests are not yet proven: ${problems.join('; ')}.`,
        evidence,
      };
};
