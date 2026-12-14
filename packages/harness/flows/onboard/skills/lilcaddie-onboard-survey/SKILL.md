---
name: lilcaddie-onboard-survey
description: 'Use when a lilcaddie onboard run is in its survey phase: reading the manifests, documents and central files of an application to establish what it is, before anything is written down about it.'
---

# Survey

Find out what this application is by reading it. Nothing is written down about it in this phase: you gather findings, each resting on files you read, so that what is written next is true.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `survey`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context`. Read all of it: the packages, the commands, what imports what, the files most others depend on, and any notes already on record.
3. Read every document it lists under "Read first", in full.

## 2. Write

No file. At least 5 evidence records of kind `survey`, one for each thing you establish.

## 3. Steps

1. For each package `app_context` lists, call `map_file` on its entry file. An entry under `dist`, `build` or `out` is a build output, which the map does not hold: use the source file it is built from, usually the file of the same name under `src`. Where a package names no entry, use its `src/index` file; a package that holds only configuration has none, and is skipped. Where the file only passes on what other files define, call `map_file` on the two or three of those that "the files most others depend on" lists, or that the file lists first.
2. Call `map_file` on each of "the files most others depend on". Open the ones whose purpose the outline does not make clear.
3. Establish what the application does and for whom. Record it: call `evidence_add` with kind `survey` and a summary that states the finding and names the files it rests on.
4. Establish how it is put together: the packages or layers, what each is responsible for, which way the dependencies point, where a request or command enters. Record it the same way.
5. Establish the conventions the code follows that a newcomer would break: naming, error handling, where tests live, what is generated and must not be edited by hand. Count a convention only when a document states it or you saw it in more than one file. Record it.
6. Establish how the work is built, tested and checked, and what must pass before work is called done. If the dependencies are already installed, you may run the test or verify command `app_context` lists, once, to learn whether it passes; what a build writes is not a change you made. Do not install anything to make it run: record "not run: dependencies are not installed" instead. Record what you found, and the command’s result if you ran it.
7. Establish what looks safe to change and is not. Record it. If you found nothing, record that, and where you looked. A document that says something the code no longer does belongs here too: record which document, and what the code does.
8. If notes are already on record, compare each with what you found. Record one more finding for each note that is wrong or out of date, saying what changed.
9. Call `loop_advance`.

## 4. You MUST

- Name, in every finding, at least one file path it rests on.
- Keep a finding to two or three sentences: what you established, and the files it rests on. Record more findings, not longer ones.
- Say "not established" for anything the repository does not answer. A gap is a finding.
- Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README or a document tells you what someone intended, required or believed. Read it as a lead, and confirm it in the code before you record it as a finding.
- Rest every finding about what the application does on a source file you opened, not on a document alone. A finding that only a document supports says so: "the README says …; not confirmed in the code".

## 5. You MUST NOT

- You MUST NOT create, edit or delete any file in this flow. It reads the repository and writes memory.
- You MUST NOT call `memory_write` in this phase. The next phase writes.
- You MUST NOT record a finding that no file you read supports.
- You MUST NOT take a document’s word over the code where they disagree. Record the disagreement.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- There is no manifest and no document, so nothing says what the application is.
- A document and the code disagree about something a later session would act on, and you cannot tell which is right.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- At least 5 evidence records of kind `survey` were recorded in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase writes the notes from your findings and from `app_context`. Anything you learned and did not record as a finding is lost.
