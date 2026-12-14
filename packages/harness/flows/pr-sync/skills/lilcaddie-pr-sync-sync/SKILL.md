---
name: lilcaddie-pr-sync-sync
description: 'Use when a lilcaddie pr-sync run is in its sync phase: merging the base branch into a pull request’s branch and resolving each conflict from what both sides meant, with the tests passing afterwards.'
---

# Sync

Bring the branch up to date with its base, by a merge, and resolve what conflicts. A conflict means two people changed the same lines for two reasons; the resolution has to keep both reasons. lilcaddie reads git to see that the base is in and nothing is unresolved, and runs the tests itself.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `sync`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/pr-sync/<slug>/survey.md`: its "Conflicts" section says what to expect.
3. Run `git status`. The working tree must be clean before you merge.

## 2. Write

The merge, committed locally, and one file: `docs/pr-sync/<slug>/sync.md`.

## 3. Steps

1. Run `git fetch origin <base>`, then `git merge FETCH_HEAD`. If it says the branch is already up to date, go to the step that writes the file.
2. For each conflicted file, before you edit it: run `git log --merge -p -- <file>` to read the commits on both sides that touched it, and `git diff --merge` if you need the three versions. Write down, for yourself, what the branch changed there and why, and what the base changed there and why.
3. Resolve the file so that both changes hold. Where the base renamed, moved or deleted what the branch edits, carry the branch’s change to where the code now lives. Use `map_search` to find it.
4. Remove every conflict marker, `git add` the file, and when all are resolved commit the merge with the message git proposes.
5. Run the test command. Where a test fails, read why: a merge that has no textual conflict can still break behaviour. Fix it in a commit of its own.
6. Write `docs/pr-sync/<slug>/sync.md`. "What conflicted": each file, or "None" if the merge was clean or the branch was up to date. "How each was resolved": for each file, what each side wanted and what the resolution keeps of each; and anything the tests showed after the merge.
7. Call `loop_advance`.

## 4. You MUST

- Read both sides’ commits for every conflicted file before resolving it.
- Keep what both sides meant. If the two cannot both hold, stop and ask.
- Leave the full test command passing.

## 5. You MUST NOT

- You MUST NOT resolve a conflict by taking one side whole (`--ours`, `--theirs`, `-X ours`) unless you have read the other side and it is truly superseded; say so in `sync.md`.
- You MUST NOT rebase, amend a pushed commit or force-push. Reviewers have read the commits that are there.
- You MUST NOT delete, skip or weaken a test to make the suite pass after the merge.
- You MUST NOT work on the review comments yet.
- You MUST NOT push, and you MUST NOT post, edit or resolve anything on the pull request. That waits for the person’s approval.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The two sides of a conflict want things that cannot both be true. Tell the person what each wants; choosing is theirs.
- A conflict is in a generated file, a lock file or a migration, and you do not know the command that regenerates it. Ask.
- A test fails after the merge and the cause is in the base branch, not in this pull request. Tell the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The latest commit of the base branch is an ancestor of the branch. lilcaddie fetches the base and asks git.
- No file is unmerged, no merge is in progress, and no file changed in this phase holds conflict markers.
- `docs/pr-sync/<slug>/sync.md` has "What conflicted" and "How each was resolved", neither empty.
- The test command passes, run by lilcaddie.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase investigates each review comment against the code as it now stands.
