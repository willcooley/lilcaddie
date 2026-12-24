import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  BASELINE_FILE,
  ORIGINAL_FILE,
  TEACHER,
  measure,
  modelCommand,
  numberOption,
  reaches,
  readBench,
  readInstructions,
  shown,
  summary,
  writeRecord,
} from './lib/bench.mjs';

const DEFAULT_MIN_BASELINE = 0.5;

const unjudged = (message, evidence) => ({
  pass: false,
  evaluated: false,
  message,
  ...(evidence === undefined ? {} : {evidence}),
});

export default async (context, gate) => {
  const teacher = modelCommand(gate, 'command', 'the teacher model');
  if (!teacher.ok) return unjudged(teacher.message);
  const judge =
    typeof gate.options.judge === 'string' && gate.options.judge.trim() !== ''
      ? modelCommand(gate, 'judge', 'the judge model')
      : teacher;
  if (!judge.ok) return unjudged(judge.message);
  const bench = readBench(context, gate);
  if (!bench.ok) return {pass: false, message: bench.message};
  const instructions = readInstructions(bench);
  if (!instructions.ok) return {pass: false, message: instructions.message};

  const measured = await measure(context, bench, {
    role: TEACHER,
    command: teacher.command,
    judge: judge.command,
    instructions: instructions.text,
    timeoutMs: gate.options.timeoutMs,
  });
  const runs = `${bench.folder.rel}/runs/${TEACHER}`;
  if (measured.outcome !== null) return measured.outcome;
  if (measured.notFound !== null) {
    return unjudged(
      `A command of this gate does not run here. ${measured.notFound}\nA person must correct it in the loop file under .lilcaddie/loops/. Stop and tell the user.`
    );
  }
  const silent = measured.tasks.filter(task => !task.answered);
  if (silent.length > 0) {
    return unjudged(
      `The teacher did not answer ${silent.length} of ${measured.tasks.length} task(s), so there is no bar to meet: ${silent.map(task => `${task.id} (${task.note})`).join('; ')}. This is the model command failing, not the work. Stop and tell the user.`,
      {unanswered: silent.length}
    );
  }
  if (measured.unscored.length > 0) {
    return unjudged(
      `The teacher's answers could not all be scored: ${measured.unscored.join('; ')}. What was written is in ${runs}/. Stop and tell the user.`,
      {unscored: measured.unscored.length}
    );
  }

  const scores = summary(measured.tasks);
  const perTask = measured.tasks
    .map(task => `${task.id} ${shown(task.score)}`)
    .join(', ');
  const minBaseline = numberOption(gate, 'minBaseline', DEFAULT_MIN_BASELINE);
  const evidence = {
    teacher: scores.all,
    tasks: scores.count,
    heldOut: scores.heldCount,
    command: teacher.command,
  };
  if (!reaches(scores.all, minBaseline)) {
    return unjudged(
      `The teacher itself scores ${shown(scores.all)} over ${scores.count} task(s) (${perTask}), under the ${shown(minBaseline)} this gate asks of it. A benchmark the teacher cannot do sets no bar for a student: either the tasks or their checks are wrong, or the instructions do not work for any model. Its answers are in ${runs}/. Stop and tell the user what you see in them; the benchmark was approved and cannot be changed in this run.`,
      evidence
    );
  }

  fs.mkdirSync(path.join(bench.folder.dir, 'proof'), {recursive: true});
  fs.writeFileSync(
    path.join(bench.folder.dir, 'proof', ORIGINAL_FILE),
    instructions.text
  );
  writeRecord(bench.folder, ['proof', BASELINE_FILE], {
    benchSha256: bench.sha256,
    instructionsSha256: instructions.sha256,
    target: bench.target,
    command: teacher.command,
    judge: judge.command,
    all: scores.all,
    held: scores.held,
    scores: Object.fromEntries(
      measured.tasks.map(task => [task.id, task.score])
    ),
  });
  return {
    pass: true,
    message: `The teacher scores ${shown(scores.all)} over ${scores.count} task(s)${scores.held === null ? '' : `, and ${shown(scores.held)} over the ${scores.heldCount} held out`}: ${perTask}. That is the bar. Recorded in ${bench.folder.rel}/proof/${BASELINE_FILE}, with its answers in ${runs}/ and the instructions as they were in ${bench.folder.rel}/proof/${ORIGINAL_FILE}.`,
    evidence,
  };
};
