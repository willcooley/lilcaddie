---
description: 'Set this repository up for lilcaddie: its loops, commands, code map and the block in CLAUDE.md'
---

Set this repository up for lilcaddie. $ARGUMENTS

Follow these steps exactly, in order.

1. Run this in a terminal, at the root of the repository, adding any option I
   gave above:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/dist/lilcaddie-plugin.js" setup
   ```

2. Run this, and keep what it prints:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/dist/lilcaddie-plugin.js" doctor
   ```

3. Tell me, briefly:
   - what `setup` created or changed in this repository;
   - each thing `doctor` says to fix, with what it says to do;
   - if `setup` printed a `trust` command, that command exactly as it was
     printed, and that I run it myself, in a terminal of my own, after reading
     what it lists. Until I have, no loop runs here.

Rules:

- You MUST NOT run `lilcaddie trust`, `lilcaddie approve`, `lilcaddie reject`,
  `lilcaddie abort`, `lilcaddie break-glass` or `lilcaddie repin`: they are a
  person's to run. Tell me the command instead.
- You MUST NOT run `lilcaddie install` or `lilcaddie hooks install`: this
  plugin already gives Claude Code the hooks and the MCP server.
- You MUST NOT fix what `doctor` finds. Report it. I decide what is fixed.
- You MUST NOT commit what `setup` wrote.
