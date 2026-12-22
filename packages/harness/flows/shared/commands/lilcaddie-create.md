---
description: 'Create a loop of your own: answer a few questions, agree the design, and get its phases, gates, skills and start command written'
---

Help me create a lilcaddie loop of my own. $ARGUMENTS

A loop is a way of working, written as phases in order. Each phase ends at
gates that lilcaddie checks itself, so a phase is finished when its gates pass
and not when someone says so. You will ask me how I want to work, propose a
loop, and write it only after I agree.

Follow these steps exactly, in order.

1. Call `loop_status`.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal, and that a loop is created between runs. Do
   nothing else.
3. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
   The commands it lists are the ones your gates will run.
4. Read `.lilcaddie/schema/loop.schema.json`, and up to three of the loops in
   `.lilcaddie/loops/` as examples: between them they show more kinds of gate
   than one does. If the schema file is missing, STOP and tell me to run
   `lilcaddie schema --write`.
5. Ask me these questions, all at once. Leave one out only if what I wrote
   above answers it in full. Then STOP and wait for my answers.
   - What kind of work is this loop for? One sentence.
   - What are the stages, in order, from start to finished?
   - For each stage: what must be true before the next one begins?
   - Is there anything that must not be changed during a stage? For example,
     the tests while the code is being written.
   - When a stage's check fails, does the work stay there, or go back to an
     earlier stage?
   - Does a person approve anything before the work counts as finished?
6. Propose the loop. Show one table with a row for each phase: its id, what
   is done in it, each exit gate in plain words, and where a failure sends
   the work. Under the table give the loop's name and every file you will
   write. STOP and wait for me to agree or to correct it.
7. After I agree, write `.lilcaddie/loops/<name>.json`. Its first property is
   `"$schema": "../schema/loop.schema.json"`. Give every phase an `id`, a
   `title`, its `gates`, and `instructions` that say what to do. Where a gate
   counts records, the instructions also say to record them with
   `evidence_add` and the gate's kind; where an output is declared, to set
   it with `output_set`. Do not ask for a record that nothing checks.
8. For each phase whose work needs more than its instructions can say, write
   `.lilcaddie/skills/<name>-<phase>/SKILL.md` and name it in the phase as
   `"skill": "<name>-<phase>"`. The file starts with front matter holding
   `name` and a `description` of the form "Use when a lilcaddie <name> run is
   in its <phase> phase: …", and then says how to do the phase well, what
   good looks like, and what to hand to the next phase. A loop needs no
   skills at all when its instructions are enough.
9. Write `.lilcaddie/commands/<name>.md`, the command that starts the loop,
   with the content below. Put the loop's name where it says <name>, and a
   few words for what a run is given where it says <what>, such as "the
   release to cut". Where it says <ARGUMENTS>, write a dollar sign followed
   by the word ARGUMENTS, with nothing between: the harness puts what I type
   after the command there.

   ```markdown
   ---
   description: 'Start a <name> run through lilcaddie'
   ---

   Start a lilcaddie <name> run for: <ARGUMENTS>

   Follow these steps exactly, in order.

   1. Call `loop_status`.
   2. If it shows a run that is active, paused or escalated: STOP. Tell me
      the run's loop, phase and goal. Do NOT start another run.
   3. Call `app_context`. It says what this application is and how it is
      built and tested.
   4. Call `loop_start` with `loop` set to `<name>` and `goal` set to <what>
      above, as one sentence.
   5. Do what the phase's instructions say. If the phase names a skill, load
      it and follow it exactly.
   6. Call `loop_advance`. If it answers "not yet", fix exactly what it
      lists and call it again. If the run moved to a new phase, go to step 5.
   7. STOP and tell me where things stand when lilcaddie says a human is
      needed, or when you need an answer from me.
   ```

10. Call `loop_status`. A status means every definition in the project
    loaded, the new loop included. A file that does not load makes it answer
    with an error that names the file: fix exactly what the error says and
    call it again, until it answers with a status.
11. Tell me: each file you wrote; that `lilcaddie validate` checks the whole
    project and `lilcaddie sync` writes the new skills and command out for my
    harness, both run from my terminal; that `lilcaddie trust`, which only I
    run, accepts the new definitions, and until then no gate is judged; and
    how to start the loop:
    `lilcaddie start <name> --goal "<goal>"`, or `/<name> <goal>` after the
    sync.

Choosing a gate. Use the first row that can check what I said must be true.
The values shown are examples:

| To require                                   | Gate                                                                                   |
| -------------------------------------------- | -------------------------------------------------------------------------------------- |
| A command passes: tests, lint, a build       | `{"type": "command", "run": "npm test"}`                                               |
| A file exists                                | `{"type": "file", "path": "docs/plan.md"}`                                             |
| A file is gone                               | `{"type": "file", "path": "TODO.md", "absent": true}`                                  |
| Text is in a file                            | `{"type": "grep", "path": "docs/plan.md", "pattern": "^## Risks"}`                     |
| lilcaddie ran a command itself and it passed | `{"type": "evidence", "kind": "test-run", "observed": true, "commands": ["npm test"]}` |
| Something was recorded as done               | `{"type": "evidence", "kind": "review"}`                                               |
| A person approved                            | `{"type": "approval"}`                                                                 |

What the table leaves out:

- An `evidence` gate with `observed` must name its `commands`: they are the
  only commands lilcaddie will run for the phase, and the agent doing the work
  cannot ask for any other. Use a command `app_context` lists or one that I
  gave you, as for a `command` gate.

- A `command` gate is stopped after ten minutes. For a full build or a whole
  test suite give it longer, for example `"timeoutMs": 1200000`. An hour is
  the most.
- A `grep` pattern is tried on each line by itself, so `^` is the start of a
  line. A file that is not there has no line that matches, so a `grep` gate
  needs no `file` gate beside it.
- To keep files from changing during a phase, list them in the phase's
  `protect`, for example `"protect": ["tests/**"]`. That is checked by a gate
  lilcaddie adds itself; do not write one for it.
- To require a verdict or a value, declare it in the phase's `outputs`, for
  example `"outputs": {"verdict": {"enum": ["approve", "changes"]}}`. A
  declared output must be set before the phase can pass, so it needs no gate
  of its own; an `output` gate for it is refused as a duplicate.
- A gate that is already in `.lilcaddie/gates/` can be used as
  `{"type": "custom", "name": "<its file name without .mjs>"}`. Read the file
  first: its comment says which `options` it takes.
- When a phase's gates fail, the work is tried again in the same phase three
  times, and then lilcaddie stops and asks a person. That is what happens
  unless the phase says otherwise, and it is what to put in the proposal for
  a stage I gave no answer for. To send failed work back instead, give the
  phase `"onFail": {"retry": 1, "then": {"goto": "<phase id>"}}`: `retry` is
  how many more tries it gets in the same phase first. The `goto` names this
  phase or an earlier one: a loop that sends failed work on to a later phase
  is refused when it is read, because that phase would start on work that
  failed.

Rules:

- You MUST NOT write any file before I agree to the proposal in step 6.
- You MUST give every phase at least one gate or one declared output.
- You MUST NOT rely on the agent's word (an `evidence` gate without
  `observed`, or an output) where a `command`, `file` or `grep` gate could
  check the same thing.
- You MUST NOT invent a command. A `command` gate runs one that
  `app_context` lists or one that I gave you.
- You MUST use lower case letters, digits and hyphens, starting with a
  letter, for the loop's name and every phase id.
- You MUST NOT use the name of a loop, skill or command that already exists
  under `.lilcaddie/`, and you MUST NOT edit or delete any file that is already
  there.
- You MUST NOT add a phase I did not describe. If I described more than
  seven stages, say so and ask which belong together.
- You MUST NOT write a gate of your own in `.lilcaddie/gates/`. If nothing in
  the table can check a stage, say so in the proposal and ask me.
- You MUST NOT start a run of the new loop. That is mine to do.
