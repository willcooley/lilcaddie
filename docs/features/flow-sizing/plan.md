# The process fits the change — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code.
  AC-1 to AC-11 in `scaffoldProject` and the `init` and `setup` commands;
  AC-12 in the scanner gate as it already behaves; AC-13 to AC-16 in the
  `start` command; AC-17 to AC-20 in the size gate and the gate context;
  AC-21 to AC-37 in a new generator script; AC-38 to AC-40 in the documents.
  No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task
  below. The risk of an older engine meeting a newer gate file has no
  criterion; T-9 covers it. No conflicts.
- research.md against investigation.md: the recommended option, OPT-1, uses
  only what the investigation found (flows, the size gate, `init`). No
  conflicts.
- Unknowns carried forward: whether the reviewer's instruction template can be
  shared between two flows (T-12 makes the builder take the flow's name, and
  the generated-files test shows `feature` unchanged); which sentences of the
  dashboard's guide repeat `docs/GUIDE.md` (T-33 finds them by search).
- One disagreement between documents and code, for the owner:
  `docs/GUIDE.md` and `site/index.html` say nine flows ship; the code ships
  sixteen. The unmerged branch `run/guide-flow-count` corrects both to
  sixteen. This plan writes seventeen in the same two sentences, so the two
  branches will conflict there and the later one wins.

## Approach

The engine comes first, because the size gate reads what it records: every run
records how the working tree stood at its start, and a gate can ask what
changed since then (U-1). The gate is then taught to count per run when its
loop asks (U-2), and the generator makes `quick` ask and writes the new `task`
flow from the builders `feature` already uses (U-3). The command line changes
are independent of all three (U-4) and can be built at the same time as U-1
and U-2. The documents come last, when the names and the printed lines are
fixed (U-5). U-1, U-2 and U-4 share no file and may be built together; U-3
waits for U-2; U-5 waits for U-3 and U-4.

## Work units

### U-1 A run records where it started

Files: `packages/core/src/engine/runs.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/loop/gates.ts`, `packages/core/src/engine/routing.ts`, `packages/core/src/project/ci.ts`, `packages/core/src/project/gate_test.ts`
Depends on: none

- [x] T-1 [AC-17] Record `worktreeState(ctx.root)` in the payload of `run.started` when a run begins (`packages/core/src/engine/runs.ts`)
- [x] T-2 [AC-17] [AC-20] Add `runEntryTree`, which parses that payload with `worktreeStateSchema` and returns null when it is absent (`packages/core/src/engine/context.ts`)
- [x] T-3 [AC-17] Add `runChanges(): readonly string[] | null` to the `GateContext` interface, documented as the files changed since the run began (`packages/core/src/loop/gates.ts`)
- [x] T-4 [AC-17] [AC-20] Build `runChanges` in the engine's gate context by calling `changedSince` with the run's starting tree, less the files gates wrote, as `changes` does (`packages/core/src/engine/advance.ts`)
- [x] T-5 [AC-20] Answer null from `runChanges` where gates are judged outside a run (`packages/core/src/engine/routing.ts`, `packages/core/src/project/ci.ts`)
- [x] T-6 [AC-19] Let `lilcaddie gate test` state `runChanges` beside `changes`, defaulting to the stated `changes` (`packages/core/src/project/gate_test.ts`)
- [x] T-50 [AC-19] R-7: check the `runChanges` key of a gate test case against the tests the review asked for, and correct it where one fails (`packages/core/src/project/gate_test.ts`)

### U-2 The size gate counts the run

Files: `packages/harness/flows/shared/gates/change-size.mjs`
Depends on: none

- [x] T-7 [AC-17] [AC-18] Read the files from `context.runChanges()` when the gate's option `since` is `run`, and say "since the run began" in its messages (`packages/harness/flows/shared/gates/change-size.mjs`)
- [x] T-8 [AC-20] Report "could not be judged" when `since` is `run` and the engine has no starting tree for the run (`packages/harness/flows/shared/gates/change-size.mjs`)
- [x] T-9 [AC-20] Fall back to the per-phase count, saying so in the message, when the context has no `runChanges` function (`packages/harness/flows/shared/gates/change-size.mjs`)
- [x] T-51 [AC-20] R-6: check the gate's answer to a `since` it does not know, and to `since: "phase"`, against the tests the review asked for, and correct it where one fails (`packages/harness/flows/shared/gates/change-size.mjs`)

### U-3 The flows

Files: `packages/harness/scripts/flows/quick.cjs`, `packages/harness/scripts/flows/task.cjs`, `packages/harness/scripts/flows/generate.cjs`, `packages/harness/scripts/flows/lib.cjs`, `packages/harness/flows/quick/`, `packages/harness/flows/task/`
Depends on: U-2

- [x] T-10 [AC-17] [AC-18] [AC-19] Give `quick`'s size gate the option `since: "run"` and reword its skills from "the phase changed" to "the run changed" (`packages/harness/scripts/flows/quick.cjs`)
- [x] T-11 [AC-17] Regenerate `quick` with `flows:generate` (`packages/harness/flows/quick/`)
- [x] T-12 [AC-32] Make the reviewer builder take the flow's name and document area, with `feature`'s output unchanged (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-13 [AC-22] [AC-25] Declare the `task` flow's `spec` phase: one document with numbered acceptance criteria and the `slug` output, written to `docs/tasks/<slug>/` (`packages/harness/scripts/flows/task.cjs`)
- [x] T-14 [AC-26] Declare the `plan` phase with the gate that traces every criterion of the spec into the plan (`packages/harness/scripts/flows/task.cjs`)
- [x] T-15 [AC-27] Declare the `tests` phase with the test command run by lilcaddie and required to fail (`packages/harness/scripts/flows/task.cjs`)
- [x] T-16 [AC-28] [AC-29] Declare the `build` phase with the test command required to pass and the test files protected by `TEST_GLOBS` (`packages/harness/scripts/flows/task.cjs`)
- [x] T-17 [AC-30] [AC-31] Give the `build` phase the size gate with `maxFiles` 25 and `since: "run"` (`packages/harness/scripts/flows/task.cjs`)
- [x] T-18 [AC-32] [AC-33] Declare the `review` phase from `reviewLoop` with the reviewer of T-12, returning to `build` when the verdict is not approval (`packages/harness/scripts/flows/task.cjs`)
- [x] T-19 [AC-34] [AC-35] Declare the `check` phase with the scanner gate in mode `clean` and the integration command required to pass (`packages/harness/scripts/flows/task.cjs`)
- [x] T-20 [AC-36] Declare the `ship` phase from `shipLoop` (`packages/harness/scripts/flows/task.cjs`)
- [x] T-21 [AC-23] [AC-37] Write the seven skills, naming the spec, the plan and the review as the only documents the agent writes (`packages/harness/scripts/flows/task.cjs`)
- [x] T-22 [AC-24] Emit the start command with `startCommand` (`packages/harness/scripts/flows/task.cjs`)
- [x] T-23 [AC-21] Require the new script from the generator (`packages/harness/scripts/flows/generate.cjs`)
- [x] T-24 [AC-21] [AC-22] Generate the `task` flow with `flows:generate` (`packages/harness/flows/task/`)
- [x] T-42 [AC-34] R-5: Tell the builder, in the `task` build skill, what to do when the run came back from the `check` phase: read what the scanner, the integration tests or the tool reported, and fix that (`packages/harness/scripts/flows/task.cjs`, `packages/harness/flows/task/`)
- [x] T-43 [AC-32] R-12: Let a flow say how its reviewer's instruction files are named, in place of the generator testing for the name `feature`, and drop the comment that tells the story of the change (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-44 [AC-36] R-13: Fail the generator when the wording `task` replaces in the shared ship phase is no longer there (`packages/harness/scripts/flows/task.cjs`)
- [x] T-45 [AC-33] R-4: Keep the route every flow with a review shares, back through `tests` to `build`, say so in the `task` review skill's handoff, and record the decision for the audit (`packages/harness/scripts/flows/task.cjs`)

### U-4 The command line

Files: `apps/cli/src/commands/project.ts`, `apps/cli/src/commands/setup.ts`, `apps/cli/src/commands/run.ts`, `apps/cli/src/commands/flow.ts`
Depends on: none

- [x] T-25 [AC-1] [AC-2] [AC-3] [AC-4] [AC-7] Make `scaffoldProject` install `quick`, then `feature`, then `onboard` through `installFlow`, and set `DEFAULT_FLOW` to `quick` (`apps/cli/src/commands/project.ts`)
- [x] T-26 [AC-8] [AC-11] Pass each installed flow the empty string for every `SCANNER_VARIABLES` entry that `missingPrograms` reports missing (`apps/cli/src/commands/project.ts`)
- [x] T-27 [AC-9] [AC-10] Print each scanner left out with the `flow install --force --set` command that adds it, in place of the warning that phases will stop (`apps/cli/src/commands/project.ts`, `apps/cli/src/commands/flow.ts`)
- [x] T-28 [AC-5] Print `lilcaddie start --goal "<what to change>"` as `init`'s next step (`apps/cli/src/commands/project.ts`)
- [x] T-29 [AC-4] [AC-6] Name the three flows in `setup`'s report and print the same next step, with `feature` offered after it for larger work (`apps/cli/src/commands/setup.ts`)
- [x] T-30 [AC-13] [AC-15] [AC-16] Start `DEFAULT_FLOW` when `start` is given no loop name and the project has that loop, printing which flow was begun (`apps/cli/src/commands/run.ts`)
- [x] T-31 [AC-14] Refuse with a `LilCaddieError` whose hint says how to install `quick` or name a loop when no loop is named and the project has no `quick` loop (`apps/cli/src/commands/run.ts`)
- [x] T-38 [AC-10] R-1: Print the command that adds a scanner, and the one that changes the test command, with every other variable `init` set, so that either changes only what it names when run as printed (`apps/cli/src/commands/flow.ts`, `apps/cli/src/commands/project.ts`)
- [x] T-39 [AC-6] R-2: In `setup`'s next steps, say how to install `quick` before saying to start with a goal, where the project has no `quick` loop (`apps/cli/src/commands/setup.ts`)
- [x] T-40 [AC-13] R-3 R-8: Refuse `start` with neither a loop nor a goal as a usage error, on the `--worktree` path too (`apps/cli/src/commands/run.ts`)
- [x] T-41 [AC-16] R-11: Show the loop as optional in the usage line of `start` (`apps/cli/src/commands/run.ts`)
- [x] T-52 [AC-10] R-15: Stop exporting `forcedInstall`, which no other file imports (`apps/cli/src/commands/flow.ts`)
- [x] T-53 [AC-13] R-18: Say in the usage error of a bare `start` that a goal starts `quick` where the project has it (`apps/cli/src/commands/run.ts`)
- [x] T-54 [AC-14] R-8 R-16 R-17: Check the command line against the tests the second review asked for: the whole printed lines, the refusal on the `--worktree` path, the test names without review ids; correct the code where one fails (`apps/cli/src/commands/flow.ts`, `apps/cli/src/commands/run.ts`)

### U-5 The documents

Files: `README.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `packages/harness/README.md`, `packages/viewer/src/docs/sections/use.ts`, `packages/viewer/src/docs/sections/setup.ts`, `packages/viewer/src/docs/sections/commands.ts`, `site/index.html`, `site/docs.html`
Depends on: U-3, U-4

- [x] T-32 [AC-38] Rewrite the README's first steps to start with a goal and no flow named, and correct its count of flows (`README.md`)
- [x] T-33 [AC-38] [AC-39] Rewrite the guide's first run and its flows section to present `quick`, `task` and `feature` first with the size each is for (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/use.ts`, `packages/viewer/src/docs/sections/setup.ts`, `packages/viewer/src/docs/sections/commands.ts`)
- [x] T-34 [AC-40] Add the `task` flow to the guide's status table as built and not yet run by a model, and say there that the size gate counts per run (`docs/GUIDE.md`)
- [x] T-35 [AC-39] Correct the count and the list of flows (`docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `packages/harness/README.md`)
- [x] T-36 [AC-38] [AC-39] Bring the web page's first run, flows table and count in line with the guide (`site/index.html`)
- [x] T-37 [AC-39] Regenerate the guide page with `pnpm --filter @lilcaddie/viewer docs:site` (`site/docs.html`)
- [x] T-46 [AC-39] R-10 R-11: Add `runChanges()` to the guide's table of what a gate is told, `runChanges` to its table of a gate test case's keys, the `since` option to what it says of the size gate, and the optional loop to its `start` rows; regenerate the guide page (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`)
- [x] T-47 [AC-40] R-14: Leave the rows that say `quick` was not run by a model as they are: the run by a model is on a branch that is not merged, and its own change corrects them; say so to the owner (`docs/GUIDE.md`, `site/index.html`)

### U-6 What the review found outside the first five units

Files: `turbo.json`, `packages/viewer/src/docs/sections/howto.ts`
Depends on: none

- [x] T-48 [AC-38] R-9: Name `README.md`, `docs/GUIDE.md` and `site/index.html` among the inputs of the harness's tests, so a cached pass is not replayed after one of them changes (`turbo.json`)
- [x] T-49 [AC-19] R-10: Add `runChanges()` to the dashboard guide's table of what a gate is told, and `runChanges` to its gate test case keys where it lists them (`packages/viewer/src/docs/sections/howto.ts`)

AC-12 needs no task of its own: the scanner gate already passes over a tool
whose command is empty, and T-26 is what makes the command empty. [AC-12] is
proven by a test in the next phase.
