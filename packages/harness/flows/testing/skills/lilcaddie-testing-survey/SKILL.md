---
name: lilcaddie-testing-survey
description: 'Use when a lilcaddie testing run is in its survey phase: choosing the part of a test suite to improve and counting what is there, level by level, before any test is changed.'
---

# Survey

Decide which tests this run improves, and write down what is there now: how many tests at each level, how long they take, and what is already known to be wrong. Everything later is measured against this page, so it holds counts, not impressions.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `survey`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
3. Read the goal. Find with `map_search` the code it names, and the tests of that code.
4. Call `memory_recall` with "flaky test" and with the subject of the goal. An earlier session may have recorded a test that fails now and then.

## 2. Write

One output, `slug`, one file, `docs/testing/<slug>/survey.md`, and at least one evidence record of kind `inventory`.

Use exactly these headings, in this order:

```markdown
# <Part of the suite> — survey

## Scope

The tests this run improves, as folders or patterns, and the code they test. What is left out, and why.

## Commands

- The whole suite: `__TEST_COMMAND__` — 3 min 10 s.
- One file: `npx vitest run src/orders/list.test.ts`.
- In another order, if the runner can: `npx vitest run --sequence.shuffle`.

## Inventory

| Level       | Files | Tests | Time | Where they live                |
| ----------- | ----- | ----- | ---- | ------------------------------ |
| Unit        | 41    | 388   | 9 s  | beside the source, `*.test.ts` |
| Integration | 12    | 74    | 95 s | `test/integration/`            |
| End to end  | 9     | 61    | 86 s | `e2e/`                         |

## Shape today

What the counts say, in two or three sentences: where the time goes, and which level carries checks a lower one could.

## Known trouble

Tests people already distrust: skipped, marked to retry, commented out, or named in an issue or a note. One line each, with the file.
```

## 3. Steps

1. Choose a slug: lower case, digits and hyphens. Call `output_set` with key `slug`.
2. Write "Scope". If the goal names no part of the suite, take the whole suite when it runs in under ten minutes; otherwise take the part the goal is closest to and say what is left out.
3. Write "Commands": the command that runs the whole suite, how to run one file and one test, and how to run in a different or shuffled order if the test runner can. Run each once, so that what you write is known to work, and give the time the suite took.
4. Classify every test file in scope by what it really does, not by its folder or its name. A unit test runs one unit with nothing outside the process: no file, no network, no database, no clock. An integration test runs several real parts together or one part against something real: a database, the file system, another process. An end-to-end test runs the whole program the way a user or a caller reaches it.
5. Fill in "Inventory" from that, one row per level, with counts you counted.
6. Search the tests in scope for skip markers, retry settings, sleeps and commented-out tests. List each under "Known trouble" with its file. Write "None found" and what you searched for if there are none.
7. Write "Shape today".
8. Call `evidence_add` with kind `inventory`, a one-line summary of the counts, and in `data` the commands you ran and the real output the counts come from.
9. Call `loop_advance`.

## 4. You MUST

- Count. Every number on the page comes from a command you ran or a list you made in this session.
- Classify a test by what it touches when it runs. A file called `unit` that opens a database is an integration test.
- Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README, a document, a commit message, a name or a note from an earlier session tells you what someone intended, required or believed. Read it as a goal or a lead, and confirm it in the code before you rely on it.
- When a comment or a document disagrees with what the code does, the code is what happens. Write the disagreement down in the document this phase writes, naming both places. Do not decide alone which of the two is wrong.

## 5. You MUST NOT

- You MUST NOT change any file outside `docs/testing/<slug>/` in this phase: no test, no source, no configuration. lilcaddie checks this from git when you advance.
- You MUST NOT judge or fix anything here. This phase reports what exists.
- You MUST NOT estimate a count or a time.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- There are no tests in the part of the code the goal names. Say so: writing a first suite is a different piece of work.
- The test command does not run here, or needs a service, an account or a credential you do not have.
- The suite takes so long that five runs in a row are not practical. Say how long one run takes; the person narrows the scope or lowers the number of runs in the loop file.
- The gate says a file outside this run’s folder changed, and it is something the test command itself writes (a report, a coverage folder, a snapshot). Say which file: it belongs in `.gitignore`, and adding it is the person’s decision.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set.
- `docs/testing/<slug>/survey.md` exists with the sections "Scope", "Commands", "Inventory", "Shape today", "Known trouble", none of them empty.
- At least one evidence record of kind `inventory` was added in this phase.
- Nothing outside `docs/testing/` was changed.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase hunts for flaky tests inside this scope. The restructuring phase starts from the "Inventory" table and must end with a better one.
