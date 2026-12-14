---
name: lilcaddie-tune-ship
description: 'Use when a lilcaddie tune run is in its ship phase: showing a person the one change that won and the scores with and without it, for them to approve and put in place.'
---

# Ship

Put the result in front of the person who owns the definitions: the one change, what the agent scored without it and with it, and what that does and does not show. They decide whether it replaces the text as it stands, and they put it in place themselves.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `ship`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/tune/<slug>/results.json` and `docs/tune/<slug>/proof/baseline.json`: the scores.
3. Compare the file under `docs/tune/<slug>/candidate/` with the file it rewords under `.lilcaddie/`.

## 2. Write

No file. lilcaddie renders `report.md` in the run’s folder from its own record.

## 3. Steps

1. Call `output_set` with key `summary`: one sentence saying what the text now tells the agent that it did not before.
2. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
3. Tell the person: the change, as the lines added and removed; the score over the held-out cases and over all of them, with and without it; the tokens a replay used with and without it, or that they were not recorded; and how many candidates were measured before this one.
4. Say plainly what was not shown: the score is for these cases, with this agent, each done a few times. A few cases show what happened, not what will.
5. Tell the person how it is put in place: after approving, they run `lilcaddie tune apply <slug>` in their own terminal, read the change, then `lilcaddie trust` and `lilcaddie sync`.
6. End your turn. The person approves with `lilcaddie approve` from their own terminal. After they have approved, call `loop_advance` once more.

## 4. You MUST

- Give the scores exactly as lilcaddie recorded them.
- Say how many times each case was done, and how many cases were held out.

## 5. You MUST NOT

- You MUST NOT change the candidate unless the person asks. It is approved as it was measured, and lilcaddie checks that it is the same.
- You MUST NOT put the candidate in place yourself, or edit any file under `.lilcaddie/`. `lilcaddie tune apply` is a person’s to run.
- You MUST NOT edit `docs/tune/<slug>/results.json`, `docs/tune/<slug>/tune.json`, or anything under `proof/` or `runs/`.
- You MUST NOT edit `report.md`. It is rendered again, and an edited report fails its gate.
- You MUST NOT say the text is better in general. It scored better on these cases.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You have shown the result. Stop and wait for the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `summary` output is set.
- `docs/tune/<slug>/candidate/` is byte for byte what lilcaddie last measured, and `docs/tune/<slug>/results.json` records that measurement as a win.
- The report is rendered and unedited.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase. A person puts the change in place with `lilcaddie tune apply <slug>`, and agrees to the definitions again with `lilcaddie trust`.
