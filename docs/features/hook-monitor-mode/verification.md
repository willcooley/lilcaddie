# Monitor mode for hooks — verification

Done on 2026-12-03 in a throwaway git repository, inside a sandbox container
built from this code for the purpose (`lilcaddie sandbox build --image
lilcaddie-sandbox:monitor-verify`, then `lilcaddie sandbox run --in-place
--state bind --network none --home none`). The repository had one loop,
`easy`, with one phase `do` that protects `locked/**` and has an evidence
gate. The hook was called as a harness calls it: `lilcaddie hook claude
pre-tool` with a payload on stdin. The settings file was changed on the host
between container runs, as a person would.

Not done: no harness was driven. Whether an agent sees the advice in its
conversation was not observed (the sandbox has no logged-in harness today);
the hook's reply is the shape Claude Code has shown to its model before.
Reservations and a second writer in monitor mode were observed in the tests
only.

## Functional checks

| Criterion    | What I did                                                                                                                                   | What happened                                                                                                                                                                                                        | Result |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1         | `guard.mode` "monitor"; started a run; sent an `Edit` of `locked/a.ts` to the hook                                                           | The reply had no `permissionDecision`: the call was let through                                                                                                                                                      | pass   |
| AC-2         | Read that reply                                                                                                                              | `additionalContext`: "lilcaddie (monitor mode): this call was let through. It would have been refused: lilcaddie: "locked/a.ts" is protected during phase "do" of loop "easy". Solve the task without modifying it." | pass   |
| AC-3         | `lilcaddie guard --json` afterwards                                                                                                          | One entry per would-be refusal with `at`, `harness` claude, `tool` Edit, `session` s1, `phase` do, the run's id and the reason                                                                                       | pass   |
| AC-4         | `lilcaddie guard` in both modes, and the record count in `doctor`                                                                            | Would-be refusals are listed by their own command and kind; the enforce-mode refusal made later added none                                                                                                           | pass   |
| AC-5         | Took the settings file away and cleared the record (during the audit, in the same container); started a run; sent an `Edit` of `locked/a.ts` | `permissionDecision: "deny"`; `lilcaddie guard` said "The guard refuses: guard.mode is "enforce"." and kept nothing                                                                                                  | pass   |
| AC-6         | Set `guard.mode` "enforce" on the host; sent the same `Edit`                                                                                 | `permissionDecision: "deny"` with the same reason                                                                                                                                                                    | pass   |
| AC-7         | Set `guard.mode` "off"; ran `lilcaddie validate`                                                                                             | ".lilcaddie/config.json: is invalid. Invalid option: expected one of "enforce"\|"monitor" → at guard.mode"                                                                                                           | pass   |
| AC-8         | `lilcaddie guard` after three would-be refusals                                                                                              | Three lines, newest first, each with time, harness, tool and reason                                                                                                                                                  | pass   |
| AC-9         | `lilcaddie guard --hours 1`                                                                                                                  | "3 would-be refusal(s) in the last 1 hours, newest first:" (all three were minutes old); the cut-off itself is proved in the tests                                                                                   | pass   |
| AC-10        | `lilcaddie guard --hours 0` and `--hours 673`                                                                                                | "… is not a number of hours to list would-be refusals for. → Give a whole number from 1 to 672.", exit 1, nothing listed                                                                                             | pass   |
| AC-11        | `lilcaddie guard` on that cleared record, before and after the refused write                                                                 | "No would-be refusal was kept in the last 24 hours." both times                                                                                                                                                      | pass   |
| AC-12        | `lilcaddie guard --json`                                                                                                                     | `schema` "lilcaddie.guard/1", `mode`, `hours` 24, `more` false, and each reason as `{untrusted: true, text}`                                                                                                         | pass   |
| AC-13        | `lilcaddie doctor` in monitor mode, then in enforce mode                                                                                     | Monitor: "· The guard refuses nothing: guard.mode is "monitor" …" with how to list and how to refuse again. Enforce: no mention                                                                                      | pass   |
| AC-14        | `lilcaddie brief` in monitor mode, then in enforce mode                                                                                      | Monitor: "The guard refuses nothing: guard.mode is "monitor". 3 would-be refusal(s) so far. See them with: lilcaddie guard". Enforce: no mention. "since the last brief" is proved in the tests                      | pass   |
| AC-15        | `lilcaddie advance` in monitor mode with the evidence gate unmet                                                                             | "retry: Gates failed (attempt 1 of 4). ✗ evidence:done …"                                                                                                                                                            | pass   |
| AC-16        | Changed the setting from "monitor" to "enforce" and sent the next `Edit` of `locked/a.ts`                                                    | Refused; `guard` then said "The guard refuses: guard.mode is "enforce"." and still listed the three kept earlier                                                                                                     | pass   |
| AC-17        | Sent a `Write` of `.lilcaddie/config.json` to the hook in monitor mode, and again in enforce mode                                            | Refused both times: "".lilcaddie/config.json" was not written. It holds this repository’s settings, the guard mode among them, and only a person changes it. …". The file was unchanged                              | pass   |
| AC-18, AC-19 | Sent an `Edit` of a path 2,200 characters long under `locked/`                                                                               | Let through; the kept reason is 2,000 characters and `cut` is true                                                                                                                                                   | pass   |
| AC-20        | Sent an `Edit` of `locked/ghp_….ts`, a path holding a made-up GitHub token                                                                   | Kept as `"locked/[redacted:github-token].ts" is protected …`; the token is nowhere in `guard --json`                                                                                                                 | pass   |

One more thing seen: a write the guard would not have refused (`src/free.ts`)
got no reply and kept nothing.

## Visual checks

No user interface.

## Integration tests

`pnpm verify`, run after the last change to the code: exit 0. Build,
typecheck, lint and the format check are clean, and 2,437 tests pass with
none failed: shared 85, core 986, mcp 75, viewer 175, cli 474, harness 642.
The integration tests of this feature are in
`packages/harness/src/hooks_monitor.test.ts` (12) and
`apps/cli/src/cli_guard.test.ts` (9), with five more in `cli_brief.test.ts`
and `cli_doctor.test.ts`.
