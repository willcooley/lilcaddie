# A gate that judges the pull request — verification

Done on 2026-12-03 on this machine, with GitHub's `gh` 2.106.0 signed in as
its owner. The gate's module was imported and called as the engine calls
it, with a context whose `exec` runs real commands, against pull requests
of the public repository `cli/cli`. The two commands were given in the
options with a pull request's number and `--repo cli/cli`, since this
checkout's own branch has no pull request. Everything asked was a read.

Not done: the gate was not put in a loop and judged by a run; no pull
request of this repository was used; no pull request with checks still
running was caught, and none on which a reviewer had asked for changes was
looked for; the wait was not exercised against a real host.

## Functional checks

| Criterion                                                       | What I did                                                                                                                | What happened                                                                                                                                                                                                                              | Result       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| AC-2                                                            | Judged merged pull request #15223                                                                                         | Passed: "Pull request #15223 (https://github.com/cli/cli/pull/15223) is merged." One command was run, the view                                                                                                                             | pass         |
| AC-5, AC-17                                                     | Judged open pull request #14927, which has one failing check                                                              | Failed: "1 check(s) failed on pull request #14927: build (windows-latest) (https://github.com/cli/cli/actions/runs/41720844033/job/126212878432). Read each one's log at its address, fix the cause in the code, push, and advance again." | pass         |
| AC-11                                                           | Judged open pull request #15108, whose checks all passed or were skipped and which GitHub reports as APPROVED CONFLICTING | Failed: "… conflicts with its base branch. Bring the branch up to date with its base, resolve the conflicts, push, and advance again."                                                                                                     | pass         |
| AC-18                                                           | Read the evidence of those three                                                                                          | The number, address and head commit each time; for #14927 "passed 11, failed 1, unfinished 0, skipped 8", for #15108 "passed 12, failed 0, unfinished 0, skipped 6"                                                                        | pass         |
| AC-16                                                           | Judged a number no pull request has, 99999999                                                                             | Not judged (`evaluated: false`): "… gave an answer this gate cannot read (exit 1). Tell the user. It last printed: GraphQL: Could not resolve to a PullRequest with the number of 99999999."                                               | pass         |
| AC-19                                                           | Counted the commands run in each case                                                                                     | One for the merged pull request and the unreadable answer, two otherwise; each was one of the two given                                                                                                                                    | pass         |
| AC-21                                                           | The view command's real output                                                                                            | In the investigation `gh pr view` printed several lines of hint before its JSON; the gate read the answer in every real case above                                                                                                         | pass         |
| AC-1                                                            | Not seen for real: none of the pull requests looked at was open, green, unconflicted and free of a change request         | Covered by tests: "passes, naming its number and address, and asks only its two questions", and through real commands printing recorded answers                                                                                            | pass (tests) |
| AC-3                                                            | Not seen: the words `gh` prints for a branch with no pull request were not produced here                                  | Covered by a test with the words from its documentation                                                                                                                                                                                    | pass (tests) |
| AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 | Not seen for real                                                                                                         | Covered by tests, one or more each, in `gate_pr_ready.test.ts`                                                                                                                                                                             | pass (tests) |
| AC-20                                                           | `pnpm verify`, which runs the test that installs every flow                                                               | The project's gates include `pr-ready`                                                                                                                                                                                                     | pass         |

Seen and worth saying: asked about #15108 again with `requireApproval` set,
the gate gave the same answer, the conflict. That is right: GitHub reports
its review decision as approved and its mergeable state as conflicting, so
the approval asked for had been given and the conflict was what remained.

## Visual checks

No user interface.

## Integration tests

`pnpm verify`, run after the last change to the code: exit 0. Build,
typecheck, lint and the format check are clean, and 2,472 tests pass with
none failed: shared 85, core 986, mcp 75, viewer 175, cli 474, harness 677.
The tests of this feature are the 30 in
`packages/harness/src/gate_pr_ready.test.ts`, one of which runs real
commands, and the installed-gates test in `packages/harness/src/flows.test.ts`.
