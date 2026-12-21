---
name: lilcaddie-feature-plan
description: 'Use when a lilcaddie feature run is in its planning phase: reviewing the specification, investigation and impact analysis, then breaking the feature into atomic tasks grouped into work units that own separate files.'
---

# Plan

Review what the earlier phases produced, then break the work into atomic tasks, grouped into work units that each own their own files. Units that share no file can be built by separate workers at the same time without overlapping.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `plan`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/features/<slug>/spec.md` (what), `docs/features/<slug>/investigation.md` (where), `docs/features/<slug>/research.md` (which options exist) and `docs/features/<slug>/impact.md` (what to watch), in full.
3. If `docs/features/<slug>/plan-audit.md` exists, this is a revision: read it, and fix every finding it lists.
4. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.

## 2. Write

Exactly one file: `docs/features/<slug>/plan.md`.

Use exactly these headings, in this order:

```markdown
# <Feature name> — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. No conflicts.
- research.md against investigation.md: the recommended option fits the conventions found. No conflicts.
- Unknowns carried forward: none.

## Approach

One paragraph: the order of work, and why that order.

## Work units

### U-1 Export logic

Files: `src/orders/export.ts`, `src/orders/csv.ts`
Depends on: none

- [ ] T-1 [AC-1] Add `exportOrders`, returning one row per order for one user (`src/orders/export.ts`)
- [ ] T-2 [AC-2] Return only the header row when there are no orders (`src/orders/export.ts`)
- [ ] T-3 [AC-1] Add `toCsv`, quoting every field (`src/orders/csv.ts`)

### U-2 Export route

Files: `src/api/orders.ts`
Depends on: U-1

- [ ] T-4 [AC-1] Add `GET /orders/export`, calling `exportOrders` (`src/api/orders.ts`)
- [ ] T-5 [AC-3] Refuse unauthenticated requests with status 401 (`src/api/orders.ts`)
```

## 3. Steps

1. REVIEW. Compare the four documents with each other. Check: (a) every acceptance criterion has a place in the code that the investigation found; (b) every risk in the impact analysis is covered by a criterion or can be covered by a task; (c) no "Unknown" in the investigation blocks a criterion; (d) the option the research recommends fits the constraints the investigation found; (e) the documents use the same names for the same things.
2. Write what the review found under "Review of inputs", one line per check. Write "No conflicts" where there are none. If a check fails in a way you cannot resolve by planning, STOP and tell the user which check failed and why.
3. List every `AC-` id from the spec. For each, write the tasks that deliver it.
4. For each risk in `impact.md`, confirm a task addresses it. If none does, add one.
5. For each obligation, confirm the code already holds it or a task makes it hold. If neither, add a task under the criterion it serves, with the id of the rule in its text.
6. List every file any task touches.
7. ISOLATE. Group the tasks into work units so that every file belongs to EXACTLY ONE unit. Two tasks that touch the same file MUST be in the same unit.
8. Give each unit a heading `### U-<n> <name>`, then a line `Files:` listing every file it owns in backticks, then a line `Depends on:` naming the units it needs finished first, or `none`.
9. Order the units so each depends only on units above it. Order the tasks inside a unit so each depends only on tasks above it.
10. Number the tasks `T-1`, `T-2`, … from top to bottom, with no gaps.
11. Check: no file appears in two `Files:` lines. Check: every `AC-` id appears in at least one task.
12. Write the Approach paragraph, saying which units can be built at the same time.
13. Call `loop_advance`.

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

- You MUST NOT list the same file under two units. If two units need one file, merge them, or move the work so that only one touches it.
- You MUST NOT list a folder in `Files:` when another unit owns a file inside it.
- You MUST NOT make a unit depend on a unit below it.
- You MUST NOT add a task that serves no acceptance criterion.
- You MUST NOT write tasks for tests. Tests have their own phase.
- You MUST NOT write code in this phase.
- You MUST NOT change `spec.md`, `investigation.md`, `research.md` or `impact.md`. If one is wrong, STOP.
- You MUST NOT plan around a package or an approach that `research.md` does not list. If you need one, STOP.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The review finds the earlier documents contradict each other.
- A criterion cannot be delivered with the code as the investigation describes it.
- A risk in the impact analysis has no criterion and no task can cover it.
- Delivering the spec needs something the spec lists as a non-goal.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/plan.md` exists.
- It has the sections "Review of inputs", "Approach" and "Work units", and none is empty.
- It contains at least one id of the form `T-<number>`.
- It has at least one `### U-<number>` unit; every task line is inside a unit; every unit has tasks, a `Files:` line with at least one backticked path, and a `Depends on:` line.
- No file is owned by two units, and no unit owns a folder that holds another unit's file.
- Every unit depends only on units written above it.
- Every `AC-<number>` id that appears in `spec.md` also appears in `plan.md`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The architecture phase reads the plan. The audit phase checks it against the spec. The `implement` phase gives each work unit to one worker, which may touch only that unit's files.
