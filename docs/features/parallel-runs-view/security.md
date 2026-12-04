# Runs beside each other, and one page for them all — security review

## Threat model

What this change reads, who controls it, and what controlling it would give:

- **`--worktree <name>` and `--goal`, typed at a terminal.** The name
  becomes a folder beside the repository and a branch, so a hostile name
  would want to reach another folder (`../x`) or pass an option to git.
  It is held to `NAME_PATTERN` before anything is made, and the branch to
  `RUN_BRANCH` in `addWorktree`; git is run by a fixed name with its
  arguments as a list and no shell. The goal is held to 2,000 characters.
  An agent may not make one at all: `assertHuman` in `startBeside`, and
  the command refuses where nobody is at a terminal.
- **The clean-up, `removeWorktree`.** It deletes a folder, so the question
  is whether it can be pointed at a folder that was there before. It is
  only called with the path `addWorktree` returned, after `addWorktree`
  made that folder; `addWorktree` refuses a folder or a branch that
  already exists, and a test holds that what was in such a folder is left.
- **The repository's definitions, copied into the new checkout.** They
  name commands and gates are code. They are copied only after the trust
  check passed for the repository, and the new checkout is trusted only
  because a trusted repository with the same digest lists it as its own
  worktree (`vouchedFor`); a test now holds that path.
- **`GET /api/live`, from a browser.** It answers with the goals, phases
  and folder paths of every run on this machine's list. It sits behind
  the same key check as every other `/api/` path (401 without it, tested)
  and the server listens on the loopback address as before.
- **The heading and the button (review R-7, R-8).** The heading now
  counts runs from the list the page already has; it is text through
  React. The button lost an attribute and gained two fixed ones. Neither
  reads anything new.
- **Records of other checkouts and applications, read by the watcher and
  the list.** Their content is another repository's data. It is parsed by
  the schemas `applicationsView` already uses; a record that cannot be
  read is named as not read and the others are still listed. Text from
  them reaches the page through React, which encodes it, and a run's id
  goes into a link through `encodeURIComponent`.

Trust boundaries crossed: terminal to engine (the new command), browser to
the viewer's server (one new route), and the server to the stores of other
checkouts (read only).

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                                                                                                                   | Result                                                                                        |
| ----------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| A01 Broken Access Control                 | yes      | `/api/live` is reached only after the key check in `server.ts`; `startBeside` calls `assertHuman` first and the command refuses unattended use; the watcher sends a page only the fact of a change, no content                                                                                                                                                                                   | Holds. Tests: 401 without the key; refused to an agent; refused where nobody is at a terminal |
| A02 Security Misconfiguration             | yes      | No new setting, port, header or default. The new option does nothing unless given                                                                                                                                                                                                                                                                                                                | Nothing found                                                                                 |
| A03 Software Supply Chain Failures        | yes      | One development dependency was added at the owner's decision: `axe-core` 4.14.1 in `packages/viewer`, pinned to that version, published 2026-11-16 (older than the seven-day wait), with no dependencies and no install script. Nothing imports it and it is not in what is built or shipped; it is run by hand in the page. `pnpm-lock.yaml` gained that one package; Trivy finds nothing in it | Holds                                                                                         |
| A04 Cryptographic Failures                | no       | The change makes, stores and compares no secret; the key check it sits behind is unchanged                                                                                                                                                                                                                                                                                                       | Cannot arise                                                                                  |
| A05 Injection                             | yes      | The name: `NAME_PATTERN`, then `RUN_BRANCH`; git by argument list, no shell, with `SAFE_GIT_OPTIONS`. The folder: `path.resolve` beside the repository, refused if it exists. Page text through React; ids through `encodeURIComponent`                                                                                                                                                          | Holds. Test: `../Second One` is refused and nothing is made                                   |
| A06 Insecure Design                       | yes      | Bounds on what can grow: 50 runs listed, 50 checkouts watched, the goal at 2,000 characters, the existing 32 watchers; the watcher reads other records every 3 s at most                                                                                                                                                                                                                         | Holds. Tests at 50 and 51 runs, 2,000 and 2,001 characters                                    |
| A07 Authentication Failures               | no       | No sign-in, session or credential is added; the dashboard's key is checked by code this change does not touch                                                                                                                                                                                                                                                                                    | Cannot arise                                                                                  |
| A08 Software or Data Integrity Failures   | yes      | Definitions reach the new checkout only after the repository's trust check; the new checkout's trust rests on the same digest; a run is started through the engine, one transaction, no write to another checkout's record otherwise                                                                                                                                                             | Holds. Tests: refused where not agreed to; started where agreed to                            |
| A09 Security Logging & Alerting Failures  | no       | The change logs nothing and removes no record: starting the run writes the same ledger events any start does                                                                                                                                                                                                                                                                                     | Cannot arise                                                                                  |
| A10 Mishandling of Exceptional Conditions | yes      | A start that fails takes the folder and the branch away; a clean-up that fails too keeps the first error and names what was left; the watcher catches a checkout that is no longer a project; the session is closed in `finally`                                                                                                                                                                 | Holds. Tests for both failure paths                                                           |

## Scans

Run from the root of this worktree with the commands the gate uses.

| Tool     | Command                                                                                            | Exit code | Findings                    |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | --------------------------- |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none, after SEC-1 and SEC-2 |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none                        |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none                        |

## Findings

| ID    | Severity | OWASP | CWE | Where                                                           | Problem                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----- | -------- | ----- | --- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A05   | 78  | `packages/core/src/orchestrator/worktree.ts` (`removeWorktree`) | Semgrep's `detect-child-process` flagged the one new call that runs git. git is run by a fixed name, its arguments are a list, there is no shell, and the folder and the branch are ones `addWorktree` made from a name held to a pattern.                                                                                                                                                                                                                                                                                | False positive. Suppressed on that line with `nosemgrep` and the reason beside it, the way the tool documents                                                                                                                                                                                                                                                                                                                                             |
| SEC-2 | Low      | A05   | —   | 12 places, none in this change                                  | Semgrep exited 1 on findings that are in `develop` today: `detect-child-process` in `apps/cli/src/commands/sandbox.ts`, `packages/core/src/orchestrator/git_copy.ts`, `worktree.ts` (two older calls), `packages/harness/src/commands.ts`, `packages/viewer/src/worktrunk.ts`; `prototype-pollution-loop` in `packages/core/src/loop/explain.ts`; `detected-github-token` in `would_refuse.test.ts` (a made-up token in a test); `detect-non-literal-regexp` in `theme.test.ts`; `missing-integrity` in three HTML files. | Closed, as the owner decided: the answers already written in the main checkout were copied here unchanged. Ten are false positives suppressed on their line with the reason beside it; the made-up token is now joined from two parts; `site/docs.html` was regenerated from `packages/viewer/src/docs/site.ts`. Two of the files are tests, which this phase protects: the gate will say so, and the run goes back through the build phase because of it |

## Verdict

pass: no Critical or High finding is open, and Semgrep, Trivy and Gitleaks each exit 0 on this worktree.
