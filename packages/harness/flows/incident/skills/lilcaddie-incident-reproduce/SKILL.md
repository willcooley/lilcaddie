---
name: lilcaddie-incident-reproduce
description: 'Use when a lilcaddie incident run is in its reproduce phase: writing a test that fails because of an incident’s leading cause, so the failure can be made to happen at will.'
---

# Reproduce

Turn the explanation into a test that fails. Until the failure can be made to happen at will, the cause is still a belief, and a fix for it cannot be checked. The same test, kept, is what stops this incident happening twice.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `reproduce`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/incidents/<slug>/incident.md` and `docs/incidents/<slug>/hypotheses.md`.
3. Read the tests that already cover the failing code, and how they are run.
4. Know the command lilcaddie itself runs at this phase's gate. Run the same one, so you see what the gate will see: the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

Test files, where this repository keeps its tests, and exactly one document: `docs/incidents/<slug>/tests.md`. And at least one evidence record of kind `reproduction`.

Use exactly these headings, in this order:

```markdown
# <Incident name> — tests

## Reproduction

- AC-1 → `src/cart/load.test.ts`, "loads a cart saved before the items field existed". Arranges the input from E-1.

## Observed failure

The command, and the lines of its output that show each new test failing, with the message. It should be the message in "Symptom", or one step before it.
```

## 3. Steps

1. Write one test for each `AC-` id in `incident.md`. Arrange exactly the condition the leading cause names: the old data, the input, the order of events. Assert the expected behaviour.
2. Write the test at the lowest level that shows the failure: the function that goes wrong, not the whole application.
3. Run the test command. Each new test must fail, and fail with the incident’s own error. A test that fails for another reason (a typo, a missing import) reproduces nothing.
4. If the test passes, the leading cause is not the cause, or not all of it. Do not bend the test until it fails. Call `loop_advance`: after this phase has failed three times the run returns to the `hypotheses` phase, which is the intended outcome.
5. Write `docs/incidents/<slug>/tests.md`, naming every `AC-` id beside its test.
6. Call `evidence_add` with kind `reproduction`, a one-line summary, and in `data` the command and the failing output.
7. Call `loop_advance`.

## 4. You MUST

- Make each test fail for the reason the incident happened.
- Leave every existing test as it is.
- Name each test so that its name says what broke.

## 5. You MUST NOT

- You MUST NOT fix the cause in this phase. The suite must fail when you advance.
- You MUST NOT write a test that fails by construction, such as one that asserts `false`.
- You MUST NOT weaken, skip, rename or delete an existing test.
- You MUST NOT copy production data that names a person into a test. Build the smallest input with the same shape.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The failure needs something a test here cannot arrange: a real outside service, production data, hours of load. Say what, and what a person could run instead.
- The test command does not run in this repository.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/incidents/<slug>/tests.md` exists with the sections "Reproduction", "Observed failure", none of them empty.
- `tests.md` names every `AC-` id in `incident.md`.
- lilcaddie ran the test command and it FAILED, with at least one failing test where a report is set.
- At least one evidence record of kind `reproduction` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

lilcaddie records the failing tests under `docs/incidents/<slug>/proof/`. They must pass, unchanged in name, before this run can finish. The next phase follows the failing test to the first wrong step.
