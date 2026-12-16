---
name: lilcaddie-migration-impact
description: 'Use when a lilcaddie migration run is in its impact analysis phase: working out what a change will touch and what could break, before planning it.'
---

# Impact analysis

Work out everything this change touches and everything it could break, before it is made.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `impact`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/scope.md`, `docs/migrations/<slug>/investigation.md` and `docs/migrations/<slug>/research.md`.

## 2. Write

Exactly one file: `docs/migrations/<slug>/impact.md`. And one output: `risk`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — impact

## Files and modules touched

| File or module | New, changed or removed | What depends on it |
| -------------- | ----------------------- | ------------------ |

## Behaviour that changes

What an existing user or caller will see differ.

## Risks

| Risk | Likelihood | Effect | How it will be caught |
| ---- | ---------- | ------ | --------------------- |

## Data and migrations

Schema, stored data and configuration changes.

## Rollback

How this is undone after it has shipped.
```

## 3. Steps

1. For each file under "Relevant code" in the investigation, search for everything that imports it, calls it, or reads what it writes.
2. Fill in "Files and modules touched", one row per file.
3. Find what depends on this from OUTSIDE the repository, which no search of it can show: another repository, a scheduled job, a deployment or configuration file kept elsewhere, a person's script, a saved address. Look for what the change alters that such a thing could hold on to: a command, a route, a file path, a file format, a setting, a published name. If it alters one, ask the user what outside the repository uses it, and add a row to "Files and modules touched" for each answer, marked "outside the repository". If nobody can answer, add a row under "Risks" saying so. If it alters none, write that in one line under the table, with what you checked.
4. Below that table, write one line that begins "Does not touch:" and names the nearest thing a reader would expect this change to affect and that it does not, with the reason.
5. Write "Behaviour that changes". If the change only adds, write "Nothing existing changes" and say how you know.
6. Write at least one row under "Risks". For each, say how it will be caught. If the research recommends a new dependency, add a row for the risk of depending on it.
7. Write "Data and migrations" and "Rollback". Write "None" plus one sentence if there is nothing.
8. Call `output_set` with key `risk` and exactly one of `low`, `medium`, `high`.
9. Call `loop_advance`.

## 4. You MUST

- Give every risk a concrete way it will be caught: a named test, a check, a review step.
- Mark as "one-way" anything that cannot be undone: deleting data, changing a public interface, a migration.
- Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README, a document, a commit message, a name or a note from an earlier session tells you what someone intended, required or believed. Read it as a goal or a lead, and confirm it in the code before you rely on it.
- When a comment or a document disagrees with what the code does, the code is what happens. Write the disagreement down in the document this phase writes, naming both places. Do not decide alone which of the two is wrong.
- Choose `high` if anything is one-way or touches authentication, payments, or stored user data.

## 5. You MUST NOT

- You MUST NOT change any code in this phase.
- You MUST NOT write "no risks". If you find none, you have not looked: list what you checked.
- You MUST NOT choose `low` to make later phases easier.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The change would break something another team or system depends on.
- There is no way to roll the change back.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/migrations/<slug>/impact.md` exists.
- It has the sections "Files and modules touched", "Behaviour that changes", "Risks", "Data and migrations", "Rollback", and none is empty.
- The `risk` output is set to `low`, `medium` or `high`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The plan reads `impact.md`. Every risk needs a task or a test that addresses it.
