---
name: lilcaddie-pr-sync-investigate
description: 'Use when a lilcaddie pr-sync run is in its investigate phase: checking each review comment on a pull request against the code, and deciding with evidence whether it needs a fix, an answer, or the person’s decision.'
---

# Investigate

Find out, for each comment, what is true. A reviewer may be right, partly right, or missing something the code already does; a fix made without knowing which is a guess. This phase reads and runs code and changes none of it.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `investigate`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/pr-sync/<slug>/survey.md` and `docs/pr-sync/<slug>/sync.md`.
3. For each comment, open the file and line it is on, as they are after the merge. Use `map_search` and `map_refs` to find what calls the code and what it calls.

## 2. Write

Exactly one file: `docs/pr-sync/<slug>/investigation.md`.

## 3. Steps

1. Take the comments one at a time, in order. For each: say what the reviewer claims or asks; read the code and say what it does, with the file and line; where the claim is about behaviour, run the code or an existing test to see it. Do not reason about what you can run.
2. Reach one verdict for each: `fix` (the reviewer is right, or the request is reasonable and within this pull request), `answer` (the code is right as it is, or the request belongs elsewhere: say why, with the evidence), or `ask` (it is a matter of taste, scope or product that the person must decide).
3. For each `fix`, say what will change and where, and which test will show it.
4. Write "Findings" in `docs/pr-sync/<slug>/investigation.md`: one entry for each `C-<n>`, with the claim, what you found and how, the verdict, and the plan or the answer. Write "None" if the survey lists no comments.
5. Write "Questions": each thing the person must decide, with the options and what you would choose. Write "None" if there are none.
6. Call `loop_advance`.

## 4. You MUST

- Give every `C-<n>` from the survey an entry and one verdict.
- Show the evidence for a verdict of `answer`: the file and line, or the output of what you ran.
- Check whether the merge already settled a comment, and say so if it did.

## 5. You MUST NOT

- You MUST NOT change any source file in this phase.
- You MUST NOT agree with a comment to be agreeable, or dismiss one because the fix is large. Find out.
- You MUST NOT push, and you MUST NOT post, edit or resolve anything on the pull request. That waits for the person’s approval.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A comment cannot be understood from its text and the code. Put it under "Questions" with what is unclear.
- A comment asks for work far outside what this pull request sets out to do. Give it the verdict `ask`.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/pr-sync/<slug>/investigation.md` has "Findings" and "Questions", neither empty.
- Every `C-<n>` in the survey is named in it.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase makes the fixes and writes the reply for every comment.
