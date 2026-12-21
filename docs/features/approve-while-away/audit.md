# Approve while away — audit

## Traceability

Tests are in `packages/core/src/engine/phone.test.ts` unless another file is
named; `tests.md` gives each by its title. "Check" is the row of the same
criterion under "Functional checks" in `verification.md`.

| Criterion | Tasks                       | Tests                                                         | Verified by                                                                       | Met?                                                                                              |
| --------- | --------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| AC-1      | T-6, T-10, T-14, T-19       | phone.test.ts; signing_page.test.ts; cli_device_phone.test.ts | check AC-1                                                                        | yes                                                                                               |
| AC-2      | T-6, T-14, T-19             | phone.test.ts; signing_page.test.ts                           | check AC-2                                                                        | yes                                                                                               |
| AC-3      | T-6, T-14, T-19             | phone.test.ts; signing_page.test.ts                           | check AC-3                                                                        | yes                                                                                               |
| AC-4      | T-6                         | phone.test.ts                                                 | check AC-4                                                                        | yes                                                                                               |
| AC-5      | T-5, T-18                   | phone.test.ts                                                 | check AC-5                                                                        | yes                                                                                               |
| AC-6      | T-5, T-18                   | phone.test.ts; cli_device_phone.test.ts                       | check AC-6                                                                        | yes                                                                                               |
| AC-7      | T-2, T-13, T-16, T-26       | phone.test.ts; signing_page.test.ts; worktree.test.ts         | check AC-7                                                                        | yes; the repository's name is shown and is no proof (R-12)                                        |
| AC-8      | T-2, T-13, T-26, T-27       | phone.test.ts; signing_page.test.ts; worktree.test.ts         | check AC-8                                                                        | yes; the same of the name                                                                         |
| AC-9      | T-4, T-12, T-13, T-20, T-30 | phone.test.ts; signing_page.test.ts                           | check AC-9                                                                        | yes                                                                                               |
| AC-10     | T-5                         | phone.test.ts                                                 | check AC-10, by running its test alone, not by hand                               | yes                                                                                               |
| AC-11     | T-4                         | phone.test.ts                                                 | check AC-11                                                                       | yes                                                                                               |
| AC-12     | T-7, T-19                   | phone.test.ts; cli_device_phone.test.ts                       | check AC-12                                                                       | yes                                                                                               |
| AC-13     | T-7, T-20                   | phone.test.ts; cli_device_phone.test.ts                       | check AC-13                                                                       | yes                                                                                               |
| AC-14     | T-7                         | phone.test.ts                                                 | check AC-14 for another decision and another kind; another run and phase by tests | yes                                                                                               |
| AC-15     | T-8                         | phone.test.ts                                                 | check AC-15                                                                       | yes                                                                                               |
| AC-16     | T-8                         | phone.test.ts                                                 | check AC-16                                                                       | yes                                                                                               |
| AC-17     | T-8, T-25                   | phone.test.ts                                                 | check AC-17                                                                       | yes, for every change git reports; not for a file flagged so that git ignores its changes (SEC-2) |
| AC-18     | T-8, T-31                   | phone.test.ts; signing_page.test.ts                           | check AC-18                                                                       | yes, by the computer's clock, which an agent can set (SEC-4)                                      |
| AC-19     | T-15, T-17                  | signing_page.test.ts; cli_device_phone.test.ts                | check AC-19                                                                       | yes                                                                                               |
| AC-20     | T-3                         | phone.test.ts; cli_device_phone.test.ts                       | check AC-20                                                                       | yes                                                                                               |
| AC-21     | T-1                         | phone_code.test.ts                                            | check AC-21                                                                       | yes                                                                                               |
| AC-22     | T-5, T-17, T-18, T-21, T-23 | phone.test.ts; cli_device_phone.test.ts; cli_away.test.ts     | check AC-22                                                                       | yes                                                                                               |
| AC-23     | T-6                         | phone.test.ts                                                 | check AC-23                                                                       | yes                                                                                               |
| AC-24     | T-9                         | phone.test.ts                                                 | check AC-24                                                                       | yes                                                                                               |
| AC-25     | T-11, T-21 to T-24, T-38    | phone.test.ts; cli_away.test.ts                               | check AC-25                                                                       | yes                                                                                               |

"Verified" means in Chrome with a passkey made in software. No real phone, no
browser inside the Claude app and no published page has been tried.

## Deviations

From the plan and the architecture:

- T-25 to T-38 were added to the plan after the reviews. They also touch `worktree.ts`, `git_filters.ts` and `readiness.ts`, which the architecture's list of components does not name.
- A run whose files git cannot read cannot be approved from a phone, and neither can one whose record is not its own repository's. The architecture says neither; both answer findings of the review.
- D-1 to D-8 are built as decided.
- `verification.md` calls the page "the committed `site/approve.html`". Nothing is committed yet: it means the file in this branch's folder.
- `security.md` was corrected during verification, in one sentence: a refused answer is kept in the log of commands run, where it had said it was not recorded.

From the reviews, in `review.md`:

- R-1 (critical), R-2 to R-6, R-10 and R-11 (important), R-7 and R-14 to R-16 (minor): fixed.
- R-12 (important): resolved by saying in the documents that the repository's name is no proof.
- R-13 (important), the same as SEC-2: resolved here by saying so in the documents. The hole itself is older than this work, affects an approval at the terminal as well, and is still open.
- R-8 and R-9 (minor): open, for the owner. `AGENTS.md` and `conventions.md` still forbid agents every `device …` command, although the status now asks them to run two of them, and do not name `site/approve.*` as generated. The first loosens a rule on agents, so an agent should not write it.

From the security review: SEC-1 fixed; SEC-2, SEC-3 and SEC-4 open and written
in the threat model. From the visual review: V-1 and V-2, both minor, not fixed.

## Verdict

pass: every criterion has a task, a test and a check, and every critical and important finding of the review was fixed or, for R-12 and R-13, answered in the documents.
