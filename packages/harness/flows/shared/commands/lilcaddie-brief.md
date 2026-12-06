---
description: 'Catch up in a few lines: what needs you, what is working, and what ended since the last brief'
---

Catch me up on the work here. $ARGUMENTS

This command is read-only.

1. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
   Skip this step if you have already called it in this session.
2. Run `lilcaddie brief` in a terminal, adding any option I gave above.
   If the `lilcaddie` command is not found, this repository's harness settings
   show the full command lilcaddie is run with here (the MCP entry or the
   hooks, for example `.mcp.json` or `.claude/settings.json`): run that
   program instead. If there is none, STOP and tell me to run
   `lilcaddie install` in a terminal of my own.
3. Give me what it printed, as it is. Then, for each thing it says needs me,
   the exact command I type to do it.

Rules:

- You MUST NOT run `lilcaddie approve`, `lilcaddie reject`, `lilcaddie abort`,
  `lilcaddie trust`, `lilcaddie break-glass` or `lilcaddie repin`: they are a
  person's to run. Tell me the command instead.
- You MUST NOT do any of the work it lists, and MUST NOT call
  `loop_advance`, `loop_start` or `output_set`.
