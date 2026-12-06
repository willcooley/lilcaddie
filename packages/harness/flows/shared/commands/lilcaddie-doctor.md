---
description: 'Check this repository is set up to work with lilcaddie, and say what to do about anything that is not'
---

Check that lilcaddie is set up to work here. $ARGUMENTS

This command is read-only.

1. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
   Skip this step if you have already called it in this session.
2. Run `lilcaddie doctor` in a terminal. If I mentioned working away from
   this machine or from a phone above, add `--away`.
   If the `lilcaddie` command is not found, this repository's harness settings
   show the full command lilcaddie is run with here (the MCP entry or the
   hooks, for example `.mcp.json` or `.claude/settings.json`): run that
   program instead. If there is none, STOP and tell me to run
   `lilcaddie install` in a terminal of my own.
3. Report each check it failed or warned about, with what it says to do.
   If everything passed, say so in one line.
4. For each fix, say whether it is yours to make or mine: a command only a
   person may run, or a change to my own settings, is mine.

Rules:

- You MUST NOT fix what it finds. Report it. I decide what is fixed.
- You MUST NOT run `lilcaddie approve`, `lilcaddie reject`, `lilcaddie abort`,
  `lilcaddie trust`, `lilcaddie break-glass` or `lilcaddie repin`: they are a
  person's to run. Tell me the command instead.
