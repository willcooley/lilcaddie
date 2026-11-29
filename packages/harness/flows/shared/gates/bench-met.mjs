// Gate: the student model, given the instructions as they are now, scores
// what the teacher scored.
//
//   {"type": "custom", "name": "bench-met", "options": {
//     "area": "teach",
//     "command": "claude -p --model <student> < {prompt}",
//     "teacher": "claude -p --model <teacher> < {prompt}",
//     "judge": "",          the model that grades rubric tasks; empty means
//                           the teacher's command
//     "margin": 0.05,       how far under the teacher still counts, of 1
//     "heldOutMargin": 0.1, the same for the held-out tasks alone; without
//                           it, `margin`
//     "timeoutMs": 600000   optional, for one model call
//   }}
//
// looprig runs the student itself, once per task, and scores each answer the
// way the teacher's was scored. A rubric task's judge is also shown the
// teacher's answer. It passes when the student's score over every task is
// within `margin` of the teacher's, and its score over the held-out tasks
// alone is within `heldOutMargin` of the teacher's over those.
//
// THE HELD-OUT TASKS HAVE A MARGIN OF THEIR OWN because they are few. Over
// two tasks, one mark out of ten from a judge moves the score by 0.05, so a
// margin that suits twenty tasks fails two of them by chance. Found in the
// first run with real models: a student level with the teacher on every
// task that was shown was sent back twice for one such mark.
//
// WHEN IT FAILS, THE MESSAGE IS THE LESSON: each task the student is behind
// on, with where its answer, the teacher's answer and the judge's reasons
// are. Held-out tasks are reported as one number and their answers are
// removed, so the instructions cannot be written to them.
//
// It writes docs/<area>/<slug>/results.json: the result, and the hash of the
// instructions it was measured with. bench-kept reads that in the last phase.
//
// A ROUND IS WRITTEN DOWN BEFORE THE NEXT ONE IS MEASURED. After a
// measurement that failed, the gate measures again only when
// docs/<area>/<slug>/lessons.md has a "## Round <n>" heading for every
// failed measurement so far. A round nobody recorded is refused before any
// model is run: it costs nothing, and the next one is not a guess.
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  RESULTS_FILE,
  STUDENT,
  TEACHER,
  forgetHeldOut,
  measure,
  modelCommand,
  numberOption,
  reaches,
  readBaseline,
  readBench,
  readInstructions,
  readRecord,
  shown,
  summary,
  writeRecord,
} from './lib/bench.mjs';

const DEFAULT_MARGIN = 0.05;
const LESSONS_FILE = 'lessons.md';
const ROUND_HEADING = /^#{1,6}\s+Round\b/gim;

/** How many rounds this run's lessons.md records. */
function roundsRecorded(folder) {
  try {
    const text = fs.readFileSync(path.join(folder.dir, LESSONS_FILE), 'utf8');
    return [...text.matchAll(ROUND_HEADING)].length;
  } catch {
    // No lessons file: no round is recorded.
    return 0;
  }
}

/** Tasks named in a refusal; the rest are counted. */
const MAX_LISTED = 10;

const unjudged = (message, evidence) => ({
  pass: false,
  evaluated: false,
  message,
  ...(evidence === undefined ? {} : {evidence}),
});

export default async (context, gate) => {
  const student = modelCommand(gate, 'command', 'the student model');
  if (!student.ok) return unjudged(student.message);
  const judge = modelCommand(
    gate,
    typeof gate.options.judge === 'string' && gate.options.judge.trim() !== ''
      ? 'judge'
      : 'teacher',
    'the judge model'
  );
  if (!judge.ok) return unjudged(judge.message);
  const bench = readBench(context, gate);
  if (!bench.ok) return unjudged(bench.message);
  const recorded = readBaseline(bench);
  if (!recorded.ok) return unjudged(recorded.message);
  const {baseline} = recorded;
  const instructions = readInstructions(bench);
  if (!instructions.ok) return {pass: false, message: instructions.message};

  const earlier = readRecord(bench.folder, RESULTS_FILE);
  const failedSoFar =
    earlier !== null && typeof earlier.round === 'number' ? earlier.round : 0;
  if (earlier !== null && earlier.pass === false) {
    const recorded = roundsRecorded(bench.folder);
    if (recorded < failedSoFar) {
      return {
        pass: false,
        message: `The student has been measured and found behind ${failedSoFar} time(s), and ${bench.folder.rel}/${LESSONS_FILE} records ${recorded} round(s). Before it is measured again, add a "## Round ${failedSoFar}" heading there with the scores of the last measurement, what the teacher did that the student did not, and the rule you wrote into ${bench.target} for it. Nothing was run.`,
        evidence: {rounds: failedSoFar, recorded},
      };
    }
  }

  const teacherRuns = `${bench.folder.rel}/runs/${TEACHER}`;
  const studentRuns = `${bench.folder.rel}/runs/${STUDENT}`;
  const measured = await measure(context, bench, {
    role: STUDENT,
    command: student.command,
    judge: judge.command,
    instructions: instructions.text,
    timeoutMs: gate.options.timeoutMs,
    references: id => {
      try {
        return fs.readFileSync(
          path.join(bench.folder.dir, 'runs', TEACHER, `${id}.answer.md`),
          'utf8'
        );
      } catch {
        // No teacher answer is kept for this task: the judge has the rubric.
        return null;
      }
    },
  });
  forgetHeldOut(bench, STUDENT);
  if (measured.notFound !== null) {
    return unjudged(
      `A command of this gate does not run here. ${measured.notFound}\nA person must correct it in the loop file under .looprig/loops/. Stop and tell the user.`
    );
  }
  if (measured.tasks.every(task => !task.answered)) {
    return unjudged(
      `The student answered none of the ${measured.tasks.length} task(s): ${measured.tasks[0]?.note ?? 'no task ran'}. This is the model command failing, not the instructions. Stop and tell the user.`,
      {unanswered: measured.tasks.length}
    );
  }
  if (measured.unscored.length > 0) {
    return unjudged(
      `The student's answers could not all be scored: ${measured.unscored.join('; ')}. Stop and tell the user.`,
      {unscored: measured.unscored.length}
    );
  }

  const margin = numberOption(gate, 'margin', DEFAULT_MARGIN);
  const scores = summary(measured.tasks);
  const needed = baseline.all - margin;
  const heldNeeded =
    scores.held === null || typeof baseline.held !== 'number'
      ? null
      : baseline.held - numberOption(gate, 'heldOutMargin', margin);
  const meetsAll = reaches(scores.all, needed);
  const meetsHeld = heldNeeded === null || reaches(scores.held, heldNeeded);
  const pass = meetsAll && meetsHeld;
  const open = measured.tasks.filter(task => !task.holdout);
  writeRecord(bench.folder, [RESULTS_FILE], {
    pass,
    round: failedSoFar + (pass ? 0 : 1),
    benchSha256: bench.sha256,
    instructionsSha256: instructions.sha256,
    target: bench.target,
    command: student.command,
    margin,
    heldOutMargin: numberOption(gate, 'heldOutMargin', margin),
    student: {all: scores.all, held: scores.held},
    teacher: {all: baseline.all, held: baseline.held ?? null},
    scores: Object.fromEntries(open.map(task => [task.id, task.score])),
  });
  const evidence = {
    student: scores.all,
    teacher: baseline.all,
    needed,
    tasks: scores.count,
    ...(heldNeeded === null
      ? {}
      : {
          studentHeldOut: scores.held,
          teacherHeldOut: baseline.held,
          neededHeldOut: heldNeeded,
          heldOut: scores.heldCount,
        }),
    instructionsSha256: instructions.sha256,
    // Kept with every measurement, where results.json holds only the last:
    // how each task moved from round to round. Held-out tasks are left out
    // here as everywhere.
    scores: Object.fromEntries(open.map(task => [task.id, task.score])),
  };
  const overall = `${shown(scores.all)} against the teacher's ${shown(baseline.all)} over ${scores.count} task(s)`;
  const heldOut =
    heldNeeded === null
      ? ''
      : ` Over the ${scores.heldCount} held-out task(s): ${shown(scores.held)} against ${shown(baseline.held)}, needing ${shown(heldNeeded)}.`;
  if (pass) {
    return {
      pass: true,
      message: `The student meets the teacher: ${overall}, within the ${shown(margin)} allowed.${heldOut} Measured with ${bench.target} as it is now.`,
      evidence,
    };
  }

  const behind = open
    .map(task => ({...task, teacher: Number(baseline.scores[task.id] ?? 0)}))
    .filter(task => task.score < task.teacher)
    .sort((a, b) => b.teacher - b.score - (a.teacher - a.score));
  const lines = behind.slice(0, MAX_LISTED).map(task => {
    const where = task.answered
      ? `Student: ${studentRuns}/${task.id}.answer.md.`
      : `The student gave no answer: ${task.note}.`;
    const reasons =
      task.answered && task.kind === 'rubric'
        ? ` The judge's reasons: ${studentRuns}/${task.id}.judge.md.`
        : task.answered
          ? ' Its check failed.'
          : '';
    return `- ${task.id}: student ${shown(task.score)}, teacher ${shown(task.teacher)}. ${where} Teacher: ${teacherRuns}/${task.id}.answer.md.${reasons}`;
  });
  const more =
    behind.length > MAX_LISTED
      ? `\n- and ${behind.length - MAX_LISTED} more, in ${bench.folder.rel}/${RESULTS_FILE}.`
      : '';
  const why = [
    meetsAll ? null : `it scores ${overall} and needs ${shown(needed)}`,
    meetsHeld
      ? null
      : `over the ${scores.heldCount} held-out task(s) it scores ${shown(scores.held)} against ${shown(baseline.held)} and needs ${shown(heldNeeded)}. Their answers are withheld: what the instructions gained on the other tasks did not carry over, so they are being written to the tasks and not to the work`,
  ]
    .filter(part => part !== null)
    .join('; and ');
  const listed =
    lines.length > 0
      ? `\nTasks the student is behind on, furthest first:\n${lines.join('\n')}${more}`
      : '\nNo task that is not held out is behind.';
  return {
    pass: false,
    message: `The student does not meet the teacher yet: ${why}.${meetsAll ? '' : heldOut}${listed}\nRead each pair of answers. Find what the teacher did that ${bench.target} never told the student to do, and say it there as a rule that holds for any such task. Do not put a task's answer into it. Then call loop_advance again.`,
    evidence,
  };
};
