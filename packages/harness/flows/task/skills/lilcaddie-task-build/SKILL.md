---
name: lilcaddie-task-build
description: 'Use when a lilcaddie task run is in its build phase: building planned work units against tests that already exist, within the size a task is allowed, delegating each unit to a subagent where the harness has them.'
---

# Build

Make the failing tests pass, one work unit at a time. Each unit owns its files, so units can be built by separate workers without overlapping.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `build`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/tasks/<slug>/spec.md` and `docs/tasks/<slug>/plan.md`, and the tests the `tests` phase wrote.
3. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.
4. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

The code of the change. Ticks in `docs/tasks/<slug>/plan.md`. And one output: `summary`.

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Read the rows under "Findings" in `docs/tasks/<slug>/review.md`. Do every unticked task in `plan.md` that names an `R-` id, inside the unit that owns each file, and tick it only when it is done. A gate checks that `plan.md` names every `R-` id in `review.md`. Tests are still protected here: a missing or wrong test was dealt with in an earlier phase of this return visit. Then carry on with the steps below.
2. BACK FROM CHECK. If the `review_verdict` output is `approve` and every task in `plan.md` is ticked, the run came back from the `check` phase, and step 1 does not apply: the review approved the work, and then a scanner, the integration tests or a tool found a problem that no task names. Run the commands the `check` phase runs, which that phase's skill lists under "Read first", and read what each one reports. Fix exactly that, in the files the plan's units own, even though no task names it. You still MUST NOT change a test, and if the fix needs a file that no unit owns, STOP (section 6). Then carry on with the steps below. The review is made again on what you changed.
3. List the work units in `plan.md` that still have unticked tasks, with each unit's `Files:` and `Depends on:`.
4. Decide how you will work. If your harness gives you a way to start subagents (for example an Agent or Task tool), you MUST use Mode A. If it does not, use Mode B.
5. MODE A, delegated. Take every unit whose dependencies are all finished. Start ONE subagent per unit, at the same time. Give each subagent the brief in "The subagent brief" below, filled in for its unit, and nothing less.
6. MODE A, continued. When a subagent finishes: list the files that changed. If it changed any file that is not in its unit's `Files:`, undo those changes and send that unit back. Then run the tests that cover the unit and read the output.
7. MODE B, alone. Take the first unit with unticked tasks. Do its tasks in order, changing ONLY the files in its `Files:`. Run the tests that cover it and read the output.
8. For each task whose work is done and whose tests you have seen pass, tick it: change `- [ ]` to `- [x]` on that one line. Only YOU tick tasks; a subagent never does.
9. Repeat from step 5 (Mode A) or step 7 (Mode B) until no task is unticked.
10. Run the whole test command, not only the tests of each unit, and read the output.
11. Call `output_set` with key `summary` and one sentence saying what was built.
12. Call `loop_advance`.

## 4. You MUST

- Finish every unit a unit depends on before starting it.
- Start units that do not depend on each other at the same time, when you have subagents.
- Check every unit's changed files against its `Files:` line before ticking anything.
- Build what the plan says.
- Follow the conventions of the code around each file you change.
- Record any choice the plan did not make, with `decision_record`.
- Hold every line written in this phase, by you or by a subagent, to "Rules for the code" in the subagent brief below. In Mode B they apply to you as written.

## 5. You MUST NOT

- You MUST NOT let two workers change the same file. One file, one unit, one worker.
- You MUST NOT change a file that no unit owns. If the work needs one, STOP (section 6).
- You MUST NOT give a subagent more than one unit, or a unit to more than one subagent.
- You MUST NOT add, change, rename or delete any test file. They are protected in this phase, and any change to them fails the gate.
- You MUST NOT tick a task you have not checked, or whose tests you have not seen pass.
- You MUST NOT accept a subagent's report as proof. Read the diff and run the tests yourself.
- You MUST NOT do work no task asks for: no refactoring, no clean-up, no unrelated changes. The one exception is the BACK FROM CHECK step: what the `check` phase found is fixed though no task names it.
- You MUST NOT make a test pass by special-casing its inputs.
- You MUST NOT add a dependency. Work that needs one has outgrown this flow (section 6).
- You MUST NOT edit `spec.md`, or the `Files:` and `Depends on:` lines of `plan.md`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A unit needs to change a file owned by another unit, or by no unit. The plan is wrong: say which file and which units. Do not change it.
- A test is wrong. Say which test and why. Do not edit it and do not bend the code to satisfy it. Then call `loop_advance`: after repeated failures the run returns to an earlier phase, and `loop_status` says which.
- If the work turns out to need more than 25 files, or a dependency manifest, a lockfile, a migration, a deployment file, a secret file or a file under `.lilcaddie/` or `.github/`: STOP. Tell the person it has outgrown the task flow. They end this run and start `feature` or `bug`. You MUST NOT split the edit or move it to get past the gate.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/tasks/<slug>/plan.md` still isolates the work: every task is in a unit and no file is owned by two units.
- It contains at least one task line, and every task line is ticked.
- No test file was added, changed or removed since the phase began.
- The `summary` output is set.
- The run changed at most 25 files since it began, the documents in `docs/tasks/<slug>/` not counted, and none of them is a dependency manifest, a lockfile, a migration, a deployment file, a secret file or a file under `.lilcaddie/` or `.github/`.
- The project's test command exits with code 0, without timing out.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase has a session that did not write the change review it against the spec.

### The subagent brief

Give each subagent exactly this, with the parts in angle brackets filled in:

```text
You are building ONE work unit of a larger change. Other workers are building
other units at the same time, in other files.

Your unit: <U-n and its name>
You may create or change ONLY these files: <the unit's Files: list>
Your tasks, in order:
<the unit's task lines, copied exactly>

The acceptance criteria these serve:
<the text of each AC the tasks name, copied from spec.md>

Read before you start: docs/tasks/<slug>/spec.md and the tests written
for those criteria.

Rules:
- You MUST NOT create, change or delete any file outside the list above.
- You MUST NOT change any test file. The tests are fixed; make them pass.
- You MUST NOT edit plan.md or any file under docs/tasks/ or .lilcaddie/.
- You MUST NOT call loop_advance, output_set, or any other lilcaddie tool.
- You MUST NOT do anything your tasks do not ask for.
- If you cannot finish without touching another file, STOP and say which
  file and why. Do not touch it.

Rules for the code:
- Before writing a new function, type or constant, search the code for one
  that exists: once by the name you would give it, once by the main word for
  what it does. If one does the job, call it. If one nearly does and its
  file is yours to change, change it there and keep its callers working. If
  its file is not yours, STOP and say so.
- Before you call, change or imitate existing code, read its body, and run
  it where you can. You MUST NOT rely on its comment, its name, its
  documentation or its declared type alone to know what it does. Where one
  of those disagrees with the body, the body is what happens: say so in your
  report, and change neither to match the other unless a task asks for it.
- When you change what code does, correct every comment and document in your
  files that describes the old behaviour, in the same task. Name in your
  report any such text in a file that is not yours.
- You MUST NOT copy a block of existing code to a new place and edit the
  copy. You MUST NOT write the same rule, format, limit or message text in
  two places: define it once and refer to it.
- Check every value that comes from outside the process (a request, a file,
  an environment variable, stored data, the output of another program or of
  a model) at the point where it enters: its type, its size, its range, its
  allowed values. Refuse what fails, saying what was expected. Code after
  that point relies on the checked value and does not check it again.
- On every failure path: stop the operation, undo or leave untouched
  whatever was half-written, release what was opened (a file, a connection,
  a lock, a timer), and refuse. Tell the caller what failed and what to do
  next, with no stack trace, secret or internal path in the message.
- You MUST NOT catch an error and carry on, and you MUST NOT return an empty
  or made-up result in place of a failure.
- You MUST NOT build a database query, a shell command, a file path, a web
  address, HTML or a template by joining text with a value from outside.
  Pass the value through the parameter, argument list or encoding that the
  library provides. Resolve a file path and confirm it is still inside the
  folder it belongs to.
- In every entry point you add or change that a caller you do not control
  can reach, decide before any stored data is read or changed whether THIS
  caller may act on THIS record. Being signed in is not enough.
- Where two callers can act on the same stored record at the same moment,
  make the read and the write that depends on it one step: one transaction,
  one lock, or one conditional write. You MUST NOT read a value, decide, and
  write in separate steps.
- You MUST NOT write a secret, key, token or password into code, a test,
  test data, a log line or an error message. Give every new setting its safe
  value by default: off, denied, private, the shortest lifetime.
- You MUST NOT call a database, a file, the network or another program once
  per item inside a loop when one call can carry the whole batch. You MUST
  NOT load a whole file, table or response into memory when a caller or the
  data controls its size: read it in pages or as a stream, up to a stated
  limit.
- Give every wait on something outside the process a time limit, and every
  retry a maximum count.
- You MUST NOT make code harder to read in order to make it faster, unless
  you measured in this session, with repeated runs, that it is the slow
  part. Report the measurement.
- Use the code of another folder or package only through the entry file it
  exposes. You MUST NOT import one of its inner files, and you MUST NOT
  import from a folder or package that sits above yours. Export from your
  own files only what another file uses.
- When you write a second implementation of an interface that exists, or
  change a function others call, it MUST accept every input the original
  accepts, return the same kinds of result, and fail only in ways its
  callers already handle. If it cannot, STOP and say so.
- Name each new thing with the words the acceptance criteria and the
  neighbouring code already use for it. One thing, one name, everywhere.
- Give every number or text with a meaning (a limit, a time, a status, a
  key) one named definition. You MUST NOT write it bare in the middle of the
  code.
- Leave nothing behind that your own change made unused or temporary: no
  debugging output, no commented-out code, no unused import, function,
  setting or file.
- Write a comment only for what the code cannot say for itself: why it is
  done this way, a constraint that cannot be seen from here, a consequence a
  reader would not expect. Keep it to a line or two. Where the rules of the
  repository require a documentation comment on something exported, write
  that and no more.
- You MUST NOT write a comment that repeats what the code beside it does,
  that tells the story of your change ("added", "fixed", "now uses", "as
  requested"), or that refers to a task id, a document of this run or this
  conversation. You MUST NOT restate in a comment what a name or a type
  already says.
- When a task creates a new package, module or project folder, copy the
  layout of the nearest existing one (manifest, scripts, shared
  configuration, entry file, README, first test) and connect it to the
  build, test and lint commands in the same task. You MUST NOT write a
  skeleton or a configuration file from memory when a neighbour or an
  official generator exists.

When you finish, report: each task and whether it is done, every file you
changed, the test command you ran, and its exact result.
```
