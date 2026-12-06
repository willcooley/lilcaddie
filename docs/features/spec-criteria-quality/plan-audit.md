# A specification is held to the quality of its acceptance criteria — plan audit

## Spec coverage

| Criterion | Tasks                  | Covered? |
| --------- | ---------------------- | -------- |
| AC-1      | T-1, T-16, T-17, T-20  | yes      |
| AC-2      | T-6                    | yes      |
| AC-3      | T-2                    | yes      |
| AC-4      | T-3                    | yes      |
| AC-5      | T-4                    | yes      |
| AC-6      | T-5                    | yes      |
| AC-7      | T-7                    | yes      |
| AC-8      | T-10                   | yes      |
| AC-9      | T-11, T-18             | yes      |
| AC-10     | T-8                    | yes      |
| AC-11     | T-9                    | yes      |
| AC-12     | T-13, T-14, T-15, T-19 | yes      |
| AC-13     | T-1                    | yes      |
| AC-14     | T-12                   | yes      |
| AC-15     | T-17                   | yes      |

Every risk in impact.md has a task: the plan's own review lists them, and each
pairing was checked against the task lines.

## Architecture conformance

All tasks conform. Each task's file is a component of architecture.md; the
four new files of U-1 each have a line under "File placement" at the same
path, naming an existing file they copy. T-13 and T-16 follow D-3, T-1 to T-12
follow D-2, T-9 follows D-5, and the test file in U-1 follows D-6. No task
writes again what investigation.md lists as existing: T-1 and T-8 call
`readDoc`, `sectionBody`, `withoutCode` and `hasWord` by name. The data flow
names where the file is read (step 2), that no caller is refused (step 2),
where the options are checked (step 4) and the limit on size (step 5).

## Findings

| ID  | Severity | Where                            | Problem                                                                                                                                                                                                  | Recommendation                                                                                                                                |
| --- | -------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | spec.md AC-4, plan.md T-3        | The spec calls the third kind `by hand`; the plan writes it `Verified by hand:`, so the word after "Verified by" is `hand`. One thing has two spellings.                                                 | In the build, hold the kinds as the words written after "Verified by" and name all three full forms in the refusal, so both readings are met. |
| F-2 | Minor    | spec.md Assumptions, plan.md T-7 | "never" and "always" are on the list of technical claims. They are common in sound criteria that a person can check by hand, so AC-7 will refuse some of them.                                           | Keep the list as the spec has it; add a false-block case if one is met, and measure with the tune loop before changing it.                    |
| F-3 | Minor    | plan.md T-18, T-19               | Two tasks change test files, and the plan skill keeps test work for the tests phase. Both are needed for the suite to hold with the gate in place, and neither is a new test of an acceptance criterion. | Leave them in U-2; the tests phase writes the gate's own tests in U-1's test file.                                                            |
| F-4 | Minor    | architecture.md Data flow step 3 | With no "Acceptance criteria" section, or a section holding no criterion, this gate passes. `doc-complete` refuses both on the same phase, so nothing weak gets through, but the gate alone would pass.  | Say so in the pass message ("nothing to judge") so a team using the gate without `doc-complete` can see it.                                   |
| F-5 | Minor    | spec.md                          | This feature's own specification has no `Verified by` lines and several listed words outside quotation marks. It was written before the gate and is not judged again.                                    | None needed for this run; a run sent back to `spec` after an install would be asked to add them.                                              |

No Critical or Important finding. This audit was written by the same session
that wrote the plan, which is a weaker check than a reader who did not.

## Verdict

pass: every criterion has a task, every task fits the architecture, and the
five findings are Minor.
