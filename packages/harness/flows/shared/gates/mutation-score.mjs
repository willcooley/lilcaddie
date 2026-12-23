import {neverRan, notRun} from './lib/commands.mjs';
import {BASIS_REPORTED, readDoc, sectionBody} from './lib/work.mjs';

const SECTIONS = ['Tool and command', 'Score', 'Surviving mutants'];
const AN_HOUR = 60 * 60 * 1000;
const AS_REPORTED = 'as the agent reported it';

export default async (context, gate) => {
  const options = gate.options;
  const key = String(options.key ?? 'mutation_score');
  const min = Number(options.min ?? 80);
  const outputs = context.outputs();
  const problems = [];

  const doc = readDoc(context, gate, 'mutation');
  if (!doc.ok) {
    return {
      pass: false,
      message: doc.message,
      evidence: {basis: BASIS_REPORTED},
    };
  }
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

  let evidence = {basis: BASIS_REPORTED, score, min};
  let measured = `, ${AS_REPORTED}: lilcaddie did not measure it`;
  if (typeof options.command === 'string' && options.command.trim() !== '') {
    const result = await context.exec(options.command, {
      timeoutMs: Number(options.timeoutMs ?? AN_HOUR),
    });
    if (neverRan(result)) return notRun(options.command, result);
    evidence = {
      ...evidence,
      command: options.command,
      code: result.code,
      timedOut: result.timedOut,
    };
    measured = `: \`${options.command}\` exited 0, while the score itself is ${AS_REPORTED}`;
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
        message: `Mutation score ${score}% (at least ${min}% required)${measured}.`,
        evidence,
      }
    : {
        pass: false,
        message: `The tests are not yet proven: ${problems.join('; ')}.`,
        evidence,
      };
};
