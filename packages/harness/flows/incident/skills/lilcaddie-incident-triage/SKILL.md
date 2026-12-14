---
name: lilcaddie-incident-triage
description: 'Use when a lilcaddie incident run is in its triage phase: writing down what is broken, who it hurts, when it began and whether it is still happening, before anyone looks for the cause.'
---

# Triage

Write down what is known before anything is touched: what people see, who is affected, when it began, and whether it is still happening. An investigation that starts from "it is probably the cache" finds the cache. One that starts from the symptom, stated exactly, finds the cause.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `triage`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
3. Read everything the person gave you: the report, the alert, the error message, the screenshot. Read it twice.
4. Call `memory_recall` with the name of the part that is failing. An earlier incident may have been recorded.

## 2. Write

Three outputs, `slug`, `severity` and `ongoing`, and exactly one file: `docs/incidents/<slug>/incident.md`.

Use exactly these headings, in this order:

```markdown
# <Incident name>

## Symptom

What a person or a monitor sees, in their words: the message, the status code, the screen. Quote it exactly.

## Impact

Who is affected and how many: every user, one customer, one region, one job. What they cannot do. What still works.

## Timeline

- 2026-03-04 09:12 UTC — first report, from <where>.
- 2026-03-04 09:20 UTC — <what was noticed or done>.
  State the time zone. Mark a time you are not sure of with "about".

## Expected behaviour

- AC-1 WHEN a signed-in user opens the checkout page THE SYSTEM SHALL answer 200 with the cart.

## Severity

low, medium, high or critical, and one sentence saying why. Whether it is still happening.
```

## 3. Steps

1. Choose a slug: lower case, digits and hyphens. Call `output_set` with key `slug`.
2. Write "Symptom" from what was reported. Quote messages and codes exactly; do not tidy them.
3. Write "Impact". If you do not know how many are affected, write "not known" and say what would tell you.
4. Write "Timeline" with every time you have, each with its source. The time it began is the most useful fact in the document: a later phase sets it against what changed.
5. Write "Expected behaviour" as numbered criteria, `AC-1`, `AC-2`, … with no gaps, each one something a test can check.
6. Write "Severity", and call `output_set` with key `severity`: `critical` when most people cannot do what the application is for, or data is being lost; `high` when many cannot, or there is no way round it; `medium` when some cannot and there is a way round; `low` when it is a nuisance.
7. Call `output_set` with key `ongoing`: `true` if people are being hurt right now, `false` if it has stopped or was only ever seen once. If you cannot tell, it is `true`.
8. Call `loop_advance`.

## 4. You MUST

- Quote the symptom exactly as it was reported or logged.
- Give a source for every time in the timeline.
- Say plainly what is not known yet.

## 5. You MUST NOT

- You MUST NOT look for the cause in this phase, or name one.
- You MUST NOT change any file except the one this phase writes.
- You MUST NOT set `ongoing` to `false` because it would save a phase.
- You MUST NOT copy a password, a token, a key or a person’s private data out of a log into a document. Write `<redacted>` in its place.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot tell from the report what the person saw. Ask for the exact message, or the page and the time.
- The report describes two unrelated problems. Ask which one this run is for.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug`, `severity` and `ongoing` outputs are set.
- `docs/incidents/<slug>/incident.md` exists with the sections "Symptom", "Impact", "Timeline", "Expected behaviour", "Severity", none of them empty.
- It contains at least one id of the form `AC-<number>`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

If `ongoing` is true, the next phase stops the harm before anyone looks for the cause. If it is false, that phase stands down in one step.
