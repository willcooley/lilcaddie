---
name: lilcaddie-product-idea-scope
description: 'Use when a lilcaddie product-idea run is in its scope phase: cutting the solution down to the smallest first version, as a numbered list of features with measurable success.'
---

# First version

Cut the solution down to the smallest version that would show whether the idea works. Each feature listed here becomes one feature run later.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `scope`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/products/<slug>/problem.md` and `docs/products/<slug>/solution.md`.

## 2. Write

Exactly one file: `docs/products/<slug>/scope.md`.

Use exactly these headings, in this order:

```markdown
# <Product name> — first version

## Features

- **F-1** A runner can see the latest report for a trail. Serves: trail runner planning a route. Tests: A-2.
- **F-2** A runner can file a report in under a minute. Serves: runner after a run. Tests: A-1.

## Out of the first version

- Accounts and profiles: not needed to learn whether people report.

## Success measures

- 30 reports filed in the first month by people we did not ask personally.
- Half of the people who view a trail come back within two weeks.

## Order

F-2 before F-1: there is nothing to see until someone can report.
```

## 3. Steps

1. List the features, numbered `F-1`, `F-2`, … Each is one thing a user can do, in one sentence.
2. For each feature, say which user from `problem.md` it serves and which `A-` assumption it would test.
3. Remove every feature that serves no user or tests no assumption. Move it to "Out of the first version" with the reason.
4. Write "Success measures" as numbers with a time limit, that would be visible without asking anyone's opinion.
5. Write "Order": which feature must exist before which.
6. Call `loop_advance`.

## 4. You MUST

- Keep the first version to the fewest features that would test the riskiest assumption.
- Make every success measure a number and a date.
- State each feature as something a user does, not something the system has.

## 5. You MUST NOT

- You MUST NOT list more than seven features. If there are more, it is not a first version.
- You MUST NOT include a feature "because it is easy".
- You MUST NOT write a success measure that cannot be counted, such as "users like it".
- You MUST NOT write, change or read source code in this flow. It produces documents only.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The smallest useful version needs more than seven features.
- No success measure could be observed without building far more than the first version.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/products/<slug>/scope.md` exists, with the sections "Features", "Out of the first version", "Success measures", "Order", none empty.
- It contains at least one id of the form `F-<number>`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The brief must list every `F-` id. After a "go", each one is started as its own feature run.
