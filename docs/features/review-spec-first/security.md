# A code review asks first whether the change does what was asked — security review

## Threat model

The change adds a gate that reads two files and judges one against the other, and changes the text of four review skills and four loop files. What an attacker could want from it: to make a review pass that did not answer every criterion, to make the gate fail or hang so a run cannot advance, or to make its message carry something into an agent's next prompt.

Inputs the change reads, and who controls each:

- **The source document** (`spec.md`, `bug.md` or `scope.md`) and **`review.md`**: written by the agent in the run, which may be mistaken or steered by text it read. Each is read once by `readDoc`, which resolves it under the run's folder from the `slug` output; `workFolder` refuses a slug that is not `^[a-z][a-z0-9-]*$` and an `area` that cannot name a folder, so neither path can leave `docs/<area>/`.
- **The gate's options** in the loop file (`from`, `ids`, section names, `max`): written by the generator, owned by a person, and covered by `lilcaddie trust`. `from` is joined into a path by `readDoc` as the other trace gates do; `ids` is refused unless it is a plain name.
- **The `slug` output**: set by the agent, checked as above.

Boundaries crossed: agent-written files to the gate (reads), gate to engine (a result), gate message to the agent's next prompt (text). No network, no new process, no write, no change to the store.

What an attacker gains by control of each: of the two documents, a refusal or a pass of its own review, which is what the gate judges; text from the files reaches the message only as ids of the form `<kind>-<digits>`, the file's own path, and the section names from the options. Of the options, nothing without a person's trust.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                                                                                                                      | Result                                                         |
| ----------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| A01 Broken Access Control                 | yes      | Which files the gate reads: only `docs/<area>/<slug>/<from>.md` and `review.md`, through `readDoc` and `workFolder`. The gate writes nothing; the test "leaves both documents as they were written" holds it.                                                                                                                                                                                       | Holds.                                                         |
| A02 Security Misconfiguration             | yes      | What missing or malformed options do: an `ids` that is not a plain name is refused with a message for a person; empty section names and `skipped` fall back to the defaults; a `max` that is not a positive whole number is 200. The gate is added to the review phase of four flows only, and the security flow's review is held unchanged by a test.                                              | Holds.                                                         |
| A03 Software Supply Chain Failures        | yes      | Whether the change adds a dependency: none (research found none to use). Trivy over the lock file.                                                                                                                                                                                                                                                                                                  | No dependency added; Trivy clean.                              |
| A04 Cryptographic Failures                | no       | The change adds no secret, key, hash or random value.                                                                                                                                                                                                                                                                                                                                               | Not applicable.                                                |
| A05 Injection                             | yes      | Where agent text goes: into the gate's regular expressions only as the subject. The first version built a pattern from the `ids` option with `new RegExp`; the suite's scanner-rule test refused it in the build phase, and the gate now uses one fixed pattern and compares the prefix. Each pattern was read for nested repetition: none. No shell, query, path or HTML is built from agent text. | No injection path; no pattern built from text.                 |
| A06 Insecure Design                       | yes      | What the agent can enlarge: the number of criteria is capped at 200 before any review line is read; each review line is scanned once with fixed patterns. File size is not capped, as with every gate that reads a run document through `readDoc`.                                                                                                                                                  | Bounded in criteria; file size unbounded as before the change. |
| A07 Authentication Failures               | no       | The change adds no sign-in, identity or session.                                                                                                                                                                                                                                                                                                                                                    | Not applicable.                                                |
| A08 Software or Data Integrity Failures   | yes      | That the skill, `doc-complete` and the gate cannot disagree on section names: one source in `feature-specs.cjs`; the generated files are checked by `flows:check`, and the trace test holds each loop's options and each skill's text.                                                                                                                                                              | Holds.                                                         |
| A09 Security Logging & Alerting Failures  | yes      | What is recorded: the engine records the gate's outcome and its evidence (the count and the problems) as for every gate. The problems quote ids, file paths and section names; nothing secret is read.                                                                                                                                                                                              | Holds.                                                         |
| A10 Mishandling of Exceptional Conditions | yes      | Each failure: a missing file is a refusal naming it; a missing section is a refusal naming it; a source with no criteria passes and says so, as the spec asks; nothing is opened that needs closing. An exception from the gate is handled by the engine's gate runner, unchanged.                                                                                                                  | Fails closed where there are criteria to answer; tested.       |

## Scans

Run from the root of the worktree, on the tree as it stands.

| Tool     | Command                                                                                            | Exit code | Findings                               |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | -------------------------------------- |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none: 265 rules on 1,131 files         |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none                                   |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none: 36.14 MB scanned, no leaks found |

## Findings

No findings.

## Verdict

pass: no Critical or High finding, and every scanner exits 0. The same session wrote the code and this review, so it is not an independent one.
