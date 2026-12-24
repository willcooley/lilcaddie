# Clubhouse: a checkout's record reaches the organisation's server — plan audit

## Spec coverage

| Criterion | Tasks                                                                                                       | Covered? |
| --------- | ----------------------------------------------------------------------------------------------------------- | -------- |
| AC-1      | T-80, T-84, T-102                                                                                           | yes      |
| AC-2      | T-75, T-76                                                                                                  | yes      |
| AC-3      | T-2, T-16, T-19, T-20, T-21, T-23, T-24, T-43, T-49, T-50, T-54, T-64, T-72, T-79, T-82, T-84, T-116, T-117 | yes      |
| AC-4      | T-22, T-43, T-81                                                                                            | yes      |
| AC-5      | T-25                                                                                                        | yes      |
| AC-6      | T-21                                                                                                        | yes      |
| AC-7      | T-83, T-84, T-85, T-89, T-104                                                                               | yes      |
| AC-8      | T-75, T-76                                                                                                  | yes      |
| AC-9      | T-14                                                                                                        | yes      |
| AC-10     | T-15, T-44, T-116                                                                                           | yes      |
| AC-11     | T-17, T-40, T-41                                                                                            | yes      |
| AC-12     | T-14, T-44                                                                                                  | yes      |
| AC-13     | T-5, T-10, T-18                                                                                             | yes      |
| AC-14     | T-8                                                                                                         | yes      |
| AC-15     | T-8, T-42, T-45                                                                                             | yes      |
| AC-16     | T-1, T-4, T-31, T-46                                                                                        | yes      |
| AC-17     | T-26, T-32, T-33, T-34, T-35, T-39, T-48                                                                    | yes      |
| AC-18     | T-36, T-47                                                                                                  | yes      |
| AC-19     | T-32                                                                                                        | yes      |
| AC-20     | T-1, T-3, T-26, T-30                                                                                        | yes      |
| AC-21     | T-37, T-38                                                                                                  | yes      |
| AC-22     | T-27, T-86                                                                                                  | yes      |
| AC-23     | T-29                                                                                                        | yes      |
| AC-24     | T-53, T-68, T-70                                                                                            | yes      |
| AC-25     | T-53, T-69                                                                                                  | yes      |
| AC-26     | T-9, T-10, T-53, T-68, T-69, T-90                                                                           | yes      |
| AC-27     | T-6, T-11, T-19, T-28, T-54, T-71, T-72, T-85, T-89                                                         | yes      |
| AC-28     | T-7, T-12, T-67, T-89                                                                                       | yes      |
| AC-29     | T-67, T-89                                                                                                  | yes      |
| AC-30     | T-79, T-86                                                                                                  | yes      |
| AC-31     | T-88                                                                                                        | yes      |
| AC-32     | T-28, T-79, T-85, T-87                                                                                      | yes      |
| AC-33     | T-13, T-51, T-52, T-66                                                                                      | yes      |
| AC-34     | T-59, T-60, T-61, T-91, T-97, T-98, T-101, T-110                                                            | yes      |
| AC-35     | T-92, T-103                                                                                                 | yes      |
| AC-36     | T-93, T-105                                                                                                 | yes      |
| AC-37     | T-107                                                                                                       | yes      |
| AC-38     | T-94, T-106                                                                                                 | yes      |
| AC-39     | T-94, T-95, T-96, T-106                                                                                     | yes      |
| AC-40     | T-92, T-103                                                                                                 | yes      |
| AC-41     | T-78, T-108, T-113                                                                                          | yes      |
| AC-42     | T-74, T-76, T-77, T-99, T-100                                                                               | yes      |
| AC-43     | T-101                                                                                                       | yes      |
| AC-44     | T-91                                                                                                        | yes      |
| AC-45     | T-109                                                                                                       | yes      |
| AC-46     | T-55, T-56, T-57, T-58, T-62, T-63, T-64, T-65, T-111, T-112, T-113, T-114, T-115, T-118, T-119             | yes      |
| AC-47     | T-73, T-115                                                                                                 | yes      |

## Architecture conformance

This is the third audit. The first found 21 problems and the second 14; all are
answered. An independent reviewer read the design three times. The changes made
after the third reading were checked only by the design's author. Every new
file has its line under "File placement". All tasks conform, apart from the
wording in F-1 and F-2.

A condition on building, not a fault of the plan: U-2 needs
`run/clubhouse-security` signed off and merged first.

## Findings

| ID  | Severity | Where                                           | Problem                                                                                                                                                   | Recommendation                                                                    |
| --- | -------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| F-1 | Minor    | architecture.md "Components"                    | `packages/viewer/src/server.ts` changes (T-35) and is not listed; `act.ts` is.                                                                            | Read the two as one change.                                                       |
| F-2 | Minor    | architecture.md "The record", D-4; plan.md T-11 | The seal's type is written once as `lilcaddie.record` and once as `lilcaddie.record/1`; D-4 says "a fixed list" where the list may change with a release. | The table of messages and the paragraph on what is not part of the format decide. |
| F-3 | Minor    | spec.md AC-39; architecture.md data flow 10     | A damaged record shows its old mark in a list until somebody opens the run.                                                                               | Accepted: the list says when each mark was given.                                 |
| F-4 | Minor    | plan.md "Approach"                              | `pnpm verify` cannot pass between U-6 and the end of U-10.                                                                                                | Accepted: units check themselves with `--filter`.                                 |

## Verdict

pass: no Critical and no Important finding is open.
