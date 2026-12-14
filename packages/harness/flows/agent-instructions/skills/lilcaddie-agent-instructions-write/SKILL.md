---
name: lilcaddie-agent-instructions-write
description: "Use when a lilcaddie agent-instructions run is in its write phase: writing the approved rules into the project's agent instruction files, a conventions document, decision trees and scaffolding templates, without changing any source code."
---

# Write

Write what the design decided into the files agents read. The design was approved by a person; this phase adds no rule and drops none.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `write`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/agent-instructions/<slug>/design.md`. Its "Files to write" section is the list of what to write.
3. If `docs/agent-instructions/<slug>/audit.md` exists, the audit sent the work back. Read its "Findings" and fix each one first; change nothing a finding does not name. Then write `docs/agent-instructions/<slug>/rework.md`: one line for every `A-` id in `audit.md`, saying what you changed for it and in which file, or why nothing was changed.
4. Read each instruction file you are about to change, in full.

## 2. Write

The instruction files `design.md` lists, of which `AGENTS.md` is always one; `docs/agent-instructions/<slug>/conventions.md`, with every `R-` rule and its id; `docs/agent-instructions/<slug>/decision-trees.md`, with the headings "Before writing code", "Framework or custom", "Worktree"; templates under `docs/agent-instructions/<slug>/scaffold/`; `docs/agent-instructions/<slug>/rework.md` when the audit sent the work back; and the `summary` output. Only these paths may change: `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `.editorconfig` and `docs/**`.

## 3. Steps

1. Write `conventions.md`. One section per section of the design; under each, every rule with its `R-` id, the reason in a few words, and where to see it done in this project's code. Where the design says how examples are given, follow the design.
2. Write `decision-trees.md`. Copy each tree from the design as an indented list of questions; each branch ends in one action or one `R-` id.
3. Write or refine `AGENTS.md`. Keep it to what every agent needs in every session: one paragraph saying what the project is; the commands, exactly as `app_context` lists them; the rules an agent may not break, each one line with its `R-` id; what to ask a person first; the layout; and a link to `conventions.md` and `decision-trees.md` for the rest.
4. When refining, keep every existing rule that the design did not replace, in its own words and place. Remove a line only where the design says so.
5. Write the other instruction files the design lists. Where a harness reads its own file, make it point to `AGENTS.md` and add only what is particular to that harness.
6. Write the scaffolding templates: for each kind of file the design names a place and a naming rule for (a module, a test, a document), one template under `scaffold/` showing the name, the place and the skeleton.
7. Format what you wrote with the project's formatter, if `app_context` lists one.
8. Run `__VERIFY_COMMAND__` yourself, alone, and wait for it to end before you end your turn or advance: the gate runs the same command, and two runs at once can fail each other.
9. If it fails on something you wrote, fix what you wrote. If it fails on something you did not touch, STOP and tell the user.
10. Call `output_set` with `summary`: one sentence saying which files were written.
11. Call `loop_advance`.

## 4. You MUST

- Write only what `design.md` holds. A rule you think is missing goes to the user as a question, not into a file.
- State each rule once. Other places link to it.
- Write imperative and exact rules: "Parse request bodies with `parseBody`", not "prefer to validate input where possible".
- Take every example from real code in this project, with its path.
- Keep `AGENTS.md` short enough to be read at the start of every session; move detail to `conventions.md`.

## 5. You MUST NOT

- You MUST NOT change a source file, a test or a configuration file. A change outside the allowed paths fails the phase.
- You MUST NOT copy the rules into two instruction files.
- You MUST NOT invent an example.
- You MUST NOT write emphasis in capitals except where breaking the rule destroys work or data.
- You MUST NOT weaken, skip or delete a check, a test or a lint rule to make `__VERIFY_COMMAND__` pass.
- You MUST NOT edit generated files, or another harness's own folder.
- You MUST NOT change `design.md`, `research.md`, `survey.md` or `audit.md`. A person approved the design, and the gate fails if any of them changes in this phase. Where a gate tells you to change `design.md`, cover the rule in `conventions.md` instead.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A rule in `design.md` cannot be written as approved, or a finding can only be met by changing `design.md`: the design is the person's to change.
- `design.md` lists a file outside the paths this phase may change.
- An existing instruction and an approved rule contradict each other and the design does not say which wins.
- `__VERIFY_COMMAND__` fails on something this run did not touch.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `AGENTS.md` exists.
- `docs/agent-instructions/<slug>/decision-trees.md` has the sections "Before writing code", "Framework or custom", "Worktree", none empty.
- Every `R-` id in `design.md` appears in `docs/agent-instructions/<slug>/conventions.md`.
- `__VERIFY_COMMAND__` exits 0.
- `design.md`, `research.md`, `survey.md` and `audit.md` are as they were when the phase began.
- When the audit sent the work back: every `A-` id in `audit.md` appears in `rework.md`.
- Only the allowed paths changed, and `summary` is set.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The audit reads these files against the design without changing them. If it finds a problem, the run comes back to this phase with `audit.md` saying what to fix, and a gate then checks that `rework.md` answers each finding by its id.
