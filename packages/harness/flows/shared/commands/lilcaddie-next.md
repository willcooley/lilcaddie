---
description: 'Continue the current lilcaddie run: do the current phase and advance'
---

Continue the current lilcaddie run. $ARGUMENTS

Follow these steps exactly, in order.

1. Call `loop_status`.
2. If there is no run, or the run is completed, failed or aborted: STOP and
   tell me. Do NOT start a run.
3. If the run is escalated or paused: STOP. Tell me what it is waiting for.
   Do NOT try to continue it.
4. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
   Skip this step if you have already called it in this session.
5. If the status has a section "Why you are not done yet": that is your task.
   Fix exactly what it lists, and nothing else.
6. Load the skill the phase names. Follow that skill exactly.
7. Call `loop_advance`.
8. If the answer is "not yet", go to step 5. If the run moved to a new phase,
   go to step 1.

Rules:

- You MUST do one phase at a time, in the order lilcaddie gives.
- You MUST NOT edit a file that the current phase's skill does not tell you
  to write.
- You MUST take what the code does as the truth. A comment, a document or a
  note from an earlier session, `app_context` included, says what someone
  intended or believed: confirm it in the code before you rely on it.
- You MUST STOP after the phase I named, if I named one above.
- You MUST STOP when lilcaddie says a human is needed, or a skill says to stop
  and ask.
