// Gate: the instructions are still the ones the student met the teacher with.
//
//   {"type": "custom", "name": "bench-kept", "options": {"area": "teach"}}
//
// The last phase of the `teach` flow waits for a person, and is judged more
// than once while it waits. Running every model again each time would cost
// money and could turn a pass into a fail by chance. This gate runs nothing:
// it reads docs/<area>/<slug>/results.json, which bench-met wrote when it
// last measured, and passes when that measurement passed and the instruction
// file has the hash it was measured with. The phase protects results.json,
// so it cannot be edited to say so.
import {
  RESULTS_FILE,
  readBaseline,
  readBench,
  readInstructions,
  readRecord,
  shown,
} from './lib/bench.mjs';

export default (context, gate) => {
  const bench = readBench(context, gate);
  if (!bench.ok) return {pass: false, evaluated: false, message: bench.message};
  const recorded = readBaseline(bench);
  if (!recorded.ok) {
    return {pass: false, evaluated: false, message: recorded.message};
  }
  const instructions = readInstructions(bench);
  if (!instructions.ok) return {pass: false, message: instructions.message};
  const where = `${bench.folder.rel}/${RESULTS_FILE}`;
  const results = readRecord(bench.folder, RESULTS_FILE);
  if (
    results === null ||
    typeof results.pass !== 'boolean' ||
    typeof results.student?.all !== 'number' ||
    typeof results.teacher?.all !== 'number'
  ) {
    return {
      pass: false,
      evaluated: false,
      message: `${where} is missing or unreadable, so nothing shows the student was measured. looprig writes it when it measures; it must not be removed or edited. Stop and tell the user.`,
    };
  }
  if (!results.pass || results.benchSha256 !== bench.sha256) {
    return {
      pass: false,
      evaluated: false,
      message: `${where} does not record the student meeting the teacher on this benchmark. This phase is only reached after it has. Stop and tell the user.`,
    };
  }
  if (results.instructionsSha256 !== instructions.sha256) {
    return {
      pass: false,
      message: `${bench.target} was changed after the student was last measured with it, so the result is for other instructions. Put it back exactly as it was measured. Or, if the change is wanted, keep it and call loop_advance again: the run then returns to the phase that measures it.`,
      evidence: {
        measured: results.instructionsSha256,
        now: instructions.sha256,
      },
    };
  }
  return {
    pass: true,
    message: `${bench.target} is as it was when the student scored ${shown(results.student.all)} against the teacher's ${shown(results.teacher.all)}.`,
    evidence: {
      student: results.student.all,
      teacher: results.teacher.all,
      instructionsSha256: instructions.sha256,
    },
  };
};
