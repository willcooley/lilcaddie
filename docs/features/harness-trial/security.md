# Harness trial — security review

## Threat model

`lilcaddie harness try` starts a real coding agent on the person's own
machine, outside the sandbox, with nobody answering it. That is what an
attacker, or a careless agent, would want from it: a way to have a harness
act unattended, or to have lilcaddie trust definitions nobody read.

What the change reads, and who controls it:

- The harness name: the person's. Checked against the four known names
  before anything is made.
- The words after `--`: the person's own command, started through a shell in
  the trial repository. Whoever can type the command can already run a
  shell; the command is refused inside an agent process, so an agent cannot
  use it to start a program lilcaddie would otherwise refuse.
- The temporary folder (`TEMP`, `TMPDIR`): the person's environment. The
  trial repository is made with `mkdtemp`, so its name cannot be guessed or
  made first by someone else.
- What the harness prints: text from a model. It is shown to the person
  under the checks; in the `--json` document it is wrapped as untrusted
  text, as every other document does with text an agent wrote.
- lilcaddie's own record of the session (activity rows, ledger events): the
  ledger payload is parsed with a schema before it is read.
- The person's trust list: read and written through the functions that
  already own it.

Trust boundaries crossed: person to agent (the harness is started on a fixed
instruction, in a folder holding nothing of the person's); agent to the
person's files (held by the harness's own permission mode, not by lilcaddie:
no start line passes a flag that skips every check, and a test holds that);
and the trust list (one entry, for a path under the temporary folder and
the digest of definitions that are fixed text in lilcaddie, taken out again
when the trial ends).

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                                                               | Result                                           |
| ----------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| A01 Broken Access Control                 | yes      | The command is `humanOnly`: `cli_trial.test.ts` runs it as an agent and sees it refused with nothing made and nothing started. `forgetTrust` removes only the key of the path given.                                                                                                                                                         | Holds                                            |
| A02 Security Misconfiguration             | yes      | The four start lines in `HARNESS_TRIALS`: none carries `--dangerously-skip-permissions`, `--yolo`, `--full-auto` or a bypass mode; `driver.test.ts` holds that for each. Hooks and the MCP entry are written at the repository's scope, not the person's own; a test finds nothing written under the home folder.                            | Holds; the modes themselves are untried (SEC-1)  |
| A03 Software Supply Chain Failures        | no       | No dependency is added or changed; `pnpm-lock.yaml` is untouched.                                                                                                                                                                                                                                                                            | Cannot arise                                     |
| A04 Cryptographic Failures                | no       | The change handles no secret and makes no key. The harness uses the person's own sign-in, which lilcaddie neither reads nor passes on.                                                                                                                                                                                                       | Cannot arise                                     |
| A05 Injection                             | yes      | The harness name reaches a command line only after `isHarnessId`. lilcaddie's own start lines are quoted word by word (`commandLine`), and the instruction holds only letters, digits, spaces and `.,:_`, which a test holds. The person's own command is meant to be a shell command. `git init` is run with an argument list and no shell. | Holds                                            |
| A06 Insecure Design                       | yes      | The session is stopped after ten minutes and the version question after fifteen seconds; the record is read with a limit of 500 rows. The trial repository holds nothing of the person's.                                                                                                                                                    | Holds                                            |
| A07 Authentication Failures               | no       | Nothing signs in, and no approval is given or taken by the trial. The run it starts has no approval gate.                                                                                                                                                                                                                                    | Cannot arise                                     |
| A08 Software or Data Integrity Failures   | yes      | The trial records trust in definitions it wrote itself a moment before, from fixed text; trust is by path and digest, so the entry agrees to nothing else. It is taken out in every path that returns or throws.                                                                                                                             | Holds; a killed process leaves the entry (SEC-2) |
| A09 Security Logging & Alerting Failures  | yes      | The command is `unrecorded` because it opens no project of the person's; the trial's own record is in the throwaway repository, kept with `--keep`. What the harness printed is shown, cut to its last 20 lines.                                                                                                                             | Holds                                            |
| A10 Mishandling of Exceptional Conditions | yes      | Each `openProject` is closed in a `finally`. A failure while making the repository removes it and forgets the trust before the error is passed on. A removal that fails no longer loses the result (review R-2). A program that cannot be started gives every check as `not tried`, never as passed.                                         | Holds                                            |

## Scans

| Tool     | Command                                                                                                     | Exit code | Findings |
| -------- | ----------------------------------------------------------------------------------------------------------- | --------- | -------- |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                                   | 0         | none     |
| semgrep  | the same rules over the six new files by name, which are not yet tracked by git and so not in the run above | 0         | none     |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .`          | 0         | none     |
| gitleaks | `gitleaks dir .`                                                                                            | 0         | none     |

## Findings

| ID    | Severity | OWASP | CWE     | Where                               | Problem                                                                                                                                                                                                                        | Resolution                                                                                                                                                                       |
| ----- | -------- | ----- | ------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A02   | CWE-276 | `packages/harness/src/driver.ts:65` | What keeps the harness inside the trial repository is the harness's own mode, taken from its documentation and never run. If a mode allows more than its documentation says, a trial's harness could write outside the folder. | Accepted and said: the guide and the design say none of the four lines has been run; the instruction asks for nothing outside the folder; the owner chose this over the sandbox. |
| SEC-2 | Low      | A08   | CWE-459 | `packages/harness/src/trial.ts:164` | A trial killed outright between recording trust and taking it back leaves one entry in the person's trust list and the folder.                                                                                                 | Accepted and said in the guide and the design: the entry is for that path and that digest only.                                                                                  |

## Verdict

pass: no Critical or High finding is open and all three scanners exit 0.
