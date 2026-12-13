---
name: lilcaddie-spike-question
description: 'Use when a lilcaddie spike run is in its question phase: writing down what is being considered and the numbered questions an investigation has to answer before anyone decides to build it.'
---

# Question

Write down what is being considered and exactly what has to be found out before anyone commits to building it. A spike without a question becomes an unfinished build. Everything after this phase answers these questions and nothing else, so they have to be the ones the decision turns on.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `question`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
3. Read the goal. Find with `map_search` the part of the code it is about, and outline those files with `map_file`: enough to ask good questions, no more.
4. Call `memory_recall` with the subject of the work. An earlier spike or run may already have answered part of it.

## 2. Write

One output, `slug`, and exactly one file: `docs/spikes/<slug>/question.md`.

Use exactly these headings, in this order:

```markdown
# <Work being considered> — question

## Proposal

What is being considered, in a paragraph: what would exist afterwards that does not now, and who wants it.

## Questions

- **Q-1** Can the export run inside the request, or does 50,000 rows need a background job?
- **Q-2** Does the storage layer allow reading rows as a stream?
- **Q-3** What else reads the order tables and would see a change?

## What would settle each

- Q-1: a timing of the existing query on 50,000 rows. Under 2 seconds settles it as "inside the request".
- Q-2: the driver's documentation, and one script that streams a table.
- Q-3: the list of callers from the code map.

## Out of scope

What this spike will not look into, and when it stops: e.g. at most one prototype for each question.
```

## 3. Steps

1. Choose a slug: lower case, digits and hyphens. Call `output_set` with key `slug`.
2. Write "Proposal": what would be built, stated as a result and not as a design.
3. Write "Questions", numbered `Q-1`, `Q-2`, … with no gaps. Cover what a decision needs: whether it can be done at all here (feasibility), what stands in the way (issues), what it would touch and could break (impact), and roughly how much work it is. Three to seven questions; put the one most likely to stop the work first.
4. Write "What would settle each": for every question, the evidence that would answer it, and where a number decides, the number.
5. Write "Out of scope": what is left alone, and the limit on effort.
6. Call `loop_advance`.

## 4. You MUST

- Write each question so that evidence can answer it: a reading of the code, a command’s output, a measurement, a page.
- Name, for every question, what would settle it before you look. An answer chosen after looking proves little.
- Ask the question most likely to end the work first.

## 5. You MUST NOT

- You MUST NOT change any file outside `docs/spikes/<slug>/`: no source, no test, no configuration, no dependency. A spike finds out; it builds nothing. lilcaddie checks this from git at every phase.
- You MUST NOT write a question nobody could answer with evidence ("is it a good idea?").
- You MUST NOT answer the questions here, or propose a design.
- You MUST NOT ask more than seven questions. A longer list is two spikes.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The goal does not say what is being considered clearly enough to ask what must be found out. Ask the person.
- The work is small and plainly possible: there is nothing to find out. Say so; the person may end this run and start a build instead.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set.
- `docs/spikes/<slug>/question.md` exists with the sections "Proposal", "Questions", "What would settle each", "Out of scope", none of them empty.
- It has at least one numbered `Q-<n>` item.
- Nothing outside `docs/spikes/` was changed.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

From the next phase on `question.md` is protected. The experiments and the findings must each answer every `Q-` id: a gate checks it.
