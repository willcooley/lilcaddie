---
name: lilcaddie-pr-sync-fix
description: 'Use when a lilcaddie pr-sync run is in its fix phase: making the fixes a pull request’s review comments call for, each with a test, and drafting the reply to every comment.'
---

# Fix

Make what the investigation settled on, and write what will be said to each reviewer. Nothing leaves this machine yet: the person reads the fixes and the replies first.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `fix`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/pr-sync/<slug>/investigation.md`.
3. If the person has answered any of its "Questions", take their answers as the verdicts.

## 2. Write

The fixes and their tests, committed locally, and one file: `docs/pr-sync/<slug>/resolution.md`.

## 3. Steps

1. For each comment with the verdict `fix`: where behaviour changes, write a test that fails without the fix and see it fail. Make the fix. See the test pass.
2. Commit each fix on its own, naming its `C-<n>` in the message, so a reviewer can read one commit against one comment.
3. Run the whole test command.
4. Write "Resolutions" in `docs/pr-sync/<slug>/resolution.md`: for each `C-<n>`, its verdict, what was changed and in which commit, and the test that shows it; or, for `answer`, the reason. A question the person has not answered stays `ask`, with what is waiting.
5. Write "Replies": for each `C-<n>`, the address of the comment and the exact reply to post. Say what was changed and where, or why nothing was. Keep it short, plain and about the code. Write "None" if there are no comments.
6. Call `loop_advance`.

## 4. You MUST

- Give every `C-<n>` a resolution and a reply.
- Keep each fix to what its comment asks. Anything else you noticed goes in the report to the person.
- Leave every existing test passing.

## 5. You MUST NOT

- You MUST NOT say in a reply that something was done which was not, or was tested which was not.
- You MUST NOT delete, skip or weaken a test.
- You MUST NOT rebase, amend a pushed commit or force-push. Reviewers have read the commits that are there.
- You MUST NOT push, and you MUST NOT post, edit or resolve anything on the pull request. That waits for the person’s approval.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A fix turns out larger or riskier than the investigation said. Tell the person before making it.
- Two reviewers ask for opposite things. Tell the person; choosing is theirs.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The test command passes, run by lilcaddie.
- `docs/pr-sync/<slug>/resolution.md` has "Resolutions" and "Replies", neither empty, and names every `C-<n>` in the survey.
- The base branch is still merged in, with nothing unresolved.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The last phase shows the person the whole of it, waits for their approval, and only then pushes and posts.
