---
name: lilcaddie-teach-benchmark
description: 'Use when a lilcaddie teach run is in its benchmark phase: agreeing with a person which instruction file is being taught to a cheaper model, and the tasks its answers will be scored on.'
---

# Benchmark

Write the benchmark: the instruction file being taught, and the tasks that show whether a model follows it well. Everything after this phase is measured against it, so a benchmark that does not look like the real work teaches the wrong thing. A person approves it before any model is run.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `benchmark`. If it is not, STOP: you are using the wrong skill.
2. Read the goal. It names the instruction file: a prompt, a skill, an agent definition or a command that a model is given before a task.
3. Read that file, all of it.
4. Find how it is used: what kind of task follows it, and what a good answer looks like. Look for real inputs in the repository: examples, fixtures, tests, transcripts, tickets.
5. Call `memory_recall` with the subject of the instructions. An earlier run may have recorded what a model gets wrong with them.

## 2. Write

Exactly one file: `docs/teach/<slug>/bench.json`, in this form:

```json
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
```

## 3. Steps

1. Find the instruction file the goal names. If it names none, or the file does not exist, STOP and ask.
2. Choose a slug: lower case, digits and hyphens, e.g. `support-replies`. Call `output_set` with key `slug`.
3. Collect at least 5 tasks. Take them from real use where you can; ask the person for real inputs when the repository has none. Each task's `prompt` is everything the model is given besides the instructions: it has no other file and no chance to ask.
4. Cover the different kinds of work the instructions ask for, and include the cases a weaker model slips on: several steps that depend on each other, a rule that is implied and never stated, an edge case, an exact output format, a request that should be refused or questioned.
5. Give each task exactly one way of scoring. Use `check` when a command can tell a right answer from a wrong one: it is run with `{answer}` replaced by the path of the file holding the answer, and exit 0 means right. Otherwise use `rubric`: three to six things a good answer does, each one something a reader could see is there or is not.
6. Mark about one task in three `"holdout": true`, at least 1. Choose ordinary tasks for this, not the odd ones. lilcaddie scores them and never shows their answers, so they show whether the instructions got better or were only fitted to the other tasks.
7. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
8. Show the person the benchmark: the instruction file, then each task in one line with how it is scored and whether it is held out. Say what a run costs: the teacher is run once per task, and the student once per task on every attempt, of which there may be 9, plus one judge call for each rubric task each time.
9. End your turn. The person approves with `lilcaddie approve` from their own terminal, or tells you what to change. After they have approved, call `loop_advance` once more.

## 4. You MUST

- Give every task an `id` in lower case, digits and hyphens, used once.
- Write each `prompt` so that it stands alone with the instructions: name every fact the answer needs.
- Make a `check` accept every right answer, not one way of writing it. Where two different texts can both be right (the same value written two ways, the same items in another order, an answer with or without a code block around it), accept each of them, or score the task with a `rubric` instead. A check that fails a right answer teaches the student the teacher’s habits, not the work, and it cannot be corrected once the benchmark is approved.
- Write a `rubric` as things to look for, not as praise. "Names the 30-day limit" can be graded; "is helpful" cannot.
- Write a `check` that fails for a wrong answer, using only programs this machine has: lilcaddie runs it in the same shell as every gate command (`cmd` on Windows, `sh` elsewhere). Try it by hand on a right answer and on a wrong one before you rely on it.

## 5. You MUST NOT

- You MUST NOT edit the instruction file in this phase. The teacher is measured with it as it is.
- You MUST NOT run the teacher or the student yourself. lilcaddie runs them, and only its measurement counts.
- You MUST NOT write a task whose answer the instruction file already gives word for word. It measures copying.
- You MUST NOT put a secret, a credential or a real person’s details in a task. Tasks are sent to the models and kept in the repository.
- You MUST NOT invent tasks when the person can give you real ones. Ask.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The goal names no instruction file, or the file does not exist.
- You cannot find or agree 5 tasks that look like the real work.
- You have shown the benchmark. Stop and wait for the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set.
- `docs/teach/<slug>/bench.json` is JSON with a `target` that is a file in the repository, outside `.lilcaddie/` and outside this run's folder.
- It has at least 5 and at most 50 tasks. Each has a unique `id`, a `prompt`, and exactly one of `check` (which names `{answer}`) and `rubric`. It has no other keys.
- At least 1 task is held out, and at least one is not.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase runs the teacher on this benchmark, and from then on `bench.json` is protected: it cannot be changed for the rest of the run. Anything wrong with a task has to be found now.
