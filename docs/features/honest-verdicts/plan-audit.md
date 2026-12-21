# Honest verdicts — plan audit

Second visit. The first visit's verdict was revise, on one Important finding;
the plan was revised and is audited again here from the start.

## Spec coverage

| Criterion | Tasks                                                                        | Covered?                            |
| --------- | ---------------------------------------------------------------------------- | ----------------------------------- |
| AC-1      | T-2, T-8                                                                     | yes                                 |
| AC-2      | T-1, T-3, T-4, T-78                                                          | yes                                 |
| AC-3      | T-5                                                                          | yes                                 |
| AC-4      | T-6                                                                          | yes                                 |
| AC-5      | T-7                                                                          | yes                                 |
| AC-6      | T-9                                                                          | yes                                 |
| AC-7      | T-24, T-25, T-42, T-45                                                       | yes                                 |
| AC-8      | T-26, T-42                                                                   | yes                                 |
| AC-9      | T-27, T-42                                                                   | yes                                 |
| AC-10     | T-28, T-42                                                                   | yes                                 |
| AC-11     | T-10, T-12, T-13, T-14, T-15, T-16, T-17, T-22, T-23, T-29, T-36, T-40, T-75 | yes                                 |
| AC-12     | T-30, T-41                                                                   | yes                                 |
| AC-13     | T-37, T-43                                                                   | yes                                 |
| AC-14     | T-31, T-35                                                                   | yes                                 |
| AC-15     | T-32, T-44                                                                   | yes                                 |
| AC-16     | T-46                                                                         | yes                                 |
| AC-17     | T-34, T-47                                                                   | yes                                 |
| AC-18     | T-48                                                                         | yes                                 |
| AC-19     | T-33, T-38, T-39, T-49, T-76                                                 | yes                                 |
| AC-20     | T-11                                                                         | yes                                 |
| AC-21     | T-18                                                                         | yes                                 |
| AC-22     | T-19                                                                         | yes                                 |
| AC-23     | T-20                                                                         | yes                                 |
| AC-24     | T-21, T-22, T-23                                                             | yes                                 |
| AC-25     | T-53, T-54, T-77                                                             | yes                                 |
| AC-26     | T-56                                                                         | yes                                 |
| AC-27     | T-55                                                                         | yes                                 |
| AC-28     | T-60                                                                         | yes                                 |
| AC-29     | T-61                                                                         | yes                                 |
| AC-30     | T-50                                                                         | yes                                 |
| AC-31     | T-51                                                                         | yes                                 |
| AC-32     | T-52                                                                         | yes                                 |
| AC-33     | T-59                                                                         | yes                                 |
| AC-34     | T-57                                                                         | yes                                 |
| AC-35     | T-58                                                                         | yes                                 |
| AC-36     | T-69, T-74, T-79                                                             | yes                                 |
| AC-37     | T-71, T-72, T-73                                                             | yes                                 |
| AC-38     | T-70                                                                         | yes                                 |
| AC-39     | T-67, T-68                                                                   | yes                                 |
| AC-40     | T-68                                                                         | yes, once the owner agrees: see F-1 |
| AC-41     | T-62                                                                         | yes                                 |
| AC-42     | T-63, T-65                                                                   | yes                                 |
| AC-43     | T-66                                                                         | yes                                 |
| AC-44     | T-64                                                                         | yes                                 |

## Architecture conformance

All tasks conform. Each task sits in a component the architecture names; the
sixteen gate scripts added to U-3 have a line under "Components". Each new file
(`packages/core/src/engine/rebuild.ts`, `packages/core/src/loop/policy_model.ts`,
`docs/THREAT_MODEL.md`) has a line under "File placement" at the same path,
naming the existing file it copies. Decisions D-1 to D-9 each have their tasks:
D-1 in T-68, D-2 in T-10 to T-17 with T-22, T-23 and T-40, D-3 in T-3, D-4 in
T-4 and T-5, D-5 in T-50 to T-61, D-6 in T-24 to T-34, D-7 in T-46 to T-49,
D-8 in T-64, D-9 in T-67. Every step of "Data flow" where data arrives from
outside names its one check and its one judge of the caller, and each read of
uncontrolled size names its limit (10 files, 200 entries, 5,000 gate results,
50 patterns, 500 files, pages of 1,000 events).

What the first visit found, and where it went:

- A pass decided by an agent-set output carried no basis (Important): fixed by T-22 and T-23, with the sixteen calling scripts now in U-3's files.
- `instructed` missing from T-17: fixed.
- T-56 now compares over the union of recorded and current paths: fixed.
- T-66 now names the page size of 1,000: fixed.

## Findings

| ID  | Severity | Where                             | Problem                                                                                                                                                                       | Recommendation                                                                                                                                                                      |
| --- | -------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | plan.md T-68; architecture.md D-1 | T-68 cannot be ticked until the owner agrees to `fast-check`; lilcaddie applied D-1 as two-way, and the owner has not yet said yes. If the owner declines, AC-40 has no task. | Ask the owner before the implement phase. If declined, replace T-68 with a hand-written generator under OPT-1.                                                                      |
| F-2 | Minor    | plan.md T-48, T-58, T-60, T-61    | Four tasks keep something as it is and change no line, so a diff cannot show them done.                                                                                       | Acceptable as constraints; the tests phase gives each a test (an agent cannot approve or repin; the trust digest is unchanged by a meaning file; repin records the meaning hashes). |
| F-3 | Minor    | plan.md T-23                      | One task changes sixteen files. It is one change with one reason, but a worker could miss a script.                                                                           | The tests phase adds a test that no shipped gate script returns `{pass: true, message: skip}` without evidence.                                                                     |

## Verdict

pass: no Critical or Important finding is open; the three Minor findings are noted for the owner and for the tests phase.
