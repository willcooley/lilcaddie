---
name: lilcaddie-spike-findings
description: 'Use when a lilcaddie spike run is in its findings phase: bringing an investigation together into one page that answers every question, names the issues, and recommends whether to build, with a verdict.'
---

# Findings

Give the person one page to decide from. Each question gets its answer and the evidence behind it; the issues are named; the cost is sized; and one recommendation is made, with what would change it. The verdict follows the evidence, including when the evidence says no.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `findings`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/spikes/<slug>/question.md`, `docs/spikes/<slug>/investigation.md`, `docs/spikes/<slug>/research.md`, `docs/spikes/<slug>/experiments.md` and `docs/spikes/<slug>/impact.md`, in full.

## 2. Write

Exactly one file: `docs/spikes/<slug>/findings.md`. And two outputs: `verdict` and `summary`.

Use exactly these headings, in this order:

```markdown
# <Work being considered> — findings

## Answers

- **Q-1** Yes: the export fits inside a request up to 50,000 rows (E-1: 1.4 s).
- **Q-2** Yes, with the driver's cursor (E-2).
- **Q-3** Two callers read the order tables; neither changes (investigation.md, "Relevant code").

## Feasibility

Whether it can be built here, in a paragraph, and the one fact that decides it.

## Issues

- **I-1** (blocker / serious / minor) What stands in the way, where it was seen, and what would remove it.

## Impact and effort

What it touches and the risk, from impact.md, in two or three sentences. Its size: small (one short change), medium (one feature run) or large (several runs), and what the size rests on.

## Recommendation

Build it, build it differently, or do not, in one sentence. Then each option: OPT-2 recommended, because …; OPT-1 ruled out, because …; OPT-3 ruled out, because … . What evidence would change this recommendation.

## Not established

What the spike did not find out, and what it would take.

## Next step

If the verdict is to build: the goal to start the build with, as one sentence. Otherwise: what would have to change for the answer to be different.
```

## 3. Steps

1. Write "Answers": one line for every `Q-` id in `question.md`, each with its answer and the evidence, by `E-` id or by document and section. Where the evidence does not settle a question, write "Not settled" and say what is missing.
2. Write "Feasibility" from the answers: can it be built here, and what decides it.
3. Write "Issues", numbered `I-1`, `I-2`, … and marked blocker, serious or minor: everything found that stands in the way, with where it was seen. Write "None found" and what you checked if there are none.
4. Write "Impact and effort" from `impact.md`. Size the work as small, medium or large, and say what the size rests on: the number of files and modules touched, and the risks.
5. Write "Recommendation". Answer every `OPT-` id in `research.md`: recommended, or ruled out with the reason.
6. Write "Not established" and "Next step".
7. Call `output_set` with key `verdict` and exactly one of `go`, `go-with-changes`, `no-go`, `inconclusive`. Choose `go` only when every question is settled and no issue is a blocker; `go-with-changes` when it should be built in a way the proposal did not say; `no-go` when a blocker has no remedy worth its cost; `inconclusive` when a question the decision turns on is not settled.
8. Call `output_set` with key `summary`: one sentence saying whether the work can be done and the fact that decides it.
9. If the spike established a lasting fact about this code (a limit, a rule, a dead end), call `memory_write` with it as one self-contained sentence.
10. Call `loop_advance`.

## 4. You MUST

- Give the evidence for every answer: an `E-` id, or the document and section it comes from.
- Name every `Q-` id from `question.md` and every `OPT-` id from `research.md`.
- Let the verdict follow the answers. A blocker with no remedy is `no-go`, however much is wanted.
- Write the page so that a person who reads only it can decide.

## 5. You MUST NOT

- You MUST NOT change any file outside `docs/spikes/<slug>/`: no source, no test, no configuration, no dependency. A spike finds out; it builds nothing. lilcaddie checks this from git at every phase.
- You MUST NOT edit `question.md`, `investigation.md`, `research.md`, `experiments.md` or `impact.md`. They are protected in this phase: if one is wrong, STOP.
- You MUST NOT state an answer no evidence supports. Write "Not settled".
- You MUST NOT choose `go` to please, or soften a blocker into a minor issue.
- You MUST NOT start building, or write a plan for the build. That is another run.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- An earlier document is wrong and the findings would rest on it. Say which and why.
- Two pieces of evidence contradict each other and you cannot tell which holds.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/spikes/<slug>/findings.md` exists with the sections "Answers", "Feasibility", "Issues", "Impact and effort", "Recommendation", "Not established", "Next step", none of them empty.
- It names every `Q-` id in `question.md` and every `OPT-` id in `research.md`.
- The `verdict` output is set to `go`, `go-with-changes`, `no-go` or `inconclusive`, and the `summary` output is set.
- The earlier documents are unchanged.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The last phase shows the findings to a person. The decision to build is theirs.
