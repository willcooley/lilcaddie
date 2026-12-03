# Monitor mode for hooks — plan audit

## Spec coverage

| Criterion | Tasks                                                         | Covered? |
| --------- | ------------------------------------------------------------- | -------- |
| AC-1      | T-2, T-18, T-21, T-33, T-35, T-37                             | yes      |
| AC-2      | T-19, T-21                                                    | yes      |
| AC-3      | T-6, T-7, T-8, T-13, T-14, T-15, T-16, T-18, T-21, T-38, T-39 | yes      |
| AC-4      | T-5, T-8, T-15, T-21                                          | yes      |
| AC-5      | T-1, T-4, T-17, T-21                                          | yes      |
| AC-6      | T-1, T-4, T-17, T-21                                          | yes      |
| AC-7      | T-3, T-4                                                      | yes      |
| AC-8      | T-11, T-13, T-15, T-24, T-26, T-29, T-32, T-33, T-34, T-36    | yes      |
| AC-9      | T-11, T-15, T-24, T-29                                        | yes      |
| AC-10     | T-11, T-15, T-24, T-29                                        | yes      |
| AC-11     | T-11, T-15, T-24, T-29                                        | yes      |
| AC-12     | T-23, T-25, T-29                                              | yes      |
| AC-13     | T-28, T-31                                                    | yes      |
| AC-14     | T-12, T-13, T-27, T-30                                        | yes      |
| AC-15     | T-22                                                          | yes      |
| AC-16     | T-21                                                          | yes      |
| AC-17     | T-20, T-21                                                    | yes      |
| AC-18     | T-9, T-15                                                     | yes      |
| AC-19     | T-9, T-15                                                     | yes      |
| AC-20     | T-10, T-15                                                    | yes      |

Every risk in impact.md has a task or is named as uncatchable there: monitor
left on (T-27, T-28, T-30, T-31), the refactor changing a refusal (T-17,
held by the existing hook tests), an agent switching the mode (T-20, T-21),
the settings refusal blocking a flow (the existing flow tests; no task
searches the shipped skills, see F-3), the migration (T-7), a secret in a
reason (T-10, T-15), the other harnesses (T-33, T-37).

## Architecture conformance

All tasks conform to the architecture's components and decisions. Three
tasks touch files the architecture does not list under "Components":
T-35 (`packages/viewer/src/docs/sections/howto.ts`), T-39 (`docs/README.md`)
and the documents of U-5 generally. They are documents, they exist already,
and "File placement" is required only for new files, so this is noted and
not a contradiction.

Placement: every new file a task creates has a line under "File placement"
at the same path, each naming an existing file it copies
(`would_refuse.ts`, its test and README, the two migration files,
`hooks_monitor.test.ts`, `guard.ts`, `cli_guard.test.ts`).

Repetition: no task writes again what the investigation lists as existing.
T-8 calls `appendEvent`, T-10 `withoutSecrets`, T-11 reuses
`MAX_REPORT_HOURS`, T-19 `adviseTool`, T-20 `denyTool`, T-25 `printJson` and
`agentText`.

Edges: every step of "Data flow" where data arrives from outside names its
check (`parsePayload`, `configSchema`, `listWouldRefusals` for `--hours`),
and the two reads of uncontrolled size are bounded (500 rows; a count).

## Findings

| ID  | Severity | Where                                                  | Problem                                                                                                                                                                                                                               | Recommendation                                                                     |
| --- | -------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| F-1 | Minor    | plan.md "Review of inputs"                             | Three task numbers in the prose are wrong: it names T-28 for writing down what is untried (that is T-33 and T-37), T-14 for AC-17 (that is T-20), and T-21 for the brief's count (that is T-27). The task lines themselves are right. | Read the task lines, not the prose. Correct the prose if the plan is ever revised. |
| F-2 | Minor    | plan.md T-6, T-8                                       | The architecture's data flow cuts the tool name to 120 characters and the session id to 200; no task line says so.                                                                                                                    | Do it in T-8 when building `recordWouldRefuse`, and cover it in T-15.              |
| F-3 | Minor    | impact.md "Risks", plan.md U-3                         | The impact analysis names a review step, searching the shipped skills for instructions to edit `config.json`; no task does it.                                                                                                        | Do the search in the review phase and record what it finds.                        |
| F-4 | Minor    | architecture.md "Data flow" step 8, plan.md T-11, T-24 | The architecture says the command says when there are more than 500 rows; no criterion or task asks for that sentence.                                                                                                                | Keep the limit; add the sentence in T-24 as part of printing the list.             |

## Verdict

pass: every criterion has tasks, the plan and the architecture agree, and the four findings are minor notes for the build.
