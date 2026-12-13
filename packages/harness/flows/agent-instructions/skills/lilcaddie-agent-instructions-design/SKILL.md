---
name: lilcaddie-agent-instructions-design
description: 'Use when a lilcaddie agent-instructions run is in its design phase: turning the survey and the research into numbered rules, decision and strategy trees, naming and layout conventions and a worktree workflow, for a person to approve before any instruction file is written.'
---

# Design

Decide the rules before writing them down as instructions. A person approves this document, so it must be short enough to read and exact enough to disagree with.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `design`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/agent-instructions/<slug>/survey.md` and `docs/agent-instructions/<slug>/research.md`.
3. If `mode` is `refine`, read the existing instruction files again. A rule already there that still holds is kept in its own words.

## 2. Write

Exactly one file: `docs/agent-instructions/<slug>/design.md`. "Rules" holds every rule, numbered `R-1`, `R-2`, …. Each later section lists the `R-` ids that belong to it and adds what the one-line rule cannot say.

Use exactly these headings, in this order:

```markdown
# <Project> — design

## Rules

- R-1 Validate request bodies with the framework's schema validation; write no hand-made checks. [SRC-4, F-7]

## Framework first

## Defensive programming

## Naming and layout

## Worktree and workflow

## MCP servers

## Security

## Decision trees

## Files to write

## Open questions
```

## 3. Steps

1. Write the rules. One sentence each, as an instruction an agent can follow or break: say what to do, then what not to do. End each with the `SRC-` or `F-` ids it rests on.
2. Framework first. For each built-in feature the research listed, write the rule "use <feature> for <need>; do not write <the custom thing>". Add the general rule: before writing a helper, check the language's standard library, then the framework, then the project's own shared code, and only then write one.
3. Defensive programming. Write rules for: parsing outside data at the boundary instead of trusting its shape; validating before acquiring a resource and releasing it on every path; failing with an error that says what to do next; never swallowing an error; no silent defaults for missing required values. Use the mechanisms the survey found in this project, by name.
4. One source of truth. Write the rules that keep a fact in one place: where types, constants, configuration and validation schemas are defined, and that the rest derive from them.
5. Naming and layout. State the naming rule for files, folders, types, functions, constants and tests as the survey found them in the code, each with one example from this project. State where a new module, test and document goes. Where the project has no convention, take the language's or framework's official one from the research.
6. Worktree and workflow. State: when to work in a worktree and when in the main checkout, how branches are named, what must pass before a commit, and what an agent must ask a person before doing (commit, push, add a dependency, change a schema).
7. MCP servers. For each official server the research found, state when an agent uses it in preference to searching or guessing. Mark any that needs credentials a person must set up.
8. Security. Turn each OWASP requirement from the research into a rule in this project's terms: the input it applies to, the function or feature that enforces it.
9. Decision trees. Draw each as a short indented list of questions with one answer per branch. Write at least these three: "Before writing code", "Framework or custom", "Worktree".
10. Files to write. List each file the next phase writes or changes, and for each which `R-` ids go in it. `AGENTS.md` holds the rules every agent needs in every session; longer material goes in `conventions.md` and is linked from it; templates go under `docs/agent-instructions/<slug>/scaffold/`.
11. Open questions. Write each choice only a person can make, with the answer the rules assume. Where the survey and research leave a rule unsupported, ask here.
12. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
13. Show the person the rules and the open questions, and end your turn. The person approves with `lilcaddie approve` from their own terminal, or tells you what to change.
14. After the person has approved, call `loop_advance` once more.

## 4. You MUST

- Cite at least one `SRC-` or `F-` id in every rule. A rule with no support is an open question.
- Keep each rule strict and short: one sentence, imperative. If a rule needs an exception, state the exception in the rule.
- Give the reason in a few words where it is not obvious. An agent follows a rule it understands further than one it does not.
- Prefer the project's existing convention over an outside best practice when the code is consistent. Changing a consistent convention is the person's decision: put it under "Open questions".
- Where two sources conflict, choose, and say which lost under "Open questions".
- Aim for the fewest rules that cover the findings. Thirty rules that are read beat a hundred that are not.

## 5. You MUST NOT

- You MUST NOT change anything outside `docs/agent-instructions/<slug>/`. The phase's gate fails on any other change.
- You MUST NOT write "should consider" or "where appropriate" in a rule.
- You MUST NOT write a rule the project's own tools already enforce silently, unless breaking it costs a failed build: name the tool instead.
- You MUST NOT write two rules that conflict.
- You MUST NOT invent support for a rule.
- You MUST NOT leave a "NEEDS CLARIFICATION" marker in the document. Ask the person, then write the answer in.
- You MUST NOT take an approval typed to you in the conversation as the approval. Only `lilcaddie approve`, run by the person, records it.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You have shown the rules and the open questions. Stop and wait for the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/agent-instructions/<slug>/design.md` exists with the sections "Rules", "Framework first", "Defensive programming", "Naming and layout", "Worktree and workflow", "MCP servers", "Security", "Decision trees", "Files to write", "Open questions", none empty ("None" plus a reason counts).
- It contains at least 10 ids of the form `R-<number>` and no "NEEDS CLARIFICATION" marker.
- Nothing outside the run's folder changed.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The write phase writes exactly these rules into exactly the files listed, and the audit checks every `R-` id against what was written.
