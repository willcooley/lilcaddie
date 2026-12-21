---
name: lilcaddie-migration-plan
description: 'Use when a lilcaddie migration run is in its planning phase: reviewing everything learned, then breaking the change into atomic, reversible tasks grouped into work units that own separate files.'
---

# Plan

Review what the earlier phases produced, then break the work into atomic tasks, grouped into work units that each own their own files. Units that share no file can be built by separate workers at the same time without overlapping.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `plan`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/scope.md` (what must stay true), `docs/migrations/<slug>/investigation.md` (where), `docs/migrations/<slug>/research.md` (which options exist), `docs/migrations/<slug>/impact.md` (what to watch), `docs/migrations/<slug>/tests.md` and `docs/migrations/<slug>/mutation.md` (the safety net), in full.
3. If `docs/migrations/<slug>/plan-audit.md` exists, this is a revision: read it, and fix every finding it lists.
4. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.

## 2. Write

Exactly one file: `docs/migrations/<slug>/plan.md`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — plan

## Review of inputs

- scope.md against investigation.md: every behaviour has a place in the code. No conflicts.
- scope.md against impact.md: every risk is covered by a behaviour or by a task below. No conflicts.
- research.md against investigation.md: the recommended option fits the conventions found. No conflicts.
- Unknowns carried forward: none.

## Approach

One paragraph: the order of work, and why that order.

## Work units

### U-1 Export logic

Files: `src/orders/export.ts`, `src/orders/csv.ts`
Depends on: none

- [ ] T-1 [B-1] Add `exportOrders`, returning one row per order for one user (`src/orders/export.ts`)
- [ ] T-2 [B-2] Return only the header row when there are no orders (`src/orders/export.ts`)
- [ ] T-3 [B-1] Add `toCsv`, quoting every field (`src/orders/csv.ts`)

### U-2 Export route

Files: `src/api/orders.ts`
Depends on: U-1

- [ ] T-4 [B-1] Add `GET /orders/export`, calling `exportOrders` (`src/api/orders.ts`)
- [ ] T-5 [B-3] Refuse unauthenticated requests with status 401 (`src/api/orders.ts`)
```

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Do ONLY this step and skip the rest. Read the rows under "Findings" in `docs/migrations/<slug>/review.md`. Answer EVERY `R-` id in `docs/migrations/<slug>/plan.md`: for each Critical or Important finding that needs a change to the code, add one unticked task line in the unit that owns the file, written `- [ ] T-<n> [R-<n>] <what to do> (<files>)`; for any other finding, add one line under "Review of inputs" naming its id and saying how it is dealt with, or why it is left. Change nothing else in the plan. Then call `loop_advance`.
2. REVIEW. Compare the documents with each other. Check: (a) every `B-` id has a test in `tests.md`; (b) the mutation score in `mutation.md` is at least 80; (c) every risk in the impact analysis can be covered by a task; (d) the option the research recommends fits the constraints the investigation found.
3. Write what the review found under "Review of inputs", one line per check. Write "No conflicts" where there are none. If a check fails, STOP and tell the user which check failed and why.
4. Under "Approach", name the option from `research.md` you will follow, by its `OPT-` id, and say why each other option was not chosen, by id.
5. NAME THE PATTERNS. Run `lilcaddie standards list` and compare the design with the architecture patterns it lists. For each one this design uses that `standards_obligations` does not list yet (a saga, a circuit breaker, cache-aside), read it with `standards_explain`, add a line `- pattern: <id>` under "Capabilities" in `scope.md` in place of `- none` if that stands there, and name the pattern under "Approach". Then call `standards_obligations` again: it lists what each pattern requires, and says so if the project is too small for one.
6. On your first visit to this phase, where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` now, before any code is changed, and read each rule that does not pass. If its line says it only needs the service running, start the service and run the check again. If this work is meant to make it pass, go on. Any other was failing before this run began, and the gate at the end will not pass while it does: STOP, and list those rules for the person with what each one says. They choose, for each: put it right first, in a run of its own, or set it aside for this run with `lilcaddie standards not-applicable <rule> --run <run id> --reason "<why>"` in their own terminal. You MUST NOT widen this work to fix it.
7. Write the tasks. Each task leaves the code WORKING and the tests PASSING when it is done: small steps, never one big switch.
8. For each risk in `impact.md`, confirm a task addresses it. If none does, add one.
9. List every file any task touches.
10. ISOLATE. Group the tasks into work units so that every file belongs to EXACTLY ONE unit. Two tasks that touch the same file MUST be in the same unit.
11. Give each unit a heading `### U-<n> <name>`, then a line `Files:` listing every file it owns in backticks, then a line `Depends on:` naming the units it needs finished first, or `none`.
12. Number the tasks `T-1`, `T-2`, … from top to bottom. Name the `B-` ids each must keep true.
13. Check: no file appears in two `Files:` lines. Check: every `B-` id and every `OPT-` id appears in this file.
14. Call `loop_advance`.

## 4. You MUST

- Write every task as exactly: `- [ ] T-<n> [B-<n>] <what to do> (<files>)`. A task that serves several behaviours names each in its own brackets: `[B-1] [B-2]`. A gate reads these lines.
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
- You MUST NOT plan a task that leaves the tests failing until a later task.
- You MUST NOT plan any change of behaviour.
- You MUST NOT plan around a package or an approach that `research.md` does not list.
- You MUST NOT write tasks for tests. The safety net already exists.
- You MUST NOT write code in this phase.
- You MUST NOT change any earlier document, but for the `- pattern: <id>` lines under "Capabilities" in `scope.md`. If one is wrong, STOP.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The review finds the earlier documents contradict each other.
- A behaviour cannot be delivered with the code as the investigation describes it.
- A risk in the impact analysis has no behaviour and no task can cover it.
- Delivering the scope needs something the scope lists as a non-goal.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/migrations/<slug>/plan.md` exists.
- It has the sections "Review of inputs", "Approach" and "Work units", and none is empty.
- It contains at least one id of the form `T-<number>`.
- It has at least one `### U-<number>` unit; every task line is inside a unit; every unit has tasks, a `Files:` line with at least one backticked path, and a `Depends on:` line.
- No file is owned by two units, and every unit depends only on units written above it.
- Every `B-<number>` id in `scope.md` and every `OPT-<number>` id in `research.md` appears in `plan.md`.
- Where the project uses rule packs: every library pattern the work uses is tagged in `scope.md`, and lilcaddie has fixed what the work owes again, with those patterns in it.
- On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The audit phase checks it against the scope. The `migrate` phase gives each work unit to one worker, which may touch only that unit's files.
