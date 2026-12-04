# One attention item when a run stops for a person — verification

Done on 2026-12-03 in a throwaway git repository, inside a sandbox container
built from this worktree's code (`lilcaddie sandbox build --image
lilcaddie-sandbox:attention-verify`, then `lilcaddie sandbox run --in-place
--state bind --network none --home none`). Two loops: `work`, one phase with
no gate, and `strict`, one phase with two gates that fail and escalate at
once.

**What could not be done here: approving.** `lilcaddie approve` is for a
person at a terminal, and I am not one; inside the container it was refused,
which is itself one of the criteria. So an approval with a choice was
observed only through the tests, which run the command as a person would.
The owner has not yet tried `--option` or `--choose` by hand.

## Functional checks

| Criterion                                    | What I did                                                                                                                          | What happened                                                                                                                                                                                                      | Result       |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| AC-1                                         | Recorded a held decision with three options, then `lilcaddie brief`                                                                 | The item showed the question, "why: Unused since v2.", "1. yes (what it recommends)", "2. no" and the third option                                                                                                 | pass         |
| AC-2                                         | Read the lines under it                                                                                                             | "to choose option 2: lilcaddie approve d_… --option 2", the same for 3, "in your own words: … --choose "<your words>"", "to reject: lilcaddie reject d_…"; the line above them approves the recommendation         | pass         |
| AC-3                                         | Not done in the container                                                                                                           | Covered by tests: six options whole, seven shown as six "and 1 more"                                                                                                                                               | pass (tests) |
| AC-4, AC-5, AC-6, AC-11, AC-12, AC-13, AC-14 | Not possible here: approving is a person's                                                                                          | Covered by tests: `engine_records.test.ts` (the payload with `chosen` and `recommended`, the unchanged payload without, what the signer is given, the memory) and `cli_approve_choice.test.ts` (the lines printed) | pass (tests) |
| AC-7, AC-9, AC-10, AC-20, AC-21              | Not possible here for the same reason                                                                                               | Covered by tests of each refusal, each asserting the decision is still held                                                                                                                                        | pass (tests) |
| AC-8                                         | Ran `lilcaddie approve <id> --option 2` inside the container, where nobody is at a terminal                                         | "`lilcaddie approve` is for a person, and nobody is at a terminal here." Exit 1; the status still listed the decision under "Waiting on a human"                                                                   | pass         |
| AC-15                                        | Started `strict`, advanced once so that it escalated, then `lilcaddie brief`                                                        | Two lines: "failed: command:echo two tests fail; exit 1 — … exited 1 (expected 0) … two tests fail" and "failed: evidence:checked — Found 0 "checked" evidence record(s) …"                                        | pass         |
| AC-16                                        | Read the lines under them                                                                                                           | "to let it continue: lilcaddie approve r_…" and "to end it: lilcaddie abort"                                                                                                                                       | pass         |
| AC-17                                        | `lilcaddie brief --json` for the held decision                                                                                      | `why` and `recommended` as `{untrusted: true, text}`, three options, `moreOptions` 0, and five choices labelled "what it recommends", "option 2", "option 3", "your own words", "reject"                           | pass         |
| AC-18                                        | Not done in the container                                                                                                           | Covered by the existing test that compares a whole empty catch-up, unchanged                                                                                                                                       | pass (tests) |
| AC-19                                        | Gave the third option the text ``archive it $(touch /workspace/pwned) `touch /workspace/pwned2` `` and read every line of the brief | The text appears once, in the numbered option's line, and in no line that holds a command; no file named `pwned` exists afterwards                                                                                 | pass         |

Seen and worth saying: a failing command gate's message is long, and on one
line it runs to some 150 characters with its line breaks shown as "↵". It is
readable; on a phone it wraps to several lines.

## Visual checks

No user interface.

## Integration tests

`pnpm verify`, run after the last change to the code: exit 0. Build,
typecheck, lint and the format check are clean, and 2,471 tests pass with
none failed: shared 85, core 1,004, mcp 75, viewer 175, cli 485, harness 647. The integration tests of this feature are in
`apps/cli/src/cli_approve_choice.test.ts` (8) and `apps/cli/src/cli_brief.test.ts` (3).
