# A piece of work names where it came from — audit

## Traceability

The tests are listed by criterion in `tests.md`; the whole suite passed
in `verification.md`, Integration tests.

| Criterion | Tasks                                            | Tests                                                                                                                                   | Verified by                                                                          | Met? |
| --------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---- |
| AC-1      | T-9                                              | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-1                                       | yes  |
| AC-2      | T-9                                              | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-2                                       | yes  |
| AC-3      | T-2, T-3, T-24                                   | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-3                                       | yes  |
| AC-4      | T-7                                              | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-4                                       | yes  |
| AC-5      | T-1, T-2, T-5, T-9, T-13, T-15, T-25, T-26, T-27 | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-5                                       | yes  |
| AC-6      | T-9                                              | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-6                                       | yes  |
| AC-7      | T-10, T-15                                       | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-7                                       | yes  |
| AC-8      | T-2, T-11                                        | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-8                                       | yes  |
| AC-9      | T-1, T-7                                         | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-9                                       | yes  |
| AC-10     | T-13                                             | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-10                                      | yes  |
| AC-11     | T-13                                             | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-11                                      | yes  |
| AC-12     | T-13                                             | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-12                                      | yes  |
| AC-13     | T-6                                              | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-13                                      | yes  |
| AC-14     | T-6                                              | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-14                                      | yes  |
| AC-15     | T-16, T-22, T-23, T-24                           | `apps/cli/src/cli_work_source.test.ts`; `packages/core/src/work/work_source.test.ts`                                                    | `verification.md`, Functional checks, row AC-15                                      | yes  |
| AC-16     | T-12, T-17, T-22, T-24                           | `apps/cli/src/cli_work_source.test.ts`                                                                                                  | `verification.md`, Functional checks, row AC-16                                      | yes  |
| AC-17     | T-18                                             | `apps/mcp/src/server.test.ts`; `packages/core/src/work/work_source.test.ts`                                                             | `verification.md`, Functional checks, row AC-17                                      | yes  |
| AC-18     | T-19, T-20, T-21                                 | `packages/viewer/src/work.test.ts`; `packages/viewer/src/web/plain.test.ts`                                                             | `verification.md`, Functional checks, row AC-18 and the pictures under Visual checks | yes  |
| AC-19     | T-12, T-16, T-18, T-21                           | `apps/cli/src/cli_work_source.test.ts`; `apps/mcp/src/server.test.ts`; `packages/viewer/src/web/plain.test.ts`                          | `verification.md`, Functional checks, row AC-19                                      | yes  |
| AC-20     | T-14, T-28, T-29                                 | `packages/core/src/work/work_source.test.ts`; `apps/cli/src/cli_assurance.test.ts`; `packages/core/src/engine/engine_assurance.test.ts` | `verification.md`, Functional checks, row AC-20                                      | yes  |
| AC-21     | T-14                                             | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-21                                      | yes  |
| AC-22     | T-4, T-5, T-8                                    | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-22                                      | yes  |
| AC-23     | T-8                                              | `packages/core/src/work/work_source.test.ts`                                                                                            | `verification.md`, Functional checks, row AC-23                                      | yes  |
| AC-24     | T-13                                             | `apps/cli/src/cli_work_source.test.ts`; `apps/mcp/src/server.test.ts`                                                                   | `verification.md`, Functional checks, row AC-24                                      | yes  |

AC-18 is met for what the criterion says: the page shows the issue a
linked piece names. V-1 below is about a very long name on a narrow
screen.

## Deviations

This is the second audit. The first set the verdict to fail on V-1 and
the run was escalated. The owner then asked for a code review of the
change with its findings fixed, and approved the run to continue. This
audit reads the work as it stands after those fixes.

- **V-1, Important, closed after the first audit** (`verification.md`,
  Visual checks; the same thing as A11Y-1, Medium, in
  `accessibility.md`). On the Work page at 320 pixels wide, and at 200%
  zoom, an issue name of 93 characters was cut with an ellipsis and the
  page gave no way to read the rest. The badge in
  `packages/viewer/src/web/work_page.tsx` now wraps. The nine pictures
  in `screenshots/` were taken again from the fixed build: the long
  name is whole at 320, 640 (200%), 768 and 1280 wide, no page scrolls
  sideways, and axe-core 4.14.1 reports 0 violations on each view. The
  evidence record of kind `visual-review` made in this visit holds
  that result.

Changed after the first audit, outside the phases that would have made
the change, at the owner's request (a code review, seven findings, six
fixed):

- `packages/viewer/src/web/work_page.tsx`: the badge wraps (V-1).
- `packages/core/src/engine/catch_up.ts` and
  `packages/core/src/engine/report.ts`: a piece taken in from an issue
  is no longer described as proposed by an agent; the report counts the
  two kinds apart.
- `packages/core/src/engine/conformance.ts`: C10 reads from the record
  only the four fields it compares.
- `apps/cli/src/commands/work.ts`,
  `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`,
  `packages/core/src/work/README.md`: "proposed" is described as filed
  by an agent or taken in from an issue.
- Three test files gained one test each while this phase protected
  them: `packages/core/src/engine/catch_up.test.ts`,
  `packages/core/src/engine/report.test.ts`,
  `packages/core/src/work/work_source.test.ts`. No existing test was
  changed, weakened or removed.
- Not fixed: C10 reads up to 10,000 record payloads for each page of
  the queue, about 20 MB at the largest goals. Minor.
- These changes were not reviewed again by the review phase. The whole
  suite was run after them (`pnpm verify`, exit 0), and the three
  scanners were run again.

Built differently from the plan or the architecture:

- The conformance check C10 was not in `docs/design/team-board-plan.md`.
  It was added so that a row changed behind the record is reported
  (AC-20), and it reads the queue in pages of 10,000.
- An issue's name is kept in lower case, so one issue cannot be named
  twice in different letter case (R-6). The design did not say.
- `addWork` makes any piece that carries a link proposed, not only the
  engine method (R-12).
- No `E_CONCURRENT`: a second piece for one issue is refused with
  `E_INVALID_INPUT`, the code this file's other refusals use. The plan
  document still names `E_CONCURRENT` (R-4).
- The branch is `run/team-board-link`, the name lilcaddie gave the
  worktree, not the name the plan document gives.
- Three files outside the plan gained a suppression comment for a
  Semgrep false positive that was there before this work
  (`packages/harness/src/hooks.ts`, `packages/viewer/src/docs/site.ts`,
  `site/index.html`): SEC-1 in `security.md`. The scanner gate could not
  pass without them. The comments are the ones another branch of this
  repository already carries.
- In the return visits to the build phase the fixes were made in one
  session, not by one subagent for each unit.
- `site/run-graph.js` was not regenerated; nothing it is built from
  changed.

Documents that no longer describe what was built:

- `verification.md` (V-1 and three pictures marked "fail") and
  `accessibility.md` (A11Y-1, open) describe the badge as it was before
  the fix. This phase may not change them. What they say of every other
  check still holds; for the badge, read the entry on V-1 above.
- `docs/design/team-board-plan.md` names `E_CONCURRENT` (R-4).

`docs/GUIDE.md`, which the first audit listed here, was corrected with
the code review's fixes: its row for this step now says what was tried.

Review findings (`review.md`, four visits):

- R-1, R-2, R-3, R-6 to R-18, R-20, R-21: closed, each by a change and,
  where it needed one, a test; `review.md` says which.
- R-4, Minor, open: the plan document names `E_CONCURRENT`. Left for
  the owner, whose document it is.
- R-5, Minor, open: `ParsedWorkLink` is exported and used only in its
  own file.
- R-19, Minor, open: no test renders the Work page, so removing the
  badge from it would fail no test. The words are tested; the page was
  seen in a browser in the verification phase.

Security findings: SEC-1 and SEC-2, both Low; `security.md`.

## Verdict

pass: every criterion is met with a task, a test and a check, and no Critical or Important finding is open now that V-1 is closed.
