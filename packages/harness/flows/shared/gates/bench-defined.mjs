import {readBench} from './lib/bench.mjs';

export default (context, gate) => {
  const bench = readBench(context, gate);
  if (!bench.ok) return {pass: false, message: bench.message};
  const checked = bench.tasks.filter(task => task.check !== null).length;
  const held = bench.tasks.filter(task => task.holdout).length;
  return {
    pass: true,
    message: `${bench.rel} teaches ${bench.target} with ${bench.tasks.length} task(s): ${checked} scored by a command, ${bench.tasks.length - checked} by a judge against a rubric; ${held} held out.`,
    evidence: {
      target: bench.target,
      tasks: bench.tasks.length,
      checked,
      heldOut: held,
      sha256: bench.sha256,
    },
  };
};
