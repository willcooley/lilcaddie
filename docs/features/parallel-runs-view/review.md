# Runs beside each other, and one page for them all — code review

## Scope

The working-tree changes of this run on branch `dashboard-live-runs`, read
as a diff against `origin/develop` (`0d72789`), every hunk and the function
around it: `packages/core/src/project/beside.ts` (new),
`packages/core/src/orchestrator/worktree.ts`, `packages/core/src/project/tune.ts`,
`packages/core/src/work/work.ts`, `apps/cli/src/commands/run.ts`,
`packages/viewer/src/api.ts`, `live_runs.ts` (new), `server.ts`,
`web/client.ts`, `web/app.tsx`, `web/overview.tsx`, the five new test files,
and the documents. Read against spec.md (AC-1 to AC-25), plan.md and
architecture.md (D-1 to D-7).

This is the third review; the second found R-6, which is closed below.
The first found R-1 to R-5; the work went back,
a test was written for each of R-1 to R-3, and the code was changed. This
review read those changes as well, and ran the checks the suite does not:
lint in every package, typecheck, and the format check.

What was measured, on this machine:

- Reading one checkout's ledger head costs about 5.8 ms; listing one
  repository's worktrees with git costs about 79 ms. At the cap of 50
  watched checkouts the wider watcher holds the server for about 0.3 s
  every 3 s, and with a handful of checkouts for about 20 ms.
- The applications view takes about 3.4 s for 14 checkouts, because it
  opens every record. That is code from before this work, but it decided
  two things here: the watcher does not use it (R-4), and the list of live
  runs is now built from the copy the server already keeps, so one refresh
  reads every record once and not twice (plan T-42).
- A repository a person has agreed to run vouches for a checkout made from
  it with the same definitions; a test now holds that (R-1).

Read again after the security phase sent the work back: at the owner's
decision, the answers to twelve older scanner findings were copied in
from the main checkout, unchanged. They are eleven comments (ten
`nosemgrep` lines, each with its reason, in eight source and HTML files
and one test), one made-up token in a test now joined from two parts, and
`site/docs.html` regenerated. No behaviour changes: the suite, lint,
typecheck and the format check pass after them.

Read a fourth and a fifth time after the accessibility check sent the
work back. The owner chose axe-core, now a development dependency of
`packages/viewer` at 4.14.1 (one package, nothing it depends on; no code
in the repository imports it). Axe and the check by eye found two things
on the first page, R-7 and R-8; the fourth review asked for changes, six
tests were written for R-7 and failed, and the code was changed. This
fifth review read those changes: `homeSentence` and `waitingElsewhere`
in `overview.tsx`, and the one button in `app.tsx`.

## Findings

| ID  | Severity | Where                               | Problem                                                                                                                                                                                                                                                                                 | Recommendation                                                               |
| --- | -------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| R-4 | Minor    | `packages/viewer/src/server.ts:254` | Still open in part. The watcher now leaves out a prunable worktree, as the list does, so the two agree on what a checkout is. It is still a second look at the same thing: the one function that would serve both is in `packages/viewer/src/work.ts`, which no unit of this plan owns. | Export that function from `work.ts` and use it here, as a change of its own. |

Closed since the first review, each read again in the code:

- R-1: `beside.test.ts` starts a run with the definitions agreed to and
  `requireTrust` on.
- R-2: `beside.ts` catches a clean-up that fails, keeps the first error's
  message and code, and names the folder and the branch that were left
  and the two git commands that remove them; `beside_cleanup.test.ts`
  holds both.
- R-3: a change is announced to the pages looking at other checkouts
  only; the test counts exactly one announcement for the page's own
  checkout.
- R-5: the summary of `start` is three short sentences.
- R-7: `homeSentence` takes the number of runs waiting on the person in
  other checkouts (`waitingElsewhere`, from the list the page already
  has); where there is any it says "in this checkout" and adds how many
  wait in the others. Six tests hold the words. Seen in the real page.
- R-8: the side bar's button has no `aria-label` any more, so it is
  named by what it shows; the longer words are its `title`, and its
  shortcut is declared. Axe finds no violation on the page, dark at
  1,025 pixels and light at 320.
- R-6: `beside_cleanup.test.ts` imports `LilCaddieError` as a type and
  names the stood-in module's type with `import type * as worktree`. Lint
  finds 0 errors in every package, and `pnpm verify` exits 0: 27 of 27
  tasks, 2,492 tests, the format check.

What the passes found nothing in: each criterion has code and a test that
names it (pass 1); the bounds are stated and tested at the edge (pass 2);
nothing is cast or parsed without a schema, and `/api/live` sits behind
the same key check as every other route (passes 3 and 10); the new code
follows the files it sits in (pass 4); the new functions are where their
neighbours are (pass 7); each new test compares with an exact value
(pass 8); no leftover logging, commented-out code or unused export
(pass 10).

## Verdict

**approve.** No Critical and no Important finding is open. R-4 stays open
as Minor: the watcher and the list agree on what a checkout is, and the
one function that would serve both belongs to a change of its own.
