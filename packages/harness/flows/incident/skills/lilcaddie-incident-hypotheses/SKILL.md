---
name: lilcaddie-incident-hypotheses
description: 'Use when a lilcaddie incident run is in its hypotheses phase: writing down more than one explanation for an incident, saying what each predicts that the others do not, and testing them until one is left.'
---

# Hypotheses

Do not fall for the first explanation. Write several, make each say what would be seen if it were true and the others false, and run the test that tells them apart. The explanation that survives a test which could have killed it is worth far more than the one that merely fits.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `hypotheses`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/incidents/<slug>/incident.md` and `docs/incidents/<slug>/evidence.md`.
3. Read `docs/incidents/<slug>/tests.md` and `docs/incidents/<slug>/root-cause.md` if they exist: the run has been here before, and the hypothesis that led last time did not hold. Do not choose it again.
4. Read the code the observations point at, whole, and what the suspect change did to it (`git show <commit>`).

## 2. Write

Exactly one file: `docs/incidents/<slug>/hypotheses.md`. And at least one evidence record of kind `hypothesis-test`.

Use exactly these headings, in this order:

```markdown
# <Incident name> — hypotheses

## Hypotheses

- **H-1** `a1b2c3d` made `loadCart` return `undefined` for a cart saved before the change. Explains E-1, E-2, E-3. Predicts: a cart saved after the change loads. Test: load one of each locally.
- **H-2** The session store is dropping carts under load. Explains E-1. Does not explain E-2 (the sharp start). Predicts: failures follow traffic, not cart age. Test: set failures against requests each minute.

## Tests

- H-1: loaded a cart saved on 3 March and one saved on 4 March. The first fails with the error in E-1, the second loads. As predicted.
- H-2: failures do not follow traffic: 40 a minute at 09:15 and at 03:00.

## Ruled out

- H-2, by its test: the failure rate does not move with load.

## Leading cause

H-1. What it still does not explain, if anything.
```

## 3. Steps

1. Write at least 2 hypotheses that differ in kind: a code change, a data or input nobody expected, configuration, something that ran out, an outside service, timing or load. Number them `H-1`, `H-2`, … with no gaps.
2. For each, name the observations (`E-` ids) it explains and the ones it does not. A hypothesis that leaves the time it began unexplained is weak.
3. For each, write what it predicts that the others do not, and the cheapest test of that prediction: one that could show it false.
4. Run the tests, cheapest first. Halve the search where you can: `git bisect` between the last version that worked and the first that failed; the failing input cut in half; one setting changed at a time.
5. Write under "Tests" what each test showed, as it happened, including a test that came out against your favourite.
6. Move each hypothesis a test contradicted to "Ruled out", with the test that did it.
7. If every hypothesis is ruled out, write more. The observations are right; the explanations were wrong.
8. Write "Leading cause": the one hypothesis left, and anything it still does not explain.
9. Remove every log line, switch or scratch file you added to the application. `git status` should show only files under the incident’s folder.
10. Call `evidence_add` with kind `hypothesis-test`, the leading hypothesis in one line, and in `data` the commands you ran and their output.
11. Call `loop_advance`.

## 4. You MUST

- Write the prediction before running the test.
- Change one thing at a time in a test, so that its result has one reading.
- Record the tests that came out against you as fully as the one that came out for you.

## 5. You MUST NOT

- You MUST NOT write a cause as a fact before a test has confirmed it. Until then it is a hypothesis, and is called one.
- You MUST NOT fix anything in this phase, even where the fix is obvious.
- You MUST NOT drop a hypothesis without a test or an observation that contradicts it.
- You MUST NOT leave diagnostic code in the application.
- You MUST NOT run a command against a production system, a shared environment or anyone’s account: no deploy, no restart, no rollback, no change to a database, a queue, a flag service or a DNS record. Write the exact command and give it to the person.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The test that would tell two hypotheses apart needs a system or data you cannot reach. Say which.
- Two hypotheses survive every test you can run.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/incidents/<slug>/hypotheses.md` exists with the sections "Hypotheses", "Tests", "Ruled out", "Leading cause", none of them empty.
- It contains at least 2 ids of the form `H-<number>`.
- At least one evidence record of kind `hypothesis-test` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase turns the leading cause into a test that fails. If no such test can be written, the run comes back here.
