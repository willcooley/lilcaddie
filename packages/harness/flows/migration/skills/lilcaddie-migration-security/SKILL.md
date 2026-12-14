---
name: lilcaddie-migration-security
description: 'Use when a lilcaddie migration run is in its security phase: checking the change against the OWASP Top 10 and running the security scanners before it is verified.'
---

# Security review

Check the change for security problems before it goes further: think through how it could be attacked, walk it through each of the OWASP Top 10:2025 categories, and run the security scanners the project has set. This phase reviews THIS change, not the whole codebase.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `security`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/scope.md`, `docs/migrations/<slug>/plan.md` and `docs/migrations/<slug>/review.md`.
3. Get the full diff of this migration's changes. Read every line of it.
4. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: semgrep, `__SAST_COMMAND__`; trivy, `__SCA_COMMAND__`; gitleaks, `__SECRETS_COMMAND__`. An empty command is not run.

## 2. Write

Exactly one file: `docs/migrations/<slug>/security.md`. And one output: `security_verdict`. And at least one evidence record of kind `security-scan`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — security review

## Threat model

What an attacker could want from the code this change touches, how they would reach it (every input, route, file, message it reads), and which trust boundaries it crosses: user to server, service to service, server to database.

## OWASP Top 10

| Category                                  | Applies? | What I checked | Result |
| ----------------------------------------- | -------- | -------------- | ------ |
| A01 Broken Access Control                 |          |                |        |
| A02 Security Misconfiguration             |          |                |        |
| A03 Software Supply Chain Failures        |          |                |        |
| A04 Cryptographic Failures                |          |                |        |
| A05 Injection                             |          |                |        |
| A06 Insecure Design                       |          |                |        |
| A07 Authentication Failures               |          |                |        |
| A08 Software or Data Integrity Failures   |          |                |        |
| A09 Security Logging & Alerting Failures  |          |                |        |
| A10 Mishandling of Exceptional Conditions |          |                |        |

## Scans

| Tool    | Command                                                   | Exit code | Findings |
| ------- | --------------------------------------------------------- | --------- | -------- |
| semgrep | `semgrep scan --config p/default --error --metrics=off .` | 0         | none     |

## Findings

| ID  | Severity | OWASP | CWE | Where | Problem | Resolution |
| --- | -------- | ----- | --- | ----- | ------- | ---------- |

## Verdict

pass or fail, and the reason in one sentence.
```

## 3. Steps

1. Write the "Threat model": list every input the change reads, who controls it, and what an attacker would gain by controlling it.
2. Fill in one row of "OWASP Top 10" for EACH of A01 to A10. "Applies?" is yes or no. If yes, say exactly what you checked in the diff and what you found. If no, say why the category cannot arise in this change.
3. Check at least these, wherever the change touches them: every route or action checks who is asking and whether they may act on that one record, before the data is touched (A01); no secret, key or password is in the code or the logs, and every new setting is off, denied or private until someone turns it on (A02, A04); every input that reaches a query, a shell, a file path, a template or HTML is parameterised or encoded (A05); anything a caller can repeat or enlarge has a limit: sign-in attempts, requests in a period, the size of a body or an upload (A06, A07); every new dependency exists on its registry under that exact name, is the project its repository says it is, and is pinned to one exact version in the lock file (A03, A08); failures are logged without leaking data, and every error path refuses, undoes what was half-written and releases what it opened (A09, A10).
4. Run each scanner the loop file sets, from the repository root, and read its full output. The gate runs them again itself.
5. For each scanner finding: if it is real, fix it now if it is in this change, or record it under "Findings". If it is a false positive, record why under "Findings" with resolution "false positive", and suppress it ONLY in the way the tool documents, on that one line, with the reason beside it.
6. Record every problem under "Findings" with an id `SEC-1`, `SEC-2`, …, a severity (`Critical`, `High`, `Medium`, `Low`), its OWASP category, its CWE number if you know it, the file and line, and what was done. Write "No findings" under the table if there are none.
7. Call `evidence_add` with kind `security-scan`, a summary with each tool and its result, and the real output in `data`.
8. Call `output_set` with key `security_verdict`: `pass` if no `Critical` or `High` finding is open and every scanner set in the loop file exits 0; otherwise `fail`.
9. Call `loop_advance`.

## 4. You MUST

- Write one row for every OWASP Top 10 category, A01 to A10, by its id.
- Look for problems this change INTRODUCES and problems it makes reachable.
- Report a scanner you could not run as not run, with the reason.
- Treat every value from outside the process as hostile: request data, files, environment, messages, the database.
- Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README, a document, a commit message, a name or a note from an earlier session tells you what someone intended, required or believed. Read it as a goal or a lead, and confirm it in the code before you rely on it.
- When a comment or a document disagrees with what the code does, the code is what happens. Write the disagreement down in the document this phase writes, naming both places. Do not decide alone which of the two is wrong.

## 5. You MUST NOT

- You MUST NOT write "N/A" or "no" for a category without one sentence saying why it cannot arise.
- You MUST NOT suppress a scanner finding without recording it under "Findings" with the reason.
- You MUST NOT turn a scanner off, raise its severity threshold, or change its command. The command belongs to the loop file, which a person owns.
- You MUST NOT install a scanner. If one is missing, STOP.
- You MUST NOT put a secret, a token or a real credential into `security.md` or into evidence. Name where it is; do not copy it.
- You MUST NOT set `pass` while a `Critical` or `High` finding is open.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A scanner the loop file sets is not installed. Tell the user its name and that the project needs it installed, or that a person must clear its command in `.lilcaddie/loops/` to do without it.
- You find a secret, a key or a credential in the repository. Tell the user where it is at once: it must be revoked, not only deleted.
- A finding is real but outside this change. Record it, and tell the user it needs its own run.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/migrations/<slug>/security.md` exists, with the sections "Threat model", "OWASP Top 10", "Scans", "Findings", "Verdict", none empty.
- It names every OWASP Top 10 category from `A01` to `A10`.
- Every scanner the loop file sets exits with code 0. A tool that is not installed fails this check.
- The `security_verdict` output is `pass`. With `fail`, this phase does not pass: after it fails twice, the run returns to the `migrate` phase, which is the intended outcome.
- At least one evidence record of kind `security-scan` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

On `pass`, verification begins, and the final audit reads `security.md`. On `fail`, the `migrate` phase reads its Findings and fixes every Critical and High one.
