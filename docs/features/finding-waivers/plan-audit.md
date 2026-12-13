# Finding waivers — plan audit

## Spec coverage

| Criterion | Tasks                               | Covered |
| --------- | ----------------------------------- | ------- |
| AC-1      | T-1, T-3, T-5, T-8, T-9, T-11, T-30 | yes     |
| AC-2      | T-12, T-14                          | yes     |
| AC-3      | T-5, T-10, T-11, T-13, T-14         | yes     |
| AC-4      | T-15 to T-19, T-29, T-38            | yes     |
| AC-5      | T-4, T-19, T-38                     | yes     |
| AC-6      | T-22, T-40                          | yes     |
| AC-7      | T-27, T-30, T-35                    | yes     |
| AC-8      | T-31, T-32, T-36                    | yes     |
| AC-9      | T-26, T-43                          | yes     |
| AC-10     | T-26, T-43                          | yes     |
| AC-11     | T-2, T-4, T-25, T-42                | yes     |
| AC-12     | T-26, T-43                          | yes     |
| AC-13     | T-47                                | yes     |
| AC-14     | T-23                                | yes     |
| AC-15     | T-23                                | yes     |
| AC-16     | T-24                                | yes     |
| AC-17     | T-6, T-21                           | yes     |
| AC-18     | T-20                                | yes     |
| AC-19     | T-5, T-7                            | yes     |
| AC-20     | T-17, T-28, T-39, T-44, T-45        | yes     |
| AC-21     | T-28, T-44                          | yes     |
| AC-22     | T-3, T-7                            | yes     |

Every criterion has at least one task that builds it and one that tests it.

## Architecture conformance

- Every component of architecture.md is owned by one unit, and every new file in a `Files:` line is under "File placement".
- D-1 is T-15 to T-19; D-2 is T-6 and T-21; D-3 is T-3; D-4 is T-31 and T-32; D-5 is T-28; D-6 is T-9 to T-11; D-7 is T-49.
- The data flow's one transaction for the count and the insert is T-24; the settled-twice refusal is T-26; `emitHuman` for a person's action is T-25 and T-26.
- Units depend only on units above them: U-2 on U-1, U-3 on U-1 and U-2, U-4 and U-5 on U-3, U-6 on U-4 and U-5.

## Findings

| Id   | Severity | Finding                                                                                                                                                                                                    |
| ---- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PA-1 | minor    | "Review of inputs" in plan.md names tasks by numbers from an earlier draft (T-9 and T-10, T-27, T-41, T-38). The tasks meant are T-9 to T-11, T-35 (a ledger with the new kinds read back), T-51 and T-49. |
| PA-2 | minor    | Data flow step 4 caps the read of waivers in force at 1,000 rows; no task says so. It belongs in T-27.                                                                                                     |
| PA-3 | minor    | Data flow step 2 limits rule, file and line text to 500 characters each; no task says so. It belongs in T-19 and T-38.                                                                                     |
| PA-4 | minor    | Impact's risk of an older build reading a ledger with kinds it does not know is tested only from this build's side (T-35). An older build cannot be run from here; this stays a stated limit.              |

None is critical: each is a detail the tasks named already own, to be built as the architecture says.

## Verdict

pass. All 22 criteria are covered, the plan follows the architecture, and the four findings are minor.
