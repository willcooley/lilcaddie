// The commands a person types in the harness to have the agent run one of
// lilcaddie's own commands for them: watch the work, catch up, and check the
// set-up. Commands only a person may run are left out on purpose: an agent
// may not run them, so a slash command could only tell the person to.
const {out, APP_CONTEXT_STEP} = require('./lib.cjs');

const CONTEXT = `1. ${APP_CONTEXT_STEP}
   Skip this step if you have already called it in this session.`;

const NOT_FOUND = `If the §lilcaddie§ command is not found, this repository's harness settings
   show the full command lilcaddie is run with here (the MCP entry or the
   hooks, for example §.mcp.json§ or §.claude/settings.json§): run that
   program instead. If there is none, STOP and tell me to run
   §lilcaddie install§ in a terminal of my own.`;

const PERSON_ONLY = `- You MUST NOT run §lilcaddie approve§, §lilcaddie reject§, §lilcaddie abort§,
  §lilcaddie trust§, §lilcaddie break-glass§ or §lilcaddie repin§: they are a
  person's to run. Tell me the command instead.`;

out(
  'shared',
  'commands/lilcaddie-view.md',
  `
---
description: "Open the lilcaddie dashboard in the browser: the live page of the runs, their gates and what waits on you"
---
Open the lilcaddie dashboard in my browser. $ARGUMENTS

Follow these steps exactly, in order.

${CONTEXT}
2. Run §lilcaddie view --read-only§ in a terminal, in the background, so that
   it keeps serving after this command ends. Add any option I gave above,
   such as §--port <n>§. It opens my browser by itself.
   ${NOT_FOUND}
   If you cannot run a command in the background, do not run it: it serves
   until it is stopped. STOP and tell me to type §lilcaddie view§ in a
   terminal of my own.
3. Wait for the line that begins "lilcaddie viewer:". If instead it says the
   port is already in use, another viewer holds it: run the command once more
   with §--port 0§ added, which takes a free port.
4. Tell me, briefly:
   - the address it printed, which carries the viewer's key, so that I can
     open it again if the browser did not;
   - that this page is read-only and closes when this session ends;
   - that for a page whose buttons approve, reject and end runs, I type
     §lilcaddie view§ in a terminal of my own.

Rules:

- You MUST NOT start the viewer in a way that looks as if I started it at a
  terminal, such as by opening a terminal window for it: its buttons act as
  me, and are for a viewer I start myself.
${PERSON_ONLY}
- You MUST NOT call §loop_advance§, §loop_start§ or §output_set§.
`
);

out(
  'shared',
  'commands/lilcaddie-brief.md',
  `
---
description: "Catch up in a few lines: what needs you, what is working, and what ended since the last brief"
---
Catch me up on the work here. $ARGUMENTS

This command is read-only.

${CONTEXT}
2. Run §lilcaddie brief§ in a terminal, adding any option I gave above.
   ${NOT_FOUND}
3. Give me what it printed, as it is. Then, for each thing it says needs me,
   the exact command I type to do it.

Rules:

${PERSON_ONLY}
- You MUST NOT do any of the work it lists, and MUST NOT call
  §loop_advance§, §loop_start§ or §output_set§.
`
);

out(
  'shared',
  'commands/lilcaddie-report.md',
  `
---
description: "Say what happened here over the last day, as one page: runs, failed checks, who worked and what it used, what was refused"
---
Report what happened here. $ARGUMENTS

This command is read-only.

${CONTEXT}
2. Run §lilcaddie report§ in a terminal. If I named a number of hours above,
   add §--hours <n>§; if I named a file, add §--out <file.md>§.
   ${NOT_FOUND}
3. Give me the page it printed, as it is. Then name, in one or two lines,
   what in it most needs a look.

Rules:

- You MUST NOT create, edit or delete any file, except the one I named for
  §--out§.
${PERSON_ONLY}
- You MUST NOT call §loop_advance§, §loop_start§ or §output_set§.
`
);

out(
  'shared',
  'commands/lilcaddie-doctor.md',
  `
---
description: "Check this repository is set up to work with lilcaddie, and say what to do about anything that is not"
---
Check that lilcaddie is set up to work here. $ARGUMENTS

This command is read-only.

${CONTEXT}
2. Run §lilcaddie doctor§ in a terminal. If I mentioned working away from
   this machine or from a phone above, add §--away§.
   ${NOT_FOUND}
3. Report each check it failed or warned about, with what it says to do.
   If everything passed, say so in one line.
4. For each fix, say whether it is yours to make or mine: a command only a
   person may run, or a change to my own settings, is mine.

Rules:

- You MUST NOT fix what it finds. Report it. I decide what is fixed.
${PERSON_ONLY}
`
);
