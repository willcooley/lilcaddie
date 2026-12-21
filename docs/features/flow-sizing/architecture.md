# The process fits the change — architecture

## Approach

Nothing new is invented: the change moves one constant, adds one reading to
what a gate may ask, and adds one flow made from parts the `feature` flow
already uses. `init` and `setup` install three flows through the existing
`installFlow`, clearing the command of any scanner `missingPrograms` cannot
find. `start` falls back to the default flow when no loop is named. A run
records how the working tree stood when it began, in the event that already
marks its start, and the gate context gains `runChanges()`, built with the
same `changedSince` that serves `changes()`. The size gate reads it when its
loop file says `since: "run"`. The `task` flow is a new generator script that
calls the shared `emit`, so it gets rework after a failed review, proof that
failing tests later pass, and protected tests exactly as `feature` does.

## Components

- `packages/core/src/engine/runs.ts` — `beginRun` records the starting tree in
  `run.started`. Changed.
- `packages/core/src/engine/context.ts` — `runEntryTree` reads it back. Changed.
- `packages/core/src/loop/gates.ts` — `GateContext.runChanges`. Changed. An
  addition to an interface custom gates are given: every existing gate keeps
  working, since none calls it.
- `packages/core/src/engine/advance.ts` — builds `runChanges`. Changed.
- `packages/core/src/engine/routing.ts`, `packages/core/src/project/ci.ts`,
  `packages/core/src/project/gate_test.ts` — the other places a gate context
  is built. Changed.
- `packages/harness/flows/shared/gates/change-size.mjs` — the option `since`.
  Changed. With the option absent it behaves exactly as today.
- `packages/harness/scripts/flows/lib.cjs` — the reviewer builder takes a flow
  and an area. Changed; `feature`'s generated files stay byte-identical.
- `packages/harness/scripts/flows/quick.cjs` — asks for the per-run count.
  Changed.
- `packages/harness/scripts/flows/task.cjs` — declares the `task` flow. New.
- `packages/harness/scripts/flows/generate.cjs` — requires it. Changed.
- `packages/harness/flows/task/` — the generated flow. New.
- `packages/harness/flows/quick/` — regenerated. Changed.
- `apps/cli/src/commands/project.ts` — the flows `init` installs, the scanners
  left out, the next step. Changed.
- `apps/cli/src/commands/setup.ts` — its report and next step. Changed.
- `apps/cli/src/commands/run.ts` — `start` with no loop named. Changed.
- `apps/cli/src/commands/flow.ts` — exports what `project.ts` needs to report
  a scanner left out. Changed.
- The documents listed in the plan's U-5. Changed.

## File placement

- `packages/harness/scripts/flows/task.cjs` — used by: `generate.cjs` only.
  Kind: source, a generator script. Role: declares one flow. Copies:
  `packages/harness/scripts/flows/quick.cjs`, beside it.
- `packages/harness/flows/task/` — used by: `listFlows` in
  `packages/harness/src/flows.ts`, which reads every folder there. Kind:
  generated files. Role: the flow as it is installed. Copies:
  `packages/harness/flows/quick/`, beside it.
- `packages/harness/src/flows_task.test.ts` — written in the tests phase.
  Kind: test. Copies: `packages/harness/src/flows_quick.test.ts`, beside it.

## Data flow

One `quick` run, from a fresh repository:

1. A person runs `lilcaddie init`. The command line's argument parser is the
   one place that checks what was typed. `scaffoldProject` asks
   `missingPrograms` which scanner programs are on the PATH, and installs
   `quick`, `feature` and `onboard` with the missing ones' commands empty. At
   most three scanners and three flows: the work is bounded by those lists.
2. The person runs `lilcaddie trust`, then `lilcaddie start --goal "…"`. The
   goal is checked by `nonEmpty` and its length by the engine, as today. With
   no loop named, `start` asks the loaded project whether it has `quick`, and
   calls `engine.startRun('quick', …)`. Whether a run may start (trust, no
   live run) is decided in `startRun`, unchanged.
3. `beginRun` writes the run's row and the `run.started` event in the one
   transaction it already uses, now with `tree: worktreeState(root)` in the
   payload. Two starts at once are already serialised by that transaction and
   the cursor's epoch.
4. At the build phase's gate, the engine builds the gate context.
   `runChanges()` reads the `run.started` payload through `runEntryTree`,
   which parses it with `worktreeStateSchema`; a payload without a tree gives
   null. It then calls `changedSince(root, tree)`: one `git diff --name-only`
   and one `git status`, whose output is as large as the number of changed
   files, at most every file in the repository; it is held as a set of names.
5. `change-size.mjs`, told `since: "run"`, takes that list, drops the run's
   own page, fails on a sensitive path, and fails when more than `maxFiles`
   remain. Null gives "could not be judged".
6. The check phase's gate does the same and so counts the same run.

A `task` run follows the same steps with `maxFiles` 25, and its review phase
asks `instructions_issue` for the reviewer's instructions, which the engine
renders from `task-review-instructions` as it does for `feature`.

## Decisions

- **D-1** Use OPT-1: the short flow as the default, a middle flow started by
  name, the size measured by a gate. Why: it keeps every blocking check and
  asks no model how big a change is. Reversible: yes.
- **D-2** Record the starting tree in the payload of `run.started`. Why: the
  event already marks the moment, is written in the run's first transaction,
  and a payload field is not a table change. Reversible: yes; older code
  ignores the field.
- **D-3** Add `runChanges()` beside `changes()` instead of changing what
  `changes()` means. Why: `slop-score` and `pr-synced` rely on the per-phase
  meaning, and so may gates other repositories wrote. Reversible: yes while no
  outside gate uses it; after that it is a public interface.
- **D-4** The gate counts per run only when its loop says `since: "run"`, and
  falls back to the per-phase count, saying so, under an engine without
  `runChanges`. Why: installed copies of the loop and the gate are the
  repository's own and are not updated together. Reversible: yes.
- **D-5** Build `task` with the shared `emit` and phase builders, and fold
  security, integration tests and the checks for a user interface into one
  `check` phase with no document. Why: one source for the phase rules the two
  flows share, and the owner's limit of three documents. Reversible: yes.
- **D-6** Only the command line's `start` gets a default; the `loop_start`
  tool still requires a loop. Why: an agent that names no loop should be
  routed or told, not handed a run; the criterion is about a person at a
  terminal. Reversible: yes.
- **D-7** `init` and `setup` leave a missing scanner out of every flow they
  install; `flow install` by hand keeps its present behaviour. Why: the
  owner's answer, and one machine should not be told two things in one
  command. Reversible: yes.

## Alternatives rejected

- OPT-2, named kinds of spec with no approval between documents: the choice by
  name is kept (D-1), but dropping the checks between steps is rejected,
  because lilcaddie's gates are what it is for.
- OPT-3, a front door that advises what to run: rejected because the adviser
  is a model's judgement, which the owner ruled out, and it is one more agent
  to maintain.
- OPT-4, one light flow with nothing enforced: rejected because it removes the
  blocking checks.
- OPT-5, a checklist applied before starting: rejected as a mechanism, because
  half its statements need a person; its measurable statements (files touched,
  kind of file) are what the size gate already counts.
- Recording the tree in the first `phase.entered`: rejected because a run that
  returns to its first phase writes a second one.
- A new event kind for the starting tree: rejected because one fact about the
  start of a run belongs in the event that says it started.
