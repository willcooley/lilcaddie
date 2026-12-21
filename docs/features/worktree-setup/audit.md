# Worktree setup — audit

## Traceability

| Criterion | Tasks                        | Tests                                                                               | Verified by                                                     | Met?                |
| --------- | ---------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------- |
| AC-1      | T-9, T-45                    | would_run.test.ts                                                                   | verification.md, Functional checks, row AC-1 (live check)       | yes                 |
| AC-2      | T-29, T-36                   | beside.test.ts; work_checkout.test.ts                                               | verification.md, Functional checks, row AC-2 (live check)       | yes                 |
| AC-3      | T-29, T-36                   | beside.test.ts; work_checkout.test.ts                                               | verification.md, Functional checks, row AC-3 (its named tests)  | yes                 |
| AC-4      | T-1                          | project.test.ts                                                                     | verification.md, Functional checks, row AC-4 (live check)       | yes                 |
| AC-5      | T-2                          | project.test.ts                                                                     | verification.md, Functional checks, row AC-5 (live check)       | yes                 |
| AC-6      | T-3                          | project.test.ts                                                                     | verification.md, Functional checks, row AC-6 (live check)       | yes                 |
| AC-7      | T-4                          | project.test.ts                                                                     | verification.md, Functional checks, row AC-7 (live check)       | yes                 |
| AC-8      | T-5                          | prepare.test.ts; project.test.ts                                                    | verification.md, Functional checks, row AC-8 (live check)       | yes                 |
| AC-9      | T-6                          | project.test.ts                                                                     | verification.md, Functional checks, row AC-9 (live check)       | yes                 |
| AC-10     | T-7, T-45                    | project.test.ts; work_checkout.test.ts                                              | verification.md, Functional checks, row AC-10 (its named tests) | yes (see F-1 below) |
| AC-11     | T-12                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-11 (its named tests) | yes                 |
| AC-12     | T-31, T-33, T-46             | work_checkout.test.ts                                                               | verification.md, Functional checks, row AC-12 (its named tests) | yes                 |
| AC-13     | T-34, T-44, T-46             | beside.test.ts; loop_start_worktree.test.ts                                         | verification.md, Functional checks, row AC-13 (its named tests) | yes                 |
| AC-14     | T-18                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-14 (live check)      | yes                 |
| AC-15     | T-13                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-15 (live check)      | yes                 |
| AC-16     | T-40                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-16 (live check)      | yes                 |
| AC-17     | T-22                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-17 (its named tests) | yes                 |
| AC-18     | T-8, T-22                    | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-18 (live check)      | yes                 |
| AC-19     | T-22                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-19 (live check)      | yes                 |
| AC-20     | T-14, T-41                   | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-20 (live check)      | yes                 |
| AC-21     | T-14                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-21 (live check)      | yes                 |
| AC-22     | T-15, T-41                   | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-22 (its named tests) | yes                 |
| AC-23     | T-16, T-41                   | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-23 (live check)      | yes                 |
| AC-24     | T-17, T-41                   | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-24 (its named tests) | yes                 |
| AC-25     | T-19                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-25 (live check)      | yes                 |
| AC-26     | T-32, T-35, T-47             | beside.test.ts; work_checkout.test.ts                                               | verification.md, Functional checks, row AC-26 (live check)      | yes                 |
| AC-27     | T-23                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-27 (live check)      | yes                 |
| AC-28     | T-21, T-42                   | cli_worktree_setup.test.ts; prepare.test.ts                                         | verification.md, Functional checks, row AC-28 (live check)      | yes                 |
| AC-29     | T-20                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-29 (its named tests) | yes                 |
| AC-30     | T-23                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-30 (its named tests) | yes                 |
| AC-31     | T-25, T-26, T-27, T-30, T-47 | beside.test.ts; cli_worktree_setup.test.ts; describe.test.ts; work_checkout.test.ts | verification.md, Functional checks, row AC-31 (live check)      | yes                 |
| AC-32     | T-28                         | describe.test.ts; loop_start_worktree.test.ts                                       | verification.md, Functional checks, row AC-32 (live check)      | yes                 |
| AC-33     | T-24                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-33 (live check)      | yes                 |
| AC-34     | T-24                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-34 (live check)      | yes                 |
| AC-35     | T-37, T-46                   | landing.test.ts                                                                     | verification.md, Functional checks, row AC-35 (its named tests) | yes                 |
| AC-36     | T-38                         | landing.test.ts                                                                     | verification.md, Functional checks, row AC-36 (its named tests) | yes                 |
| AC-37     | T-39, T-43                   | landing.test.ts                                                                     | verification.md, Functional checks, row AC-37 (its named tests) | yes                 |
| AC-38     | T-10                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-38 (its named tests) | yes                 |
| AC-39     | T-11                         | prepare.test.ts                                                                     | verification.md, Functional checks, row AC-39 (live check)      | yes                 |

Every task line in `plan.md`, T-1 to T-59, is ticked. Each test file named
above passed in the verification run (`verification.md`, "Integration
tests"); `prepare.test.ts` was run alone there, 29 of 29.

The architecture's decisions were checked against the code: the statement is
a `worktree` section of `.lilcaddie/config.json`, parsed in `project.ts` and
covered by the trust digest (D-1); commands run through `execCommandHere`
with one deadline for all of them (`prepare.ts`, `runPreparation`); a
preparation is one `checkout.prepared` event in the new checkout's own
store, holding no output or contents (`store/ledger.ts`, `prepare.ts`
`record`); work checkouts are prepared by `project/work_checkout.ts` and
`engine/` imports nothing from `project/`; a beside run whose preparation
fails is not started (`beside.ts`, `runId` null).

## Deviations

- **F-1, from AC-10 (approved by the owner on 2026-12-16).** `work start`
  now copies the repository's `.lilcaddie` definitions into every work
  checkout, so for a repository with no preparation statement the checkout
  is not made exactly as before: it also holds those definitions. Nothing is
  run and nothing about preparation is recorded (AC-11 holds). The plan
  audit (`plan-audit.md`, F-1) asked for it to be listed here; `docs/GUIDE.md`
  says it.
- **F-2** (Minor, `plan-audit.md`), **open, and a document that no longer
  describes what was built**: the second line of "Review of inputs" in
  `plan.md` still says the trust, clean-up and secrets risks are covered by
  T-13, T-17, T-8 and T-9; the tasks that cover them are T-29 and T-36, T-35
  and T-24. The work is there; the line names the wrong tasks.
- **F-3** (Minor, `plan-audit.md`), **open, stated as a known limit**: an MCP
  client whose tool time-out is shorter than the statement's time limit
  stops waiting before preparation ends. `architecture.md` D-5 says so;
  `docs/GUIDE.md` does not.
- **Review, first visit, R-1 to R-18** (`review.md`): R-1, R-2 and R-5 to
  R-10, R-12 to R-15 and R-17 fixed (tasks T-48 to T-58), with tests where
  code changed; R-3 and R-4 answered by tests; R-11, R-16 and R-18 (Minor)
  left, with the reasons under "Review of inputs" in `plan.md`.
- **Review, second visit, R-19 to R-22**: R-19 (Important) fixed by T-59;
  R-20 to R-22 (Minor) fixed or answered in `plan.md`.
- **Review, third visit, R-23 and R-24** (Minor, open): a cause whose
  message lacks a closing full stop runs into the next sentence of the
  undo message (`work_checkout.ts:105`); when only the claim is left, the
  hint also names the commands for the worktree and branch
  (`work_checkout.ts:112`). Neither changes behaviour.
- **Security** (`security.md`): SEC-1 (Low, CWE-150), a failed command's
  output could carry terminal control sequences to the person's terminal;
  fixed with `oneLine`, and verification saw no escape byte in the output.
  Every scanner exited 0 when the gate ran it. My own first Trivy run timed
  out in its configuration analysis; a second exited 0.
- **Seen in verification, not a failure**: a `setup` given as a string is
  refused naming `worktree.setup`, as AC-4 asks, but the message also adds
  "There are at most 10 commands.", which is misleading there.
- **Seen in verification, not from this change**: three tests in
  `profile.test.ts` and `codemap.test.ts` fail when the suite runs in a
  shell with harness markers (`AI_AGENT`, `CLAUDECODE`) set, as an agent's
  shell has; the gate's own run passed. Those files are unchanged on this
  branch.
- **Not done**: a person's own try of `work start` and `start --worktree` in a
  real repository; an agent may not run them. The verification evidence was
  made by the session that wrote the work.
- Apart from F-2, the earlier documents still describe what was built.

## Verdict

pass: every criterion has a task, a test and a verification check, every
Critical and Important review finding is resolved, and the one departure
from the spec (F-1) was approved by the owner.
