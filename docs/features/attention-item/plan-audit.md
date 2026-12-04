# One attention item when a run stops for a person — plan audit

## Spec coverage

| Criterion | Tasks                                                          | Covered? |
| --------- | -------------------------------------------------------------- | -------- |
| AC-1      | T-7, T-11, T-17, T-20, T-22, T-26                              | yes      |
| AC-2      | T-8, T-11, T-17, T-20                                          | yes      |
| AC-3      | T-7, T-11                                                      | yes      |
| AC-4      | T-1, T-3, T-10, T-12, T-13, T-14, T-19, T-21, T-22, T-23, T-24 | yes      |
| AC-5      | T-3, T-10                                                      | yes      |
| AC-6      | T-10, T-13, T-19                                               | yes      |
| AC-7      | T-2, T-10                                                      | yes      |
| AC-8      | T-19                                                           | yes      |
| AC-9      | T-6, T-10, T-15, T-19                                          | yes      |
| AC-10     | T-2, T-10, T-19                                                | yes      |
| AC-11     | T-4, T-10                                                      | yes      |
| AC-12     | T-3, T-10, T-25                                                | yes      |
| AC-13     | T-5, T-10                                                      | yes      |
| AC-14     | T-16, T-19                                                     | yes      |
| AC-15     | T-9, T-11, T-17, T-20                                          | yes      |
| AC-16     | T-8, T-11, T-17, T-20                                          | yes      |
| AC-17     | T-18, T-20                                                     | yes      |
| AC-18     | T-11, T-20                                                     | yes      |
| AC-19     | T-8, T-11, T-20                                                | yes      |
| AC-20     | T-14, T-19                                                     | yes      |
| AC-21     | T-2, T-10                                                      | yes      |

Every risk in impact.md has a task: an agent's text in a command (T-8, T-11,
T-20), the signature (T-3, T-10), the unchanged payload (T-4, T-10), a choice
with a whole run (T-6, T-15), a flood of text (T-7, T-9, T-11), the other
callers of `settleDecision` (T-2, T-3, T-10).

## Architecture conformance

All tasks conform. The one new file, `apps/cli/src/cli_approve_choice.test.ts`,
is under "File placement" with the file it copies. No task writes again what
exists: T-9 uses `blocks`, T-14 uses `whole` and `engine.decisions`, T-16 and
T-17 use `oneLine`, T-18 uses `agentText`.

Edges: each place data arrives from outside names its check (the stored
options in `catch_up.ts`, `--option` in the command, the choice in
`resolveDecision`), and each list is bounded (6 options, 3 checks, 300 and
2,000 characters).

## Findings

| ID  | Severity | Where                                           | Problem                                                                                                                                                      | Recommendation                                                                                          |
| --- | -------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | spec.md AC-19 to AC-21                          | Three criteria were added to the spec during planning, after the specification phase had passed. They are numbered after the last and change no earlier one. | Left: the plan says so under "Review of inputs".                                                        |
| F-2 | Minor    | architecture.md "Data flow" step 3, plan.md T-9 | The item for a stopped run names `lilcaddie abort` as the command that ends it; no task says where that command's name comes from, and it is human-only.     | Name it as a literal beside the approve command, as `lilcaddie resume` is named for a paused run today. |
| F-3 | Minor    | spec.md AC-8, plan.md T-19                      | That an agent is refused an approval is today's behaviour; the test proves it still holds with the new options.                                              | Left.                                                                                                   |

## Verdict

pass: every criterion has tasks, the plan and the architecture agree, and the three findings are minor notes.
