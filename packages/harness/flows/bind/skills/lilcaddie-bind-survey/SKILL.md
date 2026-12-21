---
name: lilcaddie-bind-survey
description: 'Use when a lilcaddie bind run is in its survey phase: establishing which framework and language a project uses, and where each concept the rule packs check lives in it, before a binding is drafted.'
---

# Survey

A binding says what each concept of the rule packs is in this framework, and how to find it in the code. It is only as good as what you establish here, from the code itself.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `survey`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context`. Read the packages, the commands and the documents it lists.
3. Run `lilcaddie standards concepts` and read every concept and its hints.
4. Run `lilcaddie standards list`. If `lilcaddie standards example <framework>` has this framework, run it and read the example.

## 2. Write

No file. At least 3 evidence records of kind `survey`.

## 3. Steps

1. Establish the framework, its version and the language, from the manifest (`package.json`, `pom.xml`, `build.gradle`, `pyproject.toml`, …). Record it with `evidence_add`, kind `survey`, naming the file.
2. For each concept, find where the code does it today: the file, and the line that shows it. Use `map_search` and `map_file`. Where the code does not do it yet, say so. Record one finding for each concept, or one for several that live together.
3. Establish how the service is started for a test, the address it listens on, and how a test account logs in, if it has accounts. Record it.
4. Establish the language the project’s own code can be called from, for the adapter. Record it.
5. Call `loop_advance`.

## 4. You MUST

- Name, in every finding, at least one file it rests on.
- Say "not in the code" where a concept is absent. An absent concept is a finding, not a gap to fill.

## 5. You MUST NOT

- You MUST NOT create, edit or delete any file in this phase.
- You MUST NOT write a password, a key or a token into a finding.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The project uses more than one framework for its services, and it is not clear which one the binding is for.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- At least 3 evidence records of kind `survey` were recorded in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase writes the binding from these findings. A concept you did not locate cannot be checked.
