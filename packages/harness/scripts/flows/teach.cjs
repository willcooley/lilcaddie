// The teach flow: make a cheaper model do a job as well as a stronger one, by
// rewriting the instructions it is given.
//
// A stronger "teacher" model does a benchmark of tasks with an instruction
// file; its score is the bar. A cheaper "student" model then does the same
// benchmark, and the instruction file is rewritten, round after round, until
// the student scores what the teacher scored. looprig runs both models itself,
// as commands written in the loop file, and scores every answer: nothing in
// the flow rests on the agent's word for how a model did.
//
// The agent driving the run does the teaching: it reads where the student
// fell short of the teacher and writes down, as rules, what the teacher did
// without being told.
// In the text below, § stands for a backtick.
const {
  out,
  renderSkill,
  startCommand,
  shipLoop,
  REPORT_TAIL,
  named,
} = require('./lib.cjs');

const FLOW = 'teach';
const AREA = 'teach';
const F = `docs/${AREA}/<slug>`;
/** Fewer tasks than this give a score that moves too much by chance. */
const MIN_TASKS = 5;
const MIN_HOLDOUT = 1;
/** How far under the teacher the student may score, of 1. */
const MARGIN = 0.05;
/**
 * The same for the held-out tasks alone. Wider, because they are few: over
 * two of them, one mark out of ten from a judge is 0.05.
 */
const HELD_OUT_MARGIN = 0.1;
/** Rewrites of the instructions before the run goes to a person. */
const ROUNDS = 8;

const use = phase => `Use when a looprig teach run is in its ${phase}`;
const custom = (name, options = {}) => ({
  type: 'custom',
  name,
  options: {area: AREA, ...options},
});
const MEASURED = custom('bench-met', {
  command: '__STUDENT_COMMAND__',
  teacher: '__TEACHER_COMMAND__',
  judge: '__JUDGE_COMMAND__',
  margin: MARGIN,
  heldOutMargin: HELD_OUT_MARGIN,
});
/** What no phase after the benchmark is agreed may change. */
const BENCHMARK = [`docs/${AREA}/*/bench.json`];
/** What no phase after the teacher is measured may change. */
const BAR = [
  ...BENCHMARK,
  `docs/${AREA}/*/proof/**`,
  `docs/${AREA}/*/runs/teacher/**`,
];
const MINUTES =
  'It runs a model once for every task, so it can take several minutes. Wait for it. Do NOT call it a second time while you wait.';
const NOT_JUDGED =
  'looprig answers that a gate could not be judged: a model command does not run, a model did not answer, or an answer could not be scored. Tell the user exactly what it said.';

const VARIABLES = {
  teacher_command: {
    description:
      'The command that runs the TEACHER model on one task: the stronger model whose score is the bar. looprig replaces {prompt} with a file holding the instructions and then the task ({instructions} and {input} hold each alone), and takes what the command prints as the answer; if the command names {answer}, it reads the answer from that file instead. Run it with no tools, so the model cannot read the other answers in the repository.',
    default: 'claude -p --model claude-fable-5-2 --tools "" < {prompt}',
  },
  student_command: {
    description:
      'The command that runs the STUDENT model on one task: the cheaper model being taught. The same placeholders as teacher_command.',
    default: 'claude -p --model claude-haiku-5-5 --tools "" < {prompt}',
  },
  judge_command: {
    description:
      'Optional. The command that runs the model which grades answers to tasks that have a rubric. The same placeholders. Empty means the teacher command.',
    default: '',
  },
};

const PHASES = [
  {
    id: 'benchmark',
    description: `${use('benchmark phase')}: agreeing with a person which instruction file is being taught to a cheaper model, and the tasks its answers will be scored on.`,
    loop: {
      instructions: `Agree what is being taught and how it will be measured. Choose a slug and set it as the \`slug\` output first. Write docs/${AREA}/<slug>/bench.json: the instruction file ("target") and at least ${MIN_TASKS} tasks, each scored by a "check" command or by a "rubric", at least ${MIN_HOLDOUT} of them held out. Show it to the person and end your turn. Only a human approves the benchmark: it decides what "as good as the teacher" means, and its check commands are run afterwards.`,
      outputs: {
        slug: {
          pattern: '^[a-z][a-z0-9-]*$',
          description:
            "Short name for what is being taught, e.g. support-replies. It names the run's folder.",
        },
      },
      gates: [
        custom('bench-defined', {
          minTasks: MIN_TASKS,
          minHoldout: MIN_HOLDOUT,
        }),
        {type: 'approval'},
      ],
    },
    spec: {
      title: 'Benchmark',
      purpose:
        'Write the benchmark: the instruction file being taught, and the tasks that show whether a model follows it well. Everything after this phase is measured against it, so a benchmark that does not look like the real work teaches the wrong thing. A person approves it before any model is run.',
      read: [
        'Read the goal. It names the instruction file: a prompt, a skill, an agent definition or a command that a model is given before a task.',
        'Read that file, all of it.',
        'Find how it is used: what kind of task follows it, and what a good answer looks like. Look for real inputs in the repository: examples, fixtures, tests, transcripts, tickets.',
        'Call §memory_recall§ with the subject of the instructions. An earlier run may have recorded what a model gets wrong with them.',
      ],
      write: `Exactly one file: §${F}/bench.json§, in this form:

§§§json
{
  "target": "prompts/support-reply.md",
  "tasks": [
    {
      "id": "refund-after-window",
      "prompt": "A customer writes: I bought the annual plan 45 days ago and want my money back. Write the reply.",
      "rubric": "Says a refund is not available after 30 days. Offers to cancel the renewal instead. Does not promise an exception. Is under 120 words."
    },
    {
      "id": "plan-name",
      "prompt": "Which plan includes single sign-on? Answer with the plan's name only.",
      "check": "grep -qi enterprise {answer}",
      "holdout": true
    }
  ]
}
§§§`,
      steps: [
        'Find the instruction file the goal names. If it names none, or the file does not exist, STOP and ask.',
        'Choose a slug: lower case, digits and hyphens, e.g. §support-replies§. Call §output_set§ with key §slug§.',
        `Collect at least ${MIN_TASKS} tasks. Take them from real use where you can; ask the person for real inputs when the repository has none. Each task's §prompt§ is everything the model is given besides the instructions: it has no other file and no chance to ask.`,
        'Cover the different kinds of work the instructions ask for, and include the cases a weaker model slips on: several steps that depend on each other, a rule that is implied and never stated, an edge case, an exact output format, a request that should be refused or questioned.',
        'Give each task exactly one way of scoring. Use §check§ when a command can tell a right answer from a wrong one: it is run with §{answer}§ replaced by the path of the file holding the answer, and exit 0 means right. Otherwise use §rubric§: three to six things a good answer does, each one something a reader could see is there or is not.',
        `Mark about one task in three §"holdout": true§, at least ${MIN_HOLDOUT}. Choose ordinary tasks for this, not the odd ones. looprig scores them and never shows their answers, so they show whether the instructions got better or were only fitted to the other tasks.`,
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        `Show the person the benchmark: the instruction file, then each task in one line with how it is scored and whether it is held out. Say what a run costs: the teacher is run once per task, and the student once per task on every attempt, of which there may be ${ROUNDS + 1}, plus one judge call for each rubric task each time.`,
        'End your turn. The person approves with §looprig approve§ from their own terminal, or tells you what to change. After they have approved, call §loop_advance§ once more.',
      ],
      must: [
        'Give every task an §id§ in lower case, digits and hyphens, used once.',
        'Write each §prompt§ so that it stands alone with the instructions: name every fact the answer needs.',
        'Make a §check§ accept every right answer, not one way of writing it. Where two different texts can both be right (the same value written two ways, the same items in another order, an answer with or without a code block around it), accept each of them, or score the task with a §rubric§ instead. A check that fails a right answer teaches the student the teacher’s habits, not the work, and it cannot be corrected once the benchmark is approved.',
        'Write a §rubric§ as things to look for, not as praise. "Names the 30-day limit" can be graded; "is helpful" cannot.',
        'Write a §check§ that fails for a wrong answer, using only programs this machine has: looprig runs it in the same shell as every gate command (§cmd§ on Windows, §sh§ elsewhere). Try it by hand on a right answer and on a wrong one before you rely on it.',
      ],
      mustNot: [
        'You MUST NOT edit the instruction file in this phase. The teacher is measured with it as it is.',
        'You MUST NOT run the teacher or the student yourself. looprig runs them, and only its measurement counts.',
        'You MUST NOT write a task whose answer the instruction file already gives word for word. It measures copying.',
        'You MUST NOT put a secret, a credential or a real person’s details in a task. Tasks are sent to the models and kept in the repository.',
        'You MUST NOT invent tasks when the person can give you real ones. Ask.',
      ],
      stop: [
        'The goal names no instruction file, or the file does not exist.',
        `You cannot find or agree ${MIN_TASKS} tasks that look like the real work.`,
        'You have shown the benchmark. Stop and wait for the person.',
      ],
      done: [
        'The §slug§ output is set.',
        `§${F}/bench.json§ is JSON with a §target§ that is a file in the repository, outside §.looprig/§ and outside this run's folder.`,
        `It has at least ${MIN_TASKS} and at most 50 tasks. Each has a unique §id§, a §prompt§, and exactly one of §check§ (which names §{answer}§) and §rubric§. It has no other keys.`,
        `At least ${MIN_HOLDOUT} task is held out, and at least one is not.`,
        'A human has approved this phase.',
      ],
      handoff: `The next phase runs the teacher on this benchmark, and from then on §bench.json§ is protected: it cannot be changed for the rest of the run. Anything wrong with a task has to be found now.`,
    },
  },
  {
    id: 'baseline',
    description: `${use('baseline phase')}: having looprig run the stronger teacher model on the benchmark, to record the score a cheaper model has to reach.`,
    loop: {
      instructions:
        'looprig runs the teacher model on every task, with the instruction file as it stands, and records its scores as the bar. Call loop_advance and wait: it takes one model call per task. Change no file.',
      protect: BENCHMARK,
      gates: [
        custom('bench-baseline', {
          command: '__TEACHER_COMMAND__',
          judge: '__JUDGE_COMMAND__',
          minBaseline: 0.5,
        }),
      ],
      onFail: {retry: 1, then: 'escalate'},
    },
    spec: {
      title: 'Baseline',
      purpose:
        'Find out how well the teacher model does the benchmark with the instructions as they are. That score is the bar the student has to reach. looprig measures it; you change nothing.',
      read: [
        `Read §${F}/bench.json§, to know the tasks.`,
        'Know the command looprig itself runs for the teacher at this phase’s gate: §__TEACHER_COMMAND__§. You do not run it.',
      ],
      write: `No file. looprig writes §${F}/proof/baseline.json§ (the teacher's score on each task), §${F}/proof/original.md§ (the instructions as they were) and §${F}/runs/teacher/§ (each prompt and answer).`,
      steps: [
        `Call §loop_advance§. ${MINUTES}`,
        'If it answers that the run moved to the §teach§ phase, this phase is done: call §loop_status§ and use that phase’s skill.',
        'If it answers that the gate could not be judged, or that the teacher scores too low, STOP. Tell the user exactly what it said. If the teacher scored low, open two or three of its answers under §runs/teacher/§ and say what you see: a task or a check that is wrong, or instructions that do not work for any model.',
      ],
      must: [
        'Leave every file as it is. This phase measures.',
        'Report what looprig said word for word when it could not judge.',
      ],
      mustNot: [
        'You MUST NOT edit the instruction file before the teacher has been measured with it.',
        `You MUST NOT edit §${F}/bench.json§. It was approved, and it is protected.`,
        'You MUST NOT run the teacher command yourself, or write any file under §proof/§ or §runs/§.',
        'You MUST NOT call §loop_advance§ again and again to get a better score.',
      ],
      stop: [
        NOT_JUDGED,
        'The teacher scores under the least this gate asks of it.',
      ],
      done: [
        'looprig ran the teacher command for every task, and every task was answered and scored.',
        'The teacher’s score over all the tasks is at least 0.50.',
        `§${F}/proof/baseline.json§ records it.`,
      ],
      handoff:
        'The teach phase compares the student with what was recorded here. The benchmark, the baseline and the teacher’s answers are protected from now on.',
    },
  },
  {
    id: 'teach',
    description: `${use('teach phase')}: rewriting an instruction file, round after round, until a cheaper student model scores on the benchmark what the stronger teacher model scored.`,
    loop: {
      instructions: `Rewrite the instruction file until the student model scores what the teacher scored. Call loop_advance: looprig runs the student on every task and answers with the tasks it is behind on, and where its answers and the teacher's are. Read each pair, find what the teacher did that the instructions never said, write it into the instruction file as a rule that holds for any such task, and call loop_advance again. Note each round in lessons.md. Edit nothing else. You have ${ROUNDS + 1} measurements.`,
      protect: BAR,
      gates: [MEASURED],
      onFail: {retry: ROUNDS, then: 'escalate'},
    },
    spec: {
      title: 'Teach',
      purpose:
        'Close the gap between the student and the teacher by changing only the instructions. A stronger model fills in what instructions leave out: the order to work in, what a term means, when a rule gives way, what the answer should look like. A weaker model does what it is told and little more. Each round you find one thing the teacher did without being told, and you tell the student.',
      read: [
        `Read §${F}/bench.json§ and find the §target§: the instruction file you will rewrite.`,
        'Read the instruction file, all of it.',
        `Read §${F}/lessons.md§ if it exists: the rounds before this one.`,
        'Know the command looprig itself runs for the student at this phase’s gate: §__STUDENT_COMMAND__§. You do not run it.',
      ],
      write: `The instruction file that §bench.json§ names as §target§, and §${F}/lessons.md§. Nothing else.`,
      steps: [
        `Call §loop_advance§. looprig runs the student on every task and scores it. ${MINUTES}`,
        'If it answers that the run moved to the §confirm§ phase, the student meets the teacher: call §loop_status§ and use that phase’s skill.',
        'Otherwise it lists the tasks the student is behind on, furthest first. For each of the first five: open the student’s answer, the teacher’s answer, and the judge’s reasons where it names them.',
        `For each, write three lines under a §## Round <n>§ heading in §${F}/lessons.md§, after one line giving the scores looprig reported: what the teacher did that the student did not; why the instructions let that happen (not said, said vaguely, buried, contradicted elsewhere, or a term left undefined); and the rule that would have prevented it.`,
        'Look across the tasks. Where two went wrong for the same reason, write one rule for both. Fix causes, not tasks.',
        'Rewrite the instruction file. Say what was left unsaid: turn each thing the teacher worked out for itself into an instruction. Put steps in the order they are done, numbered, one action each. Where the teacher used judgement, give the rule it followed: "if X, do Y; otherwise Z", with the number or the limit. Define each term a newcomer would not know. Give the exact form of the answer, and say what to leave out. Give the reason for a rule that looks arbitrary, so that it is followed in a case the rule did not foresee.',
        'Where a rule alone was not followed last round, add one worked example of it. The example MUST be a new case, not a task of the benchmark.',
        'Remove or settle any two instructions that conflict, and cut what the answer never depends on: every line added makes the others weigh less.',
        'Read the whole file once more as the student would: with only what is on the page.',
        'Call §loop_advance§ again, and go on from step 2.',
        'If the score went down from the round before, undo that round’s change to the instruction file, say so in §lessons.md§, and try a different rule.',
      ],
      must: [
        'Write every rule so that it holds for any task of that kind, in words that do not mention the benchmark.',
        'Keep what the instruction file is for, the constraints its author set, and its format: front matter, headings, placeholders.',
        'Record every round in §lessons.md§ before you call §loop_advance§ again, with the scores looprig reported. looprig refuses to measure again, and runs nothing, until the round is there under its §## Round <n>§ heading.',
        'Change one cause at a time when you can, so that the next score tells you whether it helped.',
      ],
      mustNot: [
        'You MUST NOT copy a task’s prompt, its answer, the teacher’s answer or a check’s text into the instruction file. The student has to do the work, not recognise the question.',
        'You MUST NOT write a rule for a held-out task. You are shown only their score, on purpose: when it stays low while the other tasks rise, your rules are too narrow. Make them more general.',
        `You MUST NOT edit §${F}/bench.json§, or anything under §proof/§ or §runs/§. They are protected, and looprig writes §runs/student/§ itself.`,
        'You MUST NOT edit any file other than the instruction file and §lessons.md§.',
        'You MUST NOT run the student or the teacher command yourself. Only looprig’s measurement counts, and each one costs the user money.',
        'You MUST NOT call §loop_advance§ again without changing the instruction file, hoping for a better score by chance.',
      ],
      stop: [
        NOT_JUDGED,
        'The same tasks stay behind for three rounds with no gain. Tell the user which, and what the student cannot do however it is told: that is the model’s limit, not the instructions’. Ask whether to accept a wider margin, change the task, or stop.',
        'A teacher’s answer is itself wrong, so matching it would make the instructions worse.',
      ],
      done: [
        `looprig ran the student command for every task with the instruction file as it is now, and the student’s score over all the tasks is within ${MARGIN.toFixed(2)} of the teacher’s.`,
        `Its score over the held-out tasks alone is within ${HELD_OUT_MARGIN.toFixed(2)} of the teacher’s over those tasks. That margin is wider because they are few.`,
        `After each measurement that found the student behind, §${F}/lessons.md§ has a §## Round <n>§ heading for it before the next one.`,
        'The benchmark, the baseline and the teacher’s answers are unchanged.',
      ],
      handoff:
        'The confirm phase measures the student once more with the instructions exactly as you leave them. A score that held once by chance sends the run back here.',
    },
  },
  {
    id: 'confirm',
    description: `${use('confirm phase')}: having looprig measure the student model a second time with the rewritten instructions, so that a score reached by chance does not pass.`,
    loop: {
      instructions:
        'looprig measures the student once more, with the instruction file exactly as it is. A score that only holds once was chance. Call loop_advance and wait. Change no file.',
      protect: BAR,
      gates: [MEASURED],
      onFail: {retry: 0, then: {goto: 'teach'}},
    },
    spec: {
      title: 'Confirm',
      purpose:
        'Measure the student a second time, changing nothing. A model does not answer the same way twice, and a judge does not grade the same way twice, so one passing measurement can be luck. Instructions that pass twice are the ones a person is asked to approve.',
      read: [
        `Read §${F}/results.json§: the measurement that ended the teach phase.`,
      ],
      write: 'No file.',
      steps: [
        `Call §loop_advance§. ${MINUTES}`,
        'If it answers that the run moved to the §ship§ phase, this phase is done: call §loop_status§ and use that phase’s skill.',
        'If it answers that the run moved back to the §teach§ phase, the score did not hold. That is the intended outcome of a failed confirmation: call §loop_status§ and use the teach skill, starting from the tasks this measurement listed.',
      ],
      must: ['Leave the instruction file exactly as the teach phase left it.'],
      mustNot: [
        'You MUST NOT edit the instruction file in this phase. A change here would be approved without ever being measured twice.',
        `You MUST NOT edit §${F}/bench.json§, §${F}/results.json§, or anything under §proof/§ or §runs/§.`,
        'You MUST NOT run the student command yourself.',
      ],
      stop: [NOT_JUDGED],
      done: [
        'looprig ran the student command for every task once more, with the instruction file unchanged.',
        `The student’s score is again within ${MARGIN.toFixed(2)} of the teacher’s over all the tasks, and within ${HELD_OUT_MARGIN.toFixed(2)} over the held-out ones.`,
      ],
      handoff:
        'The ship phase asks a person to approve the instructions as they were measured here. Changing them after this sends the run back to be measured again.',
    },
  },
  {
    id: 'ship',
    description: `${use('ship phase')}: showing a person the rewritten instructions and the scores of the teacher and the student, for them to approve.`,
    loop: {
      ...shipLoop(null, FLOW),
      instructions:
        'The student has met the teacher twice. Set `summary` to one sentence saying what the instructions now tell the student that they did not before. Show the person the scores and what changed in the instruction file, pointing at report.md, then end your turn. Only a human approves. Do not change the instruction file: it is approved as it was measured.',
      protect: [...BAR, `docs/${AREA}/*/results.json`],
      outputs: {
        summary: {
          description:
            'One sentence: what the instructions now tell the student that they did not before.',
        },
      },
      gates: [
        custom('bench-kept'),
        {type: 'artifact', name: `${FLOW}-report`},
        {type: 'approval'},
      ],
      onFail: {retry: 1, then: {goto: 'confirm'}},
    },
    spec: {
      title: 'Ship',
      purpose:
        'Put the result in front of the person who owns the instructions: what the teacher scored, what the student scores now, and what was changed to get there. They decide whether the rewritten instructions replace the old ones.',
      read: [
        `Read §${F}/results.json§ and §${F}/proof/baseline.json§: the scores.`,
        `Compare §${F}/proof/original.md§, the instructions as they were, with the instruction file as it is now.`,
        `Read §${F}/lessons.md§, if the teach phase wrote one.`,
      ],
      write:
        'No file. looprig renders §report.md§ in the run’s folder from its own record.',
      steps: [
        'Call §output_set§ with key §summary§: one sentence saying what the instructions now tell the student that they did not before. If the student met the teacher with no change, say that.',
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        'Tell the person: the teacher’s score and the student’s, over all the tasks and over the held-out ones; the three or four changes to the instruction file that mattered most, each with the reason; how much longer the file is now; and which tasks the student is still behind on, if any.',
        'Say plainly what was not shown: the score is for these tasks, with these two models, measured twice.',
        'End your turn. The person approves with §looprig approve§ from their own terminal. After they have approved, call §loop_advance§ once more.',
        'If the person asks for a change to the instruction file: make it, and call §loop_advance§ until the run returns to the §confirm§ phase, where looprig measures the changed file.',
      ],
      must: [
        'Give the scores exactly as looprig recorded them.',
        'Name every task the student is still behind the teacher on.',
      ],
      mustNot: [
        'You MUST NOT change the instruction file unless the person asks. It is approved as it was measured, and looprig checks that it is the same file.',
        `You MUST NOT edit §${F}/results.json§, §${F}/bench.json§, or anything under §proof/§ or §runs/§.`,
        'You MUST NOT edit §report.md§. It is rendered again, and an edited report fails its gate.',
        'You MUST NOT say the student is as good as the teacher in general. It scored as well on this benchmark.',
      ],
      stop: ['You have shown the result. Stop and wait for the person.'],
      done: [
        'The §summary§ output is set.',
        `The instruction file is byte for byte the one looprig last measured, and §${F}/results.json§ records that measurement as passing.`,
        'The report is rendered and unedited.',
        'A human has approved this phase.',
      ],
      handoff:
        'Nothing follows this phase. The instruction file as approved is what the student model is given from now on.',
    },
  },
];

for (const phase of PHASES) {
  out(
    FLOW,
    `skills/${named(`${FLOW}-${phase.id}`)}/SKILL.md`,
    renderSkill(FLOW, phase.id, phase.description, phase.spec)
  );
}
out(
  FLOW,
  `loops/${FLOW}.json`,
  JSON.stringify(
    {
      $schema: '../schema/loop.schema.json',
      name: FLOW,
      description: `Teach a cheaper model to do a job as well as a stronger one: agree a benchmark, measure the teacher model on it, then rewrite the instruction file until the student model scores the same, measured twice. looprig runs both models and scores every answer. Each run leaves its documents in docs/${AREA}/<slug>/.`,
      budget: {maxIterations: 60},
      phases: PHASES.map(phase => ({
        id: phase.id,
        title: phase.spec.title,
        skill: named(`${FLOW}-${phase.id}`),
        ...phase.loop,
      })),
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  'flow.json',
  JSON.stringify(
    {
      name: FLOW,
      description:
        'Teach a cheaper model to match a stronger one: benchmark an instruction file with a teacher model, then rewrite it until a student model scores the same.',
      include: ['../shared'],
      variables: VARIABLES,
      next: 'Start it with: looprig start teach --goal "<the instruction file to teach>"  (or /looprig-teach <the instruction file> in your harness). looprig runs the teacher and student commands itself, once per task: check both in .looprig/loops/teach.json first.',
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `artifacts/${FLOW}-report.json`,
  JSON.stringify(
    {
      $schema: '../schema/artifact.schema.json',
      output: `docs/${AREA}/{{outputs.slug}}/report.md`,
      template: `${FLOW}-report.md`,
      description:
        'What a teach run did: the teacher’s score, the student’s, and each round, rendered from the ledger.',
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `artifacts/${FLOW}-report.md`,
  `
# {{outputs.slug}} — teach report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Summary:** {{outputs.summary}}

The scores are in the gate lines below: the teacher's under "Baseline", the
student's under "Teach" and "Confirm". The instructions as they were before
this run are in §proof/original.md§, beside this report; the tasks are in
§bench.json§, and each round is in §lessons.md§.
${REPORT_TAIL}`
);
out(
  FLOW,
  `commands/${named(FLOW)}.md`,
  `\n---\ndescription: "Teach a cheaper model to follow an instruction file as well as a stronger one, through looprig"\n---\n${startCommand(
    FLOW,
    'the instruction file to teach, and what it is for,'
  ).trim()}\n`
);
