# The process fits the change — impact

## Files and modules touched

| File or module                                                                                                                                                                                   | New, changed or removed                            | What depends on it                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `apps/cli/src/commands/project.ts`                                                                                                                                                               | changed                                            | `apps/cli/src/commands/setup.ts` calls `scaffoldProject`; `apps/cli/src/cli.test.ts` reads `init`'s output              |
| `apps/cli/src/commands/setup.ts`                                                                                                                                                                 | changed                                            | `apps/cli/src/setup.test.ts`; the guide's set-up pages quote its closing lines                                          |
| `apps/cli/src/commands/run.ts`                                                                                                                                                                   | changed                                            | every caller of `lilcaddie start`: the flows' start commands name a loop, so they are unaffected                        |
| `apps/cli/src/commands/flow.ts`                                                                                                                                                                  | changed (a shared helper moves out or is exported) | `flow install` itself                                                                                                   |
| `packages/core/src/engine/runs.ts`                                                                                                                                                               | changed                                            | every run start; `run.started` is read by the viewer, the report and the record's git copy                              |
| `packages/core/src/engine/context.ts`                                                                                                                                                            | changed                                            | `advance.ts`, `records.ts`                                                                                              |
| `packages/core/src/engine/advance.ts`                                                                                                                                                            | changed                                            | every gate judged in a run                                                                                              |
| `packages/core/src/loop/gates.ts` (`GateContext`)                                                                                                                                                | changed                                            | seven places build a `GateContext`: `advance.ts`, `routing.ts`, `project/ci.ts`, `project/gate_test.ts`, and test files |
| `packages/core/src/project/gate_test.ts`                                                                                                                                                         | changed                                            | `lilcaddie gate test` and the flows' gate tests, which state what changed                                               |
| `packages/harness/flows/shared/gates/change-size.mjs`                                                                                                                                            | changed                                            | `quick` and the new `task` loop; `flows.test.ts`                                                                        |
| `packages/harness/scripts/flows/quick.cjs`                                                                                                                                                       | changed                                            | generates `packages/harness/flows/quick/`                                                                               |
| `packages/harness/scripts/flows/task.cjs`                                                                                                                                                        | new                                                | `generate.cjs`                                                                                                          |
| `packages/harness/scripts/flows/generate.cjs`, `lib.cjs`                                                                                                                                         | changed                                            | every generated flow: a change to a shared builder must leave the other fifteen flows byte-identical                    |
| `packages/harness/flows/task/`                                                                                                                                                                   | new (generated)                                    | `listFlows`, `flow install task`                                                                                        |
| `packages/harness/flows/quick/`                                                                                                                                                                  | changed (generated)                                | repositories that install `quick` from now on                                                                           |
| `packages/harness/src/flows.test.ts`, `flows_quick.test.ts`, a new `flows_task.test.ts`                                                                                                          | changed, new                                       | none                                                                                                                    |
| `apps/cli/src/cli.test.ts`, `apps/cli/src/setup.test.ts`, engine tests                                                                                                                           | changed                                            | none                                                                                                                    |
| `README.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `packages/harness/README.md`, `packages/viewer/src/docs/sections/*.ts`, `site/index.html`, `site/docs.html` (generated) | changed                                            | `docs.test.ts` holds `site/docs.html` to the viewer's sections                                                          |

`slop-score.mjs` and `pr-synced.mjs` also read `changes()`; they are meant per
phase and are not changed.

## Behaviour that changes

- `lilcaddie init` and `lilcaddie setup` install `quick` as well as `feature`
  and `onboard`, and print a different next step. A script that reads their
  output for "Next: lilcaddie start example" would no longer find it.
- `init` and `setup` install a flow with a scanner's command empty when that
  scanner is not on the machine, where they used to install the default and
  warn. Such a project's security phases skip that scanner until the person
  sets it; the install says so.
- `lilcaddie start --goal "…"` with no loop starts `quick` where it was a usage
  error.
- A `quick` run is stopped for size on the total changed since the run began,
  where it was stopped on what one phase changed. A run that used to pass by
  spreading files over two phases now fails.
- A seventeenth flow, `task`, is listed and can be installed.
- Repositories that already installed `quick` keep their copy of its loop: the
  per-run count reaches them only when they install the flow again. Their copy
  of the gate file is likewise theirs.
- Every run records how the working tree stood when it started.

## Risks

| Risk                                                                                                     | Likelihood | Effect                                                   | How it will be caught                                                                                                                       |
| -------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| A new gate file runs under an older engine (or the reverse) and the per-run count is missing             | medium     | the gate throws, or silently counts per phase            | a test of the gate with a context that lacks the per-run reading: it must fall back to the per-phase count, and say so                      |
| A run started before this change has no starting tree recorded                                           | certain    | its size cannot be counted per run                       | a test that such a run is reported "not judged", never passed (AC-20), or falls back per phase                                              |
| Recording the tree at every run start slows `start` in a large repository                                | low        | a slower start                                           | the existing engine tests' timings; one `git status` is what a `scope` phase already pays                                                   |
| Changing a shared builder in `lib.cjs` alters another flow                                               | medium     | fifteen flows change under people who did not ask        | `flows_generated.test.ts`, and the diff of `packages/harness/flows/` must show only `quick/` and `task/`                                    |
| Leaving a scanner out silently weakens a project                                                         | medium     | a first-time user believes they are scanned              | a test that the install names each scanner left out and the command that adds it (AC-9, AC-10)                                              |
| `init` on a machine with no scanners and `flow install` by hand now behave differently                   | certain    | confusion                                                | the guide says so in one place; the spec's non-goals keep `flow install` as it is                                                           |
| The default start hides a mistake: a person who forgot the loop name gets a `quick` run                  | low        | an unwanted run to abort                                 | `start` prints which flow it began and why; a test of that line                                                                             |
| Three flows at `init` install files that collide (two flows shipping the same skill with different text) | low        | `init` fails                                             | the existing test "all sixteen install side by side", extended to seventeen                                                                 |
| `task`'s review needs a reviewer template that only `feature` ships                                      | medium     | `task` cannot be installed alone                         | a test that `task` installs into an empty project and runs end to end with stand-in commands                                                |
| Documents drift: four files say sixteen flows, two say nine                                              | certain    | a wrong count somewhere                                  | the count test from `run/guide-flow-count` is not on this branch; this run corrects every count it touches and lists the rest for the owner |
| The feature flow this run uses is itself an older installed copy                                         | certain    | none for the product; the run's gates are the older ones | noted for the audit                                                                                                                         |

## Data and migrations

No table changes. One event payload gains a field: `run.started` records the
working tree at the start (the same shape a `phase.entered` already records
for a phase with `allow`). Old events without it are read as "not recorded".
The loop files `quick.json` and `task.json` are definitions, not stored data;
an installed copy is changed only by installing again.

## Rollback

Revert the commit. Nothing is one-way: events written with the extra field are
ignored by the older code, which parses payloads loosely; projects that
installed `quick` or `task` in the meantime keep working, since their loop and
gate files are their own copies, and a gate that asks for the per-run count
under an engine without it falls back to the per-phase count.
