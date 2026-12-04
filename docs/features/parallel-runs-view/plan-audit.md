# Parallel runs, seen in one place — plan audit

## Spec coverage

| Criterion | Tasks                  | Covered? |
| --------- | ---------------------- | -------- |
| AC-1      | T-14, T-22, T-24, T-32 | yes      |
| AC-2      | T-14, T-24             | yes      |
| AC-3      | T-13, T-25             | yes      |
| AC-4      | T-13, T-25             | yes      |
| AC-5      | T-13, T-25             | yes      |
| AC-6      | T-15                   | yes      |
| AC-7      | T-16, T-26             | yes      |
| AC-8      | T-20, T-21, T-23       | yes      |
| AC-9      | T-28                   | yes      |
| AC-10     | T-17                   | yes      |
| AC-11     | T-17, T-29             | yes      |
| AC-12     | T-18                   | yes      |
| AC-13     | T-18, T-30             | yes      |
| AC-14     | T-19                   | yes      |
| AC-15     | T-19                   | yes      |
| AC-16     | T-27                   | yes      |
| AC-17     | T-1, T-4, T-9, T-10    | yes      |
| AC-18     | T-3, T-4               | yes      |
| AC-19     | T-4, T-10              | yes      |
| AC-20     | T-4, T-11              | yes      |
| AC-21     | T-5, T-12              | yes      |
| AC-22     | T-6                    | yes      |
| AC-23     | T-7, T-8               | yes      |
| AC-24     | T-2                    | yes      |
| AC-25     | T-8                    | yes      |

## Architecture conformance

All tasks conform. Each file a task creates (`packages/core/src/project/beside.ts`,
`packages/viewer/src/live_runs.ts`) has a line under "File placement" at the
same path, naming existing files it copies. Every option of the research is
answered. Each step of "Data flow" where input arrives names where it is
checked (`carriesKey`; `startBeside`) and each read of uncontrolled size
names its limit (`MAX_APPLICATIONS`, `MAX_LIVE_RUNS`,
`MAX_WATCHED_CHECKOUTS`, `MAX_GOAL_CHARS`). No task writes again what the
investigation lists as existing: T-3 exports the copying `tune.ts` has, and
T-25 names the page's existing parts.

## Findings

| ID  | Severity | Where                             | Problem                                                                                                                                                                                                 | Recommendation                                                                                                           |
| --- | -------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| F-1 | Minor    | `plan.md` T-20                    | The task names `WIDE_POLL_MS` and `MAX_WATCHED_CHECKOUTS`; the architecture's data flow also has `WIDE_LIST_MS`, how often the set of checkouts is worked out again. The plan does not name it.         | Build it as the architecture says; name the constant in the code.                                                        |
| F-2 | Minor    | `spec.md` AC-8, `architecture.md` | A run started with `--worktree` is in a checkout the watcher does not yet know. It can take up to 12 s to appear (9 s to list, 3 s to read). AC-8 speaks of a listed checkout, so it is met as written. | Say in the guide that a new checkout appears within about ten seconds; the test for AC-8 uses a checkout already listed. |
| F-3 | Minor    | `impact.md`, `plan.md` U-5        | The impact analysis lists `site/index.html` as changed; no task changes it, and no criterion asks for a line on the project's web page.                                                                 | Leave it; if the guide's status table gains a row, the web page's table gains the same row in the build phase.           |
| F-4 | Minor    | `plan.md` T-2, `spec.md` AC-24    | AC-24 is delivered by git refusing in `addWorktree`, which exists; T-2 (`removeWorktree`) serves undoing a failure after the checkout is made, which is impact's risk and not AC-24 itself.             | Keep T-2; the test for AC-24 exercises `addWorktree`'s refusal, and a separate test exercises the undoing.               |

## Verdict

pass: every criterion has a task, the plan and the architecture describe the same thing, and the four findings are minor.
