# Land the branches finished work came back on — plan audit

## Spec coverage

| Criterion | Tasks                                | Covered? |
| --------- | ------------------------------------ | -------- |
| AC-1      | T-5, T-8, T-30 to T-32, T-38 to T-42 | yes      |
| AC-2      | T-10, T-25, T-34                     | yes      |
| AC-3      | T-7, T-22                            | yes      |
| AC-4      | T-1, T-11, T-23                      | yes      |
| AC-5      | T-2, T-23, T-25                      | yes      |
| AC-6      | T-22, T-24, T-34                     | yes      |
| AC-7      | T-21, T-34                           | yes      |
| AC-8      | T-26, T-34                           | yes      |
| AC-9      | T-10, T-27                           | yes      |
| AC-10     | T-9, T-27, T-38                      | yes      |
| AC-11     | T-4, T-14                            | yes      |
| AC-12     | T-6, T-15                            | yes      |
| AC-13     | T-16                                 | yes      |
| AC-14     | T-13, T-37                           | yes      |
| AC-15     | T-29, T-33                           | yes      |
| AC-16     | T-3                                  | yes      |
| AC-17     | T-28, T-34                           | yes      |
| AC-18     | T-36                                 | yes      |
| AC-19     | T-35                                 | yes      |
| AC-20     | T-12, T-17, T-18, T-19               | yes      |
| AC-21     | T-20                                 | yes      |

## Architecture conformance

All tasks conform. This is the second audit: the plan and the architecture
were revised after the first, and both were read again in full.

## Findings

| ID  | Severity                      | Where                                               | Problem                                                                                                                                                                                                                                                                           | Recommendation                                          |
| --- | ----------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| F-1 | Minor (was Important; closed) | `architecture.md` Components, File placement        | It named a test file that does not exist. It now names `apps/cli/src/cli_ci.test.ts` as what holds `judgeChange`, and `packages/core/src/project/drive.test.ts`, which exists, as the file the two new tests copy.                                                                | None.                                                   |
| F-2 | Minor (was Important; closed) | `plan.md` T-19, `architecture.md` Data flow 4 and 9 | A candidate that changes the definitions was set aside under an outcome the spec does not have. The landing is now refused whole, naming the candidate, as AC-20 says, and the outcome is gone.                                                                                   | None.                                                   |
| F-3 | Minor (was Important; closed) | `plan.md` T-17 to T-19, T-23 to T-26                | Two tasks were several changes each. They are now seven tasks of one change each.                                                                                                                                                                                                 | None.                                                   |
| F-4 | Minor (closed)                | `architecture.md` Data flow 3                       | The limit on the work list is now named (`MAX_LISTED`), with what it means: finished work older than that page is not seen.                                                                                                                                                       | None.                                                   |
| F-5 | Minor                         | `spec.md` AC-9, AC-10                               | "However it ended" cannot hold when the process itself is killed. T-27 now says "every ending the process survives" and T-38 puts the way to clear a leftover in the guide.                                                                                                       | The test plan covers every ending the process survives. |
| F-6 | Minor                         | `impact.md` Files and modules touched               | It lists the landing's files under `orchestrator/`; `architecture.md` D-4 places them under `project/`, with the reason.                                                                                                                                                          | None: the decision is recorded and the plan follows it. |
| F-7 | Minor (closed)                | `plan.md` T-29                                      | Which branch wins is now said: `sandbox/<id>` before `work/<id>`.                                                                                                                                                                                                                 | None.                                                   |
| F-8 | Minor                         | `architecture.md` Data flow 7                       | A candidate that conflicts in one combination may combine in another, where an earlier candidate has been left out; it is set aside for the whole landing all the same. The spec's non-goals allow it ("a candidate is left out when the failure follows it in the order given"). | None; say so in the guide.                              |

## Verdict

pass: no Critical or Important finding is open; the three Important findings of the first audit are fixed in the plan and the architecture, and were checked there.
