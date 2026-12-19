# The process fits the change — plan audit

## Spec coverage

| Criterion | Tasks                                                        | Covered? |
| --------- | ------------------------------------------------------------ | -------- |
| AC-1      | T-25                                                         | yes      |
| AC-2      | T-25                                                         | yes      |
| AC-3      | T-25                                                         | yes      |
| AC-4      | T-25, T-29                                                   | yes      |
| AC-5      | T-28                                                         | yes      |
| AC-6      | T-29                                                         | yes      |
| AC-7      | T-25                                                         | yes      |
| AC-8      | T-26                                                         | yes      |
| AC-9      | T-27                                                         | yes      |
| AC-10     | T-27                                                         | yes      |
| AC-11     | T-26                                                         | yes      |
| AC-12     | T-26 (the scanner gate already passes over an empty command) | yes      |
| AC-13     | T-30                                                         | yes      |
| AC-14     | T-31                                                         | yes      |
| AC-15     | T-30                                                         | yes      |
| AC-16     | T-30                                                         | yes      |
| AC-17     | T-1, T-2, T-3, T-4, T-7, T-10, T-11                          | yes      |
| AC-18     | T-7, T-10                                                    | yes      |
| AC-19     | T-6, T-10                                                    | yes      |
| AC-20     | T-2, T-4, T-5, T-8, T-9                                      | yes      |
| AC-21     | T-23, T-24                                                   | yes      |
| AC-22     | T-13, T-24                                                   | yes      |
| AC-23     | T-21                                                         | yes      |
| AC-24     | T-22                                                         | yes      |
| AC-25     | T-13                                                         | yes      |
| AC-26     | T-14                                                         | yes      |
| AC-27     | T-15                                                         | yes      |
| AC-28     | T-16                                                         | yes      |
| AC-29     | T-16                                                         | yes      |
| AC-30     | T-17                                                         | yes      |
| AC-31     | T-17                                                         | yes      |
| AC-32     | T-12, T-18                                                   | yes      |
| AC-33     | T-18                                                         | yes      |
| AC-34     | T-19                                                         | yes      |
| AC-35     | T-19                                                         | yes      |
| AC-36     | T-20                                                         | yes      |
| AC-37     | T-21                                                         | yes      |
| AC-38     | T-32, T-33, T-36                                             | yes      |
| AC-39     | T-33, T-35, T-36, T-37                                       | yes      |
| AC-40     | T-34                                                         | yes      |

## Architecture conformance

All tasks conform. The file of each task is a component in architecture.md; the
two new paths in the plan's Files lines
(`packages/harness/scripts/flows/task.cjs`, `packages/harness/flows/task/`)
each have a line under "File placement" naming the existing file they copy. No
task writes again anything the investigation lists as existing: T-1, T-4, T-25,
T-26 and T-18 are written as calls to `worktreeState`, `changedSince`,
`installFlow`, `missingPrograms` and `reviewLoop`. Every step of "Data flow"
where data arrives from outside names where it is checked (the argument parser,
`nonEmpty`, `worktreeStateSchema`), and the one read of uncontrolled size (the
list of changed files) names its bound.

## Findings

| ID  | Severity | Where                     | Problem                                                                                                                                                      | Recommendation                                                                                                            |
| --- | -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | plan.md, AC-12            | No task line carries [AC-12]; the plan says why under its last unit.                                                                                         | Prove it with a test in the tests phase, as the plan says.                                                                |
| F-2 | Minor    | plan.md T-16              | AC-29 names four phases; the task names only `build`. The other three are protected by the shared `emit` (architecture.md D-5), which the task does not say. | When building, check the generated loop protects tests in `review`, `check` and `ship`; the tests phase should assert it. |
| F-3 | Minor    | plan.md T-30              | It does not say whether the default applies with `--worktree`.                                                                                               | Apply it there too, so one command has one rule; say so in the build summary.                                             |
| F-4 | Minor    | plan.md T-15, T-19        | AC-37 limits the documents to three, but these tasks do not say their phases write none.                                                                     | T-21 carries it; the tests phase should assert the loop asks for no other document.                                       |
| F-5 | Minor    | plan.md, Review of inputs | The count of flows in two documents will conflict with the unmerged branch `run/guide-flow-count`.                                                           | For the owner at shipping: merge that branch first or drop it.                                                            |

## Verdict

pass: every criterion has a task or an existing behaviour that delivers it, and
the five findings are Minor.
