---
name: lilcaddie-bug-plan
description: 'Use when a lilcaddie bug run is in its planning phase: reviewing the report, the reproduction and the root cause, then breaking the fix into atomic tasks grouped into work units that own separate files.'
---

# Plan

Review what the earlier phases produced, then break the work into atomic tasks, grouped into work units that each own their own files. Units that share no file can be built by separate workers at the same time without overlapping.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `plan`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/bugs/<slug>/bug.md` (what is wrong), `docs/bugs/<slug>/tests.md` (the failing tests) and `docs/bugs/<slug>/root-cause.md` (why), in full.
3. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.

## 2. Write

Exactly one file: `docs/bugs/<slug>/plan.md`.

Use exactly these headings, in this order:

```markdown
# <Bug name> — plan

## Review of inputs

- root-cause.md against bug.md: the cause explains every symptom. No conflicts.
- tests.md against bug.md: every criterion has a failing test. No conflicts.
- Where else: two other places share the mistake; both have a task below.

## Approach

One paragraph: the smallest change that removes the cause.

## Work units

### U-1 CSV quoting

Files: `src/orders/csv.ts`
Depends on: none

- [ ] T-1 [AC-2] Quote every field in `toCsv` (`src/orders/csv.ts`)

### U-2 Invoice export

Files: `src/invoices/export.ts`
Depends on: U-1

- [ ] T-2 [AC-2] Use `toCsv` instead of joining with commas (`src/invoices/export.ts`)
```

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Do ONLY this step and skip the rest. Read the rows under "Findings" in `docs/bugs/<slug>/review.md`. Answer EVERY `R-` id in `docs/bugs/<slug>/plan.md`: for each Critical or Important finding that needs a change to the code, add one unticked task line in the unit that owns the file, written `- [ ] T-<n> [R-<n>] <what to do> (<files>)`; for any other finding, add one line under "Review of inputs" naming its id and saying how it is dealt with, or why it is left. Change nothing else in the plan. Then call `loop_advance`.
2. REVIEW. Compare the three documents with each other. Check: (a) the cause in `root-cause.md` explains every symptom in the report; (b) every `AC-` id has a failing test in `tests.md`; (c) every place listed under "Where else" is real.
3. Write what the review found under "Review of inputs", one line per check. Write "No conflicts" where there are none. If a check fails, STOP and tell the user which check failed and why.
4. On your first visit to this phase, where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` now, before any code is changed, and read each rule that does not pass. If its line says it only needs the service running, start the service and run the check again. If this work is meant to make it pass, go on. Any other was failing before this run began, and the gate at the end will not pass while it does: STOP, and list those rules for the person with what each one says. They choose, for each: put it right first, in a run of its own, or set it aside for this run with `lilcaddie standards not-applicable <rule> --run <run id> --reason "<why>"` in their own terminal. You MUST NOT widen this work to fix it.
5. Write the tasks that fix the CAUSE, not the symptom. Add a task for each place listed under "Where else".
6. List every file any task touches.
7. ISOLATE. Group the tasks into work units so that every file belongs to EXACTLY ONE unit. Two tasks that touch the same file MUST be in the same unit.
8. Give each unit a heading `### U-<n> <name>`, then a line `Files:` listing every file it owns in backticks, then a line `Depends on:` naming the units it needs finished first, or `none`.
9. Number the tasks `T-1`, `T-2`, … from top to bottom. Name the `AC-` ids each serves.
10. Check: no file appears in two `Files:` lines. Check: every `AC-` id appears in at least one task.
11. Write the Approach paragraph: the smallest change that removes the cause.
12. Call `loop_advance`.

## 4. You MUST

- Write every task as exactly: `- [ ] T-<n> [AC-<n>] <what to do> (<files>)`. A task that serves several criteria names each in its own brackets: `[AC-1] [AC-2]`. A gate reads these lines.
- Put every task under a `### U-<n>` heading. A task outside a unit fails the gate.
- Give every unit both a `Files:` line and a `Depends on:` line, directly under its heading.
- List in `Files:` every file the unit's tasks create or change, each in backticks, as a path from the repository root.
- Make each task one change with one reason. A task containing "and" MUST be split.
- Keep units as independent as the code allows: prefer `Depends on: none`, so more can be built at the same time.
- Leave every checkbox unticked: `[ ]`.
- Where an existing function, type or constant already does what a task needs, write the task as a call to it, by name. A task MUST NOT write it again.
- Give every new file the folder and the name pattern of the existing files most like it, and put its test where tests of such files already sit.
- Write a task that changes the signature or the meaning of something other code calls so that it names every caller, and put every caller that must change in the same unit or in a unit that depends on it.

## 5. You MUST NOT

- You MUST NOT list the same file under two units.
- You MUST NOT plan a rewrite. Plan the smallest change that removes the cause.
- You MUST NOT add a task that fixes something other than this bug.
- You MUST NOT write tasks for tests. The reproduction already exists.
- You MUST NOT write code in this phase.
- You MUST NOT change `bug.md`, `tests.md` or `root-cause.md`. If one is wrong, STOP.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The cause does not explain the symptom.
- Removing the cause needs a change larger than a bug fix: a redesign, a migration, a new dependency.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/bugs/<slug>/plan.md` exists.
- It has the sections "Review of inputs", "Approach" and "Work units", and none is empty.
- It contains at least one id of the form `T-<number>`.
- It has at least one `### U-<number>` unit; every task line is inside a unit; every unit has tasks, a `Files:` line with at least one backticked path, and a `Depends on:` line.
- No file is owned by two units, and no unit owns a folder that holds another unit's file.
- Every unit depends only on units written above it.
- Every `AC-<number>` id that appears in `bug.md` also appears in `plan.md`.
- On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The `fix` phase gives each work unit to one worker, which may touch only that unit's files.
