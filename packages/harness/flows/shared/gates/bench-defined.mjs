// Gate: this run's benchmark is written, and can be run.
//
//   {"type": "custom", "name": "bench-defined", "options": {
//     "area": "teach",
//     "minTasks": 5,       fewer tasks than this fails
//     "minHoldout": 1      fewer held-out tasks than this fails
//   }}
//
// It reads docs/<area>/<slug>/bench.json and runs nothing: the tasks' check
// commands are first run in a later phase, after a person has approved the
// benchmark. lib/bench.mjs says what a benchmark holds.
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
