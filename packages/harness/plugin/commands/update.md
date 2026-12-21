---
description: 'After the lilcaddie plugin was updated: bring this repository’s flows, skills, commands and code map up to date'
---

Bring this repository in line with the lilcaddie plugin that is installed now.
$ARGUMENTS

Follow these steps exactly, in order.

1. Run this in a terminal, at the root of the repository, adding any option I
   gave above:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/dist/lilcaddie-plugin.js" update
   ```

2. Tell me, briefly:
   - what it changed, and each thing it left as it was, with the command it
     names for taking the new version;
   - if it says the definitions have to be agreed to again, that I run
     `lilcaddie trust` myself, in a terminal of my own, as this command:
     `node "${CLAUDE_PLUGIN_ROOT}/dist/lilcaddie-plugin.js" trust`

Rules:

- You MUST NOT run `lilcaddie trust`, `lilcaddie approve`, `lilcaddie reject`,
  `lilcaddie abort`, `lilcaddie break-glass` or `lilcaddie repin`: they are a
  person's to run. Tell me the command instead.
- You MUST NOT add `--force` to anything it names: that replaces files which may
  hold my changes. I decide that.
