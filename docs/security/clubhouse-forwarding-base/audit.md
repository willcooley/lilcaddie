# Clubhouse forwarding base — audit

## Coverage

| Check                                                             | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Every OWASP Top 10 category, A01 to A10, has a result in owasp.md | yes: `owasp.md`, "Top 10 review", one row each for A01 to A10, each naming the files and lines read                                                                                                                                                                                                                                                                                                                                                                                                    |
| Every threat (TM) is answered in findings.md                      | yes: `findings.md`, "Threats", one row each for TM-1 to TM-48, by a finding or by a control with its file and line. TM-41 is answered "not established": see the residual risk                                                                                                                                                                                                                                                                                                                         |
| Every finding (SEC) to fix has a task, a test and a fix           | yes: SEC-1 to SEC-6, the six Medium findings the owner chose to fix in this run, each have tasks in `plan.md` (93 tasks, all ticked), tests in `tests.md` (`bundle_proof.test.ts`, `records_secrets.test.ts`, `origin.test.ts`, `cli_bundle.test.ts`) and a fix the fourth code review found delivered (`review.md`, verdict approve, all 43 earlier findings closed). The tests pass: evidence #17, core 1,718 passed and 1 skipped, command line 729, harness 1,382, viewer 310, shared 101, mcp 103 |
| Every scanner exits 0 after the fixes                             | yes: evidence #16 and `scans/semgrep-rescan-4.json`, `trivy-rescan-4.json`, `gitleaks-rescan-4.json`. Semgrep 0 findings over 1,345 files, Trivy 0 high or critical, Gitleaks no leaks, each exit 0                                                                                                                                                                                                                                                                                                    |

By category, after the fixes:

- A01 Broken Access Control: reviewed; SEC-11 (Low) is open.
- A02 Security Misconfiguration: reviewed; SEC-9 (Low) is open.
- A03 Software Supply Chain Failures: reviewed; no finding.
- A04 Cryptographic Failures: reviewed; no finding. This run added a second
  use of Ed25519, a checkout's key that seals a bundle.
- A05 Injection: reviewed; no finding.
- A06 Insecure Design: SEC-6 fixed; SEC-7 and SEC-13 (Low) are open.
- A07 Authentication Failures: reviewed; SEC-10 (Low) is open.
- A08 Software or Data Integrity Failures: SEC-1, SEC-2 and SEC-5 fixed;
  SEC-8 (Low) is open.
- A09 Security Logging & Alerting Failures: SEC-3 fixed; SEC-12 (Low) is open.
- A10 Mishandling of Exceptional Conditions: SEC-4 fixed.

Two things a reader should know about the evidence. When every suite runs at
once on this machine, a test in a file this work does not change sometimes
fails on a timeout, a reset connection or a temporary folder it cannot
remove; each such suite passed when run again alone, and both results are in
the evidence. And `pnpm verify` was not run as one command: its parts (build,
typecheck, lint, test, format check) were each run after the last edit and
each passed.

## Residual risk

Nothing has been accepted by the owner. `findings.md` still records its
question about SEC-1, SEC-2 and SEC-6 as open; the owner answered it on
2026-12-14 by choosing to fix all six Medium findings in this run, and that
document could not be changed in this phase.

Open, for the owner to accept or schedule:

- SEC-7 to SEC-13, the seven Low findings. None was planned or fixed.
- Events after a person's last signed action. A bundle whose last events
  follow the last approval can have such an event added or removed and still
  verify as `approvals`, unless a seal by a known checkout is required. Taking
  work in (`bundle import`, `work done --bundle`, a driven run's hand-back)
  asks for no seal today. The guide says so. Whether intake should require a
  seal is a change of behaviour left to the owner, and matters for F-1
  (review finding R-4).
- A bundle with no person's action proves only that it is consistent with
  itself, with or without `--require-signed`.
- `run.imported` records neither the seal nor what was proved (R-27), left
  for the design of F-1.
- A checkout is enrolled only by a key passed as one argument of several
  lines, which `cmd.exe` cannot do (R-38), left for F-1.
- The form of the redaction marker is known in `packages/shared` and in
  `records.ts`, and an output is said to be too long by elimination, which
  gives the wrong reason in one contrived case; the refusal itself is right
  (R-42). The remedy is an export from `packages/shared`.
- An output that reads as a secret is now refused, not cleaned. Some ordinary
  wording is refused too ("basic authentication-middleware" reads as an
  authorization header); the message names the kind matched.
- On a disk without hard links the key file is created in place, so another
  process can for a moment see it empty.
- Windows ignores the owner-only mode of the key file; the architecture
  document says so.
- `AGENTS.md` does not yet list `bundle enroll` among a person's commands;
  the conventions and the guide do. `enrollApprover` accepts a private key's
  text, as it did before this run.
- One test does not assert the cause of the refusal it checks (R-44, Minor).

Not assessed, or not established:

- TM-41: the Markdown patterns of the viewer hold no nested repeats and were
  not measured against hostile input.
- No seal has been checked on a machine other than the one that made it, and
  no bundle has crossed machines.
- The Clubhouse server does not exist. The threat model covers its design;
  its code, its database, its roles and its deployment are for the security
  phase of each feature run, F-1 onward.
- No dynamic scan was run; the loop file sets none.
- Out of scope as `scope.md` lists it: third-party packages beyond what Trivy
  reports, and the machine lilcaddie runs on.

## Verdict

pass: every category was reviewed, every threat is answered, the six findings
chosen for this run are tested and fixed with an approving independent review,
and every scanner exits 0; the residual risk above is for the owner to accept
or schedule.
