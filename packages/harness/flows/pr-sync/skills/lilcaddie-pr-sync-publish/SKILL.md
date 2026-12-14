---
name: lilcaddie-pr-sync-publish
description: 'Use when a lilcaddie pr-sync run is in its publish phase: showing a person how a pull request’s conflicts were resolved and what will be said to each reviewer, waiting for their approval, and only then pushing the branch and posting the replies.'
---

# Publish

Put the whole of it in front of the person, and send it out only once they approve. A push and a reply are read by other people and cannot be taken back; the person decides whether they go out, and in what words. lilcaddie then reads the pull request itself: the checks have to pass, the conflict has to be gone, and each thread has to hold an answer.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `publish`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/pr-sync/<slug>/sync.md` and `docs/pr-sync/<slug>/resolution.md`.

## 2. Write

Before approval: no file, unless the person asks for a reply to be reworded; then change it in `resolution.md`. After approval: the push, one reply on each comment, and a fix if a check fails.

## 3. Steps

1. Tell the person, for each conflict: the file, what each side wanted, and what the resolution keeps.
2. Tell the person, for each comment: who asked what, the verdict, what was changed and in which commit, and the exact reply that will be posted.
3. List the questions still waiting for them, and anything you are unsure of. Say what approval will do: the branch is pushed, without force, and each reply is posted as written. Nothing is merged and no thread is resolved.
4. Call `loop_advance` once. It answers that a human must approve: that is the answer to expect.
5. End your turn. The person approves with `lilcaddie approve` from their own terminal. Do nothing further until `loop_status` shows their approval.
6. After they have approved: run `git push`. If it is refused because the remote branch moved, stop: someone else pushed, and the work has to be brought together again.
7. Post each reply on its own thread, word for word from "Replies". For a review thread: `gh api repos/{owner}/{repo}/pulls/<n>/comments/<comment id>/replies -f body=<the reply>`, where the comment id is the number at the end of the comment’s address. For a general comment or a review: `gh pr comment <n> --body <the reply>`, naming whom it answers.
8. Call `loop_advance`. The gate waits up to 10 minutes for the checks.
9. If a check fails: read its log at the address the gate gives, fix the cause in the code, run the tests, push, and advance again.

## 4. You MUST

- Show every reply in full, as it will be posted, before asking for approval.
- Post the replies the person approved, unchanged.
- Answer every thread the survey listed, including those with the verdict `answer`.
- Report what happened, including what you did not check.

## 5. You MUST NOT

- You MUST NOT push, and you MUST NOT post, edit or resolve anything on the pull request, before the person has approved this phase.
- You MUST NOT force-push.
- You MUST NOT resolve a review thread. The reviewer who opened it decides whether it is settled.
- You MUST NOT merge, close or mark the pull request ready, or ask anyone for a review.
- You MUST NOT post anything the person did not approve. If a reply no longer fits, stop and ask.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You have shown the work and the person has not yet approved. Stop and wait.
- The push is refused.
- A check fails for a reason that is not in this pull request’s code: a broken runner, a secret that is missing, a test that fails on the base too. Tell the person.
- New review comments arrived after the survey. They are not part of this run. Tell the person; they start another run for them.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- A human has approved this phase.
- The pull request’s checks passed and it does not conflict with its base. lilcaddie asks the code host.
- Every review thread the survey listed is resolved, or its latest comment is yours.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase. Merging is the person’s.
