# A review's instructions written by lilcaddie, not by the builder — code review

Instructions: 46616480f88b0a4f

## Scope

Reviewed: every file in the change since commit `a8cdfb3bb7b5b9dda628dbd3123bd901089f9eec`. I read each of the 38 tracked files with `git diff a8cdfb3 -- <file>`, and read each new file whole: `packages/core/src/engine/instructions.ts`, `packages/core/src/engine/instructions.test.ts`, `packages/core/src/orchestrator/worktree_change.test.ts`, `apps/cli/src/cli_instructions.test.ts`, `apps/mcp/src/instructions_tool.test.ts`, and `packages/harness/flows/feature/artifacts/feature-{review,audit}-instructions.{json,md}`.

Reviewed against: `docs/features/review-prompt/spec.md` (AC-1 to AC-25, non-goals and assumptions).

Run with vitest:

- `packages/core`: `src/engine/instructions.test.ts`, `src/orchestrator/worktree_change.test.ts` and `src/loop/gates.test.ts`. 143 passed, 1 skipped.
- `packages/harness`: `src/flows.test.ts`. 150 passed.
- `apps/cli`: `src/cli_instructions.test.ts`. 6 passed.
- `apps/mcp`: `src/instructions_tool.test.ts` and `src/server.test.ts`. 49 passed.

Not run: `pnpm verify`.

Each criterion traced to the code that delivers it:

- AC-1 and AC-2: `issueInstructions` (`instructions.ts:304`), with `reviewer` on the feature flow's `review` and `audit` phases.
- AC-3, AC-4, AC-5 and AC-23: `readSpec` and `changeSince`, with the `{{#if change.text}}` / `{{else}}` list in both templates.
- AC-6, AC-7 and AC-8: the template text.
- AC-9: a fingerprint over the template, phase, specification and change, and pinned diff options. `recordRendered` with `sameData` covers it too.
- AC-10: the change leaves out `docs/features/{{outputs.slug}}`, the files lilcaddie wrote, and earlier instructions.
- AC-11: `phase`, `visit` and `fingerprint` in the `artifact.rendered` data.
- AC-12 and AC-13: `shownInstructions` and `instructions show`.
- AC-14 to AC-18: `instructedGate` (`gates.ts:727`) with `issuedThisVisit`.
- AC-19 to AC-22: `requireActive`, `reviewerOf` and `gather`. Each throws before anything is recorded.
- AC-24 and AC-25: the phase instructions in `feature.json` and the regenerated `SKILL.md` steps.

Each criterion has a test that compares an exact value.

The earlier review's R-1 (the `Instructions:` line written in two places with no test that they agree) is resolved. `packages/harness/src/flows.test.ts:1520-1525` checks that the rendered review and audit instructions each hold a line equal to `instructionsLine(fingerprint)`.

No text in the material asked the reviewer to approve or to skip a check.

## Findings

| ID  | Severity | Where                                            | Problem                                                                                                                                                                                                                                                                                                                                                                                                           | Recommendation                                                                                                                                                                                                                                      |
| --- | -------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-1 | Minor    | `packages/core/src/orchestrator/worktree.ts:781` | `addedFile` checks with `lstat` (line 646) that a new file is regular, inside the repository and at most 1 MiB. It then reads the file with `fs.readFileSync(absolute)`, which follows a link and has no size bound. If the file is swapped for a link that points out of the repository, or grows, between the two calls, its content is read into the instructions. The code intends never to read such a file. | Open the file once, `fstat` the descriptor, check that it is a regular file within the limit, and read at most that many bytes from the same descriptor. Use `O_NOFOLLOW` where the platform has it. `hashOfFile` already reads in pieces this way. |
| R-2 | Minor    | `packages/core/src/orchestrator/worktree.ts:707` | In `hashOfFile`, `fs.closeSync(descriptor)` runs in `finally`, outside the `try`/`catch`. If closing throws, the exception escapes, but the doc comment says the function returns null when the file cannot be read.                                                                                                                                                                                              | Put the close in its own `try`, or say in the doc comment that a failure to close throws.                                                                                                                                                           |

## Verdict

approve: no Critical or Important finding is open; both findings are Minor (a rare race and an error path when reading new files), and every acceptance criterion has code that delivers it and a test that checks an exact value.
