---
description: 'Check a user interface by eye: take screenshots of it, hold each to the rules of good interface design, and report what breaks them'
---

Review how this looks and behaves on screen: $ARGUMENTS

Follow these steps exactly, in order.

1. Call `loop_status`. A run is not needed. If one is active, this review is
   recorded in it and its pictures show on that run's page in `lilcaddie view`.
2. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
   Skip this step if you have already called it in this session.
3. Settle what to look at. It is what I named above. If I named nothing, it
   is the screens the active run changed. If there is neither, STOP and ask
   me which screen.
4. Use the `lilcaddie-visual-review` skill. Follow it exactly: it says how to
   take the screenshots, what to check in each one, and how to report.

Rules:

- You MUST NOT fix what you find. Report it. I decide what is fixed, and in a
  run it is fixed in the phase that builds.
- You MUST NOT call `loop_advance`, `loop_start` or `output_set`.
- You MUST NOT install a browser, a package or a tool to take the
  screenshots. If nothing here can take them, STOP and tell me.
