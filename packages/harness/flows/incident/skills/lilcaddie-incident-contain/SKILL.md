---
name: lilcaddie-incident-contain
description: 'Use when a lilcaddie incident run is in its contain phase: stopping the harm of an outage that is still happening with the smallest step that can be undone, before the cause is known.'
---

# Contain

Stop the harm before understanding it. While people are being hurt, the fastest safe step is the one that puts things back as they were when they worked, not the one that fixes the cause: the cause is not known yet, and a fix written under pressure for a cause that was guessed makes a second incident. This phase stands down when nothing is happening any more.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `contain`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/incidents/<slug>/incident.md`, and the `ongoing` output in `loop_status`.
3. Read what changed shortly before the first time in "Timeline": `git log` since the day before, deployments, configuration, a dependency, a certificate or a quota that ran out.

## 2. Write

If `ongoing` is false: no file, and one evidence record of kind `containment`. If it is true: exactly one file, `docs/incidents/<slug>/containment.md`, and one evidence record of kind `containment`.

Use exactly these headings, in this order:

```markdown
# <Incident name> — containment

## Options

- **C-1** Go back to the version before <commit>: `git revert <commit>`. Undone by reverting the revert.
- **C-2** Turn <flag> off. Undone by turning it on.
- **C-3** Do nothing until the cause is known. What that costs, for each hour.

## Chosen

The option, who ran it, and when. Why this one: what it stops, what it costs, how it is undone.

## State now

What a person sees now, checked after the step, with the time. Whether the harm has stopped, lessened or gone on.

## To undo

The exact step that removes the containment once the cause is fixed. "Nothing to undo" if the step was itself the way back to a good state.
```

## 3. Steps

1. If the `ongoing` output is `false`: call `evidence_add` with kind `containment` and the summary "Not ongoing: nothing to contain." Call `loop_advance`. Do nothing else in this phase.
2. List the options under "Options", `C-1`, `C-2`, …, each with how it is undone. Always include doing nothing, with what it costs.
3. Prefer, in this order: turning the suspect change off; going back to the last version that worked; taking load off the failing part. A forward fix is the last choice, and is not made in this phase.
4. If the step is outside this repository (a deployment, a restart, a flag service, a database), write the exact command, tell the person, and STOP until they say it is done.
5. If the step is a change in this repository that is undone by one command, such as a revert of one commit, make it in the working tree. Do not commit, push or deploy it: tell the person it is ready.
6. After the step, look again at what "Symptom" describes, or ask the person to. Write "State now" with the time.
7. Write "Chosen" and "To undo".
8. Call `evidence_add` with kind `containment`, the step taken in one line, and in `data` the command and what was seen afterwards.
9. Leave the `ongoing` output as it is, even when the harm has stopped. It records how the incident stood when it was reported.
10. Call `loop_advance`.

## 4. You MUST

- Choose the step that is easiest to undo among those that stop the harm.
- Say how each option is undone before choosing one.
- Check the symptom again after the step, and write down what was seen, not what was expected.

## 5. You MUST NOT

- You MUST NOT run a command against a production system, a shared environment or anyone’s account: no deploy, no restart, no rollback, no change to a database, a queue, a flag service or a DNS record. Write the exact command and give it to the person.
- You MUST NOT write a fix for the cause in this phase. The cause is not known.
- You MUST NOT delete data, logs or a failing instance to make the symptom go away. The investigation needs them.
- You MUST NOT commit, push or merge.
- You MUST NOT copy a password, a token, a key or a person’s private data out of a log into a document. Write `<redacted>` in its place.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The step that would stop the harm is outside this repository. Give the person the exact command and wait.
- Every option loses data or cannot be undone. Lay out the options and let the person choose.
- The step was taken and the harm has not lessened. Say so: the suspect change was not the cause.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- At least one evidence record of kind `containment` was added in this phase.
- If `ongoing` is true: `docs/incidents/<slug>/containment.md` exists with the sections "Options", "Chosen", "State now", "To undo", none of them empty.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase collects the facts. A containment that worked is itself a fact: it says which change the cause came in with.
