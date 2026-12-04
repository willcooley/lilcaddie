# A gate that judges the pull request — code review

## Scope

The changes of this run, read as a diff and run where needed:
`packages/harness/flows/shared/gates/pr-ready.mjs`,
`packages/harness/flows/shared/gates/lib/answers.mjs`,
`packages/harness/src/gate_pr_ready.test.ts`, one line of
`packages/harness/src/flows.test.ts`, and the documents (`docs/GUIDE.md`,
`docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, the viewer's how-to,
`packages/harness/README.md`). Reviewed against `spec.md`,
`architecture.md`, `plan.md` and `docs/ENGINEERING.md`. `pnpm verify` exits
0 with 2,472 tests.

Not in scope: the files this worktree carries from the monitor-mode run's
uncommitted changes.

Pass 1: each of AC-1 to AC-21 has code that delivers it, followed line by
line in the gate. Pass 6: before adding `sleep`, `jsonAnswer` and `shown`,
the shared gates and their `lib/` were searched for a wait, a JSON reader
and a one-line helper; none exists there (`tail` and `couldNotStart` do, and
are used). Pass 8: for each new test a change to the gate that fails it was
named; the weakest is "accepts a wait of 0 and of 30 minutes", which only
shows the two values are not refused.

## Findings

| ID  | Severity | Where                                                                                            | Problem                                                                                                                                                                                                                                                                               | Recommendation                                                                                                                        |
| --- | -------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| R-1 | Minor    | `packages/harness/flows/shared/gates/pr-ready.mjs` (the message for a review asking for changes) | The message tells the agent to run `gh pr view --comments` even where the loop names another tool in its commands.                                                                                                                                                                    | Leave: the defaults and the documentation are GitHub's; say in the guide that a loop naming another tool should expect this sentence. |
| R-2 | Minor    | `packages/harness/flows/shared/gates/pr-ready.mjs` (`MAX_LINK_CHARS`)                            | A check's address is cut to 200 characters like its name. The first value written was 300; it was lowered because a test builds its address from a 204-character name and looks for the name's tail in the whole message. The limit is reasonable, but it was the test that chose it. | Leave, and say so here.                                                                                                               |
| R-3 | Minor    | `packages/harness/flows/shared/gates/pr-ready.mjs` (`NO_PULL_REQUEST`, `NOT_SIGNED_IN`)          | The words matched for "no pull request" and "not signed in" come from the tool's documentation and were not seen printed. If they differ, the gate says it could not judge, which is safe, but a branch with no pull request would then go to a person instead of back to the agent.  | Leave; in the roadmap as not established. Correct the words when the tool is seen printing them.                                      |
| R-4 | Minor    | `packages/harness/flows/shared/gates/pr-ready.mjs` (`sorted`)                                    | Only the first 500 checks are counted; a pull request with more would have its counts and its verdict taken from those.                                                                                                                                                               | Leave: no pull request has that many.                                                                                                 |
| R-5 | Minor    | `docs/GUIDE.md` (the options table)                                                              | `intervalMs` is not in the guide. It exists for tests and is described in the package's README.                                                                                                                                                                                       | Leave it out of the guide.                                                                                                            |

## Verdict

approve: no Critical or Important finding; five Minor ones are noted.
