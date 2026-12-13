---
name: lilcaddie-teach-teach
description: 'Use when a lilcaddie teach run is in its teach phase: rewriting an instruction file, round after round, until a cheaper student model scores on the benchmark what the stronger teacher model scored.'
---

# Teach

Close the gap between the student and the teacher by changing only the instructions. A stronger model fills in what instructions leave out: the order to work in, what a term means, when a rule gives way, what the answer should look like. A weaker model does what it is told and little more. Each round you find one thing the teacher did without being told, and you tell the student.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `teach`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/teach/<slug>/bench.json` and find the `target`: the instruction file you will rewrite.
3. Read the instruction file, all of it.
4. Read `docs/teach/<slug>/lessons.md` if it exists: the rounds before this one.
5. Know the command lilcaddie itself runs for the student at this phase’s gate: `__STUDENT_COMMAND__`. You do not run it.

## 2. Write

The instruction file that `bench.json` names as `target`, and `docs/teach/<slug>/lessons.md`. Nothing else.

## 3. Steps

1. Call `loop_advance`. lilcaddie runs the student on every task and scores it. It runs a model once for every task, so it can take several minutes. Wait for it. Do NOT call it a second time while you wait.
2. If it answers that the run moved to the `confirm` phase, the student meets the teacher: call `loop_status` and use that phase’s skill.
3. Otherwise it lists the tasks the student is behind on, furthest first. For each of the first five: open the student’s answer, the teacher’s answer, and the judge’s reasons where it names them.
4. For each, write three lines under a `## Round <n>` heading in `docs/teach/<slug>/lessons.md`, after one line giving the scores lilcaddie reported: what the teacher did that the student did not; why the instructions let that happen (not said, said vaguely, buried, contradicted elsewhere, or a term left undefined); and the rule that would have prevented it.
5. Look across the tasks. Where two went wrong for the same reason, write one rule for both. Fix causes, not tasks.
6. Rewrite the instruction file. Say what was left unsaid: turn each thing the teacher worked out for itself into an instruction. Put steps in the order they are done, numbered, one action each. Where the teacher used judgement, give the rule it followed: "if X, do Y; otherwise Z", with the number or the limit. Define each term a newcomer would not know. Give the exact form of the answer, and say what to leave out. Give the reason for a rule that looks arbitrary, so that it is followed in a case the rule did not foresee.
7. Where a rule alone was not followed last round, add one worked example of it. The example MUST be a new case, not a task of the benchmark.
8. Remove or settle any two instructions that conflict, and cut what the answer never depends on: every line added makes the others weigh less.
9. Read the whole file once more as the student would: with only what is on the page.
10. Call `loop_advance` again, and go on from step 2.
11. If the score went down from the round before, undo that round’s change to the instruction file, say so in `lessons.md`, and try a different rule.

## 4. You MUST

- Write every rule so that it holds for any task of that kind, in words that do not mention the benchmark.
- Keep what the instruction file is for, the constraints its author set, and its format: front matter, headings, placeholders.
- Record every round in `lessons.md` before you call `loop_advance` again, with the scores lilcaddie reported. lilcaddie refuses to measure again, and runs nothing, until the round is there under its `## Round <n>` heading.
- Change one cause at a time when you can, so that the next score tells you whether it helped.

## 5. You MUST NOT

- You MUST NOT copy a task’s prompt, its answer, the teacher’s answer or a check’s text into the instruction file. The student has to do the work, not recognise the question.
- You MUST NOT write a rule for a held-out task. You are shown only their score, on purpose: when it stays low while the other tasks rise, your rules are too narrow. Make them more general.
- You MUST NOT edit `docs/teach/<slug>/bench.json`, or anything under `proof/` or `runs/`. They are protected, and lilcaddie writes `runs/student/` itself.
- You MUST NOT edit any file other than the instruction file and `lessons.md`.
- You MUST NOT run the student or the teacher command yourself. Only lilcaddie’s measurement counts, and each one costs the user money.
- You MUST NOT call `loop_advance` again without changing the instruction file, hoping for a better score by chance.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- lilcaddie answers that a gate could not be judged: a model command does not run, a model did not answer, or an answer could not be scored. Tell the user exactly what it said.
- The same tasks stay behind for three rounds with no gain. Tell the user which, and what the student cannot do however it is told: that is the model’s limit, not the instructions’. Ask whether to accept a wider margin, change the task, or stop.
- A teacher’s answer is itself wrong, so matching it would make the instructions worse.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- lilcaddie ran the student command for every task with the instruction file as it is now, and the student’s score over all the tasks is within 0.05 of the teacher’s.
- Its score over the held-out tasks alone is within 0.10 of the teacher’s over those tasks. That margin is wider because they are few.
- After each measurement that found the student behind, `docs/teach/<slug>/lessons.md` has a `## Round <n>` heading for it before the next one.
- The benchmark, the baseline and the teacher’s answers are unchanged.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The confirm phase measures the student once more with the instructions exactly as you leave them. A score that held once by chance sends the run back here.
