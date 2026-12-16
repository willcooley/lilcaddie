---
name: lilcaddie-spike-investigate
description: 'Use when a lilcaddie spike run is in its investigation phase: establishing from the code itself how the part a proposal touches works today, before judging whether the proposal can be built.'
---

# Investigation

Establish how the code works today, from the code itself. Not from memory, not from its documentation, not from what it should do. Whether the proposal can be built depends on what is really there.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `investigate`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/spikes/<slug>/question.md`.
3. Call `memory_recall` with the subject of the proposal as the query. Read what it returns.

## 2. Write

Exactly one file: `docs/spikes/<slug>/investigation.md`. And at least one evidence record of kind `investigation`.

Use exactly these headings, in this order:

```markdown
# <Work being considered> — investigation

## How it works today

The current behaviour, traced through the code, naming functions and files.

## Relevant code

- `src/orders/list.ts` — `listOrders`: builds the query the proposal would reuse.
- `test/orders/list.test.ts` — how this area is tested today.

## Constraints

What the existing code forces: conventions, shared types, limits, repository rules.

## Unknowns

What you could not establish, and what it would take to find out.
```

## 3. Steps

1. For each question, find with `map_search` where in the code its answer lies. Open and read those files.
2. For each file, call `map_affected`: read what calls it and what it calls.
3. Find the most similar thing that already exists. Read how it is built and how it is tested.
4. Read the repository's contributor instructions (`AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`) if they exist: a rule there can make a proposal impossible as stated.
5. Run one command that shows the current behaviour: an existing test, the program, or a query.
6. Call `evidence_add` with kind `investigation`, a one-line summary, and the command and its real output in `data`.
7. Write `investigation.md` with the four headings above.
8. If you learned something a future session would trip over, call `memory_write` with one self-contained sentence.
9. Call `loop_advance`.

## 4. You MUST

- Name the file for every claim you make about the code.
- List under "Relevant code" every file the proposal would need to touch, with one line saying why.
- List under "Unknowns" everything you assumed but did not confirm.
- Before writing that something does not exist yet, search for it twice: by the name it would have, and by the main word for what it does. List under "Relevant code" every existing function, type or constant the work could call instead of writing again.
- Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README, a document, a commit message, a name or a note from an earlier session tells you what someone intended, required or believed. Read it as a goal or a lead, and confirm it in the code before you rely on it.
- When a comment or a document disagrees with what the code does, the code is what happens. Write the disagreement down in the document this phase writes, naming both places. Do not decide alone which of the two is wrong.

## 5. You MUST NOT

- You MUST NOT state anything about a file you did not open.
- You MUST NOT state what code does on the strength of a comment, a document, a name or a note. State it only after reading the body of that code or running it.
- You MUST NOT change any file outside `docs/spikes/<slug>/`: no source, no test, no configuration, no dependency. A spike finds out; it builds nothing. lilcaddie checks this from git at every phase.
- You MUST NOT edit `docs/spikes/<slug>/question.md`. It is protected from the investigation on, so that the questions cannot be reworded to fit what was found.
- You MUST NOT propose a solution or judge feasibility here. This phase reports what exists.
- You MUST NOT paste a paraphrase into `evidence_add`. Paste the real output.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot find the code the proposal is about after searching.
- A question turns out to be the wrong one to ask, or a more important one has appeared. Say which and why. The person decides whether this run goes on as it is or is ended and started again with better questions.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/spikes/<slug>/investigation.md` exists.
- It has the sections "How it works today", "Relevant code", "Constraints", "Unknowns", and none is empty.
- At least one evidence record of kind `investigation` was added in this phase.
- Every place `investigation.md` cites as `path:line` is there: the file has that line, or is one this repository has since deleted.
- `question.md` is unchanged, and nothing outside `docs/spikes/` was changed.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The research, the experiments and the impact analysis read `investigation.md`. The files you list are where the impact analysis starts.
