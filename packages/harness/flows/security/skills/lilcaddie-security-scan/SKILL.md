---
name: lilcaddie-security-scan
description: 'Use when a lilcaddie security run is in its scan phase: running the security scanners the loop file sets, saving their reports, and recording what they found.'
---

# Automated scans

Run the security scanners: static analysis of the code (Semgrep), known-vulnerable dependencies, secrets and insecure configuration (Trivy), secrets in the repository (Gitleaks), and optionally a second dependency scanner (OSV-Scanner) and a dynamic scan of a running copy (ZAP). Scanners find the common mistakes quickly, so the manual review can look for what they cannot.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `scan`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/security/<slug>/scope.md`.
3. Read the scanner commands in `.lilcaddie/loops/security.json` (the `security-scan` gate of this phase).
4. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: semgrep, `__SAST_COMMAND__`; trivy, `__SCA_COMMAND__`; gitleaks, `__SECRETS_COMMAND__`; osv-scanner, `__DEPS_COMMAND__`; zap, `__DAST_COMMAND__`. An empty command is not run.

## 2. Write

Scanner reports in `docs/security/<slug>/scans/`, and exactly one document: `docs/security/<slug>/scans.md`. And at least one evidence record of kind `security-scan`.

Use exactly these headings, in this order:

```markdown
# <Assessment name> — scans

## Tools

| Tool    | Version | Command                                                   | Exit code |
| ------- | ------- | --------------------------------------------------------- | --------- |
| semgrep | 1.x     | `semgrep scan --config p/default --error --metrics=off .` | 1         |

## Results

| Tool    | Findings | High or critical | Report               |
| ------- | -------- | ---------------- | -------------------- |
| semgrep | 7        | 2                | `scans/semgrep.json` |

## Not run

Each tool the loop file leaves empty, or that could not run, and why.
```

## 3. Steps

1. Confirm each scanner the loop file sets is installed: run it with `--version`. If one is not, STOP (section 6).
2. Run each scanner over the target with machine-readable output saved into `docs/security/<slug>/scans/`: for example `semgrep scan --config p/default --metrics=off --json --output docs/security/<slug>/scans/semgrep.json <target>`, `trivy fs --scanners vuln,secret,misconfig --format json --output docs/security/<slug>/scans/trivy.json <target>`, `gitleaks dir --report-format json --report-path docs/security/<slug>/scans/gitleaks.json <target>`.
3. If the loop file sets a dynamic scan, run it ONLY against the running system the scope names, and save its report the same way.
4. Where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check`, save what it prints as `docs/security/<slug>/scans/standards.txt`, and add a row for it to "Results". The gate of the re-scan phase runs the same checks, and there each one has to pass.
5. Read each report. Count the findings, and the ones rated high or critical.
6. Write `scans.md` with the three headings above.
7. Call `evidence_add` with kind `security-scan`, a summary with each tool's counts, and the tools' summary output in `data`.
8. Call `loop_advance`. The gate runs each scanner itself and requires that it RAN; findings do not fail this phase.

## 4. You MUST

- Record each tool's version.
- Keep every report file: the findings phase and the audit read them.
- Scan only the target in the scope.

## 5. You MUST NOT

- You MUST NOT install a scanner. If one is missing, STOP.
- You MUST NOT change a scanner command in the loop file, or add flags that hide findings.
- You MUST NOT run a dynamic scan against a system the scope does not name as the user's.
- You MUST NOT copy a secret that a scanner found into any document or evidence. Record the file, the line and the kind of secret only.
- You MUST NOT fix anything in this phase.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A scanner the loop file sets is not installed. Name it, and ask the user to install it, or to clear its command in `.lilcaddie/loops/security.json` to do without it.
- A scanner finds a live secret. Tell the user at once: it must be revoked, not only deleted.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/security/<slug>/scans.md` exists, with the sections "Tools", "Results", "Not run", none empty.
- Every scanner the loop file sets runs and exits with code 0 or 1. A tool that is not installed fails this check.
- At least one evidence record of kind `security-scan` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The manual review looks for what scanners miss. The findings phase triages everything the scanners reported.
