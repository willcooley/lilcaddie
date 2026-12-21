---
name: lilcaddie-security-findings
description: 'Use when a lilcaddie security run is in its findings phase: merging scan results and review notes into one triaged list of findings, and answering every threat.'
---

# Findings

Turn the scan reports and the review notes into one list of real, triaged findings, each with a severity and a fix, and answer every threat in the threat model.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `findings`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/security/<slug>/threat-model.md`, `docs/security/<slug>/scans.md`, every report in `docs/security/<slug>/scans/`, and `docs/security/<slug>/owasp.md`.

## 2. Write

Exactly one file: `docs/security/<slug>/findings.md`. And one output: `has_findings`.

Use exactly these headings, in this order:

```markdown
# <Assessment name> — findings

## Summary

How many findings, by severity, and the single most serious one.

## Findings

- **SEC-1** High · A01 Broken Access Control · CWE-639 · `src/api/orders.ts:42`
  `GET /orders/:id` returns any user's order: it never compares the order's owner with the caller.
  Source: manual review. Fix: load the order with the caller's id as a condition. Threats: TM-3.

## Threats

| Threat | Answered by                                             |
| ------ | ------------------------------------------------------- |
| TM-1   | SEC-4                                                   |
| TM-2   | Mitigated: parameterised query in `src/db/orders.ts:18` |

## False positives

Each scanner finding that is not real: the tool, the rule, the file and line, and why.

## Accepted risks

Each finding the user has decided not to fix, with who decided and why. "None" unless the user said so.
```

## 3. Steps

1. Take every high or critical scanner finding, and every note from `owasp.md`. Decide for each: real, or false positive.
2. Do the same with every rule that does not pass in `scans/standards.txt`, where there is one. One that fails is a finding of at least `Medium`, with the id of the rule in its text. One that could not be judged needs what its line names: STOP and tell the user. A rule the user does not want fixed is an accepted risk, and only they can set it aside, with `lilcaddie standards not-applicable <rule> --run <run id> --reason "<why>"` in their own terminal.
3. Confirm each real one by reading the code. Number the real ones `SEC-1`, `SEC-2`, … in order of severity.
4. For each, write: severity (`Critical`, `High`, `Medium`, `Low`), OWASP category, CWE, file and line, what is wrong, where it came from, how to fix it, and which `TM-` threats it relates to.
5. Rate severity by what an attacker gains and how easily: `Critical` for remote takeover or mass data exposure with no sign-in; `High` for one user reaching another's data or acting as them; `Medium` for limited exposure or one that needs unusual access; `Low` for hardening.
6. Fill in "Threats": one row for EVERY `TM-` id, answered by a finding or by the control that mitigates it, with its file and line.
7. Write "False positives" and "Accepted risks". A risk is accepted only if the user said so.
8. Call `output_set` with key `has_findings`: the boolean `true` if any `Critical`, `High` or `Medium` finding is to be fixed in this run, otherwise `false`.
9. Call `loop_advance`.

## 4. You MUST

- Write each finding so a developer who has not seen this run could fix it.
- Answer every threat.
- Record every scanner finding you dismissed under "False positives".

## 5. You MUST NOT

- You MUST NOT lower a severity to make the list shorter.
- You MUST NOT accept a risk on the user's behalf.
- You MUST NOT copy a secret into this document.
- You MUST NOT fix anything in this phase.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A finding is Critical. Tell the user now, before the run goes on.
- A fix would change behaviour users rely on. Ask whether to fix it here or in its own run.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/security/<slug>/findings.md` exists, with the sections "Summary", "Findings", "Threats", "False positives", "Accepted risks", none empty.
- Every `TM-<number>` id in `threat-model.md` appears in `findings.md`.
- The `has_findings` output is set to a boolean.
- Every place `findings.md` cites as `path:line` is there: the file has that line, or is one this repository has since deleted.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

If there are findings to fix, the plan turns each `SEC-` id into tasks. If not, the run goes straight through to the re-scan and the audit.
