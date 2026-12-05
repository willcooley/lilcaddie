---
description: "See a pull request through lilcaddie's pr-sync flow: merge the base in, resolve conflicts, investigate and answer review comments"
---

Bring this pull request up to date and deal with its review: $ARGUMENTS

If nothing is named above, it is the pull request of the branch checked out.

Follow these steps exactly, in order.

1. Call `loop_status`.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal. Do NOT start another run. Do nothing else.
3. Run `gh pr view --json number,url,headRefName,state`, adding the number
   or address named above if there is one. If it fails, or the pull request
   is not open: STOP and tell me what it said.
4. Run `git branch --show-current` and `git status --porcelain`. If the
   branch is not the pull request's `headRefName`, or the working tree has
   changes that are not committed: STOP and tell me. Checking out the branch
   and putting my changes aside are mine to do.
5. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
6. Call `loop_start` with `loop` set to `pr-sync` and `goal` set to "Bring
   pull request <number> up to date and answer its review", with the number
   from step 3.
7. Read the phase that `loop_start` returns. Load the skill it names and
   follow that skill exactly.
8. When the skill says to, call `loop_advance`. Then repeat step 7 for the
   next phase.

Rules:

- You MUST use the skill named by the current phase.
- Until I have approved, everything stays on this machine. You MUST NOT
  push, and you MUST NOT post, edit or resolve anything on the pull request.
- You MUST NOT rebase or force-push, at any point. The base branch is merged
  in.
- You MUST NOT merge or close the pull request. That is mine.
- You MUST NOT skip a phase, reorder phases, or do a later phase's work early.
- You MUST NOT work around a gate that answers "not yet". Fix what it lists.
- You MUST STOP and tell me where things stand when: lilcaddie says a human is
  needed; a skill says to stop and ask; or you need an answer from me.
