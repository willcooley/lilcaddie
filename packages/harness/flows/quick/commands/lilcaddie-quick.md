---
description: "Make a small change through lilcaddie's short flow: plan, build, check, approval"
---

Make this small change: $ARGUMENTS

Follow these steps exactly, in order.

1. Call `loop_status`.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal. Do NOT start another run. Do nothing else.
3. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
4. Call `loop_start` with `loop` set to `quick` and `goal` set to the
   change described above.
5. Read the phase that `loop_start` returns. Load the skill it names and
   follow that skill exactly.
6. When the skill says to, call `loop_advance`. Then repeat step 5 for the
   next phase.

Rules:

- You MUST use the skill named by the current phase.
- This flow is for a small change. lilcaddie measures it: more than
  10 files, or a dependency, migration, deployment, secret,
  `.lilcaddie/` or `.github/` file, and the gate stops the run. When that
  happens, STOP and tell me; I decide whether to start the full flow. You
  MUST NOT split or move the edit to get past the gate.
- You MUST NOT skip a phase, reorder phases, or do a later phase's work early.
- You MUST NOT work around a gate that answers "not yet". Fix what it lists.
- You MUST STOP and tell me where things stand when: lilcaddie says a human is
  needed; a skill says to stop and ask; or you need an answer from me.
