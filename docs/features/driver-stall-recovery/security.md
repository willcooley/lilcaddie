# The driver recovers from a stalled or failed round — security review

## Threat model

The driver starts a harness with nobody watching, inside the sandbox. What
this change adds is that the driver may start it again, and may stop it. An
attacker here is the agent itself, mistaken or steered by text it read, or
someone who can influence the options of a driving.

Inputs the change reads, and who controls each:

- **`--retries` and `--stall-minutes`**: the person who starts the driving. Checked as whole numbers by the command line and for range by `driveRecovery`, before a run is started.
- **How a round ended** (started or not, exit code, timed out): the agent's process. It decides the ending, and so whether it is started again.
- **The activity record's newest entry**: written by lilcaddie's own commands and hooks when the agent uses them. The agent controls when one is written, and so can keep a watch from firing.
- **What a round printed**: not read for any decision.

Boundaries crossed: driver to child process (start, and now stop); driver to
store (one read of one row at an interval). No network, no file outside the
store, no new command line built from input: a retry starts the same
command the first round did.

What an attacker gains by control of each: of the exit code, more rounds, up
to the retries and the limit on rounds; of the record, a round that is not
stopped for quiet, which is what happened to every round before this
change; of the options, at most ten retries and a watch.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                                                                         | Result                                                                   |
| ----------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| A01 Broken Access Control                 | no       | The change adds no record a caller reads or changes for another, and no new way to start a driving: `assertDrivable` is untouched and still refuses outside the sandbox.                                                                                                                                                                               | Not applicable.                                                          |
| A02 Security Misconfiguration             | yes      | The defaults: retries 0, no stall time. Both are off unless given, per driving, and nothing is read from the repository's settings.                                                                                                                                                                                                                    | Safe by default.                                                         |
| A03 Software Supply Chain Failures        | yes      | Whether a dependency was added: none; `p-retry` was considered and not taken. Trivy over the lock file.                                                                                                                                                                                                                                                | Clean.                                                                   |
| A04 Cryptographic Failures                | no       | No secret, key, hash or random value is added.                                                                                                                                                                                                                                                                                                         | Not applicable.                                                          |
| A05 Injection                             | yes      | Whether any input reaches a command line. The two options are numbers used only as counts and durations; a retry runs the agent's command exactly as the first round did; the arguments built for the sandbox add the two numbers through `String()` of a checked integer.                                                                             | No injection path.                                                       |
| A06 Insecure Design                       | yes      | What can be repeated or enlarged. Retries are 0 to 10 per agent in a row; every retry is a round against the limit of 50; each wait is at most 300 seconds; the watch reads one row per wake. An agent can make its rounds fail on purpose, and gains only rounds it would have had anyway.                                                            | Bounded. Cost is the remaining concern: SEC-1.                           |
| A07 Authentication Failures               | no       | No sign-in or identity is involved.                                                                                                                                                                                                                                                                                                                    | Not applicable.                                                          |
| A08 Software or Data Integrity Failures   | no       | Nothing is written by this change: no event, no row, no file. A failed round is still not judged, so a retry cannot pass a gate.                                                                                                                                                                                                                       | Not applicable.                                                          |
| A09 Security Logging & Alerting Failures  | yes      | Whether a retry or a stop is visible. Each is printed as it happens and each failed round is named at the end. Neither is written to the record.                                                                                                                                                                                                       | Visible to whoever reads the driving's output; not in the record: SEC-2. |
| A10 Mishandling of Exceptional Conditions | yes      | Each failure the change adds: a refused option starts nothing; a watch that cannot read the record stops nothing and does not end the driving (tested); the watch's timer is cleared in a `finally`; a stopped command's whole process tree is ended by the routine the timeout already uses, with the same grace period (tested with a real command). | Fails as designed.                                                       |

## Scans

| Tool     | Command                                                                                            | Exit code | Findings                                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------ |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none                                                                                                                     |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none                                                                                                                     |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none: 265 rules. It scans files git tracks, so this run's new documents are not among them; no new source file was added |

## Findings

| ID    | Severity | OWASP | CWE     | Where                                             | Problem                                                                                                                                  | Resolution                                                                                                          |
| ----- | -------- | ----- | ------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A06   | CWE-770 | `packages/core/src/project/drive.ts` (`driveRun`) | With retries set, a harness that fails every round uses up to the limit on rounds where before it used one. Each round may spend tokens. | Accepted: retries are off unless a person sets them, bounded by the rounds, and each is printed. Said in the guide. |
| SEC-2 | Low      | A09   | CWE-778 | `packages/core/src/project/drive.ts`              | A retry and a stop for quiet are printed and not recorded, so the daily report does not show them.                                       | Accepted for now and noted in the roadmap's limits; the driving's output is kept by the sandbox's log.              |

## Verdict

pass: no Critical or High finding is open, and Gitleaks, Trivy and Semgrep each exit 0.
