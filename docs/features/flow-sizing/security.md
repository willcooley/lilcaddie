# Flow sizing — security review

## Threat model

The change adds no network route, no stored secret and no new table. It
touches a command line a person runs in their own repository, the engine's
record of a run, one gate, and the flow files `init` writes. What it reads, and
who controls each:

- **The arguments of `lilcaddie start`** (a loop name, `--goal`, `--worktree`):
  the person or the agent at the terminal. With no loop named the command now
  chooses `quick`. An attacker gains nothing new: `start` could already start
  any loop of the project, it is still refused while a run is live, and
  every check made before a named loop starts is made before `quick` starts,
  since the default only supplies the name. `--force` and `--worktree` are
  still refused where nobody is at a terminal.
- **The PATH, searched for `semgrep`, `trivy` and `gitleaks` at `init` and
  `setup`**: the person's environment. A scanner that is not found is left out
  of the installed flows. This is the one place the change makes a security
  check weaker by default, and it is the owner's decision: the commands say
  which scanners were left out and print the command that adds each, and the
  gate reports an empty command as "Not run, by the loop file's choice", never
  as clean. An agent cannot use this to drop a scanner from a project that
  exists: `scaffoldProject` returns at once where `.lilcaddie/` is there, and
  `flow install --force` is refused where nobody is at a terminal.
- **The repository's manifests**, from which the test command is read: the
  repository's owner. The value is written into the loop files through
  `installFlow`, which escapes it for JSON, as before this change. It is now
  also printed inside a suggested command line (SEC-1).
- **The git working tree**, read for what changed since the run began: the
  agent doing the work controls it, and the gate exists to measure exactly
  that. The starting tree is recorded in the `run.started` event at the moment
  the run begins, in the same transaction as the run, and the ledger is
  append-only and hash-chained, so an agent cannot move the starting point
  later. Files the run commits are still counted (a test holds it), so
  committing does not hide a change from the size gate.
- **The `run.started` payload read back from the store**: our own database.
  It is parsed with a zod schema (`runEntryTree`), not cast; a payload that
  does not parse gives null, and the size gate then does not pass.
- **The gate option `since` in a loop file**: whoever may edit the loop file,
  which is covered by trust and by the protection of `.lilcaddie/` in the
  flows. An unknown value is not judged and does not pass.
- **The shipped `task` flow**: its `change-size` gate lists `.lilcaddie/`,
  `.github/`, dependency, migration, deployment and secret files as sensitive,
  the same list `quick` has, with `.lilcaddie/reports/` and `docs/tasks/`
  left out of the count so that lilcaddie's own reports and the run's
  documents do not stop it.

Trust boundaries crossed: the agent to the engine (the gate judges what the
agent changed), and the repository's files to the person's terminal (a printed
command the person may paste).

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                | Result                              |
| ----------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| A01 Broken Access Control                 | yes      | `start` with no loop goes through the same `engine.startRun` and `startBeside` as a named loop, after the same human-only checks for `--force` and `--worktree` (`apps/cli/src/commands/run.ts`); the default supplies only the loop's name. No path starts a run that a named loop could not | No finding                          |
| A02 Security Misconfiguration             | yes      | The new default leaves a missing scanner out. Checked that it is said plainly, that the gate reports it as not run, that it applies only to a new project, and that the `task` flow's own defaults keep all three scanners in                                                                 | By the owner's decision; no finding |
| A03 Software Supply Chain Failures        | no       | No dependency is added or upgraded; `package.json`, the lockfile and `pnpm-workspace.yaml` are unchanged. `turbo.json` gains two input paths only                                                                                                                                             | Not applicable                      |
| A04 Cryptographic Failures                | no       | Nothing is encrypted, hashed for trust or signed by this change; the ledger's hash chain is used as it was                                                                                                                                                                                    | Not applicable                      |
| A05 Injection                             | yes      | No shell command, SQL or path is built from a value in the change. `runEntryTree` uses `queryEvents` with bound parameters. The printed `--set k="v"` lines are text for a person, not run by lilcaddie; a value holding a double quote would print a line that does not paste as intended    | SEC-1, Low                          |
| A06 Insecure Design                       | yes      | Whether the per-run count can be evaded: files committed during the run are counted, files dirty before the run are not, the start is recorded once in the ledger, and an engine that cannot tell gives "not judged", which blocks                                                            | No finding                          |
| A07 Authentication Failures               | no       | The change has no sign-in, session or credential                                                                                                                                                                                                                                              | Not applicable                      |
| A08 Software or Data Integrity Failures   | yes      | The new `tree` field is written in the same transaction as the `run.started` event and read back through a schema; the `events` table is unchanged. Generated flows are checked against the generator by `flows:check` (245 files up to date)                                                 | No finding                          |
| A09 Security Logging & Alerting Failures  | yes      | What the record keeps of a run: the starting tree holds a commit id and hashes of files that were dirty, as each phase's entry already does. No file content, environment value or secret is written                                                                                          | No finding                          |
| A10 Mishandling of Exceptional Conditions | yes      | Outside git, or with no starting tree, `runChanges()` is null and the size gate answers `pass: false, evaluated: false`; an unknown `since` likewise; `start` with no `quick` loop throws a `LilCaddieError` with a hint and starts nothing; a bare `start` is a usage error                  | Fails closed; no finding            |

## Scans

Each was run from the repository root on the change as it stands.

| Tool               | Command                                                                                                 | Exit code | Findings                                |
| ------------------ | ------------------------------------------------------------------------------------------------------- | --------- | --------------------------------------- |
| semgrep 1.187      | `semgrep scan --config p/default --error --metrics=off .`                                               | 0         | none (265 rules on 1396 files)          |
| semgrep, new files | the same command with `--no-git-ignore` and the 19 untracked files of this change named in place of `.` | 0         | none (213 rules on 19 files)            |
| trivy 0.76.2       | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .`      | 0         | none                                    |
| gitleaks 8.30.1    | `gitleaks dir .`                                                                                        | 0         | none (44.67 MB scanned, no leaks found) |

Semgrep's first run says "Scan was limited to files tracked by git", and this
change is not committed, so its new files were scanned in the second run. The
first run was made with `PYTHONUTF8=1` set, which Semgrep needs on this
machine to print its report; the gate runs the command as the loop file has
it.

## Findings

| ID    | Severity | OWASP | CWE     | Where                              | Problem                                                                                                                                                                                                                                  | Resolution                                                                                                                                                                                           |
| ----- | -------- | ----- | ------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A05   | CWE-116 | `apps/cli/src/commands/flow.ts:76` | `init` and `setup` print suggested commands with each value inside double quotes and no escaping. A test command read from a manifest that itself held a double quote would print a line that does not paste as the command it describes | Left open, for the owner. lilcaddie does not run the line; the value comes from the person's own repository; the form `--set k="v"` was printed this way before the change (`reportMissingPrograms`) |

## Verdict

pass: no Critical or High finding is open, the one Low finding is recorded for the owner, and all three scanners exit 0.
