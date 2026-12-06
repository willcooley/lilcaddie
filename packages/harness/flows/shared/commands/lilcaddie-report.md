---
description: 'Say what happened here over the last day, as one page: runs, failed checks, who worked and what it used, what was refused'
---

Report what happened here. $ARGUMENTS

This command is read-only.

1. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
   Skip this step if you have already called it in this session.
2. Run `lilcaddie report` in a terminal. If I named a number of hours above,
   add `--hours <n>`; if I named a file, add `--out <file.md>`.
   If the `lilcaddie` command is not found, this repository's harness settings
   show the full command lilcaddie is run with here (the MCP entry or the
   hooks, for example `.mcp.json` or `.claude/settings.json`): run that
   program instead. If there is none, STOP and tell me to run
   `lilcaddie install` in a terminal of my own.
3. Give me the page it printed, as it is. Then name, in one or two lines,
   what in it most needs a look.

Rules:

- You MUST NOT create, edit or delete any file, except the one I named for
  `--out`.
- You MUST NOT run `lilcaddie approve`, `lilcaddie reject`, `lilcaddie abort`,
  `lilcaddie trust`, `lilcaddie break-glass` or `lilcaddie repin`: they are a
  person's to run. Tell me the command instead.
- You MUST NOT call `loop_advance`, `loop_start` or `output_set`.
