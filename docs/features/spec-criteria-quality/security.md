# A specification is held to the quality of its acceptance criteria — security review

## Threat model

The change adds a gate that reads one file and judges it, and changes the
text of one skill and one loop file. What an attacker could want from it: to
make a weak specification pass, to make the gate fail or hang so a run cannot
advance, or to make its message carry something into an agent's next prompt.

Inputs the change reads, and who controls each:

- **`docs/features/<slug>/spec.md`**: written by the agent in the run, which
  may be mistaken or steered by text it read. Read once by `readDoc`, which
  resolves it under the run's folder from the `slug` output; `workFolder`
  refuses a slug that is not `^[a-z][a-z0-9-]*$`, so the path cannot leave
  `docs/features/`.
- **The gate's options** in `.lilcaddie/loops/feature.json`: written by the
  generator, owned by a person, and covered by `lilcaddie trust`. An agent that
  edited them would be refused by the trust check on the next call.
- **The `slug` output**: set by the agent, checked as above.

Boundaries crossed: agent-written file to gate (a read), gate to engine (a
result), gate message to the agent's next prompt (text). No network, no new
process, no write, no store change.

What an attacker gains by control of each: of spec.md, a refusal or a pass of
its own criteria, which is what the gate is for; text from the file reaches
the message only as a criterion id (`AC-<digits>`), a listed word from the
options, or the kind and the verification text the agent wrote, which it
already controls in its own prompt. Of the options, nothing without a
person's trust.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                                         | Result                                                         |
| ----------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| A01 Broken Access Control                 | yes      | Which file the gate reads: only `docs/features/<slug>/spec.md`, through `readDoc` and `workFolder`, which refuse a slug that could name another folder. The gate writes nothing.                                                                                                                                       | Holds.                                                         |
| A02 Security Misconfiguration             | yes      | What missing or malformed options do: a list that is not an array is empty, a `max` that is not a positive whole number is 200. The gate is added to the feature loop only.                                                                                                                                            | Holds; the fallbacks are untested (review R-2, Minor).         |
| A03 Software Supply Chain Failures        | yes      | Whether the change adds a dependency: it adds none (research OPT-2 and OPT-3 rejected). Trivy over the lock file.                                                                                                                                                                                                      | No dependency added; Trivy clean.                              |
| A04 Cryptographic Failures                | no       | The change adds no secret, key, hash or random value.                                                                                                                                                                                                                                                                  | Not applicable.                                                |
| A05 Injection                             | yes      | Where agent text goes: into regular expressions only as the subject, never as a pattern; the lists come from options and are compared with `hasWord`, which uses `indexOf`, not a pattern built from text. No shell, query, path or HTML is built from it. Each pattern was read for nested repetition: none.          | No injection path; no pattern with catastrophic backtracking.  |
| A06 Insecure Design                       | yes      | What the agent can enlarge: the number of criteria is capped at 200 before any is judged; each is compared with lists of under thirty words. The file's size is not capped, as with every gate that reads a run document through `readDoc`.                                                                            | Bounded in criteria; file size unbounded as before the change. |
| A07 Authentication Failures               | no       | The change adds no sign-in, identity or session.                                                                                                                                                                                                                                                                       | Not applicable.                                                |
| A08 Software or Data Integrity Failures   | yes      | That the skill and the gate cannot disagree: the lists have one source in `feature-specs.cjs`, the generated files are checked by `flows_generated.test.ts`, and the trace test holds the skill to the gate's options.                                                                                                 | Holds.                                                         |
| A09 Security Logging & Alerting Failures  | yes      | What is recorded: the engine records the gate's outcome and its evidence (the count and the problems) as it does for every gate. The problems quote only ids, listed words and the agent's own verification text; nothing secret is read.                                                                              | Holds.                                                         |
| A10 Mishandling of Exceptional Conditions | yes      | Each failure: a missing file is a refusal saying to write it; a missing section or no criteria is a pass that says so, with `doc-complete` refusing the same specification on the same phase; nothing is opened that needs closing. An exception thrown by the gate is handled by the engine's gate runner, unchanged. | Fails closed where the specification can be judged; tested.    |

## Scans

Run from the root of the worktree. The first run is what was found; the last
is the tree as it stands.

| Tool                 | Command                                                                                            | Exit code | Findings                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------- |
| semgrep              | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none: 265 rules on 1,072 files                                                                             |
| trivy                | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none                                                                                                       |
| gitleaks (first run) | `gitleaks dir .`                                                                                   | 1         | 2, `generic-api-key`, line 597 of `packages/viewer/web/diagrams.js` and `apps/cli/dist/viewer/diagrams.js` |
| gitleaks (last run)  | the same                                                                                           | 0         | none                                                                                                       |

## Findings

| ID    | Severity | OWASP | CWE | Where                                                                         | Problem                                                                                                                                                                                                                                               | Resolution                                                                                                                                                                                                                               |
| ----- | -------- | ----- | --- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A02   | 798 | `packages/viewer/web/diagrams.js:597`, `apps/cli/dist/viewer/diagrams.js:597` | Gitleaks reads minified code in the bundled diagram library as an API key. The text before the match is library code (`registerBinding(...)`, `var F=Nne(functio`); both files are build output that git ignores, and neither is part of this change. | false positive. Suppressed by taking `.gitleaksignore` from `origin/develop` unchanged (commit 0a4bb96), where the owner already passed over these two fingerprints with the reason beside them. This branch was cut before that commit. |

No other finding.

## Verdict

pass: every scanner exits 0, and the one finding is a false positive in build
output, suppressed as the owner already decided on `develop`.
