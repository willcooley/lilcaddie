---
name: lilcaddie-agent-instructions-audit
description: 'Use when a lilcaddie agent-instructions run is in its audit phase: checking written agent instructions against the approved design and the research, for missing rules, unsupported rules, contradictions and gaps in OWASP coverage, without changing them.'
---

# Audit

Check the written instructions as someone who did not write them. This phase changes none of them: it reports, and a failing verdict sends the work back to be rewritten.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `audit`. If it is not, STOP: you are using the wrong skill.
2. Read `survey.md`, `research.md` and `design.md` in `docs/agent-instructions/<slug>/`.
3. Read every file the design's "Files to write" section lists, as written now, and `conventions.md` and `decision-trees.md`.
4. If `docs/agent-instructions/<slug>/audit.md` exists, this is a return visit: the work was sent back and rewritten. Read `docs/agent-instructions/<slug>/rework.md` for what the writer says was done about each finding, and check each one yourself.

## 2. Write

Exactly one file: `docs/agent-instructions/<slug>/audit.md`. One output: `audit_verdict`. And one evidence record of kind `audit`, on every visit.

Use exactly these headings, in this order:

```markdown
# <Project> — audit

## Traceability

| Rule | In conventions.md | In an instruction file | Source checked |
| ---- | ----------------- | ---------------------- | -------------- |
| R-1  | yes               | AGENTS.md              | SRC-4 says so  |

## OWASP coverage

## Contradictions

## Framework first

## Findings

- A-1 [Important] R-7 is in conventions.md but its example path does not exist: `src/api/users.ts`.

## Verdict
```

## 3. Steps

1. Traceability. One row for every `R-` id in `design.md`. For each: find it in `conventions.md`; find where an instruction file states it or links to it; open the `SRC-` or `F-` item it cites and check that the item says what the rule claims. A rule whose source does not support it is a finding.
2. Check the other direction: read each instruction file line by line for a rule that is not in `design.md`. An added rule is a finding. When the mode is `refine`, a rule that was there before the run is not.
3. OWASP coverage. For each security finding in `research.md`, name the `R-` id that enforces it and where it is written. A requirement with no rule is a finding.
4. Contradictions. Compare every pair of rules that speak about the same thing, across all the instruction files, including lines that were there before this run. Two instructions an agent cannot both follow are a finding.
5. Framework first. For each built-in feature `research.md` lists, check no written rule or example tells an agent to write its own. Check each "use <feature>" rule names a feature that exists in the version the survey found.
6. Check every file path and command the instructions name: the path exists, the command is one `app_context` lists. A dead path or an unknown command is a finding.
7. Read `AGENTS.md` once as an agent starting a session with nothing else. Anything it needs and cannot find, or any line that can be read two ways, is a finding.
8. Findings. Number each `A-1`, `A-2`, …, with a severity (Critical, Important, Minor), the file and the rule, and what must change. Write "None" plus one sentence if there are none. On a return visit, audit again from the start and rewrite `audit.md`: keep the id of a finding that is still open, say of each earlier one whether it is closed and by what, and number a new finding after the highest id already used.
9. Verdict. Call `output_set` with `audit_verdict`: `pass` only if no Critical or Important finding is open; otherwise `changes`. Write the verdict and the reason under "Verdict". Where the session that wrote the instructions is the one auditing them, say so there.
10. Call `evidence_add` with kind `audit` and a summary of what you checked on this visit and how many findings are open. The gate asks for one made in this visit, so an audit from an earlier visit does not pass.
11. Call `loop_advance`. On `changes` the phase fails by design and the run goes back to the write phase.

## 4. You MUST

- Check, do not assume. "Present" means you found the line; say where it is.
- Raise a finding only for a rule that is missing, unsupported, contradicted, unfollowable or wrong.
- Send the work back with `changes` for a Minor finding too, where the person would want it fixed before they approve: nothing can be changed after this phase.

## 5. You MUST NOT

- You MUST NOT change any file except `audit.md`. The gate fails if a written instruction or an earlier document changes in this phase.
- You MUST NOT soften a finding because the fix is small.
- You MUST NOT set `pass` to finish the run. If the verdict is `changes`, the work goes back; that is the phase doing its job.
- You MUST NOT raise a finding for style you would have written differently.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A file the design lists was not written, and nothing says why.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/agent-instructions/<slug>/audit.md` exists with the sections "Traceability", "OWASP coverage", "Contradictions", "Framework first", "Findings", "Verdict", none empty.
- Every `R-` id in `design.md` appears in `audit.md`.
- `audit_verdict` is `pass`. A verdict of `changes` names at least one `A-<number>` finding.
- An evidence record of kind `audit` was added in this visit to the phase.
- Nothing but `audit.md` changed.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The approve phase shows a person what was written, the rules least certain, and the Minor findings left open here.
