# A new worktree is ready to work in — plan audit

## Spec coverage

| Criterion | Tasks                        | Covered?      |
| --------- | ---------------------------- | ------------- |
| AC-1      | T-9, T-45                    | yes           |
| AC-2      | T-29, T-36                   | yes           |
| AC-3      | T-29, T-36                   | yes           |
| AC-4      | T-1                          | yes           |
| AC-5      | T-2                          | yes           |
| AC-6      | T-3                          | yes           |
| AC-7      | T-4                          | yes           |
| AC-8      | T-5                          | yes           |
| AC-9      | T-6                          | yes           |
| AC-10     | T-7, T-45                    | yes (see F-1) |
| AC-11     | T-12                         | yes           |
| AC-12     | T-31, T-33, T-46             | yes           |
| AC-13     | T-34, T-44, T-46             | yes           |
| AC-14     | T-18                         | yes           |
| AC-15     | T-13                         | yes           |
| AC-16     | T-40                         | yes           |
| AC-17     | T-22                         | yes           |
| AC-18     | T-8, T-22                    | yes           |
| AC-19     | T-22                         | yes           |
| AC-20     | T-14, T-41                   | yes           |
| AC-21     | T-14                         | yes           |
| AC-22     | T-15, T-41                   | yes           |
| AC-23     | T-16, T-41                   | yes           |
| AC-24     | T-17, T-41                   | yes           |
| AC-25     | T-19                         | yes           |
| AC-26     | T-32, T-35, T-47             | yes           |
| AC-27     | T-23                         | yes           |
| AC-28     | T-21, T-42                   | yes           |
| AC-29     | T-20                         | yes           |
| AC-30     | T-23                         | yes           |
| AC-31     | T-25, T-26, T-27, T-30, T-47 | yes           |
| AC-32     | T-28                         | yes           |
| AC-33     | T-24                         | yes           |
| AC-34     | T-24                         | yes           |
| AC-35     | T-37, T-46                   | yes           |
| AC-36     | T-38                         | yes           |
| AC-37     | T-39, T-43                   | yes           |
| AC-38     | T-10                         | yes           |
| AC-39     | T-11                         | yes           |

## Architecture conformance

All tasks conform. Each unit's files match a component in
`architecture.md`; the two new files (`packages/core/src/project/prepare.ts`,
`packages/core/src/project/work_checkout.ts`) have File placement lines that
name `packages/core/src/project/beside.ts` as the file they copy. D-2 (work
preparation outside `Engine.startWork`) is reflected in U-6 owning
`work_checkout.ts` and not `engine.ts`. D-3's nullable `runId` is carried by
T-35, and its two callers (`apps/cli/src/commands/run.ts` in U-9,
`apps/mcp/src/server.ts` in U-10) sit in units that depend on U-7.

Risks in `impact.md` checked: untrusted commands (T-11, T-29, T-36); secrets
in the record (T-24); paths escaping (T-5, T-15); a hanging install (T-20);
beside clean-up removing a failed checkout (T-35); a new event kind (T-8,
D-3); "not ready" in a work checkout (T-30, D-3); Windows command running
(uses `execCommandHere` unchanged); the `whatWouldRun` lines in the viewer
(T-9, left to verification). The MCP call waiting for a long preparation is
a known limit recorded in D-5, not a task.

No task rewrites something the investigation lists as existing:
`execCommandHere`, `ignoredPaths`, `copyDefinitions`, `trustProblem` and
`addWorktree` are called, not rewritten. Every Data flow step where outside
data arrives names its check (`configSchema` for the statement,
`trustProblem` for whether it may run, `lstat`/size/`ignoredPaths` for each
file), and every unbounded read names its limit (10 commands, 20 paths,
1 MiB, the shared time limit, `execCommandHere`'s output tail, one query for
the last event).

## Findings

| ID  | Severity | Where                                   | Problem                                                                                                                                                                                                                                                             | Recommendation                                                                                      |
| --- | -------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | `plan.md` T-30, `spec.md` AC-10         | T-30 copies the definitions into every work checkout, so `work start` changes even for a repository with no preparation statement, where AC-10 says a checkout is made exactly as today. The owner chose this on 2026-12-16 (it also makes the CLI's message true). | Keep it; the final audit lists it as an owner-approved deviation from AC-10, and the guide says it. |
| F-2 | Minor    | `plan.md` Review of inputs, second line | It names T-13, T-17, T-8 and T-9 as covering the trust, clean-up and secrets risks; the tasks that do are T-29/T-36, T-35 and T-24.                                                                                                                                 | Correct the numbers when the plan is next edited.                                                   |
| F-3 | Minor    | `architecture.md` D-5                   | An MCP client whose tool timeout is shorter than the statement's limit stops waiting before preparation ends.                                                                                                                                                       | Name the limit in the guide (T-46).                                                                 |

## Verdict

pass: no Critical or Important finding; the three Minor findings are noted for the build and the final audit.
