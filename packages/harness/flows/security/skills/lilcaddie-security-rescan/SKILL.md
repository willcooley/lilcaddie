---
name: lilcaddie-security-rescan
description: 'Use when a lilcaddie security run is in its re-scan phase: running the whole test suite and every scanner again, and requiring both to pass.'
---

# Re-scan

Prove the fixes hold and nothing new was introduced: the whole test suite passes, and every scanner the loop file sets now exits clean.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `rescan`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/security/<slug>/findings.md` and `docs/security/<slug>/scans.md`.
3. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__TEST_COMMAND__`; semgrep, `__SAST_COMMAND__`; trivy, `__SCA_COMMAND__`; gitleaks, `__SECRETS_COMMAND__`; osv-scanner, `__DEPS_COMMAND__`; zap, `__DAST_COMMAND__`. An empty command is not run.

## 2. Write

Updated reports in `docs/security/<slug>/scans/`, and a section "After the fixes" added to `docs/security/<slug>/scans.md`. Evidence of kinds `test-run` and `security-scan`.

## 3. Steps

1. Run the project's full test command. Read the whole output.
2. Call `evidence_add` with kind `test-run`, the counts, and the real output.
3. Run every scanner again, saving reports into `scans/` with the suffix `-after` (for example `semgrep-after.json`).
4. Add a section "## After the fixes" to `scans.md`: each tool, its exit code, and its findings now.
5. Where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` and read each line. The gate runs the same checks. One that needs the running service needs it running now. Treat a rule that fails as you treat a criterion that fails.
6. For a remaining finding that is a false positive: suppress it ONLY in the way the tool documents, on that one line, with the reason beside it, and record it under "False positives" in `findings.md`.
7. For a remaining finding that is accepted by the user: record it under "Accepted risks" in `findings.md` with who decided. The gate still needs every scanner to exit 0, so leave that one finding out in the way the tool documents, on that one line, with "risk accepted by <who>, <date>" beside it. Only the user accepts a risk; never do this on your own.
8. Call `evidence_add` with kind `security-scan` and the real output.
9. Call `loop_advance`. The gate runs the suite and every scanner itself; all must exit 0.

## 4. You MUST

- Run everything fresh, in this phase.
- Record every suppression with its reason.

## 5. You MUST NOT

- You MUST NOT change a scanner command, raise a threshold, or turn a rule off for the whole project.
- You MUST NOT suppress a finding that is real, unless the user accepted its risk and step 7 was followed.
- You MUST NOT edit a test.
- You MUST NOT fix code in this phase. A real finding sends the run back.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A scanner now reports a new real finding. Record it in `findings.md` and call `loop_advance`: the run goes back to fix it.
- A remaining finding can only be removed by accepting the risk. Ask the user.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The project's test command exits with code 0.
- Every scanner the loop file sets exits with code 0.
- Where the project uses rule packs: every rule the work owes passes its check, run by lilcaddie, or a person set it aside.
- Evidence of kinds `test-run` and `security-scan` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The code review reads the fixes; the audit reads the before and after scans.
