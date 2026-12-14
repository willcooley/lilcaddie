---
name: lilcaddie-spike-experiment
description: 'Use when a lilcaddie spike run is in its experiment phase: answering each open question of an investigation by the cheapest means that gives real evidence, from running an existing command to a throwaway prototype kept out of the application.'
---

# Experiments

Replace opinion with something that was run. For each question still open, do the smallest thing that could prove the answer wrong: often one command, sometimes thirty lines of throwaway code. The prototype is not the start of the build. It lives in the spike’s folder, proves one point, and is never moved into the application.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `experiment`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/spikes/<slug>/question.md`, above all "What would settle each".
3. Read `docs/spikes/<slug>/investigation.md` and `docs/spikes/<slug>/research.md`: some questions are answered already, and those need only the evidence named.

## 2. Write

`docs/spikes/<slug>/experiments.md`, any throwaway code under `docs/spikes/<slug>/prototype/`, and at least one evidence record of kind `experiment`.

Use exactly these headings, in this order:

```markdown
# <Work being considered> — experiments

## Experiments

### E-1 [Q-1] Time the existing query on 50,000 rows

- **Method:** `node docs/spikes/<slug>/prototype/time-query.mjs`, which calls `listOrders` on a generated table.
- **Result:** 1.4 s, 1.5 s, 1.4 s over three runs.
- **Shows:** the export fits inside a request at this size.
- **Does not show:** behaviour under concurrent exports.

### E-2 [Q-2] Stream a table through the driver

- **Method:** …
- **Result:** …
- **Shows:** …
- **Does not show:** …

## Not tried

- Q-3: answered by the code map in investigation.md; no experiment needed.
- Anything a question needed that could not be tried here, and what it would take.
```

## 3. Steps

1. List the questions. For each, decide the cheapest means that gives evidence, in this order: (a) it is already answered by the investigation or the research, with evidence; (b) run a command that exists; (c) measure something that exists; (d) write a throwaway prototype.
2. Write a prototype only for (d), under `docs/spikes/<slug>/prototype/`. It may import the application’s code to call it, and it changes none of it. Keep each one to the one point it proves.
3. Run each experiment. Where a number decides, run it three times and give all three.
4. After each run, call `evidence_add` with kind `experiment`, a one-line summary naming the `E-` id, and the command and its real output in `data`.
5. Write each experiment under "Experiments" as `### E-<n> [Q-<n>] <what was tried>`, with its method, its result, what it shows and what it does not show.
6. Write "Not tried": every question that had no experiment, by its `Q-` id, with the reason; and anything that could not be tried here, with what it would take.
7. Call `loop_advance`.

## 4. You MUST

- Give every experiment an id `E-<n>` and the `Q-` id it answers.
- Name every `Q-` id from `question.md` in `experiments.md`: under an experiment, or under "Not tried".
- Report a result that goes against the proposal exactly as it came out. A spike that finds the work cannot be done has succeeded.
- Say for each experiment what it does not show. A prototype on ten rows says nothing about ten million.
- Make an experiment repeatable: the command, the input, and a fixed seed where anything is random.

## 5. You MUST NOT

- You MUST NOT change any file outside `docs/spikes/<slug>/`: no source, no test, no configuration, no dependency. A spike finds out; it builds nothing. lilcaddie checks this from git at every phase.
- You MUST NOT edit `docs/spikes/<slug>/question.md`. It is protected from the investigation on, so that the questions cannot be reworded to fit what was found.
- You MUST NOT install or add a dependency to try it. If a question can only be answered with a package installed, that is the person’s decision: stop and ask.
- You MUST NOT polish a prototype: no error handling, no tests, no structure beyond what the one point needs.
- You MUST NOT state a result you did not see. Paste the real output into `evidence_add`.
- You MUST NOT use real customer data, a production system or a credential in an experiment.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A question can only be answered by changing the application, installing a package, or reaching a service or a credential. Say which question and what it needs.
- The first experiment shows the proposal cannot be done as stated. Record it, say so, and ask whether to go on to the remaining questions or straight to the findings.
- A question turns out to be the wrong one to ask, or a more important one has appeared. Say which and why. The person decides whether this run goes on as it is or is ended and started again with better questions.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/spikes/<slug>/experiments.md` exists with the sections "Experiments", "Not tried", neither of them empty.
- It has at least one numbered `E-<n>` item, and it names every `Q-` id in `question.md`.
- At least one evidence record of kind `experiment` was added in this phase.
- `question.md` is unchanged, and nothing outside `docs/spikes/` was changed.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The impact analysis and the findings read `experiments.md`. The prototype stays in the spike’s folder as a record; a later build starts from the findings, not from it.
