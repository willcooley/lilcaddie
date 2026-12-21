# Worktree setup — security review

## Threat model

What the change reads, who controls it, and what controlling it would give:

- **`.lilcaddie/config.json`, the `worktree` section** (`setup`, `copy`,
  `minutes`). Anyone who can write the checkout controls it: the person, an
  agent working in it, or a branch being landed. Controlling it would let
  them run any command on the person's machine, or copy any file into a new
  checkout. Boundary: repository file → a command run as the person.
  `prepareCheckout`, `startWorkCheckout` and `startRunBeside` refuse
  (`E_UNTRUSTED`) unless the digest of the definitions, `config.json`
  included, matches what the person agreed to with `lilcaddie trust`, which
  is held outside the repository (`~/.lilcaddie/trusted.json`) and which an
  agent cannot run (R-34). `land` refuses definitions that differ from the
  base's. `whatWouldRun` shows each command and each file to be copied
  before the person agrees.
- **The paths named in `copy`.** Controlled as above. Aim: read a file from
  outside the repository, or write one outside the new checkout. Checked
  twice: the schema refuses a path that is absolute or climbs out
  (`staysInside`), and `copyFiles` refuses one whose real location, through
  any link at either end, is outside the repository or the checkout
  (`isInside`, real paths). Only files git ignores are copied, at most 20,
  each at most 1 MiB; folders and links are not copied.
- **The output of a setup command.** Controlled by whatever the command runs
  (a package's install script, for example). Aim: get secrets the command
  prints into the record, into an agent's context, or control sequences into
  the person's terminal. The output is never recorded; only its last 20
  lines, held in memory, are printed to a person at a terminal, with control
  characters removed; an agent (`loop_start`) gets only the command and its
  exit code.
- **The `worktree` name and loop of `loop_start`**, from an agent. Checked
  as before this change (name pattern, loop exists, trust); preparation adds
  only the trust requirement when a preparation is stated.
- **The work id of `work start`.** From a person's command line; parsed by
  `parseId` before anything is made.
- **The new checkout's store**, read by `loop_status` there. A
  `checkout.prepared` event is parsed with its zod schema before use; an
  event that does not parse is ignored.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                                                                                               | Result                                                                                                                          |
| ----------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| A01 Broken Access Control                 | yes      | Who may cause preparation: `work start` and `start --worktree` call `assertHuman`; `loop_start` with `worktree` is an agent's but runs only commands a person agreed to (`trustProblem` in `prepareCheckout`, `startRunBeside`, `startWorkCheckout`). Sandbox: `prepareCheckout` refuses under a command runner. Paths: `staysInside` and `isInside` on both ends of a copy. | Holds. Tests: untrusted statement refused with nothing made (prepare, beside, work), sandbox refused, linked folder not copied. |
| A02 Security Misconfiguration             | yes      | The new setting's default: `worktree` defaults to no commands and no files (`NO_PREPARATION`), so nothing runs until a person states it and trusts it. An older lilcaddie refuses the unknown section (strict schema) rather than ignoring it.                                                                                                                               | Off by default.                                                                                                                 |
| A03 Software Supply Chain Failures        | yes      | `package.json` and `pnpm-lock.yaml` are unchanged by this work: no dependency added. A stated `setup` command may install packages; that is the person's command, run as they wrote it, under the project's own lockfile settings.                                                                                                                                           | No new dependency.                                                                                                              |
| A04 Cryptographic Failures                | yes      | Trust relies on the existing definitions digest, which now covers the `worktree` section because it lives in `config.json` (in `TRUSTED_FILES`). No new hashing, keys or secrets.                                                                                                                                                                                            | Holds; nothing new.                                                                                                             |
| A05 Injection                             | yes      | Setup commands run through a shell by design (`execCommandHere`), and only once trusted. Copy paths never reach a shell: `fs` calls with paths joined from validated parts; `git check-ignore` is called with `--` and an argument list. Output printed to a terminal goes through `oneLine`.                                                                                | One fixed: SEC-1.                                                                                                               |
| A06 Insecure Design                       | yes      | Limits on everything a statement can enlarge: 10 commands, 1,000 characters each, 20 files, 1 MiB each, 1–60 minutes shared by all commands, output kept bounded by `execCommandHere` and 20 lines shown. A failed preparation starts no run, so an agent is not set to work in an unready checkout.                                                                         | Holds; each limit tested at and past its boundary.                                                                              |
| A07 Authentication Failures               | no       | The change adds no sign-in, token or session; who acts is decided by the existing `assertHuman` and the actor passed in.                                                                                                                                                                                                                                                     | Not applicable.                                                                                                                 |
| A08 Software or Data Integrity Failures   | yes      | The `checkout.prepared` event is appended through the hash-chained ledger in one transaction (`store.write`, `appendEvent`); it is read back only through `checkoutPreparedSchema.safeParse`. A preparation statement changed after trust is refused.                                                                                                                        | Holds.                                                                                                                          |
| A09 Security Logging & Alerting Failures  | yes      | The record keeps each command, its exit code and seconds, and the paths copied or not copied, with no output or file contents (tested: a marker printed by a command and a copied file's contents are absent from every event). Nothing is written to a log beside the record.                                                                                               | Holds.                                                                                                                          |
| A10 Mishandling of Exceptional Conditions | yes      | A failed command stops the rest; a timeout kills the process tree; the store is closed in `finally`; a failure after a work claim releases it and removes the checkout and branch (`undoStart`), naming anything it could not undo; a beside start that fails removes what it made.                                                                                          | Holds; the undo is tested. Two Minor wording points (review R-23, R-24) are left and carry no risk.                             |

## Scans

| Tool     | Command                                                                                            | Exit code          | Findings                                                                                                                                                                                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0                  | none                                                                                                                                                                                                                                                                               |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0 (the gate's run) | none at HIGH or CRITICAL. My own first run stopped after 22 minutes with `context deadline exceeded` in its configuration analysis, a scanner time-out and not a finding: the checkout holds two worktrees of other sessions under `.claude/worktrees/`, which the scan also reads |
| gitleaks | `gitleaks dir .`                                                                                   | 0                  | none (`no leaks found`, ~201 MB)                                                                                                                                                                                                                                                   |

## Findings

| ID    | Severity | OWASP | CWE     | Where                                      | Problem                                                                                                                                                   | Resolution                                                                                     |
| ----- | -------- | ----- | ------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A05   | CWE-150 | `packages/core/src/project/prepare.ts:243` | The last lines of a failed setup command's output were printed to the person's terminal as they were, so a command could send terminal control sequences. | Fixed: each line goes through `oneLine`, which drops control characters, before it is printed. |

## Verdict

pass: the one finding (SEC-1, Low) is fixed, no Critical or High finding is open, and every scanner the loop sets exits 0.
