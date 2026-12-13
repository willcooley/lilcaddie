---
name: lilcaddie-tune-cases
description: "Use when a lilcaddie tune run is in its cases phase: agreeing with a person which past runs a change to lilcaddie's own instructions will be measured on."
---

# Cases

Choose the past runs a change will be measured on. A case is a run that completed, kept with its goal and the commit it began at: its work can be done again, and the run’s own gates say how it went. Everything after this phase is measured on these cases, so cases that do not look like the usual work tune the text for the wrong thing. A person approves them before any agent is started.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `cases`. If it is not, STOP: you are using the wrong skill.
2. Read the goal. It says which text is to be made better: a phase’s instructions in a loop, or a skill.
3. Run `lilcaddie tune report`. It sets how phases came out beside each version of the instructions and each memory shown, and lists the checks that failed repeatedly. That is where the text is weakest.
4. List the cases there are: the files in `.lilcaddie/cases/`. Each is one completed run: its `loop`, `goal`, `commit` and how often each gate failed.
5. Call `memory_recall` with the loop’s name. An earlier run may have recorded what agents get wrong in it.

## 2. Write

Exactly one file: `docs/tune/<slug>/tune.json`, in this form:

```json
{
  "cases": [
    {"case": "r_mx81xifbe91e8b"},
    {"case": "r_mx81y2k04c7a11"},
    {"case": "r_mx820pq9d2e5f0", "holdout": true}
  ]
}
```

## 3. Steps

1. Choose a slug: lower case, digits and hyphens, e.g. `build-instructions`. Call `output_set` with key `slug`.
2. Choose at least 3 cases, and at most 12, all of the loop whose text the goal names. Prefer cases whose gates failed before they passed: a case that went through at the first try leaves nothing to gain.
3. If there are too few cases, STOP and tell the person which completed runs could be kept: `lilcaddie ledger query --kind run.completed` lists them, and a person or an agent keeps one with `lilcaddie case freeze <run-id>`.
4. Mark about one case in three `"holdout": true`, at least 1. Choose ordinary cases for this, not the odd ones. lilcaddie scores them and never shows what their checks said, so they show whether the text got better or was only fitted to the other cases.
5. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
6. Show the person the cases: each in one line with its goal, how many gate evaluations it took the first time, and whether it is held out. Say what a run costs: an agent does every case 3 times for the baseline and 3 times again for each candidate, of which there may be 4.
7. End your turn. The person approves with `lilcaddie approve` from their own terminal, or tells you what to change. After they have approved, call `loop_advance` once more.

## 4. You MUST

- Name each case by the id of the run it froze, as its file under `.lilcaddie/cases/` is named.
- Choose cases that began at a commit this repository still has.

## 5. You MUST NOT

- You MUST NOT edit a file under `.lilcaddie/` in this run, in any phase. A change is written as a candidate, measured, and put in place by a person.
- You MUST NOT edit or write a case file. A case is what a run recorded.
- You MUST NOT run the agent command or `lilcaddie tune replay` yourself. lilcaddie runs them, and only its measurement counts.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- There are fewer than 3 cases of the loop the goal names.
- You have shown the cases. Stop and wait for the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set.
- `docs/tune/<slug>/tune.json` is JSON with a `cases` list of at least 3 and at most 12, each naming a case under `.lilcaddie/cases/` that records a commit. It has no other keys.
- At least 1 case is held out, and at least one is not.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase has an agent do every case again with the text as it stands, and from then on `tune.json` and the cases are protected.
