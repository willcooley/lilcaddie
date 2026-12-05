---
description: 'Improve a test suite: flaky tests, the testing pyramid, Arrange-Act-Assert, real-world scenarios and an adversarial review, through lilcaddie'
---

Start a lilcaddie testing run for: $ARGUMENTS

Follow these steps exactly, in order.

1. Call `loop_status`.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal. Do NOT start another run. Do nothing else.
3. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
4. Call `loop_start` with `loop` set to `testing` and `goal` set to
   the tests to improve above, as one sentence.
5. Read the phase that `loop_start` returns. Load the skill it names and
   follow that skill exactly.
6. When the skill says to, call `loop_advance`. Then repeat step 5 for the
   next phase.

Rules:

- You MUST use the skill named by the current phase. You MUST NOT work from
  memory of what a phase involves.
- You MUST NOT skip a phase, reorder phases, or do a later phase's work early.
- You MUST NOT work around a gate that answers "not yet". Fix what it lists.
- You MUST take what the code does as the truth. A comment, a document or a
  note from an earlier session, `app_context` included, says what someone
  intended or believed: confirm it in the code before you rely on it.
- You MUST STOP and tell me where things stand when: lilcaddie says a human is
  needed; a skill says to stop and ask; or you need an answer from me.
