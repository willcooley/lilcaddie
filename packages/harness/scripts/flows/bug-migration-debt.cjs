const G = require('./lib.cjs');
const P = require('./practices.cjs');
const {
  securityLoop,
  SECURITY_VARIABLES,
  accessibilityLoop,
  ACCESSIBILITY_VARIABLES,
  emit,
  gatesFor,
  startCommand,
  standardsGate,
  shipLoop,
  researchLoop,
  impactLoop,
  buildLoop,
  runTestsLoop,
  reviewLoop,
  verifyLoop,
  auditLoop,
  VARIABLES,
  MUTATION_VARIABLE,
  REVIEWED_REPORT_TAIL,
  APP_CONTEXT_STEP,
  out,
} = G;

out(
  'shared',
  'commands/lilcaddie-next.md',
  `
---
description: "Continue the current lilcaddie run: do the current phase and advance"
---
Continue the current lilcaddie run. $ARGUMENTS

Follow these steps exactly, in order.

1. Call §loop_status§.
2. If there is no run, or the run is completed, failed or aborted: STOP and
   tell me. Do NOT start a run.
3. If the run is escalated or paused: STOP. Tell me what it is waiting for.
   Do NOT try to continue it.
4. ${APP_CONTEXT_STEP}
   Skip this step if you have already called it in this session.
5. If the status has a section "Why you are not done yet": that is your task.
   Fix exactly what it lists, and nothing else.
6. Load the skill the phase names. Follow that skill exactly.
7. Call §loop_advance§.
8. If the answer is "not yet", go to step 5. If the run moved to a new phase,
   go to step 1.

Rules:

- You MUST do one phase at a time, in the order lilcaddie gives.
- You MUST NOT edit a file that the current phase's skill does not tell you
  to write.
- You MUST take what the code does as the truth. A comment, a document or a
  note from an earlier session, §app_context§ included, says what someone
  intended or believed: confirm it in the code before you rely on it.
- You MUST STOP after the phase I named, if I named one above.
- You MUST STOP when lilcaddie says a human is needed, or a skill says to stop
  and ask.
`
);
out(
  'shared',
  'commands/lilcaddie-status.md',
  `
---
description: "Show where the current lilcaddie run stands, changing nothing"
---
Report on the current lilcaddie run. $ARGUMENTS

This command is read-only.

1. Call §loop_status§.
2. Call §gate_check§.
3. ${APP_CONTEXT_STEP}
4. Report, in this order and briefly:
   - what is on record about this application: whether its purpose,
     architecture and conventions are written, missing or out of date
   - the loop, the goal, and the run's folder under §docs/§
   - the current phase, and how many phases remain
   - each gate of the current phase: passing or not, and why not
   - anything waiting on me: an approval, a pending decision, a question
   - which of the run's documents exist so far

Rules:

- You MUST NOT create, edit or delete any file.
- You MUST NOT call §loop_advance§, §loop_start§, §output_set§,
  §evidence_add§, §decision_record§, §memory_write§ or §artifact_render§.
- You MUST NOT do any of the phase's work.
`
);
out(
  'shared',
  'commands/lilcaddie-audit.md',
  `
---
description: "Audit the current lilcaddie run for gaps and contradictions, changing nothing"
---
Audit the current lilcaddie run. $ARGUMENTS

This command is read-only.

1. Call §loop_status§. Find the run's folder under §docs/§ from the §slug§
   output and the loop's name.
2. ${APP_CONTEXT_STEP}
3. Read every document that exists in that folder, in full.
4. Find the numbered items the run is held to: §AC-§ ids in a feature or a
   bug, §B-§ ids in a migration or technical-debt run.
5. Check, and record a finding for each failure:
   - no document contradicts what §app_context§ says about how this
     application is put together, built and tested
   - every such id has a task in §plan.md§, if that file exists
   - every such id has a test in §tests.md§, if that file exists
   - every such id has a row in §verification.md§ and in §audit.md§, if
     those files exist
   - no task or test serves no numbered item
   - no file is listed under two work units in §plan.md§
   - every file in §plan.md§ that did not exist before the run has a line
     under "File placement" in §architecture.md§, if that file exists
   - no document of the run says existing code does something that the
     code, opened and read, does not do
   - every finding in §review.md§ has a resolution, if that file exists
6. Report one table with the columns: ID, Severity (Critical, Important or
   Minor), Where, Problem, Which phase fixes it.
7. End with one line: "On track" or "Not on track", and the reason.

Rules:

- You MUST NOT create, edit or delete any file.
- You MUST NOT record anything or advance the run.
- You MUST NOT fix what you find. Name the phase where it is fixed.
- You MUST NOT invent a finding. "No findings" is a valid report.
`
);

out(
  'shared',
  'commands/lilcaddie-help.md',
  `
---
description: "Answer a question about how to use lilcaddie: its commands, loops, gates, flows and setup"
---
Answer my question about using lilcaddie. $ARGUMENTS

This command is read-only.

1. ${APP_CONTEXT_STEP}
   An answer about this repository starts from what it is.
2. Use the §lilcaddie-help§ skill: it says where the answer comes from and how
   to give it.
`
);

out(
  'shared',
  'skills/lilcaddie-help/SKILL.md',
  `
---
name: lilcaddie-help
description: 'Use when someone asks how to use lilcaddie itself: which command does something, how to write or change a loop, a gate or a flow, how to set a repository up, what a lilcaddie term or error means, or why a run is stuck.'
---

# Answering a question about lilcaddie

lilcaddie has a guide, and a command that searches it. Answer from what that
command prints, not from what such a tool usually does: lilcaddie's commands
and file formats are its own, and a plausible guess is usually wrong.

Follow these steps exactly, in order.

1. Run §lilcaddie ask "<the question, in the user's words>"§ in a terminal. It
   prints the part of the guide that fits and the commands that go with it.
   If the §lilcaddie§ command is not found, this repository's harness settings
   show the full command lilcaddie is run with here (the MCP entry or the
   hooks, for example §.mcp.json§ or §.claude/settings.json§): run that
   program with §ask§ instead.
2. If the answer is cut short and you need the rest, run it again with
   §--more§. If it says nothing fits, ask once more using the guide's own
   words: loop, phase, gate, flow, evidence, output, hook, sandbox, ledger.
3. If the question is about this repository and not about lilcaddie in
   general, also call §loop_status§, and read the file in question under
   §.lilcaddie/§: a loop in §.lilcaddie/loops/§, the schema it must follow in
   §.lilcaddie/schema/§, a custom gate in §.lilcaddie/gates/§.
4. If the question is why something failed, ask the user to run
   §lilcaddie doctor§ (it checks the whole setup and says what to fix) or
   §lilcaddie validate§ (it checks the definitions, with line numbers), or run
   it yourself and read what it prints.
5. Answer in this order: the direct answer in one or two sentences; the exact
   command or the exact lines of a file to write, in a code block; then
   anything the user must know before relying on it, such as a command only
   a person may run.

Rules:

- You MUST NOT invent a command, an option, a gate type or a file format.
  If the guide does not say, say that it does not, and name the nearest
  thing it does say.
- You MUST NOT run §lilcaddie approve§, §lilcaddie reject§, §lilcaddie abort§,
  §lilcaddie break-glass§, §lilcaddie repin§ or §lilcaddie hooks install§: they
  are a person's to run. Tell the user the command instead.
- You MUST NOT change any file or start, advance or end a run while
  answering. This skill only reads.
`
);

out(
  'shared',
  'commands/lilcaddie-create.md',
  `
---
description: "Create a loop of your own: answer a few questions, agree the design, and get its phases, gates, skills and start command written"
---
Help me create a lilcaddie loop of my own. $ARGUMENTS

A loop is a way of working, written as phases in order. Each phase ends at
gates that lilcaddie checks itself, so a phase is finished when its gates pass
and not when someone says so. You will ask me how I want to work, propose a
loop, and write it only after I agree.

Follow these steps exactly, in order.

1. Call §loop_status§.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal, and that a loop is created between runs. Do
   nothing else.
3. ${APP_CONTEXT_STEP}
   The commands it lists are the ones your gates will run.
4. Read §.lilcaddie/schema/loop.schema.json§, and up to three of the loops in
   §.lilcaddie/loops/§ as examples: between them they show more kinds of gate
   than one does. If the schema file is missing, STOP and tell me to run
   §lilcaddie schema --write§.
5. Ask me these questions, all at once. Leave one out only if what I wrote
   above answers it in full. Then STOP and wait for my answers.
   - What kind of work is this loop for? One sentence.
   - What are the stages, in order, from start to finished?
   - For each stage: what must be true before the next one begins?
   - Is there anything that must not be changed during a stage? For example,
     the tests while the code is being written.
   - When a stage's check fails, does the work stay there, or go back to an
     earlier stage?
   - Does a person approve anything before the work counts as finished?
6. Propose the loop. Show one table with a row for each phase: its id, what
   is done in it, each exit gate in plain words, and where a failure sends
   the work. Under the table give the loop's name and every file you will
   write. STOP and wait for me to agree or to correct it.
7. After I agree, write §.lilcaddie/loops/<name>.json§. Its first property is
   §"$schema": "../schema/loop.schema.json"§. Give every phase an §id§, a
   §title§, its §gates§, and §instructions§ that say what to do. Where a gate
   counts records, the instructions also say to record them with
   §evidence_add§ and the gate's kind; where an output is declared, to set
   it with §output_set§. Do not ask for a record that nothing checks.
8. For each phase whose work needs more than its instructions can say, write
   §.lilcaddie/skills/<name>-<phase>/SKILL.md§ and name it in the phase as
   §"skill": "<name>-<phase>"§. The file starts with front matter holding
   §name§ and a §description§ of the form "Use when a lilcaddie <name> run is
   in its <phase> phase: …", and then says how to do the phase well, what
   good looks like, and what to hand to the next phase. A loop needs no
   skills at all when its instructions are enough.
9. Write §.lilcaddie/commands/<name>.md§, the command that starts the loop,
   with the content below. Put the loop's name where it says <name>, and a
   few words for what a run is given where it says <what>, such as "the
   release to cut". Where it says <ARGUMENTS>, write a dollar sign followed
   by the word ARGUMENTS, with nothing between: the harness puts what I type
   after the command there.

   §§§markdown
   ---
   description: "Start a <name> run through lilcaddie"
   ---

   Start a lilcaddie <name> run for: <ARGUMENTS>

   Follow these steps exactly, in order.

   1. Call §loop_status§.
   2. If it shows a run that is active, paused or escalated: STOP. Tell me
      the run's loop, phase and goal. Do NOT start another run.
   3. Call §app_context§. It says what this application is and how it is
      built and tested.
   4. Call §loop_start§ with §loop§ set to §<name>§ and §goal§ set to <what>
      above, as one sentence.
   5. Do what the phase's instructions say. If the phase names a skill, load
      it and follow it exactly.
   6. Call §loop_advance§. If it answers "not yet", fix exactly what it
      lists and call it again. If the run moved to a new phase, go to step 5.
   7. STOP and tell me where things stand when lilcaddie says a human is
      needed, or when you need an answer from me.
   §§§

10. Call §loop_status§. A status means every definition in the project
    loaded, the new loop included. A file that does not load makes it answer
    with an error that names the file: fix exactly what the error says and
    call it again, until it answers with a status.
11. Tell me: each file you wrote; that §lilcaddie validate§ checks the whole
    project and §lilcaddie sync§ writes the new skills and command out for my
    harness, both run from my terminal; that §lilcaddie trust§, which only I
    run, accepts the new definitions, and until then no gate is judged; and
    how to start the loop:
    §lilcaddie start <name> --goal "<goal>"§, or §/<name> <goal>§ after the
    sync.

Choosing a gate. Use the first row that can check what I said must be true.
The values shown are examples:

| To require                                 | Gate                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| A command passes: tests, lint, a build     | §{"type": "command", "run": "npm test"}§                                               |
| A file exists                              | §{"type": "file", "path": "docs/plan.md"}§                                             |
| A file is gone                             | §{"type": "file", "path": "TODO.md", "absent": true}§                                  |
| Text is in a file                          | §{"type": "grep", "path": "docs/plan.md", "pattern": "^## Risks"}§                     |
| lilcaddie ran a command itself and it passed | §{"type": "evidence", "kind": "test-run", "observed": true, "commands": ["npm test"]}§ |
| Something was recorded as done             | §{"type": "evidence", "kind": "review"}§                                               |
| A person approved                          | §{"type": "approval"}§                                                                 |

What the table leaves out:

- An §evidence§ gate with §observed§ must name its §commands§: they are the
  only commands lilcaddie will run for the phase, and the agent doing the work
  cannot ask for any other. Use a command §app_context§ lists or one that I
  gave you, as for a §command§ gate.

- A §command§ gate is stopped after ten minutes. For a full build or a whole
  test suite give it longer, for example §"timeoutMs": 1200000§. An hour is
  the most.
- A §grep§ pattern is tried on each line by itself, so §^§ is the start of a
  line. A file that is not there has no line that matches, so a §grep§ gate
  needs no §file§ gate beside it.
- To keep files from changing during a phase, list them in the phase's
  §protect§, for example §"protect": ["tests/**"]§. That is checked by a gate
  lilcaddie adds itself; do not write one for it.
- To require a verdict or a value, declare it in the phase's §outputs§, for
  example §"outputs": {"verdict": {"enum": ["approve", "changes"]}}§. A
  declared output must be set before the phase can pass, so it needs no gate
  of its own; an §output§ gate for it is refused as a duplicate.
- A gate that is already in §.lilcaddie/gates/§ can be used as
  §{"type": "custom", "name": "<its file name without .mjs>"}§. Read the file
  first: its comment says which §options§ it takes.
- When a phase's gates fail, the work is tried again in the same phase three
  times, and then lilcaddie stops and asks a person. That is what happens
  unless the phase says otherwise, and it is what to put in the proposal for
  a stage I gave no answer for. To send failed work back instead, give the
  phase §"onFail": {"retry": 1, "then": {"goto": "<phase id>"}}§: §retry§ is
  how many more tries it gets in the same phase first. The §goto§ names this
  phase or an earlier one: a loop that sends failed work on to a later phase
  is refused when it is read, because that phase would start on work that
  failed.

Rules:

- You MUST NOT write any file before I agree to the proposal in step 6.
- You MUST give every phase at least one gate or one declared output.
- You MUST NOT rely on the agent's word (an §evidence§ gate without
  §observed§, or an output) where a §command§, §file§ or §grep§ gate could
  check the same thing.
- You MUST NOT invent a command. A §command§ gate runs one that
  §app_context§ lists or one that I gave you.
- You MUST use lower case letters, digits and hyphens, starting with a
  letter, for the loop's name and every phase id.
- You MUST NOT use the name of a loop, skill or command that already exists
  under §.lilcaddie/§, and you MUST NOT edit or delete any file that is already
  there.
- You MUST NOT add a phase I did not describe. If I described more than
  seven stages, say so and ask which belong together.
- You MUST NOT write a gate of your own in §.lilcaddie/gates/§. If nothing in
  the table can check a stage, say so in the proposal and ask me.
- You MUST NOT start a run of the new loop. That is mine to do.
`
);

const fresh = (description, spec) => ({description, spec});

{
  const F = 'docs/bugs/<slug>';
  const g = gatesFor('bugs');
  const replacements = [
    ['lilcaddie feature run', 'lilcaddie bug run'],
    ['The audit phase checks it against the spec. ', ''],
    ['§implement§ phase', '§fix§ phase'],
    ['<Feature name>', '<Bug name>'],
    ['spec.md', 'bug.md'],
    ['The spec', 'The bug report'],
    ['the spec', 'the bug report'],
    ['extra features', 'unrelated changes'],
    ["this feature's changes", "this fix's changes"],
    ["The feature's code", 'The fix'],
    ['Start the feature for real', 'Run the program for real'],
    ['Build the feature', 'Make the fix'],
    ['what was built', 'what was fixed'],
    ['The feature', 'The fix'],
    ['the feature', 'the fix'],
    ['architecture.md and the tests', 'root-cause.md and the tests'],
    ['that the architecture did not record', 'that the plan did not record'],
    ['The architecture phase reads the plan. ', ''],
    ['Take them from the investigation.', 'Take them from §root-cause.md§.'],
    ['§investigation.md§', '§root-cause.md§'],
    ['§architecture.md§', '§root-cause.md§'],
    [
      'in the way the architecture describes',
      'at the cause that §root-cause.md§ names',
    ],
    [
      'follows the architecture and',
      'addresses the cause in §root-cause.md§, follows',
    ],
    [
      'the code matches each decision in the architecture',
      'the fix addresses the cause in §root-cause.md§, not only the symptom',
    ],
    ['the plan or the architecture', 'the plan'],
    ['feature', 'bug'],
  ];
  emit({
    flow: 'bug',
    area: 'bugs',
    description:
      'Fix a bug: report it precisely, reproduce it with a failing test, find the root cause, plan, fix, and prove it is gone.',
    loopDescription:
      'A bug from report to shipping approval. Every phase leaves a document in docs/bugs/<slug>/ and ends at a gate.',
    next: 'Start it with: lilcaddie start bug --goal "<what is wrong>"  (or /lilcaddie-bug <what is wrong> in your harness)',
    variables: {
      ...VARIABLES,
      ...SECURITY_VARIABLES,
      ...ACCESSIBILITY_VARIABLES,
    },
    replacements,
    report: `
# {{outputs.slug}} — bug report

**Reported:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}} · **Severity:** {{outputs.severity}}

**Fix:** {{outputs.summary}}

| Verdict     |                              |
| ----------- | ---------------------------- |
| Code review | {{outputs.review_verdict}} |
| Security    | {{outputs.security_verdict}} |
| Final audit | {{outputs.audit_verdict}}  |
${REVIEWED_REPORT_TAIL}`,
    commands: [
      [
        'bug',
        'Start fixing a bug, through lilcaddie',
        startCommand('bug', 'what is wrong'),
      ],
    ],
    phases: [
      {
        id: 'report',
        spec: fresh(
          'Use when a lilcaddie bug run is in its report phase: writing down precisely what is wrong, what should happen instead, and how to see it.',
          {
            title: 'Bug report',
            purpose:
              'Write down exactly what is wrong, what should happen instead, and how to see it. A bug that is not stated precisely cannot be shown to be fixed.',
            read: [
              'Read the goal that §loop_status§ shows.',
              'Read any error text, log or screenshot the user gave. Read no code yet.',
            ],
            write: `Exactly one file: §${F}/bug.md§. And three outputs: §slug§, §severity§, §has_ui§.`,
            template: `
# <Bug name>

## Symptom
What a person sees go wrong, in one or two sentences, with the exact error text if there is one.

## Steps to reproduce
1. Sign in as any user.
2. Open Orders and choose Export.

## Actual behaviour
What happens after those steps.

## Expected behaviour
- **AC-1** WHEN a signed-in user exports their orders THE SYSTEM SHALL return a CSV file with one row per order.
- **AC-2** WHEN a customer name contains a comma THE SYSTEM SHALL keep it in one column.

## Severity
high — every export containing a comma is corrupted. Who is affected and how often.
`,
            steps: [
              'Choose a slug: two to four words, lower case, hyphens, starting with a letter. Example: §export-comma-corrupts§.',
              'Call §output_set§ with key §slug§ and that value. Do this BEFORE writing any file.',
              `Create §${F}/bug.md§ with the five headings above.`,
              'Write "Symptom" using the reporter\'s own words and the exact error text.',
              'Write "Steps to reproduce" as a numbered list a stranger could follow.',
              'Write "Expected behaviour" as numbered criteria §AC-1§, §AC-2§, … in the form "WHEN <trigger> THE SYSTEM SHALL <response>". These are what "fixed" means.',
              'Call §output_set§ with key §severity§: exactly one of §low§, §medium§, §high§, §critical§.',
              'Call §output_set§ with key §has_ui§: the boolean §true§ if the bug is visible on a screen, otherwise §false§.',
              'Call §loop_advance§.',
            ],
            must: [
              'Quote error messages exactly.',
              'State the expected behaviour as something a test can decide.',
              'Choose §critical§ for data loss, a security hole, or the product being unusable.',
            ],
            mustNot: [
              'You MUST NOT guess at the cause. This phase describes the bug; it does not explain it.',
              'You MUST NOT read or change code in this phase.',
              'You MUST NOT widen the report to other problems you notice. One bug, one run.',
              'You MUST NOT change the slug after writing §bug.md§.',
            ],
            stop: [
              'You do not know how to reproduce it and the user has not said.',
              'It is unclear what should happen instead.',
              'The report describes more than one bug. Ask which to fix first.',
            ],
            done: [
              'The §slug§ output is set and matches §^[a-z][a-z0-9-]*$§.',
              `§${F}/bug.md§ exists.`,
              'It has the sections "Symptom", "Steps to reproduce", "Actual behaviour", "Expected behaviour", "Severity", and none is empty.',
              'It contains at least one id of the form §AC-<number>§.',
              'The §severity§ and §has_ui§ outputs are set.',
            ],
            handoff:
              'The reproduction phase turns each §AC-§ id into a test that fails today.',
          }
        ),
        loop: {
          instructions:
            'Write bug.md: the symptom, the steps to reproduce it, what happens, and what should happen as numbered criteria (AC-1, ...). Set `slug` first, then `severity` and `has_ui`. Do not look for the cause yet.',
          outputs: {
            slug: {
              pattern: '^[a-z][a-z0-9-]*$',
              description: "Short name for the bug. It names the bug's folder.",
            },
            severity: {
              enum: ['low', 'medium', 'high', 'critical'],
              description: 'How bad it is for the people affected.',
            },
            has_ui: {
              type: 'boolean',
              description: 'True if the bug is visible on a screen.',
            },
          },
          gates: [
            g.doc(
              'bug',
              [
                'Symptom',
                'Steps to reproduce',
                'Actual behaviour',
                'Expected behaviour',
                'Severity',
              ],
              {ids: 'AC'}
            ),
          ],
        },
      },
      {
        id: 'reproduce',
        spec: fresh(
          'Use when a lilcaddie bug run is in its reproduce phase: writing an automated test that fails because of the bug, before any attempt to fix it.',
          {
            title: 'Reproduce',
            purpose:
              'Write a test that fails because of the bug. Until a test fails for this bug, nothing can show that a fix worked, and nothing will stop it coming back.',
            read: [
              `Read §${F}/bug.md§.`,
              'Read up to two existing test files near the affected code, and copy their conventions.',
            ],
            write: `The test files, and exactly one document: §${F}/tests.md§. And at least one evidence record of kind §reproduction§.`,
            template: `
# <Bug name> — reproduction

## Reproduction
- AC-2 §test/orders/export.test.ts§ — "keeps a customer name containing a comma in one column"

## Observed failure
The exact assertion message the new test fails with.

## Other tests
The state of the rest of the suite: how many pass, and any that already failed before this change.
`,
            steps: [
              'Follow the "Steps to reproduce" in the report by hand, and confirm you see the symptom. If you cannot, STOP (section 6).',
              'Write the smallest test that performs those steps and asserts the EXPECTED behaviour. Use three marked parts: §// Arrange§, §// Act§, §// Assert§.',
              'Write one such test for each §AC-§ id in the report, at the lowest level that shows the bug: unit before integration before end to end.',
              "Run the project's test command.",
              'Confirm each new test FAILS, and that its failure message shows the symptom in the report: not a typo, not a missing import.',
              'Confirm the tests that passed before still pass.',
              'Call §evidence_add§ with kind §reproduction§, a one-line summary, and the real failing output in §data§.',
              'Write §tests.md§ with the three headings above.',
              'Call §loop_advance§.',
            ],
            must: [
              'Assert what SHOULD happen, so the test passes once the bug is fixed.',
              'Mention every §AC-§ id from the report in §tests.md§.',
              'Name each test for the behaviour it checks.',
              ...P.TEST_FIRST_MUST,
              ...P.TEST_MUST,
            ],
            mustNot: [
              'You MUST NOT fix the bug in this phase. Not partly, not "while you are there".',
              'You MUST NOT write a test that passes now.',
              'You MUST NOT assert the buggy behaviour.',
              ...P.TEST_MUST_NOT,
              'You MUST NOT skip, disable or weaken any existing test.',
              'You MUST NOT rename, skip or delete a test after this phase. Where the loop file names a test report, lilcaddie records the names of the tests this phase leaves in §proof/tests.json§ and requires each one, by that name, to pass before the run can finish.',
              'You MUST NOT create, edit or delete anything in a §proof/§ folder. lilcaddie writes those records and checks them.',
            ],
            stop: [
              'You cannot reproduce the bug. Say exactly what you tried and what you saw.',
              'The bug only happens in an environment you cannot reach.',
            ],
            done: [
              `§${F}/tests.md§ exists.`,
              'It has the sections "Reproduction", "Observed failure", "Other tests", and none is empty.',
              'Every §AC-<number>§ id in §bug.md§ appears in §tests.md§.',
              "The project's test command exits with a non-zero code, without timing out.",
              'At least one evidence record of kind §reproduction§ was added in this phase.',
            ],
            handoff:
              'The root-cause phase starts from a test that fails for exactly this bug. The fix phase must make it pass without editing it.',
          }
        ),
        loop: {
          instructions:
            'Write a test that fails because of the bug, one per expected-behaviour criterion, and list them in tests.md. Run the suite: it must FAIL. Record the failing run as evidence of kind `reproduction`. Do not fix anything yet.',
          gates: [
            g.doc('tests', ['Reproduction', 'Observed failure', 'Other tests']),
            g.trace('bug', 'AC', ['tests']),
            g.tests('__TEST_COMMAND__', 'fail'),
            g.evidence('reproduction'),
          ],
        },
      },
      {
        id: 'root-cause',
        spec: fresh(
          'Use when a lilcaddie bug run is in its root-cause phase: finding why the bug happens, from the code, before deciding how to fix it.',
          {
            title: 'Root cause',
            purpose:
              'Find WHY the bug happens. A fix aimed at the symptom leaves the cause in place to fail somewhere else.',
            read: [
              `Read §${F}/bug.md§ and §${F}/tests.md§.`,
              'Call §memory_recall§ with the subject of the bug.',
            ],
            write: `Exactly one file: §${F}/root-cause.md§. And at least one evidence record of kind §investigation§.`,
            template: `
# <Bug name> — root cause

## Cause
The exact line or decision that is wrong, and the chain from it to the symptom. Name files and functions.

## Why it was not caught
Which test, check or review should have caught it, and why it did not.

## Where else
Every other place with the same mistake, or "Searched for <pattern> in <where>: none found."

## Blast radius of the fix
What else calls the code that must change, and what a fix could break.

## Capabilities
- none
`,
            steps: [
              "Start from the failing test. Follow the data from the test's input to the wrong output, one step at a time.",
              'At each step, check the value is what it should be. The cause is the FIRST step where it is not.',
              'Ask "why is that wrong?" of that step until the answer is a specific line or decision, not "bad data arrived".',
              'Confirm the cause: change that one thing temporarily, run the failing test, see it pass, then UNDO the change.',
              'Call §evidence_add§ with kind §investigation§, a one-line summary, and what you ran and saw in §data§.',
              'Search the code for the same mistake elsewhere. Record the search you ran and what it found.',
              'Find what calls the code that must change.',
              'Write §root-cause.md§ with the five headings above.',
              P.CAPABILITIES_STEP,
              'Tag what the code the fix will change does, not what the whole application does.',
              'If this is a pitfall a future session would hit, call §memory_write§ with one sentence.',
              'Call §loop_advance§.',
            ],
            must: [
              'Name the file and line of the cause.',
              ...P.TRUTH_MUST,
              'Distinguish the cause from the symptom: say what is wrong, not only what goes wrong.',
              'Leave the working tree exactly as it was: every temporary change undone.',
            ],
            mustNot: [
              'You MUST NOT leave a fix, or part of one, in the code. The fix has its own phase.',
              'You MUST NOT name a cause you have not confirmed by the temporary change in step @step(Confirm the cause).',
              'You MUST NOT stop at the first plausible explanation.',
              'You MUST NOT edit any test.',
            ],
            stop: [
              'You cannot find the cause after following the data all the way through.',
              'The cause is in a dependency or a system you do not control.',
              'The cause is a design decision, and fixing it changes behaviour others rely on.',
            ],
            done: [
              `§${F}/root-cause.md§ exists.`,
              'It has the sections "Cause", "Why it was not caught", "Where else", "Blast radius of the fix", and none is empty.',
              P.CAPABILITIES_DONE,
              P.OBLIGATIONS_FIXED_DONE,
              'At least one evidence record of kind §investigation§ was added in this phase.',
              "The project's test command still exits non-zero: nothing was fixed yet.",
            ],
            handoff:
              'The plan reads §root-cause.md§: it fixes the cause, and every other place listed under "Where else".',
          }
        ),
        loop: {
          instructions:
            'Find why the bug happens, from the code: follow the failing test to the first wrong step. Write root-cause.md, including where else the same mistake exists and, under "Capabilities", a tag for each thing the code to be fixed does that published rules cover, or `- none`. Record what you ran as evidence of kind `investigation`. Leave nothing fixed.',
          gates: [
            g.doc('root-cause', [
              'Cause',
              'Why it was not caught',
              'Where else',
              'Blast radius of the fix',
            ]),
            g.evidence('investigation'),
            g.tests('__TEST_COMMAND__', 'fail'),
            standardsGate('bugs', 'resolve', {doc: 'root-cause'}),
          ],
        },
      },
      {
        id: 'plan',
        description:
          'Use when a lilcaddie bug run is in its planning phase: reviewing the report, the reproduction and the root cause, then breaking the fix into atomic tasks grouped into work units that own separate files.',
        over: {
          read: [
            'Read §{F}/bug.md§ (what is wrong), §{F}/tests.md§ (the failing tests) and §{F}/root-cause.md§ (why), in full.',
            P.OBLIGATIONS_READ,
          ],
          template: `
# <Bug name> — plan

## Review of inputs
- root-cause.md against bug.md: the cause explains every symptom. No conflicts.
- tests.md against bug.md: every criterion has a failing test. No conflicts.
- Where else: two other places share the mistake; both have a task below.

## Approach
One paragraph: the smallest change that removes the cause.

## Work units

### U-1 CSV quoting
Files: §src/orders/csv.ts§
Depends on: none
- [ ] T-1 [AC-2] Quote every field in §toCsv§ (§src/orders/csv.ts§)

### U-2 Invoice export
Files: §src/invoices/export.ts§
Depends on: U-1
- [ ] T-2 [AC-2] Use §toCsv§ instead of joining with commas (§src/invoices/export.ts§)
`,
          steps: [
            'REVIEW. Compare the three documents with each other. Check: (a) the cause in §root-cause.md§ explains every symptom in the report; (b) every §AC-§ id has a failing test in §tests.md§; (c) every place listed under "Where else" is real.',
            'Write what the review found under "Review of inputs", one line per check. Write "No conflicts" where there are none. If a check fails, STOP and tell the user which check failed and why.',
            P.OBLIGATIONS_BEFORE_STEP,
            'Write the tasks that fix the CAUSE, not the symptom. Add a task for each place listed under "Where else".',
            'List every file any task touches.',
            'ISOLATE. Group the tasks into work units so that every file belongs to EXACTLY ONE unit. Two tasks that touch the same file MUST be in the same unit.',
            'Give each unit a heading §### U-<n> <name>§, then a line §Files:§ listing every file it owns in backticks, then a line §Depends on:§ naming the units it needs finished first, or §none§.',
            'Number the tasks §T-1§, §T-2§, … from top to bottom. Name the §AC-§ ids each serves.',
            'Check: no file appears in two §Files:§ lines. Check: every §AC-§ id appears in at least one task.',
            'Write the Approach paragraph: the smallest change that removes the cause.',
            'Call §loop_advance§.',
          ],
          mustNot: [
            'You MUST NOT list the same file under two units.',
            'You MUST NOT plan a rewrite. Plan the smallest change that removes the cause.',
            'You MUST NOT add a task that fixes something other than this bug.',
            'You MUST NOT write tasks for tests. The reproduction already exists.',
            'You MUST NOT write code in this phase.',
            'You MUST NOT change §bug.md§, §tests.md§ or §root-cause.md§. If one is wrong, STOP.',
          ],
          stop: [
            'The cause does not explain the symptom.',
            'Removing the cause needs a change larger than a bug fix: a redesign, a migration, a new dependency.',
          ],
        },
        loop: {
          instructions:
            'First review the report, the reproduction and the root cause against each other. Then plan the smallest change that removes the cause, including every other place the same mistake exists: tasks as checkbox lines `- [ ] T-1 [AC-1] ...`, grouped into work units `### U-1 <name>` that each own their files, with no file in two units.',
          gates: [
            g.doc('plan', ['Review of inputs', 'Approach', 'Work units'], {
              ids: 'T',
            }),
            g.units(),
            g.trace('bug', 'AC', ['plan']),
          ],
        },
      },
      {
        id: 'fix',
        base: 'implement',
        description:
          'Use when a lilcaddie bug run is in its fix phase: making the planned change at the root cause, against a reproduction test that must not be edited.',
        over: {
          title: 'Fix',
          purpose:
            'Remove the cause of the bug, one work unit at a time, until the reproduction passes.',
          read: [
            'Read §{F}/plan.md§, §{F}/root-cause.md§ and §{F}/tests.md§.',
            'If §{F}/review.md§ exists, this is a rework: read its Findings and fix every Critical and Important one.',
            P.OBLIGATIONS_READ,
          ],
        },
        loop: buildLoop(g, 'Make the fix', 'plan'),
      },
      {id: 'run-tests', loop: runTestsLoop(g, 'fix')},
      {
        id: 'review',
        over: {
          read: [
            'Read §{F}/bug.md§, §{F}/root-cause.md§ and §{F}/plan.md§.',
            "Get the full diff of this fix's changes. Read every line of it.",
          ],
        },
        loop: reviewLoop(g, 'fix', {from: 'bug', ids: 'AC'}),
      },
      {
        id: 'security',
        over: {
          read: [
            'Read §{F}/bug.md§, §{F}/root-cause.md§ and §{F}/review.md§.',
            "Get the full diff of this fix's changes. Read every line of it.",
          ],
        },
        loop: securityLoop(g, 'fix'),
      },
      {
        id: 'accessibility',
        over: {
          read: [
            'Read §{F}/bug.md§ and §{F}/review.md§.',
            'Find every screen, dialog and message this fix changes, from the diff.',
          ],
        },
        loop: accessibilityLoop(g, 'fix'),
      },
      {
        id: 'verify',
        over: {
          purpose:
            'Prove the bug is gone as the person who reported it would meet it.',
          read: ['Read §{F}/bug.md§ and §{F}/review.md§.'],
          steps: [
            'Follow the "Steps to reproduce" in the report, exactly, against the fixed code.',
            'Confirm the symptom is gone. For EACH §AC-§ id, observe the expected behaviour yourself and write one row.',
            P.CRITERION_EVIDENCE_STEP,
            'Try the neighbouring cases: the same action with other inputs, and each place listed under "Where else" in §root-cause.md§.',
            "Run the project's integration test command. Read the output.",
            'If the §has_ui§ output is §true§: capture a screenshot of the corrected behaviour into the §screenshots/§ folder, as a §.png§ file, and LOOK AT it.',
            P.VISUAL_REVIEW_STEP,
            'List each screenshot under "Visual checks". If §has_ui§ is §false§, write "No user interface."',
            P.OBLIGATIONS_CHECK_STEP,
            P.VERIFY_VERDICT_STEP,
            'Call §loop_advance§.',
          ],
        },
        loop: verifyLoop(
          g,
          'fix',
          {from: 'bug', ids: 'AC', answer: P.RESULT_ANSWER},
          ['Functional checks', 'Visual checks', 'Integration tests'],
          [standardsGate('bugs', 'enforce', {doc: 'root-cause'})]
        ),
      },
      {
        id: 'audit',
        over: {
          read: [
            'Read, in this order and in full: §{F}/bug.md§, §tests.md§, §root-cause.md§, §plan.md§, §review.md§, §security.md§, §verification.md§.',
          ],
        },
        loop: auditLoop(
          g,
          'bug',
          'bug',
          'AC',
          'Check the fix against everything written before it: the report, the reproduction, the root cause, the plan, the review and the verification. Write audit.md with one row per expected-behaviour criterion. Set `audit_verdict` to `pass` only if every criterion is met with evidence and the cause, not only the symptom, is gone.'
        ),
      },
      {id: 'ship', loop: shipLoop(g, 'bug')},
    ],
  });
}

function preserving(cfg) {
  const F = `docs/${cfg.area}/<slug>`;
  const g = gatesFor(cfg.area);
  const replacements = [
    ['lilcaddie feature run', `lilcaddie ${cfg.flow} run`],
    ['§implement§ phase', `§${cfg.changeId}§ phase`],
    ['<Feature name>', cfg.Name],
    ['AC-', 'B-'],
    ['acceptance criteria', 'behaviours to preserve'],
    ['Acceptance criteria', 'Behaviours to preserve'],
    ['acceptance criterion', 'behaviour to preserve'],
    ['| Criterion |', '| Behaviour |'],
    ['criteria', 'behaviours'],
    ['criterion', 'behaviour'],
    ['spec.md', 'scope.md'],
    ['The spec', 'The scope'],
    ['the spec', 'the scope'],
    ['extra features', 'new behaviour'],
    ["this feature's changes", `this ${cfg.noun}'s changes`],
    ["The feature's code", `The ${cfg.changed} code`],
    ['Start the feature for real', 'Run the program for real'],
    ['Build the feature', cfg.verb],
    ['what was built', 'what was changed'],
    ['The feature', `The ${cfg.noun}`],
    ['the feature', `the ${cfg.noun}`],
    ['architecture.md and the tests', 'scope.md and the tests'],
    ['that the architecture did not record', 'that the plan did not record'],
    ['The architecture phase reads the plan. ', ''],
    [', §architecture.md§', ''],
    ['§architecture.md§, ', ''],
    [
      'in the way the architecture describes',
      'in the way the Approach in §plan.md§ describes',
    ],
    ['follows the architecture and', 'follows the Approach in §plan.md§ and'],
    [
      'the code matches each decision in the architecture',
      'the code follows the Approach in §plan.md§, and no behaviour changed that §scope.md§ does not list',
    ],
    ['the plan or the architecture', 'the plan'],
    ['feature', cfg.noun],
  ];
  const sourceSections = cfg.scopeSections;
  emit({
    flow: cfg.flow,
    area: cfg.area,
    description: cfg.description,
    loopDescription: cfg.loopDescription,
    next: cfg.next,
    variables: {
      ...VARIABLES,
      ...MUTATION_VARIABLE,
      ...SECURITY_VARIABLES,
      ...ACCESSIBILITY_VARIABLES,
    },
    replacements,
    report: `
# {{outputs.slug}} — ${cfg.flow} report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}} · **Risk:** {{outputs.risk}}

**Summary:** {{outputs.summary}}

| Measure                 |                                    |
| ----------------------- | ---------------------------------- |
| Mutation score, before  | {{outputs.mutation_score}}%        |
| Mutation score, after   | {{outputs.mutation_score_after}}%  |
| Plan audit              | {{outputs.plan_verdict}}           |
| Code review             | {{outputs.review_verdict}}         |
| Security                | {{outputs.security_verdict}}       |
| Final audit             | {{outputs.audit_verdict}}          |
${REVIEWED_REPORT_TAIL}`,
    commands: [
      [
        cfg.command,
        cfg.commandDescription,
        startCommand(cfg.flow, cfg.goalWhat),
      ],
    ],
    phases: [
      {
        id: 'scope',
        spec: fresh(cfg.scopeDescription, {
          title: 'Scope',
          purpose: cfg.scopePurpose,
          read: ['Read the goal that §loop_status§ shows.'],
          write: `Exactly one file: §${F}/scope.md§. And two outputs: §slug§ and §has_ui§.`,
          template: cfg.scopeTemplate,
          steps: [
            `Choose a slug: two to four words, lower case, hyphens, starting with a letter. Example: §${cfg.slugExample}§.`,
            'Call §output_set§ with key §slug§ and that value. Do this BEFORE writing any file.',
            `Create §${F}/scope.md§ with the headings above.`,
            ...cfg.scopeSteps,
            'Write "Behaviours to preserve" as numbered items §B-1§, §B-2§, … Each is one thing the code does today that must still be true afterwards, in the form "WHEN <trigger> THE SYSTEM SHALL <response>".',
            'Write "Done means" as conditions a command or a search can decide.',
            P.CAPABILITIES_STEP,
            P.leavePatternsStep('plan'),
            'Call §output_set§ with key §has_ui§: the boolean §true§ if anything this touches is visible on a screen, otherwise §false§.',
            'Call §loop_advance§.',
          ],
          must: [
            'State every behaviour as something a test can observe from outside.',
            'Include the failure behaviours: what happens on bad input, on missing data, when not allowed.',
            'Name specific things under "Out of scope".',
          ],
          mustNot: [
            'You MUST NOT include any new behaviour. This run changes how the code is built, not what it does.',
            'You MUST NOT include a fix for a bug you find. Note it under "Out of scope"; it gets its own run.',
            'You MUST NOT change any code in this phase.',
            'You MUST NOT renumber a §B-§ id once written.',
          ],
          stop: [
            'The goal includes changing what the code does. That is a feature: say so.',
            'The work does not fit in one run. Ask which part comes first.',
          ],
          done: [
            'The §slug§ output is set and matches §^[a-z][a-z0-9-]*$§.',
            `§${F}/scope.md§ exists.`,
            `It has the sections ${sourceSections.map(s => `"${s}"`).join(', ')}, and none is empty.`,
            'It contains at least one id of the form §B-<number>§.',
            P.CAPABILITIES_DONE,
            P.OBLIGATIONS_FIXED_DONE,
            'The §has_ui§ output is set to a boolean.',
          ],
          handoff:
            'The safety-net phase writes a test for every §B-§ id. The plan, the verification and the audit must each mention every one; a gate compares them.',
        }),
        loop: {
          instructions: cfg.scopeInstructions,
          outputs: {
            slug: {
              pattern: '^[a-z][a-z0-9-]*$',
              description:
                "Short name for this work. It names the run's folder.",
            },
            has_ui: {
              type: 'boolean',
              description:
                'True if anything this touches is visible on a screen.',
            },
          },
          gates: [
            g.doc('scope', sourceSections, {ids: 'B'}),
            standardsGate(cfg.area, 'resolve', {doc: 'scope'}),
          ],
        },
      },
      {
        id: 'investigate',
        loop: {
          instructions:
            'Find out how the code in scope works today, from the code: every file, every caller, every place it is used. Write investigation.md, and record what you ran or read as evidence of kind `investigation`.',
          gates: [
            g.doc('investigation', [
              'How it works today',
              'Relevant code',
              'Constraints',
              'Unknowns',
            ]),
            g.cites('investigation'),
            g.evidence('investigation'),
          ],
        },
      },
      {id: 'research', over: cfg.researchOver, loop: researchLoop(g)},
      {id: 'impact', loop: impactLoop(g)},
      {
        id: 'safety-net',
        spec: fresh(
          `Use when a lilcaddie ${cfg.flow} run is in its safety-net phase: writing tests that pin down what the code does today, before any of it is changed.`,
          {
            title: 'Safety net',
            purpose:
              'Write tests that pin down what the code does TODAY. They are the only thing that will say whether behaviour changed, so they are written, and must pass, before anything is touched.',
            read: [
              `Read §${F}/scope.md§, §${F}/investigation.md§ and §${F}/impact.md§.`,
              'Read the existing tests for the code in scope, and copy their conventions.',
            ],
            write: `The test files, and exactly one document: §${F}/tests.md§. And at least one evidence record of kind §test-run§.`,
            template: `
# ${cfg.Name} — tests

## Unit
- B-1 §test/orders/export.test.ts§ — "returns one row per order"
- B-2 §test/orders/export.test.ts§ — "quotes a field that contains a comma"

## Integration
- B-1, B-3 §test/api/orders.test.ts§ — "GET /orders/export returns the file"; "refuses when not signed in"

## End to end
None: the integration tests exercise the only path a user takes.

## Already covered
Which behaviours existing tests already pin down, naming the test.
`,
            steps: [
              'For each §B-§ id in the scope, find whether an existing test already proves it. List those under "Already covered", naming the test.',
              'For each §B-§ id that no test proves, write a test at the LOWEST level that can prove it: unit, then integration, then end to end.',
              'Write each test in three marked parts: §// Arrange§, §// Act§, §// Assert§. Assert what the code does today, read from running it.',
              'Test through interfaces that will still exist after the change. A test bound to code that is about to be replaced will be deleted with it.',
              "Run the project's test command.",
              'Confirm EVERY test passes, against the unchanged code.',
              'Call §evidence_add§ with kind §test-run§, a summary giving the counts, and the real output in §data§.',
              'Write §tests.md§, listing every test under its level with the §B-§ ids it proves.',
              'Call §loop_advance§.',
            ],
            must: [
              P.TEST_LEVELS,
              'Put exactly one action in the Act part of each test.',
              'Pin the failure behaviours as well as the successes.',
              'Mention every §B-§ id from the scope in §tests.md§.',
              ...P.TEST_MUST,
            ],
            mustNot: [
              'You MUST NOT change any non-test code in this phase. Not to make it easier to test, not at all.',
              'You MUST NOT write a test of how you think the code SHOULD behave. Pin what it does. If what it does is a bug, STOP.',
              'You MUST NOT assert on internals that the change will replace.',
              ...P.TEST_MUST_NOT,
              'You MUST NOT skip, disable or weaken any existing test.',
              'You MUST NOT rename, skip or delete a test after this phase. Where the loop file names a test report, lilcaddie records the names of the tests this phase leaves in §proof/tests.json§ and requires each one, by that name, to pass before the run can finish.',
              'You MUST NOT create, edit or delete anything in a §proof/§ folder. lilcaddie writes those records and checks them.',
            ],
            stop: [
              'A test shows the code already misbehaves. That is a bug: say which behaviour, and ask whether to preserve it or fix it first.',
              'A behaviour in scope cannot be reached by any test.',
              'The existing suite already fails before you add anything.',
            ],
            done: [
              `§${F}/tests.md§ exists.`,
              'It has the sections "Unit", "Integration", "End to end", "Already covered", and none is empty.',
              'Every §B-<number>§ id in §scope.md§ appears in §tests.md§.',
              "The project's test command exits with code 0, without timing out.",
              'At least one evidence record of kind §test-run§ was added in this phase.',
            ],
            handoff:
              'The mutation phase checks whether these tests would actually notice the code going wrong.',
          }
        ),
        loop: {
          instructions:
            'Before changing anything, pin down what the code does today: a test for every behaviour to preserve, Arrange-Act-Assert, mostly unit tests. List them in tests.md. Run the suite against the unchanged code: it must PASS. Record the run as evidence of kind `test-run`. Change no non-test code.',
          gates: [
            g.doc('tests', [
              'Unit',
              'Integration',
              'End to end',
              'Already covered',
            ]),
            g.trace('scope', 'B', ['tests']),
            g.tests('__TEST_COMMAND__', 'pass'),
            g.evidence('test-run'),
          ],
        },
      },
      {
        id: 'mutation',
        spec: fresh(
          `Use when a lilcaddie ${cfg.flow} run is in its mutation phase: proving, by mutation testing, that the tests would notice the code going wrong, before the code is changed.`,
          {
            title: 'Mutation testing',
            purpose:
              'Prove the safety net works. Mutation testing makes small deliberate mistakes in the code, one at a time, and checks the tests catch each one. Tests that pass whatever you do to the code will also pass when this run breaks it.',
            read: [
              `Read §${F}/scope.md§, §${F}/tests.md§ and §${F}/research.md§.`,
              'Look for a mutation-testing tool already set up in the repository: a config file, a script, a dependency.',
            ],
            write: `Exactly one file: §${F}/mutation.md§. Possibly more tests. One output: §mutation_score§. And at least one evidence record of kind §mutation§.`,
            template: `
# ${cfg.Name} — mutation testing

## Tool and command
The tool, the exact command, and the files it mutated. Or: "By hand", with the list of mutants below.

## Score
41 mutants: 36 killed, 5 survived. Score 88%.

## Surviving mutants
| Mutant | Where | Change made | Why it survived | Resolved by |
| ------ | ----- | ----------- | --------------- | ----------- |
| M-7 | §src/orders/export.ts:40§ | §>§ changed to §>=§ | No test at the boundary | New test "exports exactly the limit" |
`,
            steps: [
              "Decide HOW. If the repository already has a mutation tool, use it. If it has none, use the BY HAND method below. You MUST NOT install a tool without the user's agreement.",
              'Limit the run to the files in scope. Mutating the whole repository measures the wrong thing.',
              'Run it. Record the total, the number killed and the number that survived.',
              'For EVERY surviving mutant: decide whether a test should catch it. If yes, write that test, in the same three-part form, and confirm it passes on the unmutated code and FAILS on the mutant.',
              'A survivor that cannot change behaviour (an equivalent mutant) is recorded as such, with the reason. It is not counted against the score.',
              'Run the mutation testing again. Repeat from step @step(For EVERY surviving mutant) until the score is at least 80.',
              'Confirm the working tree holds NO mutant: every deliberate mistake is undone, and the whole suite passes.',
              'Call §output_set§ with key §mutation_score§ and the score as a number from 0 to 100. Pass a number, not text.',
              "Call §evidence_add§ with kind §mutation§, a summary with the three counts, and the tool's real output in §data§.",
              'Write §mutation.md§ with the three headings above. List every survivor, including the ones you resolved.',
              'Call §loop_advance§.',
            ],
            must: [
              'Compute the score as killed ÷ (killed + survived), as a percentage, leaving out only mutants you have shown to be equivalent.',
              'Record every surviving mutant by file and line, with the exact change that was made.',
              'Kill a survivor with a test of BEHAVIOUR, the kind a user of the code would care about.',
              'BY HAND, when there is no tool: for each function in scope make at least five single changes, one at a time: flip a comparison (§<§ to §<=§), negate a condition, change a constant by one, remove a statement, replace a return value. After EACH: run the tests, record killed or survived, then undo that change before making the next.',
            ],
            mustNot: [
              'You MUST NOT leave any mutant in the code. One mutant at a time, each undone before the next.',
              'You MUST NOT change the non-test code to raise the score.',
              'You MUST NOT report a score you did not measure in this phase.',
              'You MUST NOT call a mutant "equivalent" to avoid writing a test. Say exactly why no input can tell the difference.',
              'You MUST NOT write a test that asserts on internals just to kill a mutant.',
              'You MUST NOT add a mutation-testing dependency without asking the user.',
            ],
            stop: [
              'A tool is needed and none is installed. Tell the user which tool the research recommends, and ask. Offer the by-hand method as the alternative.',
              'The score cannot reach 80 because the code cannot be tested from outside. Say which code.',
              'A mutant reveals that the code already misbehaves.',
            ],
            done: [
              `§${F}/mutation.md§ exists, with the sections "Tool and command", "Score", "Surviving mutants", none empty.`,
              'The §mutation_score§ output is a number from 0 to 100, and at least 80.',
              'If the loop file gives this gate a mutation command, that command exits with code 0.',
              "The project's test command exits with code 0: no mutant was left behind.",
              'At least one evidence record of kind §mutation§ was added in this phase.',
            ],
            handoff:
              'From here the tests are fixed. The change phase may not edit them, and the suite is scored again afterwards: the score may not fall.',
          }
        ),
        loop: {
          instructions:
            'Prove the safety net works before relying on it: run mutation testing over the code in scope. For every mutant that survives, add a test that kills it. Write mutation.md, set `mutation_score` (0 to 100; at least 80 is required), and record the run as evidence of kind `mutation`. Leave no mutant in the code.',
          outputs: {
            mutation_score: {
              type: 'number',
              description:
                'Killed mutants as a percentage of all non-equivalent mutants, before the change.',
            },
          },
          gates: [
            g.mutation({
              key: 'mutation_score',
              min: 80,
              command: '__MUTATION_COMMAND__',
            }),
            g.tests('__TEST_COMMAND__', 'pass'),
            g.evidence('mutation'),
          ],
        },
      },
      {
        id: 'plan',
        description: `Use when a lilcaddie ${cfg.flow} run is in its planning phase: reviewing everything learned, then breaking the change into atomic, reversible tasks grouped into work units that own separate files.`,
        over: {
          read: [
            'Read §{F}/scope.md§ (what must stay true), §{F}/investigation.md§ (where), §{F}/research.md§ (which options exist), §{F}/impact.md§ (what to watch), §{F}/tests.md§ and §{F}/mutation.md§ (the safety net), in full.',
            'If §{F}/plan-audit.md§ exists, this is a revision: read it, and fix every finding it lists.',
            P.OBLIGATIONS_READ,
          ],
          steps: [
            'REVIEW. Compare the documents with each other. Check: (a) every §B-§ id has a test in §tests.md§; (b) the mutation score in §mutation.md§ is at least 80; (c) every risk in the impact analysis can be covered by a task; (d) the option the research recommends fits the constraints the investigation found.',
            'Write what the review found under "Review of inputs", one line per check. Write "No conflicts" where there are none. If a check fails, STOP and tell the user which check failed and why.',
            'Under "Approach", name the option from §research.md§ you will follow, by its §OPT-§ id, and say why each other option was not chosen, by id.',
            P.patternsStep('scope.md', 'under "Approach"'),
            P.OBLIGATIONS_BEFORE_STEP,
            'Write the tasks. Each task leaves the code WORKING and the tests PASSING when it is done: small steps, never one big switch.',
            'For each risk in §impact.md§, confirm a task addresses it. If none does, add one.',
            'List every file any task touches.',
            'ISOLATE. Group the tasks into work units so that every file belongs to EXACTLY ONE unit. Two tasks that touch the same file MUST be in the same unit.',
            'Give each unit a heading §### U-<n> <name>§, then a line §Files:§ listing every file it owns in backticks, then a line §Depends on:§ naming the units it needs finished first, or §none§.',
            'Number the tasks §T-1§, §T-2§, … from top to bottom. Name the §B-§ ids each must keep true.',
            'Check: no file appears in two §Files:§ lines. Check: every §B-§ id and every §OPT-§ id appears in this file.',
            'Call §loop_advance§.',
          ],
          mustNot: [
            'You MUST NOT list the same file under two units.',
            'You MUST NOT plan a task that leaves the tests failing until a later task.',
            'You MUST NOT plan any change of behaviour.',
            'You MUST NOT plan around a package or an approach that §research.md§ does not list.',
            'You MUST NOT write tasks for tests. The safety net already exists.',
            'You MUST NOT write code in this phase.',
            'You MUST NOT change any earlier document, but for the §- pattern: <id>§ lines under "Capabilities" in §scope.md§. If one is wrong, STOP.',
          ],
          done: [
            '§{F}/plan.md§ exists.',
            'It has the sections "Review of inputs", "Approach" and "Work units", and none is empty.',
            'It contains at least one id of the form §T-<number>§.',
            'It has at least one §### U-<number>§ unit; every task line is inside a unit; every unit has tasks, a §Files:§ line with at least one backticked path, and a §Depends on:§ line.',
            'No file is owned by two units, and every unit depends only on units written above it.',
            'Every §B-<number>§ id in §scope.md§ and every §OPT-<number>§ id in §research.md§ appears in §plan.md§.',
            P.PATTERNS_FIXED_DONE('scope.md'),
          ],
        },
        loop: {
          instructions:
            'First review the scope, the investigation, the research, the impact analysis and the safety net against each other. Then plan the change as small steps that each leave the tests passing: tasks as checkbox lines `- [ ] T-1 [B-1] ...`, grouped into work units `### U-1 <name>` that each own their files, with no file in two units. Name the research option you follow, and why not the others.',
          gates: [
            g.doc('plan', ['Review of inputs', 'Approach', 'Work units'], {
              ids: 'T',
            }),
            g.units(),
            g.trace('scope', 'B', ['plan']),
            g.trace('research', 'OPT', ['plan']),
            standardsGate(cfg.area, 'resolve', {
              doc: 'scope',
              id: 'standards-patterns',
            }),
          ],
        },
      },
      {
        id: 'plan-audit',
        description: `Use when a lilcaddie ${cfg.flow} run is in its plan audit phase: checking the plan against the scope and the safety net before any code is changed.`,
        over: {
          purpose:
            'Check that the scope, the safety net and the plan agree, before any code is changed. In this phase you are an auditor, not an author.',
          read: [
            'Read §{F}/scope.md§, §{F}/tests.md§, §{F}/mutation.md§ and §{F}/plan.md§, in full.',
            P.OBLIGATIONS_READ,
          ],
          template: `
# ${cfg.Name} — plan audit

## Scope coverage
| Behaviour | Tests | Tasks that touch it | Safe? |
| --------- | ----- | ------------------- | ----- |
| B-1 | export.test.ts | T-1, T-2 | yes |

## Safety of the steps
Each task that would leave the tests failing, or that cannot be undone on its own. "Every task is safe" if none.

## Findings
| ID | Severity | Where | Problem | Recommendation |
| -- | -------- | ----- | ------- | -------------- |

## Verdict
pass or revise, and the reason in one sentence.
`,
          steps: [
            'Write one row in "Scope coverage" for EVERY §B-§ id in the scope. Write "no" under "Safe?" where no test pins it.',
            'Check each task leaves the code working when it is done, on its own.',
            'Check for extras: a task that changes behaviour, or that the scope does not ask for.',
            'Check no file is listed under two work units.',
            P.OBLIGATIONS_AUDIT_STEP,
            'Write one row in "Findings" per problem, with an id §F-1§, §F-2§, … If there are none, write "No findings" under the table.',
            'Give each finding a severity: §Critical§ (a behaviour with no test; a task that changes behaviour), §Important§ (must be fixed before changing code), §Minor§ (noted only).',
            'Call §output_set§ with key §plan_verdict§: §pass§ if no Critical and no Important finding exists, otherwise §revise§.',
            'Call §loop_advance§.',
          ],
          mustNot: [
            'You MUST NOT edit §scope.md§ or §plan.md§. They are protected in this phase, and any change to them fails the gate.',
            'You MUST NOT fix the problems you find. Report them. The fix happens in the planning phase.',
            'You MUST NOT invent a finding. No findings is a valid result.',
            'You MUST NOT set §pass§ while a Critical or Important finding is open.',
          ],
          done: [
            '§{F}/plan-audit.md§ exists.',
            'It has the sections "Scope coverage", "Safety of the steps", "Findings", "Verdict", and none is empty.',
            'Every §B-<number>§ id in §scope.md§ appears in §plan-audit.md§.',
            '§scope.md§ and §plan.md§ are byte-for-byte as they were when the phase began.',
            'The §plan_verdict§ output is §pass§. With §revise§, this phase does not pass: after it fails twice, the run returns to the planning phase, which is the intended outcome.',
          ],
        },
        loop: {
          instructions:
            'Read-only: change no other document. Check the plan against the scope and the safety net: every behaviour pinned by a test, every step safe on its own. Write plan-audit.md. Set `plan_verdict` to `pass` only if nothing critical is open; `revise` sends the work back to planning.',
          protect: [
            `docs/${cfg.area}/*/scope.md`,
            `docs/${cfg.area}/*/plan.md`,
          ],
          outputs: {
            plan_verdict: {
              enum: ['pass', 'revise'],
              description: 'pass, or revise to go back to planning.',
            },
          },
          gates: [
            g.doc('plan-audit', [
              'Scope coverage',
              'Safety of the steps',
              'Findings',
              'Verdict',
            ]),
            g.trace('scope', 'B', ['plan-audit']),
            g.equals('plan_verdict', 'pass'),
          ],
          onFail: {retry: 1, then: {goto: 'plan'}},
        },
      },
      {
        id: cfg.changeId,
        base: 'implement',
        description: cfg.changeDescription,
        over: {
          title: cfg.changeTitle,
          purpose: `${cfg.verb}, one work unit at a time, keeping every test passing after every task.`,
          read: [
            'Read §{F}/plan.md§, §{F}/scope.md§ and §{F}/tests.md§.',
            'If §{F}/review.md§ exists, this is a rework: read its Findings and fix every Critical and Important one.',
            P.OBLIGATIONS_READ,
          ],
        },
        loop: buildLoop(g, cfg.verb, 'plan'),
      },
      {
        id: 'run-tests',
        over: {
          purpose:
            'Establish, with evidence, that the WHOLE test suite still passes, and that the tests are still as strong as they were.',
          write: `No file except an update to §{F}/mutation.md§. One output: §mutation_score_after§. Evidence of kinds §test-run§ and §mutation§.`,
          steps: [
            "Run the project's full test command now. Do not reuse an earlier result.",
            'Read the entire output. Note the exit code and the numbers passed, failed and skipped.',
            'Call §evidence_add§ with kind §test-run§, a summary containing those numbers, and the real output in §data§.',
            'Run the mutation testing again, the same way as before, over the CHANGED code.',
            'Call §output_set§ with key §mutation_score_after§ and the new score as a number.',
            'Add a section "After the change" to §mutation.md§ with the new counts and any new survivors.',
            'Call §evidence_add§ with kind §mutation§ and the real output.',
            'Call §loop_advance§. The gate runs the suite itself.',
          ],
          done: [
            "The project's test command exits with code 0, without timing out.",
            'No test file was added, changed or removed since the phase began.',
            'The §mutation_score_after§ output is at least 80, and not lower than §mutation_score§.',
            'At least one evidence record of kind §test-run§ was added in this phase.',
          ],
        },
        loop: {
          ...runTestsLoop(g, cfg.changeId, [
            g.mutation({
              key: 'mutation_score_after',
              min: 80,
              notBelow: 'mutation_score',
              command: '__MUTATION_COMMAND__',
            }),
          ]),
          instructions:
            'Run the whole test suite, fresh: it must pass. Then run the mutation testing again over the changed code and set `mutation_score_after`: it must be at least 80 and not lower than before. Record both runs as evidence. A failure sends the work back.',
          outputs: {
            mutation_score_after: {
              type: 'number',
              description:
                'The mutation score of the changed code. It may not be lower than before.',
            },
          },
        },
      },
      {
        id: 'review',
        over: {
          read: [
            'Read §{F}/scope.md§ and §{F}/plan.md§.',
            `Get the full diff of this ${cfg.noun}'s changes. Read every line of it.`,
          ],
        },
        loop: reviewLoop(g, cfg.changeId, {from: 'scope', ids: 'B'}),
      },
      {
        id: 'security',
        over: {
          read: [
            'Read §{F}/scope.md§, §{F}/plan.md§ and §{F}/review.md§.',
            `Get the full diff of this ${cfg.noun}'s changes. Read every line of it.`,
          ],
        },
        loop: securityLoop(g, cfg.changeId),
      },
      {
        id: 'accessibility',
        over: {
          read: [
            'Read §{F}/scope.md§ and §{F}/review.md§.',
            `Find every screen, dialog and message this ${cfg.noun} touches, from the diff.`,
          ],
        },
        loop: accessibilityLoop(g, cfg.changeId),
      },
      {
        id: 'verify',
        over: {
          title: 'Verification of parity',
          purpose:
            'Prove that nothing a user or a caller relies on has changed, and that the change is complete.',
          read: ['Read §{F}/scope.md§ and §{F}/review.md§.'],
          template: `
# ${cfg.Name} — verification

## Functional checks
| Behaviour | What I did | Before | After | ${P.EVIDENCE_COLUMN} | ${P.PARITY_ANSWER.column} |
| --------- | ---------- | ------ | ----- | -------- | ----- |
| B-1 | Requested /orders/export as a signed-in user | orders.csv, 3 rows | orders.csv, 3 rows | #12 | yes |

## Visual checks
- §screenshots/orders-after.png§ — the orders page, unchanged.

## Integration tests
The command run, its exit code, and the counts of passed and failed.

## ${cfg.completeHeading}
${cfg.completeExample}
`,
          steps: [
            'Run the program for real.',
            'For EACH §B-§ id, perform its trigger and observe the response yourself. Compare it with what the scope says the code did before. Write one row.',
            P.CRITERION_EVIDENCE_STEP,
            "Run the project's integration test command. Read the output.",
            'If the §has_ui§ output is §true§: capture a screenshot of each affected screen into the §screenshots/§ folder, as §.png§ files, and LOOK AT each. If §false§, write "No user interface."',
            P.VISUAL_REVIEW_STEP,
            ...cfg.completeSteps,
            P.OBLIGATIONS_CHECK_STEP,
            P.VERIFY_VERDICT_STEP,
            'Call §loop_advance§.',
          ],
          done: [
            '§{F}/verification.md§ exists.',
            `It has the sections "Functional checks", "Visual checks", "Integration tests", "${cfg.completeHeading}", and none is empty.`,
            P.criterionShownDone('B', 'scope', P.PARITY_ANSWER),
            "The project's integration test command exits with code 0, without timing out.",
            'If §has_ui§ is §true§: at least one real screenshot exists in §{F}/screenshots/§: a real image, at least 200 by 200 pixels, that is not one flat colour. lilcaddie opens each one. Where the loop file names a command that takes the screenshots, only the ones that command writes count.',
            'At least one evidence record of kind §verification§ was added in this phase.',
            P.OBLIGATIONS_PASS_DONE,
            P.verifyVerdictDone(cfg.changeId),
          ],
        },
        loop: verifyLoop(
          g,
          cfg.changeId,
          {from: 'scope', ids: 'B', answer: P.PARITY_ANSWER},
          [
            'Functional checks',
            'Visual checks',
            'Integration tests',
            cfg.completeHeading,
          ],
          [standardsGate(cfg.area, 'enforce', {doc: 'scope'})]
        ),
      },
      {
        id: 'audit',
        over: {
          read: [
            'Read, in this order and in full: §{F}/scope.md§, §tests.md§, §mutation.md§, §plan.md§, §review.md§, §security.md§, §verification.md§.',
          ],
        },
        loop: auditLoop(
          g,
          cfg.flow,
          'scope',
          'B',
          'Check the finished work against everything written before it: the scope, the safety net, the mutation scores, the plan, the review and the verification. Write audit.md with one row per behaviour to preserve. Set `audit_verdict` to `pass` only if every behaviour is preserved with evidence and the work is complete.'
        ),
      },
      {id: 'ship', loop: shipLoop(g, cfg.flow)},
    ],
  });
}

preserving({
  flow: 'migration',
  area: 'migrations',
  noun: 'migration',
  changed: 'migrated',
  verb: 'Migrate the code',
  Name: '<Migration name>',
  command: 'migrate',
  commandDescription:
    'Start a migration, through lilcaddie, guarded by mutation-tested tests',
  goalWhat: 'what is moving from what to what',
  slugExample: 'moment-to-date-fns',
  description:
    "Move code from one library, framework, version or pattern to another without changing behaviour: scope, investigation, research, impact, tests that pin today's behaviour, mutation testing to prove them, plan, migrate, re-test, review, parity verification, audit.",
  loopDescription:
    'A migration from scope to shipping approval. Behaviour is pinned by tests, and the tests are proven by mutation testing, before anything is moved. Documents live in docs/migrations/<slug>/.',
  next: 'Start it with: lilcaddie start migration --goal "<from what, to what>"  (or /lilcaddie-migrate <from what, to what> in your harness)',
  scopeDescription:
    'Use when a lilcaddie migration run is in its scope phase: stating what moves from what to what, and which behaviours must be exactly the same afterwards.',
  scopePurpose:
    'State what is moving, from what to what, and everything that must be exactly the same afterwards. A migration changes how the code is built. It changes nothing a user or a caller can observe.',
  scopeInstructions:
    'Write scope.md: what moves from what to what, what is in and out of scope, the behaviours that must be exactly the same afterwards as numbered items (B-1, ...), what "done" means, and under "Capabilities" a tag for each thing the code in scope does that published rules cover, or `- none`. Set `slug` first, then `has_ui`.',
  scopeSections: [
    'From',
    'To',
    'In scope',
    'Out of scope',
    'Behaviours to preserve',
    'Done means',
  ],
  scopeTemplate: `
# <Migration name>

## From
What is used today, with its version: the library, framework, API or pattern.

## To
What replaces it, with its version.

## In scope
The code that moves: packages, folders, kinds of usage.

## Out of scope
What stays as it is, and anything noticed that is not part of the move.

## Behaviours to preserve
- **B-1** WHEN a signed-in user requests an export THE SYSTEM SHALL return a CSV file with one row per order.
- **B-2** WHEN a date is shown THE SYSTEM SHALL show it in the user's time zone.

## Done means
- No file imports the old library.
- The old library is not in the dependency list.
- Every test passes.

## Capabilities
- none
`,
  scopeSteps: [
    'Write "From" and "To" with exact names and versions.',
    'Write "In scope" and "Out of scope".',
  ],
  researchOver: {
    purpose:
      'Find out how others have made this move before designing your own way. Look for the official migration guide, the list of breaking changes, tools that do the move automatically, and the ways it goes wrong.',
    steps: [
      'Write the one question under "Question": the best way to make this move.',
      'Search online for the official migration guide from the old thing to the new one, and the release notes listing breaking changes. Open and read them.',
      'Search for tools that automate the move (codemods), and for accounts of how it went wrong for others.',
      'List the ways to make the move as options §OPT-1§, §OPT-2§, …: for example all at once, piece by piece behind an adapter, or with an automated tool. Always include one that adds NO new dependency.',
      'For each package or tool, open its registry page and its repository. Record downloads, stars, the date of the last release, the licence, and whether it is maintained. Take each number from the page, today.',
      'Fill in one row of "Comparison" per option. Write "not found" in a cell you could not establish.',
      'List every breaking change that touches a behaviour in §scope.md§, by its §B-§ id, in the Recommendation.',
      'Write "Recommendation": the option you would choose, the reason, and what would change your mind.',
      'List under "Sources" the address of every page a claim came from, with the date you read it.',
      'Call §evidence_add§ with kind §research§, a one-line summary, and the searches and pages in §data§.',
      'Call §loop_advance§.',
    ],
  },
  changeId: 'migrate',
  changeTitle: 'Migrate',
  changeDescription:
    'Use when a lilcaddie migration run is in its migrate phase: moving the planned work units to the new library or pattern while every test keeps passing.',
  completeHeading: 'Leftovers',
  completeExample:
    "Searched for §from 'moment'§ in §src/§: none found. §moment§ removed from the dependency list.",
  completeSteps: [
    'For EACH condition under "Done means" in the scope, run the command or the search that decides it. Record the command and its result under "Leftovers".',
    'Search the whole repository for any remaining use of the old thing: imports, configuration, documentation, the dependency list. Record what you searched for and what you found.',
  ],
});

preserving({
  flow: 'tech-debt',
  area: 'debt',
  noun: 'change',
  changed: 'changed',
  verb: 'Make the change',
  Name: '<Name of the debt>',
  command: 'tech-debt',
  commandDescription:
    'Start paying down a piece of technical debt, through lilcaddie, guarded by mutation-tested tests',
  goalWhat: 'the debt to pay down',
  slugExample: 'split-order-service',
  description:
    "Pay down technical debt without changing behaviour: scope and the cost of leaving it, investigation, research, impact, tests that pin today's behaviour, mutation testing to prove them, plan, refactor, re-test, review, parity verification, audit.",
  loopDescription:
    'A piece of technical debt from scope to shipping approval. Behaviour is pinned by tests, and the tests are proven by mutation testing, before anything is restructured. Documents live in docs/debt/<slug>/.',
  next: 'Start it with: lilcaddie start tech-debt --goal "<the debt>"  (or /lilcaddie-tech-debt <the debt> in your harness)',
  scopeDescription:
    'Use when a lilcaddie tech-debt run is in its scope phase: stating which debt is being paid down, why now, and which behaviours must be exactly the same afterwards.',
  scopePurpose:
    'State which debt is being paid down, what it costs to leave it, and everything that must be exactly the same afterwards. This run changes how the code is built. It changes nothing a user or a caller can observe.',
  scopeInstructions:
    'Write scope.md: the debt, what it costs to leave it, what is in and out of scope, the behaviours that must be exactly the same afterwards as numbered items (B-1, ...), a measurable "done", and under "Capabilities" a tag for each thing the code in scope does that published rules cover, or `- none`. Set `slug` first, then `has_ui`.',
  scopeSections: [
    'The debt',
    'Why now',
    'In scope',
    'Out of scope',
    'Behaviours to preserve',
    'Done means',
  ],
  scopeTemplate: `
# <Name of the debt>

## The debt
What is wrong with how the code is built, with evidence: the file, its size, the duplication, the measurement.

## Why now
What it costs to leave it: the bugs it caused, the change it blocks, the time it wastes. Name specific cases.

## In scope
The code that will be restructured.

## Out of scope
What stays as it is, and any other debt noticed nearby.

## Behaviours to preserve
- **B-1** WHEN an order is placed THE SYSTEM SHALL store it with status "pending".
- **B-2** IF the cart is empty THEN THE SYSTEM SHALL refuse the order.

## Done means
- §OrderService§ is under 300 lines.
- No function in it does both validation and storage.
- Every test passes.

## Capabilities
- none
`,
  scopeSteps: [
    'Write "The debt" with something measured: a line count, a duplication, a cycle, a time.',
    'Write "Why now" naming specific bugs, blocked changes or lost time.',
    'Write "In scope" and "Out of scope".',
  ],
  researchOver: {
    purpose:
      'Find the established way to pay down this kind of debt before inventing one. Look for the named refactoring, the pattern others moved to, and tools that do it safely.',
  },
  changeId: 'refactor',
  changeTitle: 'Refactor',
  changeDescription:
    'Use when a lilcaddie tech-debt run is in its refactor phase: restructuring the planned work units in small steps while every test keeps passing.',
  completeHeading: 'Improvement',
  completeExample:
    '§OrderService§: 812 lines before, 240 after. Measured with §wc -l§.',
  completeSteps: [
    'For EACH condition under "Done means" in the scope, run the command that measures it. Record the value before (from the scope) and the value now, under "Improvement".',
    'If a condition is not met, write "not met" beside it. Do not adjust the condition.',
  ],
});
