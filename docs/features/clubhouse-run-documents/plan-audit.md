# Clubhouse run documents — plan audit

## Spec coverage

| Criterion | Tasks                              | Covered? |
| --------- | ---------------------------------- | -------- |
| AC-1      | T-7, T-33, T-35, T-78, T-79, T-82  | yes      |
| AC-2      | T-7, T-35                          | yes      |
| AC-3      | T-6                                | yes      |
| AC-4      | T-8, T-35                          | yes      |
| AC-5      | T-9, T-35                          | yes      |
| AC-6      | T-25, T-77, T-79                   | yes      |
| AC-7      | T-27                               | yes      |
| AC-8      | T-25                               | yes      |
| AC-9      | T-33, T-37                         | yes      |
| AC-10     | T-1, T-33, T-34, T-40              | yes      |
| AC-11     | T-2, T-40                          | yes      |
| AC-12     | T-3, T-40                          | yes      |
| AC-13     | T-16                               | yes      |
| AC-14     | T-17                               | yes      |
| AC-15     | T-4, T-18                          | yes      |
| AC-16     | T-5, T-19                          | yes      |
| AC-17     | T-21, T-77, T-81                   | yes      |
| AC-18     | T-24, T-33, T-38, T-78             | yes      |
| AC-19     | T-15, T-26, T-80                   | yes      |
| AC-20     | T-23                               | yes      |
| AC-21     | T-30                               | yes      |
| AC-22     | T-12, T-31                         | yes      |
| AC-23     | T-29                               | yes      |
| AC-24     | T-10, T-11, T-12, T-13, T-32, T-39 | yes      |
| AC-25     | T-26                               | yes      |
| AC-26     | T-41, T-50, T-56, T-63, T-83       | yes      |
| AC-27     | T-41, T-50                         | yes      |
| AC-28     | T-43, T-44, T-51, T-56, T-58       | yes      |
| AC-29     | T-52, T-59                         | yes      |
| AC-30     | T-44, T-45, T-48, T-58, T-83       | yes      |
| AC-31     | T-46, T-47                         | yes      |
| AC-32     | T-49                               | yes      |
| AC-33     | T-53, T-83                         | yes      |
| AC-34     | T-43, T-53, T-59                   | yes      |
| AC-35     | T-57                               | yes      |
| AC-36     | T-41, T-42, T-54, T-60, T-69       | yes      |
| AC-37     | T-54, T-60                         | yes      |
| AC-38     | T-42, T-55, T-61                   | yes      |
| AC-39     | T-62                               | yes      |
| AC-40     | T-64                               | yes      |
| AC-41     | T-60, T-64                         | yes      |
| AC-42     | T-60                               | yes      |
| AC-43     | T-65, T-67, T-69, T-76, T-84       | yes      |
| AC-44     | T-70                               | yes      |
| AC-45     | T-65, T-71                         | yes      |
| AC-46     | T-66, T-68, T-72, T-75, T-84       | yes      |
| AC-47     | T-67, T-73                         | yes      |
| AC-48     | T-74                               | yes      |
| AC-49     | T-22                               | yes      |
| AC-50     | T-10, T-14, T-28                   | yes      |
| AC-51     | T-36                               | yes      |
| AC-52     | T-21                               | yes      |
| AC-53     | T-20                               | yes      |

## Architecture conformance

All tasks conform. Every new file a unit creates has its line under "File placement", and each line names a file that exists.

Every step of "Data flow" that takes something from outside names where it is checked: the setting's schema (step 1), names from the record (step 4), the text of a file (step 5), the server's answer (step 8), the size, digest and signature of a body (steps 10 and 11), its form (step 12), the file's name a reader asks for (step 15). Every step that reads something of unknown size names its limit.

## Findings

| ID  | Severity | Where                   | Problem                                                                                                                                | Recommendation                                                                                               |
| --- | -------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| F-1 | Minor    | plan.md, U-9            | Moving the lock and the reading of a body changes how every record is received, for the sake of a feature that is off by default       | Keep the two moves free of any change of words or status; the record's own tests run unchanged and decide it |
| F-2 | Minor    | architecture.md, step 8 | On a slow line a large set may never arrive within 2 or 5 seconds, so its sending waits for good and is tried at every change of a run | It is said in the guide with the limit for a large record, which has the same fault today                    |
| F-3 | Minor    | spec.md AC-20, AC-27    | A run whose documents were all deleted sends no set, so the server keeps the earlier one                                               | Accept: nothing newer exists to show; the page says when the set was received                                |

## Verdict

pass: every criterion has a task, every task fits the design, and no finding has to be mended before building.
