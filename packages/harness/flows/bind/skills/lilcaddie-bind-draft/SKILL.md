---
name: lilcaddie-bind-draft
description: 'Use when a lilcaddie bind run is in its draft phase: writing a binding that maps each concept of the rule packs to a framework, with a check and good and bad samples for each, and the adapter that hands cases to the project’s code.'
---

# Draft the binding

Turn the survey into a binding a person can approve: for each concept, what it is in this framework and a fixed check that finds it, proven on samples. The checks you write here judge every later feature, so a check that passes bad code does lasting harm.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `draft`. If it is not, STOP: you are using the wrong skill.
2. Call `ledger_query` with kind `evidence.added` and read the survey’s findings.
3. Run `lilcaddie standards example <framework>` for the nearest framework there is, and read its shape.

## 2. Write

One file, `.lilcaddie/standards/bindings/<framework>.json`. And the adapter, where the project has code the library’s cases can be sent to: a script in the project, run by the command the binding names.

## 3. Steps

1. Create `.lilcaddie/standards/bindings/<framework>.json` with `framework`, `language` and `detect` (the manifest file, and a pattern found in it).
2. For each concept the survey located, add an entry under `concepts`: `means` (what it is in this framework, one sentence), `check` (a `grep` over the paths where it lives, or a `command` such as a dependency rule), and `samples`: at least one `good` file that does it and one `bad` file that does not, each as a path and its content.
3. Make each check fail its bad sample and pass its good one. Prefer a check that names the framework’s own construct over one that matches any text.
4. Under `endpoints`, say how to send each request the library names (`lilcaddie standards concepts` lists them with `standards_explain`): method, path, and the body. Write a test account’s password as `"<the test account’s password>"`, never a real one.
5. Under `service`, give `baseUrl`, the address the service listens on in a test, and `sessionCookie`, the name of its session cookie.
6. Run `lilcaddie standards adapter <language>`, save it in the project, fill in each operation by calling the project’s own code, name the command that runs it under `adapter.command`, and list every file that command runs under `adapter.files`. The approval covers those files too.
7. Call `standards_check_binding`. Fix every check it says cannot tell its samples apart.
8. Call `loop_advance`.

## 4. You MUST

- Map only concepts the library defines; `standards_check_binding` names any it does not.
- Leave a concept out where the code does not have it. It is then not judged, and the feature that needs it fails until it exists.
- Keep each sample small: the lines that show the concept, and no more.

## 5. You MUST NOT

- You MUST NOT write a check that matches anything, such as `.`, to get past the samples.
- You MUST NOT put a real password, key or token in the binding.
- You MUST NOT approve the binding, or edit lilcaddie’s record of approvals. A person approves it.
- You MUST NOT change any file except the binding and the adapter.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A concept can only be checked by running a program that is not installed. Name the program and stop: installing it is the person’s decision.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `.lilcaddie/standards/bindings/<framework>.json` exists and is valid.
- Every grep check passes its good samples and fails its bad ones.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

A person reads the binding next and approves it exactly as it stands. Its command checks run on their samples only after that.
