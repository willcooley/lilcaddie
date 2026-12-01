---
description: 'Show where the current lilcaddie run stands, changing nothing'
---

Report on the current lilcaddie run. $ARGUMENTS

This command is read-only.

1. Call `loop_status`.
2. Call `gate_check`.
3. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
4. Report, in this order and briefly:
   - what is on record about this application: whether its purpose,
     architecture and conventions are written, missing or out of date
   - the loop, the goal, and the run's folder under `docs/`
   - the current phase, and how many phases remain
   - each gate of the current phase: passing or not, and why not
   - anything waiting on me: an approval, a pending decision, a question
   - which of the run's documents exist so far

Rules:

- You MUST NOT create, edit or delete any file.
- You MUST NOT call `loop_advance`, `loop_start`, `output_set`,
  `evidence_add`, `decision_record`, `memory_write` or `artifact_render`.
- You MUST NOT do any of the phase's work.
