---
name: lilcaddie-pr-sync-survey
description: 'Use when a lilcaddie pr-sync run is in its survey phase: reading a pull request as it stands (its review comments, its conflicts with the base branch, its checks) and writing each down before anything is changed.'
---

# Survey

Write down everything that stands between this pull request and a merge: what reviewers asked, what conflicts with the base branch, and which checks fail. Nothing is changed yet. The list is what every later phase answers to, and lilcaddie reads the open review threads itself to see that none was left off.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `survey`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
3. Run `gh pr view --json number,url,title,state,isDraft,baseRefName,headRefName,mergeable,reviewDecision`. It is the pull request of the branch checked out.
4. Read the review threads: `gh api graphql -F owner={owner} -F name={repo} -F number=<n> -F query=@".lilcaddie/gates/lib/pr-threads.graphql"`, with the number from the step before. A thread whose `isResolved` is false is open.
5. Read the rest of the conversation with `gh pr view --comments`: reviews that ask for changes, and comments that are not on a line of code.
6. Run `gh pr checks`.
7. Run `git fetch origin <base>`, then `git merge-tree --write-tree --name-only HEAD FETCH_HEAD`. It names the files that would conflict, and changes nothing.

## 2. Write

One output, `slug`, and exactly one file: `docs/pr-sync/<slug>/survey.md`.

## 3. Steps

1. Choose a slug: lower case, digits and hyphens, with the pull request’s number in it. Call `output_set` with key `slug`.
2. Write "The pull request" in `docs/pr-sync/<slug>/survey.md`: its number, address, title, base branch, and what it sets out to do, in two or three sentences from its description and its diff.
3. Write "Comments". Number each thing a reviewer asked for `C-1`, `C-2`, …: who asked, the file and line, the address of the comment exactly as the code host gives it, and what is asked, in your own words. One number for each open review thread. Add one for each request in a review or a general comment that no thread covers. Write "None" and say why if there are none.
4. Write "Conflicts": each file that conflicts with the base branch, and how far the branch is behind it. Write "None" and say how you checked if it merges cleanly.
5. Write "Checks": each check that fails or has not finished, with its address. Write "None" if all passed.
6. Call `loop_advance`.

## 4. You MUST

- Give every open review thread its own number and its address. The gate looks for each address in the file.
- Say what each comment asks for, not whether it is right. That is the investigation’s job.

## 5. You MUST NOT

- You MUST NOT change any source file, merge, or commit in this phase.
- You MUST NOT leave out a comment because it looks small, wrong or already done.
- You MUST NOT push, and you MUST NOT post, edit or resolve anything on the pull request. That waits for the person’s approval.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The branch checked out has no pull request, or it is merged or closed. Tell the person.
- The working tree has changes that are not committed. Tell the person: bringing the base in would mix with them.
- `gh` is not installed or not signed in. Tell the person; signing in is theirs.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/pr-sync/<slug>/survey.md` exists with "The pull request", "Comments", "Conflicts" and "Checks", none of them empty.
- The address of every open review thread on the pull request is in it. lilcaddie asks the code host.
- The `slug` output is set.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase brings the branch up to date with its base and resolves the conflicts.
