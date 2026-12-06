---
description: 'Open the lilcaddie dashboard in the browser: the live page of the runs, their gates and what waits on you'
---

Open the lilcaddie dashboard in my browser. $ARGUMENTS

Follow these steps exactly, in order.

1. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
   Skip this step if you have already called it in this session.
2. Run `lilcaddie view --read-only` in a terminal, in the background, so that
   it keeps serving after this command ends. Add any option I gave above,
   such as `--port <n>`. It opens my browser by itself.
   If the `lilcaddie` command is not found, this repository's harness settings
   show the full command lilcaddie is run with here (the MCP entry or the
   hooks, for example `.mcp.json` or `.claude/settings.json`): run that
   program instead. If there is none, STOP and tell me to run
   `lilcaddie install` in a terminal of my own.
   If you cannot run a command in the background, do not run it: it serves
   until it is stopped. STOP and tell me to type `lilcaddie view` in a
   terminal of my own.
3. Wait for the line that begins "lilcaddie viewer:". If instead it says the
   port is already in use, another viewer holds it: run the command once more
   with `--port 0` added, which takes a free port.
4. Tell me, briefly:
   - the address it printed, which carries the viewer's key, so that I can
     open it again if the browser did not;
   - that this page is read-only and closes when this session ends;
   - that for a page whose buttons approve, reject and end runs, I type
     `lilcaddie view` in a terminal of my own.

Rules:

- You MUST NOT start the viewer in a way that looks as if I started it at a
  terminal, such as by opening a terminal window for it: its buttons act as
  me, and are for a viewer I start myself.
- You MUST NOT run `lilcaddie approve`, `lilcaddie reject`, `lilcaddie abort`,
  `lilcaddie trust`, `lilcaddie break-glass` or `lilcaddie repin`: they are a
  person's to run. Tell me the command instead.
- You MUST NOT call `loop_advance`, `loop_start` or `output_set`.
