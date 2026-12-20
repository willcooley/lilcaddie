# Clubhouse with enlarged text, and a test that cannot hang — plan audit

## Spec coverage

| Criterion | Tasks          | Covered? |
| --------- | -------------- | -------- |
| AC-1      | T-1, T-3       | yes      |
| AC-2      | T-2            | yes      |
| AC-3      | T-4, T-5       | yes      |
| AC-4      | T-4            | yes      |
| AC-5      | T-4            | yes      |
| AC-6      | T-6, T-10      | yes      |
| AC-7      | T-7, T-9       | yes      |
| AC-8      | T-8, T-9, T-10 | yes      |
| AC-9      | T-4            | yes      |
| AC-10     | T-2            | yes      |
| AC-11     | T-11, T-12     | yes      |
| AC-12     | T-13           | yes      |
| AC-13     | T-14           | yes      |
| AC-14     | T-15           | yes      |
| AC-15     | T-16           | yes      |
| AC-16     | T-17           | yes      |

## Architecture conformance

All tasks conform. This is the second visit; the first found F-1 to F-3, and each is now answered:

- F-1 (Important) is answered. Data flow step 5 now gives everything after the limit one shared 5 s deadline: ending the descendants and the program, waiting for each, and joining the reader all use only the time left. The "Bounded" line gives the worst case as the limit plus 5 s, 65 s for the script, which is AC-11's figure. T-12 says the same.
- F-2 (Minor) is answered. T-16 is the draining, split from T-15's cap, and matches step 5's reader.
- F-3 (Minor) is answered. `runWithinLimit` takes a `name`, and the running-server test passes "The script", so the failure reads as AC-12 says. T-13 and D-6 say so.

The rest is checked again: T-1 to T-8 are D-2 to D-4 and D-5's style. T-9 and T-10 are D-5's markup, with the names given under Components. T-11 to T-17 are D-1 and D-6 and the revision's decision. File placement names `TimedProgram.kt` at the same path as U-3's `Files:`, copying `testing/ComposeConfig.kt`. Nothing under "Relevant code" in `investigation.md` is written again: `mat.button-overrides` is called, not copied, and the JDK's `waitFor`, `destroyForcibly` and `descendants` are used. Every outside input in the data flow names its check: the program's output is capped in the reader, and the limit and the cap are checked by `require` at entry. Every read of uncontrolled size names its bound: the rows are 100 to a page from the server, and the output is capped at `mostPrinted` and drained.

## Findings

| ID  | Severity | Where                                                               | Problem                                                                                                                                                               | Recommendation                                                                                                                                                                                |
| --- | -------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-4 | Minor    | `impact.md` Risks, the row on temporary files                       | The impact analysis still names a temporary file for the script's output, which D-1 replaced with a reading thread. `impact.md` is not this phase's to change.        | Record it as a deviation in the audit: the risk it named does not arise, and the new risk, a reading thread left running, is bounded by T-12's deadline and the reader being a daemon thread. |
| F-5 | Minor    | `architecture.md` "Seen and left"; `investigation.md` Relevant code | `testing/ComposeConfig.kt` and `install/InstallTest.kt` keep SEC-2's read-then-wait order. They are out of this spec's scope, and nothing tracks them after this run. | Carry them to the audit's Deviations, so a later run can move them onto `runWithinLimit`.                                                                                                     |

## Verdict

pass: no Critical or Important finding is open, and F-1 to F-3 from the first visit are answered in the plan and the architecture.
