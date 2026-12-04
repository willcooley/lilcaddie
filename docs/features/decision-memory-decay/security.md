# Decisions fade from later runs — security review

## Threat model

The change decides which memories an agent is shown. What someone could
want from it is to hide a memory from later sessions, to keep one in front
of them, or to make a status slow or fail.

Inputs the change reads, and who controls each:

- **`memory.decisionRuns` in `.lilcaddie/config.json`**: a person's file,
  which an agent in the same checkout could write with a shell command.
  Checked by `configSchema`: a whole number from 0 to 50 or `"always"`, any
  other value or key rejected. Covered by `lilcaddie trust`, and the
  pre-tool hook refuses a file-tool write to the file.
- **A memory's kind, scope, source run and time**: written by lilcaddie when
  a decision takes effect. An agent chooses to record a decision; it does
  not choose its kind, its run or its time.
- **The loop and start time of runs**: written by lilcaddie when a run
  starts. An agent that may start runs adds rows.

Boundaries crossed: none new. One read of the store (at most 200 rows of
two columns) is added to a status and to a prompt's briefing. Nothing is
written, no process is started, no file or network is touched.

What an attacker gains by control of each: of the setting, decisions shown
for longer or not at all to later runs, never deleted; of runs, an earlier
run's decisions leaving the status sooner (SEC-1).

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                    | Result                                                                   |
| ----------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| A01 Broken Access Control                 | yes      | Whether the change lets anyone read or change what they could not before. It adds no command and no write; a faded memory is still returned to the same callers by recall and the list (tested: "still finds by search…", "still lists…").                                        | No new access. An agent can make decisions fade by starting runs: SEC-1. |
| A02 Security Misconfiguration             | yes      | The new setting's default and what a wrong value does. The default (3) hides nothing that cannot be searched for; a value outside 0 to 50 or `"always"`, or an unknown key under `memory`, stops the project loading with what is accepted (tested).                              | Rejected when wrong; nothing is deleted at any value.                    |
| A03 Software Supply Chain Failures        | yes      | Whether the change adds a dependency: it adds none. Trivy over the lock file.                                                                                                                                                                                                     | No finding.                                                              |
| A04 Cryptographic Failures                | no       | The change adds no secret, key, hash or random value.                                                                                                                                                                                                                             | Not applicable.                                                          |
| A05 Injection                             | yes      | The one new query (`newestRuns`) is built with Drizzle's builder and takes no value from outside. The new line in a status is fixed text with one number. The setting reaches the code as a parsed number or the literal `"always"`.                                              | No injection path found.                                                 |
| A06 Insecure Design                       | yes      | What can be repeated or enlarged. The query reads 200 rows at most, once for a status and once for a briefing, and not at all when no decision from another run is a candidate; the count is over those rows in memory, for at most 24 candidates a list.                         | Bounded.                                                                 |
| A07 Authentication Failures               | no       | The change adds no sign-in, identity or session.                                                                                                                                                                                                                                  | Not applicable.                                                          |
| A08 Software or Data Integrity Failures   | yes      | Whether anything is written or the ledger touched: nothing is. No event kind, no table, no migration. The record of what a session was shown names only what was shown (tested: "does not record a decision it left out as shown to the session").                                | Holds.                                                                   |
| A09 Security Logging & Alerting Failures  | yes      | Whether leaving memories out is silent. A status says how many decisions were left out and how to find them; the status document carries the number (`decisionsNotShown`). A prompt's briefing leaves them out without saying so.                                                 | Said in the status; not in a briefing, which is advice between statuses. |
| A10 Mishandling of Exceptional Conditions | yes      | Each failure the change adds. A rejected setting stops the project loading, as every setting does. If the query fails, the status fails as it does when recall fails; in a prompt's briefing the existing `catch` lets the prompt go ahead. Nothing is opened that is not closed. | Fails as its neighbours do.                                              |

## Scans

Run from the repository root of the worktree, on the tree as it stands.

| Tool     | Command                                                                                            | Exit code | Findings                     |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | ---------------------------- |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none                         |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none                         |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none: 265 rules, no findings |

## Findings

| ID    | Severity | OWASP | CWE     | Where                               | Problem                                                                                                                                                                                                                                                                       | Resolution                                                                                                                                                                                    |
| ----- | -------- | ----- | ------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A01   | CWE-284 | `packages/core/src/memory/decay.ts` | A decision that records a rule a person wants every later run to follow leaves the status after three later runs of its loop, and an agent that may start runs can bring that about sooner. The memory is kept and found by search; it is no longer put in front of an agent. | Accepted and documented: the guide says to write what a decision settled as a fact, which does not fade, and that `"always"` shows decisions as before. A status says how many were left out. |

## Verdict

pass: no Critical or High finding is open, and Gitleaks, Trivy and Semgrep each exit 0; one Low finding (SEC-1) is accepted and documented.
