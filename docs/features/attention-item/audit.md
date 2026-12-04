# One attention item when a run stops for a person — audit

## Traceability

Tests are named by file; `tests.md` gives each test's name against its
criterion. "Verified by" names the row of the table in `verification.md`,
and says whether the criterion was observed in the container or rests on
its tests.

| Criterion | Tasks                                                          | Tests                                              | Verified by                                                                        | Met? |
| --------- | -------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------- | ---- |
| AC-1      | T-7, T-11, T-17, T-20, T-22, T-26                              | catch_up.test.ts; cli_brief.test.ts                | verification.md, row AC-1 (observed in the container)                              | yes  |
| AC-2      | T-8, T-11, T-17, T-20                                          | catch_up.test.ts; cli_brief.test.ts                | verification.md, row AC-2 (observed in the container)                              | yes  |
| AC-3      | T-7, T-11                                                      | catch_up.test.ts                                   | verification.md, row AC-3 (its tests only)                                         | yes  |
| AC-4      | T-1, T-3, T-10, T-12, T-13, T-14, T-19, T-21, T-22, T-23, T-24 | engine_records.test.ts; cli_approve_choice.test.ts | verification.md, row AC-4, AC-5, AC-6, AC-11, AC-12, AC-13, AC-14 (its tests only) | yes  |
| AC-5      | T-3, T-10                                                      | engine_records.test.ts                             | verification.md, row AC-4, AC-5, AC-6, AC-11, AC-12, AC-13, AC-14 (its tests only) | yes  |
| AC-6      | T-10, T-13, T-19                                               | engine_records.test.ts; cli_approve_choice.test.ts | verification.md, row AC-4, AC-5, AC-6, AC-11, AC-12, AC-13, AC-14 (its tests only) | yes  |
| AC-7      | T-2, T-10                                                      | engine_records.test.ts                             | verification.md, row AC-7, AC-9, AC-10, AC-20, AC-21 (its tests only)              | yes  |
| AC-8      | T-19                                                           | cli_approve_choice.test.ts                         | verification.md, row AC-8 (observed in the container)                              | yes  |
| AC-9      | T-6, T-10, T-15, T-19                                          | engine_records.test.ts; cli_approve_choice.test.ts | verification.md, row AC-7, AC-9, AC-10, AC-20, AC-21 (its tests only)              | yes  |
| AC-10     | T-2, T-10, T-19                                                | engine_records.test.ts; cli_approve_choice.test.ts | verification.md, row AC-7, AC-9, AC-10, AC-20, AC-21 (its tests only)              | yes  |
| AC-11     | T-4, T-10                                                      | engine_records.test.ts                             | verification.md, row AC-4, AC-5, AC-6, AC-11, AC-12, AC-13, AC-14 (its tests only) | yes  |
| AC-12     | T-3, T-10, T-25                                                | engine_records.test.ts                             | verification.md, row AC-4, AC-5, AC-6, AC-11, AC-12, AC-13, AC-14 (its tests only) | yes  |
| AC-13     | T-5, T-10                                                      | engine_records.test.ts                             | verification.md, row AC-4, AC-5, AC-6, AC-11, AC-12, AC-13, AC-14 (its tests only) | yes  |
| AC-14     | T-16, T-19                                                     | cli_approve_choice.test.ts                         | verification.md, row AC-4, AC-5, AC-6, AC-11, AC-12, AC-13, AC-14 (its tests only) | yes  |
| AC-15     | T-9, T-11, T-17, T-20                                          | catch_up.test.ts; cli_brief.test.ts                | verification.md, row AC-15 (observed in the container)                             | yes  |
| AC-16     | T-8, T-11, T-17, T-20                                          | catch_up.test.ts; cli_brief.test.ts                | verification.md, row AC-16 (observed in the container)                             | yes  |
| AC-17     | T-18, T-20                                                     | cli_brief.test.ts                                  | verification.md, row AC-17 (observed in the container)                             | yes  |
| AC-18     | T-11, T-20                                                     | catch_up.test.ts                                   | verification.md, row AC-18 (its tests only)                                        | yes  |
| AC-19     | T-8, T-11, T-20                                                | catch_up.test.ts; cli_brief.test.ts                | verification.md, row AC-19 (observed in the container)                             | yes  |
| AC-20     | T-14, T-19                                                     | cli_approve_choice.test.ts                         | verification.md, row AC-7, AC-9, AC-10, AC-20, AC-21 (its tests only)              | yes  |
| AC-21     | T-2, T-10                                                      | engine_records.test.ts                             | verification.md, row AC-7, AC-9, AC-10, AC-20, AC-21 (its tests only)              | yes  |

Correct: the catch-up's criteria were observed as written. The criteria
about approving with a choice (AC-4 to AC-7, AC-9 to AC-14, AC-20, AC-21)
were not observed by hand, because an approval is a person's to give and
the one who did this work is not a person; they rest on tests that run the
command as a person would, each asserting the exact payload, line or
refusal. That is a real gap in the verification, said here and not hidden:
the owner trying `lilcaddie approve <id> --option 2` once would close it.

Coherent: the code matches the decisions. D-1, no new record: the decision
and its approval carry everything. D-2, no command holds an agent's text.
D-3, `--option` and `--choose`. D-4, the row's `chosen` is the person's and
the recommendation is in the signed payload. D-5, a choice answers one
decision an agent recorded. D-6, the viewer is untouched.

## Deviations

- **Three criteria were added to the spec during planning** (AC-19 to AC-21), after the impact analysis showed an agent's text could reach a command a person copies. Earlier criteria were not changed.
- **A test file was saved broken and the tests phase was left** before anyone noticed: a line break inside a string in `cli_approve_choice.test.ts`. The run was taken back to the tests phase by letting the build fail its attempts, and the line repaired.
- **Three lint errors in a new test** were found only in the build phase, because lint and typecheck had not been run on the new tests before leaving the tests phase. Another trip back fixed them.
- **A public tool's schema was changed by accident and put back** (review R-1): to satisfy the type of a test's fixture, the decision's input schema was made read-only, which marked `options` read-only in the `decision_record` tool's JSON Schema. Found in review by printing the schema; reverted; a test holds it now. The type of the input was widened instead.
- **An existing usage line kept its shape**: `approve`'s usage reads `[<run-id>|<decision-id>] [--option <n> | --choose <text>]` and not with the options nested under the decision's id, because an existing test matches the first part exactly.
- **`reject` declares the two new options only to refuse them** with a sentence of its own (review R-4).
- `architecture.md` does not mention `NEEDS_YOU_LABELS` or `decisionOptions`, which the review and the build added; `impact.md` does not list the change to `DecisionInput`'s type.
- The worktree was moved from inside the repository to beside it part-way through, because test files under `.claude/worktrees/` were being counted by another run's gate; its dependencies were reinstalled.
- This worktree carries another run's uncommitted changes (the scanner directives and documents of the monitor-mode run).

Plan audit findings: F-1 left as said; F-2 done (`lilcaddie abort` is a literal beside the approve command); F-3 left.

Review findings: R-1 (Critical) fixed by T-27 and a test; R-2 and R-3 (Important) fixed by T-28 to T-30; R-4 to R-6 (Minor) left as the review recommends.

Security findings: SEC-3 fixed before the security review; SEC-1 and SEC-2 (Low) accepted and documented.

Not verified anywhere: an approval with a choice made by a person by hand; a signed approval with a choice using a real key, and the verification of a bundle that holds one; the web viewer's Inbox, which shows none of this.

## Verdict

pass: every criterion has a task, a test and a row in the verification, and every Critical and Important finding of the review is resolved; the deviations are listed, and the approval by hand is named as not yet tried.
