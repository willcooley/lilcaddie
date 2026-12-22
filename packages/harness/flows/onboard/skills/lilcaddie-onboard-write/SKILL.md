---
name: lilcaddie-onboard-write
description: 'Use when a lilcaddie onboard run is in its write phase: recording what an application is for, how it is put together and how it is worked on, as memory every later session starts with.'
---

# Write

Write down what the survey established, as five notes. lilcaddie shows the first to every later session at its start, in any harness, and the rest whenever a session asks what this application is. They are read far more often than they are written: make each one true, specific and short.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `write`. If it is not, STOP: you are using the wrong skill.
2. Call `ledger_query` with kind `evidence.added` and read the findings the survey recorded.
3. Call `app_context` and read any notes already on record.

## 2. Write

No file. Five memories, each written with `memory_write` in the `repo` scope (the default), under exactly these keys: `app-purpose`, `app-architecture`, `app-conventions`, `app-workflow`, `app-pitfalls`.

## 3. Steps

1. Write `app-purpose` (kind `fact`): what the application does and for whom, in two to four sentences. What it is, not how it works.
2. Write `app-architecture` (kind `fact`): the packages or layers, what each is responsible for, which way the dependencies point, and where a request or command enters. Name the directories.
3. Write `app-conventions` (kind `preference`): the rules the code follows that a newcomer would break. Name the document that states each one, where one does.
4. Write `app-workflow` (kind `fact`): the exact commands that build, test and check the work, what must pass before work is called done, and anything a person must be asked first.
5. Write `app-pitfalls` (kind `warning`): what looks safe to change and is not, and why, and which documents the survey found out of date. If the survey found none, say so and say where it looked.
6. Call `loop_advance`.

## 4. You MUST

- Write all five in this run, even where a note is already on record and still right. Writing under the same key replaces the old one, once you have read it: recall it with `memory_recall` and set `replaces` to its id, or the write is refused. The gate counts only what this run wrote.
- Make each note stand alone: a reader has that note and nothing else.
- Name paths, commands and documents exactly, so a reader can open or run them.
- Keep each note under 1,800 characters. Where it does not fit, keep what a newcomer would break first, and name the document that holds the rest.
- Write "not established" for anything the survey could not find out. Never fill a gap with a guess.
- Write as fact only what the survey confirmed in the code. Write what a document or a comment says and the code does not do as an intention, marked as one: "README.md says X; the code does Y (path)".

## 5. You MUST NOT

- You MUST NOT create, edit or delete any file in this flow. It reads the repository and writes memory.
- You MUST NOT state anything the survey did not record a finding for.
- You MUST NOT copy a README’s sales language. Say what the code does.
- You MUST NOT put a secret, a credential or a person’s contact details in a note.
- You MUST NOT write about the task in hand. A note is about the application.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- Two findings contradict each other and you cannot tell which is true.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- Each of `app-purpose`, `app-architecture`, `app-conventions`, `app-workflow`, `app-pitfalls` is an active memory in the `repo` scope.
- Each was written during this run, and is at least 80 characters long.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Every later session is shown `app-purpose` when it starts, and reads the rest through `app_context`. Nothing else you know about this application survives.
