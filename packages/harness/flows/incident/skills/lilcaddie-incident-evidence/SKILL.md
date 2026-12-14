---
name: lilcaddie-incident-evidence
description: 'Use when a lilcaddie incident run is in its evidence phase: collecting what the logs, the record of changes and the running system actually show about an incident, before any explanation is offered.'
---

# Evidence

Gather what is true before deciding what it means. Two questions find most causes: what changed just before it began, and what differs between a case that works and one that fails. Each fact is written with its source, so that a later phase can tell what was seen from what was assumed.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `evidence`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/incidents/<slug>/incident.md`, and `docs/incidents/<slug>/containment.md` if there is one.
3. Find the code the symptom comes from: `map_search` for the words of the error message, `map_file` for the file, `map_affected` for what depends on it.

## 2. Write

Exactly one file: `docs/incidents/<slug>/evidence.md`. And at least one evidence record of kind `investigation`.

Use exactly these headings, in this order:

```markdown
# <Incident name> — evidence

## Observations

- **E-1** The log line at 09:12:04 UTC: `TypeError: cart.items is undefined` in `src/checkout/total.ts:41`. Source: the log the person attached.
- **E-2** The first failing request is 09:11:58 UTC; none before it that day. Source: the same log.
- **E-3** `git log --since` shows `a1b2c3d` merged at 09:05 UTC, changing `src/cart/load.ts`. Source: git.

## Recent changes

Every change in the day before it began: commits, deployments, configuration, dependencies, data, and things that run out (certificates, quotas, disks). For each, the time and whether it reaches the failing part.

## Works and fails

|       | Works            | Fails                             |
| ----- | ---------------- | --------------------------------- |
| Who   | signed-out users | signed-in users with a saved cart |
| Where | staging          | production                        |
| When  | before 09:11     | after 09:11                       |

## Not yet known

What you looked for and could not find, and what you have no way to see from here.
```

## 3. Steps

1. Read the logs, the error and the stack around the first time in "Timeline". Write each thing you see as an observation, `E-1`, `E-2`, …, with its source. An observation is what was seen, never what it means.
2. Collect at least 3. Look for the first failure, not the loudest: the earliest wrong thing is nearest the cause.
3. Write "Recent changes". Run `git log` for the day before it began. Ask the person about anything git does not hold: deployments, configuration, data, an outside service. A change that does not reach the failing part is still listed, with why it does not.
4. Write "Works and fails": for who, where, when and what input, one case that works beside one that fails. Where you have only failures, find a case that works.
5. Try to see the symptom yourself, in a local run or a test. Write what you saw as an observation, including "could not make it happen locally".
6. Write "Not yet known". If a log or a system you need is out of reach, name it and ask the person for it.
7. Call `evidence_add` with kind `investigation`, a one-line summary, and in `data` the commands you ran with the lines of output that matter.
8. Call `loop_advance`.

## 4. You MUST

- Give the source of every observation: the file and line, the command, the log, or the person who said it.
- Record what you looked at and found normal. It rules things out later.
- Keep observations and explanations apart. This document holds only the first.

## 5. You MUST NOT

- You MUST NOT write a cause as a fact before a test has confirmed it. Until then it is a hypothesis, and is called one.
- You MUST NOT change any application code or test in this phase.
- You MUST NOT write an observation you did not see yourself without saying who reported it.
- You MUST NOT run a command against a production system, a shared environment or anyone’s account: no deploy, no restart, no rollback, no change to a database, a queue, a flag service or a DNS record. Write the exact command and give it to the person.
- You MUST NOT copy a password, a token, a key or a person’s private data out of a log into a document. Write `<redacted>` in its place.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The logs or the system that would show what happened are out of your reach. Say exactly what you need: which log, which time span.
- Nothing you can see differs between a case that works and one that fails.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/incidents/<slug>/evidence.md` exists with the sections "Observations", "Recent changes", "Works and fails", "Not yet known", none of them empty.
- It contains at least 3 ids of the form `E-<number>`.
- At least one evidence record of kind `investigation` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase explains these observations, more than one way, and tests each explanation against them.
