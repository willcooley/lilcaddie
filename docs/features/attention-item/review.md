# One attention item when a run stops for a person — code review

## Scope

The changes of this run, read as a diff and run where needed:
`packages/core/src/engine/context.ts`, `records.ts` and `catch_up.ts`,
`apps/cli/src/commands/approval.ts` and `brief.ts`, the four test files, and
the documents (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`,
the viewer's command section, two READMEs). Reviewed against `spec.md`,
`architecture.md`, `plan.md` and `docs/ENGINEERING.md`. `pnpm verify` exits
0 with 2,471 tests.

This is the second visit. The first found one Critical and two Important
findings and returned the work. The whole diff was read again with the
changes since: the decision's input schema put back and its type widened in
`context.ts`, the hint built from its constant in `records.ts`, the labels
exported once from `catch_up.ts` and used by `brief.ts`, and one added test.
The tool's schema was printed again: `options` is an array of strings with
no `readOnly`.

Not in scope: the files this worktree carries from the monitor-mode run's
uncommitted changes.

Pass 1: each of AC-1 to AC-21 has code that delivers it, followed in
`resolveDecision`, `settleDecision`, `rememberDecision`, `approveRun`,
`catchUp` and the two commands.

## Findings

R-1 to R-3 were raised on the first visit and are closed; each row says what
was checked on this one. R-4 to R-6 are open and Minor.

| ID  | Severity                      | Where                                                                                         | Problem                                                                                                                                                                                                                                                                                                                                                 | Recommendation |
| --- | ----------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| R-1 | Minor (was Critical; closed)  | `packages/core/src/engine/context.ts:125`                                                     | The decision's input schema had been made read-only, which told every harness through the `decision_record` tool that `options` is not sent. The schema is as it was before this work; `DecisionInput` accepts a read-only list by its type alone. "says options is a list of strings an agent sends, not one it only reads" fails on the earlier code. | None.          |
| R-2 | Minor (was Important; closed) | `packages/core/src/engine/records.ts` (`checkedChoice`)                                       | The limit on a choice was written twice. The hint is built from `MAX_CHOICE_CHARS`.                                                                                                                                                                                                                                                                     | None.          |
| R-3 | Minor (was Important; closed) | `packages/core/src/engine/catch_up.ts` (`NEEDS_YOU_LABELS`), `apps/cli/src/commands/brief.ts` | A choice's labels were written in two files. They are exported once and the brief's phrases are keyed by them.                                                                                                                                                                                                                                          | None.          |
| R-4 | Minor                         | `apps/cli/src/commands/approval.ts` (`reject`)                                                | `reject` declares `--choose` and `--option` only to refuse them with a sentence.                                                                                                                                                                                                                                                                        | Leave.         |
| R-5 | Minor                         | `packages/core/src/engine/catch_up.ts`                                                        | A check's message is cut at 300 characters by position.                                                                                                                                                                                                                                                                                                 | Leave.         |
| R-6 | Minor                         | `apps/cli/src/commands/approval.ts` (`heldDecision`)                                          | A choice is refused for a decision of a run that is not live, as "not waiting for an answer". A held decision belongs to the live run today.                                                                                                                                                                                                            | Leave.         |

## Verdict

approve: no Critical or Important finding is open; the three of the first visit are fixed and were checked in the code and by printing the tool's schema, and three Minor ones are noted.
