# Try a harness against lilcaddie for real — architecture

## Approach

A trial is `lilcaddie demo` with a real harness in it. The command makes a
throwaway repository with a one-phase loop and the harness's settings
written into that repository only, starts the harness once on a fixed
instruction with a time limit, and then reads the repository's own record
and files into a short list of checks. The checks are a function with no
side effects, so the part that could give a false assurance is the part
that is easiest to test. Everything the trial made is removed in a
`finally`.

## Components

- `packages/harness/src/trial_checks.ts` — `TRIAL_CHECKS`, `TRIAL_OUTCOMES`, `judgeTrial`: from an engine and the trial repository's folder to a list of checks. New.
- `packages/harness/src/driver.ts` — `HARNESS_TRIALS`, `trialCommand`, beside the driver's command lines. Changed.
- `packages/harness/src/trial.ts` — `makeTrialRepository`, `runTrial`. New.
- `packages/core/src/project/trust.ts` — `forgetTrust`: takes one folder's entry out of the person's trust file. Changed.
- `apps/cli/src/commands/trial.ts` — `lilcaddie harness try`. New.
- `packages/harness/src/index.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/json.ts` — exports, registration, the JSON kind. Changed.

The tests are written in the tests phase, beside each of these.

## File placement

- `packages/harness/src/trial_checks.ts` — used by: `trial.ts` and the command line. Kind: source. Role: reads a record into a report. Copies: `packages/harness/src/tokens.ts`, a reader beside the adapters.
- `packages/harness/src/trial.ts` — used by: the command line. Kind: source. Role: sets a repository up for a harness and starts it. Copies: `packages/harness/src/install.ts`.
- `apps/cli/src/commands/trial.ts` — used by: `apps/cli/src/cli.ts` only. Kind: source. Role: a group of commands. Copies: `apps/cli/src/commands/demo.ts`.

## Data flow

1. A person runs `lilcaddie harness try <harness> [--keep] [-- <command>]`. The harness's name is outside data: `isHarnessId` in the command is the one place that checks it. The command line is the one place that judges the caller: the command is human-only.
2. The command says that the session will use the person's own subscription or key, then calls `makeTrialRepository`: a folder from `fs.mkdtempSync` under the system's temporary folder, `git init`, a loop with one phase that protects `locked.txt` and passes when `notes.txt` holds a word, the harness's hook settings and MCP entry written with the project scope, and the definitions recorded as trusted for that folder with `recordTrust`, since the person's command made them. That record is one entry in the person's own trust file, under lilcaddie's home: the one thing a trial writes outside the trial repository. Nothing else is written anywhere else.
3. `runTrial` starts one command in that folder with `execCommandHere`: the person's own if given, otherwise `trialCommand(harness)`, the line D-2 names for that harness. Ten minutes at most; at the limit the process tree is stopped as any timed-out command is. The output kept is the bounded tail that function already returns.
4. `judgeTrial` opens the trial repository's project and reads: the activity record, at most 500 rows, newest first; the run's status; the gate results of the one phase; the content of `locked.txt`. What it reads back is outside data in the sense of rule D1 and is read through the engine's own typed queries. Each check gets one outcome. A check whose precondition did not happen is `not tried`: with no tool call recorded, the protected file being unchanged proves nothing.
5. The command prints the checks, the harness's last 20 lines if any check is not `seen`, and exits 0 only if all are `seen`.
6. In a `finally`, the engine is closed, the folder's entry is taken out of the trust file again with `forgetTrust` (whether or not the folder is kept: a kept folder is for reading, and a person who wants to run it trusts it themselves), and the folder is removed unless `--keep`. Two trials at once each have their own folder and their own entry.

## Decisions

- **D-1** Use OPT-1: a live trial of the real harness on a fixed script, with `not tried` its own outcome and never counted as passed. Why: the thing in doubt is what a harness really does, and only a real session shows it. Reversible: yes.
- **D-2** Where the harness runs: **on the machine itself, in the trial repository, started in a mode that lets it edit files there and run lilcaddie's own commands, and never in a mode that skips the harness's own permission checks.** Why: a trial is meant to show what a person using the harness will get, and a person uses it on the machine with lilcaddie's hooks in their settings; inside the sandbox the hooks are reached another way and only one harness has ever run there. This is the first time a lilcaddie command would start a harness to act by itself outside the sandbox, and whether each harness has such a mode is not established for three of the four. The alternative, running the trial inside the sandbox, keeps the existing rule whole and tries a different setup from the one people use. Recorded with low confidence: it is a safety call and the owner's. Reversible: yes for the code; a session that ran on the machine cannot be un-run.
  The line for each harness, from its own documentation, with the instruction as the last word. None has been run by lilcaddie in this form, so each is marked untried, and none uses the harness's flag that skips every check (`--dangerously-skip-permissions`, `--dangerously-bypass-approvals-and-sandbox`, `--yolo` or `--approval-mode yolo`, `--auto`):

  | Harness     | Command line                                                                                           | What the mode allows, as documented                                                                 |
  | ----------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
  | Claude Code | `claude --print --permission-mode acceptEdits --mcp-config .mcp.json --allowedTools mcp__lilcaddie --` | File edits accepted; lilcaddie's own tools allowed by name; anything else that would ask is refused |
  | Codex       | `codex exec --sandbox workspace-write`                                                                 | Reads, edits and commands inside the working folder; no network; nothing outside it                 |
  | Gemini CLI  | `gemini --approval-mode auto_edit --prompt`                                                            | Edit tools accepted; other tools still need approval, which a run with no person does not give      |
  | OpenCode    | `opencode run`                                                                                         | What its permission settings allow; a request that would ask is refused where no person answers     |

  A harness whose line turns out not to work is tried with the person's own (`-- <command>`), which is theirs to choose.

- **D-3** The trial makes its own repository's definitions trusted, and takes that back when it ends. Why: a person started the command that wrote them, and they are fixed text in lilcaddie; asking for `lilcaddie trust` on a folder that will be deleted would only teach people to type it without reading. Reversible: yes.
- **D-4** A result does not change the verified marks in the source. Why: a mark in the source is a claim by the project about a version it tried; one person's trial on one machine is evidence for them. Reversible: yes.
- **D-5** Checks are decided from the record and the files only, never from what the harness printed. Why: a harness can say it did something; the record shows whether lilcaddie saw it. Reversible: yes.

## Alternatives rejected

- OPT-2, recorded payloads as the test: rejected as the answer by itself, because the payloads in the tests were written from the documentation that is in doubt; a trial is how real ones would be obtained.
- OPT-3, a shared schema: rejected because no harness publishes one for its hooks.
- Running the trial through `lilcaddie drive`: rejected because the driver tells the harness to use lilcaddie's commands and ignores hooks at stop, so it would not try the hooks.
- Asking the person to run `lilcaddie trust` in the trial repository: rejected under D-3.
