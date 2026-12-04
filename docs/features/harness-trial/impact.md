# Try a harness against lilcaddie for real — impact

## Files and modules touched

| File or module                                                                                                                | New, changed or removed                                                      | What depends on it                                                      |
| ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `packages/harness/src/trial.ts`                                                                                               | new: makes the trial repository, and reads its record and files into checks  | the command line                                                        |
| `packages/harness/src/trial.test.ts`                                                                                          | new                                                                          | nothing                                                                 |
| `packages/harness/src/driver.ts`                                                                                              | changed: a command line per harness for a trial, beside those for the driver | `apps/cli/src/commands/drive.ts`, `packages/harness/src/driver.test.ts` |
| `packages/harness/src/index.ts`                                                                                               | changed: exports                                                             | the command line                                                        |
| `apps/cli/src/commands/trial.ts`                                                                                              | new: `lilcaddie harness try`                                                 | `apps/cli/src/cli.ts`                                                   |
| `apps/cli/src/cli.ts`, `apps/cli/src/json.ts`                                                                                 | changed: the command registered; a JSON kind                                 | the help; `lilcaddie ask`                                               |
| `apps/cli/src/cli_trial.test.ts`                                                                                              | new                                                                          | nothing                                                                 |
| `apps/cli/src/commands/README.md`, `packages/harness/README.md`                                                               | changed                                                                      | readers                                                                 |
| `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` | changed                                                                      | the web page; `lilcaddie ask`                                           |

No file of `core` changes: a trial reads the record through the engine as
it is.

## Behaviour that changes

Nothing existing changes: the trial is one new command, and no existing
command's path is altered. The help lists it.

What is new in kind: **a lilcaddie command that starts a harness to act by
itself somewhere other than a run in the sandbox.** Until now the only thing
that did so was `lilcaddie drive`, and it refuses outside the sandbox.

## Risks

| Risk                                                                        | Likelihood                                       | Effect                                                | How it will be caught                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A harness started by the trial acts outside the trial repository            | medium, depending on where and how it is started | a person's files changed by a session nobody watched  | the design decision on where it runs, held for the owner; the trial starts the harness with the trial repository as its working folder and, on the machine itself, never in a mode that skips the harness's own permission checks; a test that the repository the command was run from is byte for byte unchanged |
| The trial spends a person's subscription without their noticing             | medium                                           | cost                                                  | human-only; it says so before starting (AC-22); one session, ten minutes at most                                                                                                                                                                                                                                  |
| A check reads "seen" for something that did not happen                      | medium                                           | a false assurance, the worst outcome for this feature | each check is decided from the record or a file, never from what the harness printed; tests feed records in which each thing did and did not happen; "not tried" is its own outcome                                                                                                                               |
| A check reads "not seen" because the script, not the harness, went wrong    | medium                                           | a working harness reported as failing                 | the checks that depend on an earlier step are "not tried" when that step did not happen; the harness's last lines are shown; the first real trials are of Claude Code, which is known to work                                                                                                                     |
| The trial repository is left behind, or a kept one is removed               | low                                              | clutter, or lost evidence                             | removal in a `finally`, with a test of a failing trial; `--keep` tested                                                                                                                                                                                                                                           |
| The trial changes the person's own harness settings                         | low                                              | hooks installed where nobody asked                    | settings are written with the project scope into the trial repository only; a test compares the person's stand-in home before and after                                                                                                                                                                           |
| A harness's run-once mode does not fire hooks, or the command line is wrong | high for the three untried harnesses             | every check "not seen"                                | that is the trial doing its work; the command lines for them are marked untried and the report says the line itself may be at fault                                                                                                                                                                               |

## Data and migrations

None. No table, no event kind, no setting. A trial's record lives in the
trial repository and goes with it.

## Rollback

Do not run the command. To take the feature out, revert the code; nothing is
stored outside trial repositories a person chose to keep.
