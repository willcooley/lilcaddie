---
name: lilcaddie-security-review
description: 'Use when a lilcaddie security run is in its manual review phase: reviewing the code by hand against each OWASP Top 10:2025 category and the ASVS 5.0 chapters for the chosen level.'
---

# Manual OWASP review

Review the code by hand against every OWASP Top 10:2025 category, and against the ASVS 5.0 requirements for the chosen level. Scanners cannot see broken access control, flawed business logic or a missing check; a reviewer can.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `review`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/security/<slug>/scope.md`, `docs/security/<slug>/threat-model.md` and `docs/security/<slug>/scans.md`.
3. Open the OWASP ASVS 5.0 at https://github.com/OWASP/ASVS for the requirements of the chosen level.

## 2. Write

Exactly one file: `docs/security/<slug>/owasp.md`.

Use exactly these headings, in this order:

```markdown
# <Assessment name> — OWASP review

## Method

What was read, in what order, and the ASVS level checked against.

## Top 10 review

| Category                                  | What I checked, and where | Result |
| ----------------------------------------- | ------------------------- | ------ |
| A01 Broken Access Control                 |                           |        |
| A02 Security Misconfiguration             |                           |        |
| A03 Software Supply Chain Failures        |                           |        |
| A04 Cryptographic Failures                |                           |        |
| A05 Injection                             |                           |        |
| A06 Insecure Design                       |                           |        |
| A07 Authentication Failures               |                           |        |
| A08 Software or Data Integrity Failures   |                           |        |
| A09 Security Logging & Alerting Failures  |                           |        |
| A10 Mishandling of Exceptional Conditions |                           |        |

## ASVS checks

For each ASVS 5.0 chapter that applies (V1 Encoding and Sanitization, V2 Validation and Business Logic, V3 Web Frontend Security, V4 API and Web Service, V5 File Handling, V6 Authentication, V7 Session Management, V8 Authorization, V9 Self-contained Tokens, V10 OAuth and OIDC, V11 Cryptography, V12 Secure Communication, V13 Configuration, V14 Data Protection, V15 Secure Coding and Architecture, V16 Security Logging and Error Handling, V17 WebRTC): the requirements of the chosen level you checked, and the result.

## Notes for triage

Each problem found, with the file and line, for the findings phase.
```

## 3. Steps

1. For EACH of A01 to A10, read the code that the category concerns, at every entry point in the scope, and fill in its row: what you read (files and lines) and what you found.
2. A01: for every route or action, find where it checks who is asking and whether they may. Try changing an id in the request in your head: would another user's record come back?
3. A02: read the configuration: debug flags, default credentials, permissive CORS, missing security headers, verbose errors.
4. A03 and A08: read the dependency list and the lockfile, how dependencies are fetched, and whether builds and updates are verified.
5. A04: find every use of encryption, hashing and randomness. Passwords must be hashed with a slow, salted algorithm; secrets must not be in the code.
6. A05: find every place input reaches a query, a shell, a file path, a template, HTML or a deserialiser.
7. A06: compare the design with the threat model: is there a control for each threat?
8. A07: read sign-in, sign-up, password reset and session handling.
9. A09: confirm security events are logged, and that logs do not contain secrets or personal data.
10. A10: find every catch, error handler and default branch. Each must fail closed and reveal nothing.
11. Under "ASVS checks", go through each chapter that applies at the chosen level, and record each requirement checked and its result.
12. Write "Notes for triage".
13. Call `loop_advance`.

## 4. You MUST

- Name the file and line for every result.
- Write a result for all ten categories.
- Check the controls the threat model says exist actually work.

## 5. You MUST NOT

- You MUST NOT write "N/A" for a category without one sentence saying why it cannot arise in this target.
- You MUST NOT rely on a scanner for A01, A04 or A06. They need reading.
- You MUST NOT exploit anything against a running system.
- You MUST NOT fix anything in this phase.
- You MUST NOT copy a secret into this document.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You find a vulnerability that is being exploited, or a live secret. Tell the user at once.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/security/<slug>/owasp.md` exists, with the sections "Method", "Top 10 review", "ASVS checks", "Notes for triage", none empty.
- It names every OWASP Top 10 category from `A01` to `A10`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The findings phase merges these notes with the scan results into one triaged list.
