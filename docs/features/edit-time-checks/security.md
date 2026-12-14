# Edit-time checks — security review

## Threat model

The change adds one read path to the post-tool hook. After a tool call that changed files, the hook reads those files and runs the current phase's quick checks over them.

Inputs it reads, and who controls each:

- The hook payload (tool name and tool input), written by the harness from what the agent did. An agent controls the paths in it. The paths go through `targetPaths`, which already drops anything outside the repository, so a path such as `../../secret` gives the checks no file.
- The changed files themselves, written by the agent. Their matching lines are quoted back to the same agent that wrote them, and into the activity log the owner reads. Each file is capped at the size the grep gate already reads, and the reply at 4,000 characters.
- The gate's pattern and globs, from the loop definition. That file is trusted only after the owner types `trust`; an agent that edits it stops the hook from opening the project at all.

What an attacker (a misbehaving agent, or text an agent was fed) could want: to have a quick check stand in for the real gate, to spend or save attempts, or to make the hook hang. A quick check records no gate result and moves no run, the full gate is still judged at stop and advance, and each check stops at 5 seconds and 50 files.

Trust boundary crossed: agent to control plane, in the direction it already crossed (the hook reads what the agent did). Nothing new is written except activity rows.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                               | Result                                                                |
| ----------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| A01 Broken Access Control                 | yes      | Whether an agent can use a quick check to pass, skip or alter a gate: `quickChecks` in `hooks.ts` calls `engine.status()` only, and no function that records gates.                                          | Holds; tests assert attempts, evaluations and position are unchanged. |
| A02 Security Misconfiguration             | yes      | The new setting `quick` is absent by default, and `parseLoop` refuses it on any gate but a grep gate with `absent: true`.                                                                                    | Off until a loop file the owner trusts turns it on.                   |
| A03 Software Supply Chain Failures        | no       | The change adds no dependency; `package.json` files and the lock file are untouched.                                                                                                                         | Cannot arise.                                                         |
| A04 Cryptographic Failures                | no       | No secret, key, hash or random value is made or compared.                                                                                                                                                    | Cannot arise.                                                         |
| A05 Injection                             | yes      | Paths: taken from `targetPaths`, joined to the root, read only if a regular file. The pattern: compiled from the trusted loop file, as the grep gate already does.                                           | No path leaves the repository; no shell, query or HTML is built.      |
| A06 Insecure Design                       | yes      | Limits on what an agent can enlarge: 50 files a call, the grep gate's size cap a file, 5 seconds a check, 4,000 characters a reply.                                                                          | Each has a test.                                                      |
| A07 Authentication Failures               | no       | No sign-in, session or identity is read or set.                                                                                                                                                              | Cannot arise.                                                         |
| A08 Software or Data Integrity Failures   | yes      | The hook opens the project with `requireTrust`, so an untrusted loop file runs no quick check.                                                                                                               | Holds; an untrusted project gets no check and no reply text.          |
| A09 Security Logging & Alerting Failures  | yes      | Each finding is recorded as a `gate:quick-check` activity with the gate, files and what was found. A round that cannot run is recorded as a failed activity with the files and the first line of the reason. | Findings and failures are both logged.                                |
| A10 Mishandling of Exceptional Conditions | yes      | The session is closed in `finally`; any error leaves the tool call's reply without quick-check text and refuses nothing.                                                                                     | Holds; a quick check can never block or fail a tool call.             |

## Scans

| Tool     | Command                                                                                            | Exit code | Findings                                                                                               |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------ |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none after the suppressions in SEC-1 and SEC-3; 8 before them, none in code this change adds           |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none (a first run timed out at 5 minutes while it downloaded its database; the second took 48 seconds) |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none                                                                                                   |

## Findings

| ID    | Severity | OWASP | CWE  | Where                                | Problem                                                                                                                                                                                                                                | Resolution                                                                                                                                                                                     |
| ----- | -------- | ----- | ---- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A05   | 1333 | `packages/harness/src/hooks.ts:396`  | Semgrep `detect-non-literal-regexp`, six times in `changesVariable` (lines 396 to 408). The name put into each expression comes from `ENV.agent` and `AGENT_ENV_MARKERS`, fixed lists in the code. Present on `develop` since 5a5e06d. | False positive. Suppressed with `nosemgrep` on each of the six lines, with the reason above them, on the owner's word (2026-12-12).                                                            |
| SEC-2 | Low      | A09   | 778  | `packages/harness/src/hooks.ts:1000` | A quick check that failed to run left no record.                                                                                                                                                                                       | Fixed in this change: a failed `gate:quick-check` activity is recorded, with a test.                                                                                                           |
| SEC-3 | Low      | A08   | 353  | `site/index.html:21`                 | Semgrep `missing-integrity` on `<link rel="canonical">`, here and at `site/docs.html:13`. A canonical link names an address and fetches nothing. Present on `develop`.                                                                 | False positive. Suppressed with `nosemgrep` above each link, with the reason; in `site/docs.html` through its generator, `packages/viewer/src/docs/site.ts`. On the owner's word (2026-12-12). |

## Verdict

pass: no Critical or High finding is open, and Semgrep, Trivy and Gitleaks each exit 0.
