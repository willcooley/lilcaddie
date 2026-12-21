---
name: lilcaddie-quick-plan
description: 'Use when a lilcaddie quick run is in its plan phase: writing one page that says what a small change is, why, and how it will be known to be done, before any code is touched.'
---

# Plan

Write down, on one page, what this change is and how anyone will know it is done. It is the whole of the paperwork in this flow, so it has to be exact: the tests are written against it and the person approves against it.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `plan`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
3. Find the code the change touches with `map_search` and `map_file`, and read it.

## 2. Write

One output, `slug`, and exactly one file: `docs/changes/<slug>/change.md`.

## 3. Steps

1. Choose a slug: lower case, digits and hyphens. Call `output_set` with key `slug`.
2. Write `docs/changes/<slug>/change.md` with these four sections, each under a `##` heading: "What changes" (the behaviour, and the files you expect to touch), "Why" (who needs it, in a sentence or two), "Done when" (acceptance criteria numbered `AC-1`, `AC-2`, …, each something a test can check), "Capabilities".
3. Under "Capabilities", list each capability the work has, one tag to a bullet: `handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`, `parses-user-input`, or a tag of the project’s own pack. `standards_explain` says what a tag means. Write `- none` when it has none. The tags pull in the rule packs from published standards that the work is checked against; a tag left out is found by a scan of the code and fails the gate.
4. Call `loop_advance`.

## 4. You MUST

- Name the files you expect to change. If you cannot yet, read more code first.
- Write each acceptance criterion so that a test can pass or fail on it.

## 5. You MUST NOT

- You MUST NOT change any source file in this phase.
- You MUST NOT write a criterion nobody could check ("works well", "is clean").
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The goal is not specific enough to write acceptance criteria for. Ask the person what done looks like.
- If the work turns out to need more than 10 files, or a dependency, a migration, a deployment file, a secret or anything under `.lilcaddie/` or `.github/`: STOP. Tell the person it has outgrown the quick flow. They end this run and start `feature` or `bug`. You MUST NOT split the edit or move it to get past the gate.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/changes/<slug>/change.md` exists with "What changes", "Why" and "Done when", none of them empty.
- It has at least one numbered `AC-<n>` item.
- It has a "Capabilities" section listing one tag to a bullet, or `- none`.
- The `slug` output is set.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase makes the change and its tests, working from this page.
