# Runs beside each other, and one page for them all — audit

## Traceability

| Criterion | Tasks                                    | Tests                                      | Verified by                                   | Met? |
| --------- | ---------------------------------------- | ------------------------------------------ | --------------------------------------------- | ---- |
| AC-1      | T-14, T-22, T-42, T-24, T-32, T-33, T-35 | live_runs.test.ts                          | verification.md, Functional checks, row AC-1  | yes  |
| AC-2      | T-14, T-24                               | live_runs.test.ts                          | verification.md, Functional checks, row AC-2  | yes  |
| AC-3      | T-13, T-25                               | live_runs.test.ts                          | verification.md, Functional checks, row AC-3  | yes  |
| AC-4      | T-13, T-25                               | live_runs.test.ts                          | verification.md, Functional checks, row AC-4  | yes  |
| AC-5      | T-13, T-25                               | live_runs.test.ts; overview.test.ts        | verification.md, Functional checks, row AC-5  | yes  |
| AC-6      | T-15                                     | live_runs.test.ts                          | verification.md, Functional checks, row AC-6  | yes  |
| AC-7      | T-16, T-26                               | live_runs.test.ts; overview.test.ts        | verification.md, Functional checks, row AC-7  | yes  |
| AC-8      | T-20, T-21, T-46, T-47, T-23, T-48       | live_runs.test.ts; work_kept.test.ts       | verification.md, Functional checks, row AC-8  | yes  |
| AC-9      | T-28                                     | live_runs.test.ts; overview.test.ts        | verification.md, Functional checks, row AC-9  | yes  |
| AC-10     | T-17                                     | live_runs.test.ts                          | verification.md, Functional checks, row AC-10 | yes  |
| AC-11     | T-17, T-29                               | live_runs.test.ts; overview.test.ts        | verification.md, Functional checks, row AC-11 | yes  |
| AC-12     | T-18                                     | live_runs.test.ts                          | verification.md, Functional checks, row AC-12 | yes  |
| AC-13     | T-18, T-30                               | live_runs.test.ts; overview.test.ts        | verification.md, Functional checks, row AC-13 | yes  |
| AC-14     | T-19                                     | live_runs.test.ts                          | verification.md, Functional checks, row AC-14 | yes  |
| AC-15     | T-19                                     | live_runs.test.ts                          | verification.md, Functional checks, row AC-15 | yes  |
| AC-16     | T-27                                     | overview.test.ts                           | verification.md, Functional checks, row AC-16 | yes  |
| AC-17     | T-1, T-4, T-9, T-10, T-31, T-34, T-36    | beside.test.ts                             | verification.md, Functional checks, row AC-17 | yes  |
| AC-18     | T-3, T-4                                 | beside.test.ts                             | verification.md, Functional checks, row AC-18 | yes  |
| AC-19     | T-4, T-10                                | beside.test.ts; cli_start_worktree.test.ts | verification.md, Functional checks, row AC-19 | yes  |
| AC-20     | T-4, T-11                                | beside.test.ts; cli_start_worktree.test.ts | verification.md, Functional checks, row AC-20 | yes  |
| AC-21     | T-5, T-12                                | beside.test.ts; cli_start_worktree.test.ts | verification.md, Functional checks, row AC-21 | yes  |
| AC-22     | T-6                                      | beside.test.ts                             | verification.md, Functional checks, row AC-22 | yes  |
| AC-23     | T-7, T-8                                 | beside.test.ts                             | verification.md, Functional checks, row AC-23 | yes  |
| AC-24     | T-2                                      | beside.test.ts; beside_cleanup.test.ts     | verification.md, Functional checks, row AC-24 | yes  |
| AC-25     | T-8                                      | beside.test.ts                             | verification.md, Functional checks, row AC-25 | yes  |

Each row of verification.md was observed in a real browser or a real
terminal on the final build. AC-17 to AC-20 and AC-22 to AC-25 were
observed by the owner, who ran the commands in their own terminal in
throwaway repositories; what they left on disk was then read.

## Deviations

From the flow:

- Three changes were made while the run stood in this phase, which
  forbids changing code: T-46, T-47 and T-48, with their tests, and the
  changes to plan.md, tests.md and verification.md that go with them.
  Verification found AC-8 failing; that phase's gate passes on the
  document being there, and the only way back from the audit is to
  escalate. The owner was asked each time and said to fix it here.
- Because of that, T-46 to T-48 were not read by the review phase, and
  review.md, security.md and accessibility.md do not describe them. What
  was done again by hand after them: `pnpm verify` (exit 0, 2,498
  tests), Semgrep, Trivy and Gitleaks (each exit 0), the measurements of
  AC-8 and every screenshot. Axe was not run again; the changes are to
  how data is fetched and kept, not to what the page draws.
- T-47 changes `packages/viewer/src/work.ts` and
  `packages/viewer/src/applications.ts`, which no unit of the plan owns.
- The branch was brought up to `origin/develop` (9b24ea8) during the
  run, at the owner's word; the checks above were run after that.

From the plan and the architecture:

- D-3 said new checkouts are looked for every 9 seconds. They are now
  also looked for whenever git's own folder of worktrees changes, and a
  listed checkout with no record yet is looked at every 3 seconds
  (T-46).
- D-2 said the list comes from `applicationsView`, not a second walk. The
  list does; the watcher still has its own, cheaper, look at which
  checkouts there are (review R-4, Minor, open).
- The views are no longer all read again on every change. What was read
  of a checkout is kept until its record's newest entry changes, for a
  minute at most; a count of changed files on the list across
  applications may be a minute old, where it was 8 seconds (T-47).
- A development dependency was added, at the owner's decision:
  `axe-core` 4.14.1 in `packages/viewer`. Nothing imports it; it was run
  by hand in the page.
- The answers to twelve older scanner findings were copied in from the
  main checkout, at the owner's decision (security SEC-2).

Review findings:

- R-1, R-2, R-3, R-5, R-6, R-7, R-8: closed, each with a task and, but
  for R-5, R-6 and R-8, a test (review.md, "Closed since the first
  review").
- R-4, Minor: open. Export the one function from `work.ts` that would
  serve both the watcher and the list.

Other findings left open:

- A11Y-1, Low: axe is run by hand; the gate has no command for it.
- V-1, V-2, V-3 in verification.md: a side bar that scrolls sideways
  under a long goal, a hint in the "could not be read" notice that does
  not fit a list, and "no branch" in the side bar with 51 worktrees. The
  first and the last are older than this work.
- In the first measurement of AC-8 one change was not shown until the
  next. It was not explained, and did not happen again in fifteen
  changes on the final build.
- Not captured: the page at 768 wide, with the text at 200%, with the
  longest content, and while loading.

## Verdict

pass: every criterion has a task, a test and an observation on the final
build, and no Critical or Important review finding is open; the
deviations above, the changes made in this phase first among them, are
for the person who approves the shipping to weigh.
