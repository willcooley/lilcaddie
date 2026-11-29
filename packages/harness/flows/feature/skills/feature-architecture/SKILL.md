---
name: feature-architecture
description: 'Use when a looprig feature run is in its architecture phase: fixing the shape of the solution and recording the decisions behind it.'
---

# Architecture

Fix the shape of the solution and record why, so the choices can be understood without this conversation.

These instructions are exact. Follow every step in order. Where they say MUST
or MUST NOT, there is no exception and no judgement call.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `architecture`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/features/<slug>/spec.md`, `docs/features/<slug>/investigation.md`, `docs/features/<slug>/research.md`, `docs/features/<slug>/impact.md` and `docs/features/<slug>/plan.md`.

## 2. Write

Exactly one file: `docs/features/<slug>/architecture.md`. And one `decision_record` call per decision.

Use exactly these headings, in this order:

```markdown
# <Feature name> — architecture

## Approach

The solution in one paragraph, and how it fits what already exists.

## Components

- `src/orders/export.ts` — builds the rows. New.
- `src/api/orders.ts` — the route. Changed.

## Data flow

1. The browser requests `GET /orders/export`.
2. …

## Decisions

- **D-1** Use OPT-2, the `csv-stringify` package. Why: widely used, maintained, and it streams. Reversible: yes, it sits behind one module.
- **D-2** Stream the file instead of building it in memory. Why: exports reach hundreds of thousands of rows. Reversible: yes.

## Alternatives rejected

- OPT-1, write it by hand: rejected because quoting rules are easy to get wrong.
- OPT-3, `papaparse`: rejected because it is browser-first and its last release is over a year old.
```

## 3. Steps

1. Write "Approach" and "Components". One line per component.
2. Write "Data flow" as numbered steps following one request from start to finish.
3. List every real choice under "Decisions", numbered `D-1`, `D-2`, …, each with its reason and whether it can be undone.
4. For EACH decision, call `decision_record` with: `question`, `chosen`, `rationale`, `options`, `reversibility` (`two-way` or `one-way`) and `confidence` (0 to 1).
5. Answer EVERY option in `research.md` by its id. The one you choose goes under "Decisions" ("D-1 Use OPT-2 …"). Every other one goes under "Alternatives rejected", by id, with the specific reason it lost.
6. If the architecture means a task should change, edit that task line in `plan.md` now.
7. Call `loop_advance`.

## 4. You MUST

- Follow the conventions the investigation found. Any departure MUST be a recorded decision with a reason.
- Set `reversibility` to `one-way` for anything expensive or impossible to undo: a data migration, a public interface, a new dependency others will build on.
- Choose the smallest design that meets the acceptance criteria.
- Name every `OPT-` id from `research.md` in this file, as chosen or as rejected.
- Record adding any new dependency as a decision, and tell the user: a dependency needs their agreement.

## 5. You MUST NOT

- You MUST NOT label a one-way decision `two-way` to avoid waiting for a human.
- You MUST NOT design for a need that no acceptance criterion states.
- You MUST NOT choose a package or an approach that `research.md` did not examine. If you need one, STOP.
- You MUST NOT leave an option from the research unanswered. Rejecting it with a reason is required.
- You MUST NOT write code in this phase.
- You MUST NOT change `spec.md`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.looprig/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- `decision_record` answers that a decision needs human approval. Tell the user which decision is waiting, then carry on with work that does not depend on it.
- No design meets every criterion.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/architecture.md` exists.
- It has the sections "Approach", "Components", "Data flow", "Decisions", "Alternatives rejected", and none is empty.
- Every `OPT-<number>` id that appears in `research.md` also appears in `architecture.md`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The plan audit reads `architecture.md` and `plan.md` together and reports where they disagree.
