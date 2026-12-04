# A gate that judges the pull request — audit

## Traceability

`tests.md` gives each test's name against its criterion. "Verified by" names
the row of the table in `verification.md`, and says whether the criterion
was observed against GitHub or rests on its tests.

| Criterion | Tasks                        | Tests                 | Verified by                                                                                           | Met? |
| --------- | ---------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------- | ---- |
| AC-1      | T-10, T-11, T-14, T-15, T-16 | gate_pr_ready.test.ts | verification.md, row AC-1 (its tests only)                                                            | yes  |
| AC-2      | T-6, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-2 (observed on GitHub)                                                        | yes  |
| AC-3      | T-6, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-3 (its tests only)                                                            | yes  |
| AC-4      | T-6, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-5      | T-7, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-5, AC-17 (observed on GitHub)                                                 | yes  |
| AC-6      | T-7, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-7      | T-8, T-11, T-14              | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-8      | T-3, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-9      | T-9, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-10     | T-9, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-11     | T-9, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-11 (observed on GitHub)                                                       | yes  |
| AC-12     | T-6, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-13     | T-7, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-14     | T-5, T-11, T-17              | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-15     | T-5, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-4, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12, AC-13, AC-14, AC-15 (its tests only) | yes  |
| AC-16     | T-5, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-16 (observed on GitHub)                                                       | yes  |
| AC-17     | T-2, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-5, AC-17 (observed on GitHub)                                                 | yes  |
| AC-18     | T-10, T-11                   | gate_pr_ready.test.ts | verification.md, row AC-18 (observed on GitHub)                                                       | yes  |
| AC-19     | T-4, T-11, T-13, T-18        | gate_pr_ready.test.ts | verification.md, row AC-19 (observed on GitHub)                                                       | yes  |
| AC-20     | T-12                         | flows.test.ts         | verification.md, row AC-20 (observed on GitHub)                                                       | yes  |
| AC-21     | T-1, T-11                    | gate_pr_ready.test.ts | verification.md, row AC-21 (observed on GitHub)                                                       | yes  |

Correct: seven criteria were observed against real pull requests of a
public repository, and what was seen is what each says. The other fourteen
rest on tests with recorded answers; the most important of them, a pull
request that is simply ready (AC-1), was not seen for real because none of
those looked at happened to be ready. That is a real limit of this
verification.

Coherent: the code matches the decisions. D-1, two commands from the loop
file run through the context. D-2, the verdict comes from the JSON, never
the exit code. D-3, what cannot be read is not judged. D-4, an unfinished
check fails unless a wait is set, and the wait is inside the gate. D-5, no
flow uses it. D-6, it only reads.

## Deviations

- **A limit was chosen by a test.** A check's address is cut to 200 characters; the first value written was 300, and it was lowered because a test builds an address from a long name and looks for the name's tail in the whole message (review R-2). The limit is reasonable; the reason it has that value is the test.
- **An option exists for tests**: `intervalMs`, the pause between looks, 30 seconds unless set (plan audit F-2). It is described in the package's README and left out of the guide.
- **No case was added to the false-block corpus** (plan audit F-1): its cases run commands written in a file, which cannot print a file the same way on Windows and Linux; the input is a test instead.
- **Small fixes were made in the build after the first full verify and before the review**: a bare `60_000` named, and the README told about `intervalMs`. They would have been review findings; they were fixed first and verified again.
- **The new files were marked for git with `git add -N`** in this worktree so that Semgrep, which scans what git tracks, would scan them. Nothing was committed.
- **The security review left a Medium finding open** (SEC-2): the gate does not compare the pull request's head commit with the checkout's. No criterion asked for it. It is in the roadmap as a follow-up.
- This worktree carries another run's uncommitted changes (the scanner directives and documents of the monitor-mode run).

Plan audit findings: F-1 and F-2 as above; F-3 done as recommended (the documented phrases are matched, and anything else is not judged).

Review findings: R-1 to R-5, all Minor, left as the review recommends.

Security findings: SEC-1 (Low) accepted; SEC-2 (Medium) open, documented, proposed as a follow-up.

Not verified anywhere: the gate inside a loop judged by a run; a pull request that is ready; checks still running and the wait, against a real host; the words `gh` prints with no pull request for a branch or when not signed in; any host but GitHub.

## Verdict

pass: every criterion has a task, a test and a row in the verification, and the review found nothing Critical or Important; the deviations are listed, and one security follow-up is open.
