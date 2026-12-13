---
name: lilcaddie-incident-postmortem
description: 'Use when a lilcaddie incident run is in its postmortem phase: writing a blameless account of an incident with follow-ups that would stop the next one, and showing a person the result for them to approve.'
---

# Postmortem

Write the account someone will read in a year, when it happens again. It says what happened, why, and what would have stopped it, in terms of the system and its checks. Then a person decides whether the fix ships.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `postmortem`. If it is not, STOP: you are using the wrong skill.
2. Read every document in `docs/incidents/<slug>/`: `incident.md`, `evidence.md`, `hypotheses.md`, `root-cause.md`, `verification.md`, and `containment.md` if there is one.
3. Read the change itself: `git diff`.

## 2. Write

Exactly one file: `docs/incidents/<slug>/postmortem.md`. lilcaddie renders `report.md` beside it from its own record.

Use exactly these headings, in this order:

```markdown
# <Incident name> — postmortem

## Summary

Three sentences: what people saw and for how long, what caused it, what was changed.

## Timeline

- 09:05 UTC — the change that triggered it was merged.
- 09:11 UTC — first failure.
- 09:12 UTC — first report.
- 09:40 UTC — contained, by <step>.
- 14:10 UTC — cause confirmed by a failing test.
  How long until it was noticed, until it was contained, until the cause was known.

## Root cause

The cause and the trigger from root-cause.md, in a paragraph a person outside the team can follow.

## What went well

What shortened it: a log line that named the file, a revert that was one command.

## What went badly

What lengthened it or let it through: no test for old data, a rollout to everyone at once, an alert that came from a customer.

## Follow-ups

- **FU-1** Add a test fixture of a cart saved before each schema change. Stops: this class of bug. Size: small.
- **FU-2** Alert on the checkout error rate. Shortens: time to notice. Size: medium.
```

## 3. Steps

1. Write "Summary", then "Timeline" from `incident.md` with what happened since: contained, cause confirmed, fixed. Work out the three spans: to notice, to contain, to know the cause.
2. Write "Root cause" from `root-cause.md` in plain words.
3. Write "What went well" and "What went badly", each about a check, a tool or a habit of the system.
4. Write "Follow-ups", `FU-1`, `FU-2`, …: one for each line of "Why it was not caught" and each thing that lengthened the incident. Each says what it would stop or shorten. These are proposals; do none of them here.
5. For each lasting fact a later session should know (where this kind of failure shows, what to check first), call `memory_write` with one sentence.
6. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
7. Tell the person: what happened, the cause in one sentence, the files changed, whether a containment is still in place, and what they should watch after deploying.
8. Say plainly what was not shown: the fix was checked here, not in production.
9. End your turn. The person approves with `lilcaddie approve` from their own terminal. After they have approved, call `loop_advance` once more.

## 4. You MUST

- Write about systems and checks. Where a person acted, say what they knew at the time and what the system showed them.
- Give every follow-up a reason: what it would have stopped or shortened.
- Tell the person if a containment is still in place.

## 5. You MUST NOT

- You MUST NOT name or blame a person.
- You MUST NOT change application code or tests in this phase. The fix is approved as it was verified.
- You MUST NOT do a follow-up here. Each is a piece of work of its own.
- You MUST NOT edit `report.md`: an edited report fails its gate.
- You MUST NOT commit, push, merge or deploy unless the person asks.
- You MUST NOT copy a password, a token, a key or a person’s private data out of a log into a document. Write `<redacted>` in its place.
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

- `docs/incidents/<slug>/postmortem.md` exists with the sections "Summary", "Timeline", "Root cause", "What went well", "What went badly", "Follow-ups", none of them empty.
- It contains at least one id of the form `FU-<number>`.
- The report is rendered and unedited.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase.
