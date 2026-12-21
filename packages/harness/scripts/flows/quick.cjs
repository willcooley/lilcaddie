const P = require('./practices.cjs');
const {
  out,
  named,
  renderSkill,
  gatesFor,
  standardsGate,
  VARIABLES,
  SECURITY_VARIABLES,
  APP_CONTEXT_STEP,
} = require('./lib.cjs');

const FLOW = 'quick';
const AREA = 'changes';
const F = `docs/${AREA}/<slug>`;
const g = gatesFor(AREA);
const MAX_FILES = 10;
const SIZE = {
  type: 'custom',
  name: 'change-size',
  options: {maxFiles: MAX_FILES, since: 'run', ignore: [`docs/${AREA}/`]},
};
const SLOP = {
  type: 'custom',
  name: 'slop-score',
  mode: 'observe',
  options: {ignore: [`docs/${AREA}/`]},
};
const ANY_FILE = ['**'];
const TOOLS = [
  {name: 'semgrep', command: '__SAST_COMMAND__'},
  {name: 'trivy', command: '__SCA_COMMAND__'},
  {name: 'gitleaks', command: '__SECRETS_COMMAND__'},
];
const use = phase => `Use when a lilcaddie quick run is in its ${phase}`;
const OUTGROWN = `If the work turns out to need more than ${MAX_FILES} files, or a dependency, a migration, a deployment file, a secret or anything under §.lilcaddie/§ or §.github/§: STOP. Tell the person it has outgrown the quick flow. They end this run and start §feature§ or §bug§. You MUST NOT split the edit or move it to get past the gate.`;

const PHASES = [
  {
    id: 'plan',
    description: `${use('plan phase')}: writing one page that says what a small change is, why, and how it will be known to be done, before any code is touched.`,
    loop: {
      instructions: `Say what this change is on one page. Choose a slug and set it as the \`slug\` output first, then write docs/${AREA}/<slug>/change.md with four sections: "What changes", "Why", "Done when" (numbered AC-1, AC-2, …: things a test can check), and "Capabilities" (a tag for each thing the change touches that published rules cover, or \`- none\`). Change no code yet.`,
      outputs: {
        slug: {
          pattern: '^[a-z][a-z0-9-]*$',
          description:
            "Short name for the change, e.g. fix-plus-sign-login. It names the change's folder.",
        },
      },
      gates: [
        g.doc('change', ['What changes', 'Why', 'Done when'], {
          ids: 'AC',
          minIds: 1,
        }),
        standardsGate(AREA, 'resolve', {doc: 'change'}),
      ],
    },
    spec: {
      title: 'Plan',
      purpose:
        'Write down, on one page, what this change is and how anyone will know it is done. It is the whole of the paperwork in this flow, so it has to be exact: the tests are written against it and the person approves against it.',
      read: [
        APP_CONTEXT_STEP,
        'Find the code the change touches with §map_search§ and §map_file§, and read it.',
      ],
      write: `One output, §slug§, and exactly one file: §${F}/change.md§.`,
      steps: [
        'Choose a slug: lower case, digits and hyphens. Call §output_set§ with key §slug§.',
        `Write §${F}/change.md§ with these four sections, each under a §##§ heading: "What changes" (the behaviour, and the files you expect to touch), "Why" (who needs it, in a sentence or two), "Done when" (acceptance criteria numbered §AC-1§, §AC-2§, …, each something a test can check), "Capabilities".`,
        P.CAPABILITIES_STEP,
        'Call §loop_advance§.',
      ],
      must: [
        'Name the files you expect to change. If you cannot yet, read more code first.',
        'Write each acceptance criterion so that a test can pass or fail on it.',
      ],
      mustNot: [
        'You MUST NOT change any source file in this phase.',
        'You MUST NOT write a criterion nobody could check ("works well", "is clean").',
      ],
      stop: [
        'The goal is not specific enough to write acceptance criteria for. Ask the person what done looks like.',
        OUTGROWN,
      ],
      done: [
        `§${F}/change.md§ exists with "What changes", "Why" and "Done when", none of them empty.`,
        'It has at least one numbered §AC-<n>§ item.',
        P.CAPABILITIES_DONE,
        'The §slug§ output is set.',
      ],
      handoff:
        'The next phase makes the change and its tests, working from this page.',
    },
  },
  {
    id: 'build',
    description: `${use('build phase')}: making a small change and the tests that prove each of its acceptance criteria, within the size a quick change is allowed.`,
    loop: {
      instructions: `Make the change described in docs/${AREA}/<slug>/change.md, and a test for each acceptance criterion. Keep it small: at most ${MAX_FILES} files in the whole run, and no dependency, migration, deployment or secret file. The gate measures this from git, counting every file changed since the run began, and runs the tests itself.`,
      allow: ANY_FILE,
      gates: [SIZE, g.tests('__TEST_COMMAND__', 'pass')],
      onFail: {retry: 3, then: 'escalate'},
    },
    spec: {
      title: 'Build',
      purpose:
        'Make the change, with a test for each acceptance criterion. lilcaddie measures what the run changed and runs the tests itself: neither rests on what you say.',
      read: [`Read §${F}/change.md§.`, P.OBLIGATIONS_READ],
      write: `The source and test files the change needs: at most ${MAX_FILES} files in all.`,
      steps: [
        P.OBLIGATIONS_BEFORE_STEP,
        'For each acceptance criterion, write a test that fails without the change. Run it and see it fail.',
        'Make the change. Run the tests until they pass.',
        'Run the whole test command, not only your new tests.',
        'Call §loop_advance§.',
      ],
      must: [
        'Have at least one test for every §AC-<n>§ in §change.md§.',
        'Leave every existing test passing.',
      ],
      mustNot: [
        'You MUST NOT delete, skip or weaken a test to make the suite pass.',
        `You MUST NOT edit §${F}/change.md§ to match what you built. If the page is wrong, stop and say so.`,
      ],
      stop: [
        OUTGROWN,
        'A test you did not write fails and you cannot tell why.',
      ],
      done: [
        `The run changed at most ${MAX_FILES} files since it began, none of them a dependency, migration, deployment, secret or §.lilcaddie/§ file.`,
        'The test command passes, run by lilcaddie.',
      ],
      handoff:
        'The next phase runs the security scanners over the repository as it now stands.',
    },
  },
  {
    id: 'check',
    description: `${use('check phase')}: running the security scanners over a small change and reading its diff once more before a person is asked to approve it.`,
    loop: {
      instructions:
        'Read the whole diff of this change once more, as someone who did not write it. The gate runs the security scanners the project has set and requires them clean, and counts again every file the run changed since it began. Record one evidence record of kind "checked" saying what you read and what you looked for.',
      allow: ANY_FILE,
      gates: [
        g.security({tools: TOOLS, mode: 'clean'}),
        g.evidence('checked'),
        SIZE,
        SLOP,
        g.tests('__TEST_COMMAND__', 'pass'),
        standardsGate(AREA, 'enforce', {doc: 'change'}),
      ],
      onFail: {retry: 2, then: {goto: 'build'}},
    },
    spec: {
      title: 'Check',
      purpose:
        'Look at the change once more before a person does. The short flow drops the written reviews, not the checks: the scanners still run, the tests still run, and you read the diff as a reviewer would.',
      read: [
        `Read §${F}/change.md§.`,
        'Get the full diff of the change. Read every line of it.',
      ],
      write:
        'No file. One evidence record of kind §checked§. A fix, if the scanners or your reading find something.',
      steps: [
        'For each line of the diff ask: can input from outside reach this, and what happens with input I did not expect? Is anything logged, stored or sent that should not be?',
        'Check each acceptance criterion against the diff: is it met, and does a test show it?',
        P.OBLIGATIONS_CHECK_STEP,
        'Fix what you find, and run the tests again.',
        'Call §evidence_add§ with kind §checked§ and a summary of what you read and what you looked for.',
        'Call §loop_advance§. The gate runs the scanners; fix what they report in this change.',
      ],
      must: [
        'Read the diff itself, not your memory of writing it.',
        'Say in the evidence record what you checked, not that it is fine.',
      ],
      mustNot: [
        'You MUST NOT silence a scanner finding in the code you changed. Fix it.',
        'You MUST NOT change a scanner’s configuration or its command.',
      ],
      stop: [
        'A scanner reports something in code this change did not touch. Tell the person: it is theirs to triage.',
        OUTGROWN,
      ],
      done: [
        'Each scanner the project has set ran and found nothing.',
        P.OBLIGATIONS_PASS_DONE,
        'One evidence record of kind §checked§ was made in this phase.',
        `The tests still pass, and the run still changed at most ${MAX_FILES} files since it began, a fix made in this phase included.`,
      ],
      handoff: 'The last phase waits for a person to approve the change.',
    },
  },
  {
    id: 'ship',
    description: `${use('ship phase')}: showing a person a finished small change and waiting for their approval.`,
    loop: {
      instructions:
        'The change is made and checked. Show the person what changed, against each acceptance criterion, and end your turn. Only a human approves.',
      gates: [{type: 'approval'}],
    },
    spec: {
      title: 'Ship',
      purpose:
        'Put the finished change in front of a person. A short flow still ends with someone deciding.',
      read: [`Read §${F}/change.md§.`],
      write: 'No file.',
      steps: [
        'Tell the person, for each acceptance criterion, what was done and which test shows it. Name the files changed.',
        'Say anything you are unsure of, and anything you saw that this change did not address.',
        'Call §loop_advance§ once. It answers that a human must approve: that is the answer to expect.',
        'End your turn. The person approves with §lilcaddie approve§ from their own terminal.',
        'After they have approved, call §loop_advance§ once more. The run then completes.',
      ],
      must: ['Report what happened, including what you did not check.'],
      mustNot: [
        'You MUST NOT commit, push or merge unless the person asks.',
        'You MUST NOT call §loop_advance§ a second time before the person has approved.',
      ],
      stop: ['You have shown the change. Stop and wait for the person.'],
      done: ['A human has approved this phase.'],
      handoff: 'Nothing follows this phase.',
    },
  },
];

for (const phase of PHASES) {
  out(
    FLOW,
    `skills/${named(`${FLOW}-${phase.id}`)}/SKILL.md`,
    renderSkill(FLOW, phase.id, phase.description, phase.spec)
  );
}
out(
  FLOW,
  `loops/${FLOW}.json`,
  JSON.stringify(
    {
      $schema: '../schema/loop.schema.json',
      name: FLOW,
      description: `A small change, start to approval: one page saying what and why, the change with its tests, the security scanners, and a person's approval. For work of at most ${MAX_FILES} files that touches no dependency, migration, deployment or secret; a gate measures that, and anything larger goes to the feature or bug flow.`,
      budget: {maxIterations: 30},
      phases: PHASES.map(phase => ({
        id: phase.id,
        title: phase.spec.title,
        skill: named(`${FLOW}-${phase.id}`),
        ...phase.loop,
      })),
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  'flow.json',
  JSON.stringify(
    {
      name: FLOW,
      description:
        'A small change with the checks kept and the paperwork dropped: a one-page plan, the change and its tests, the scanners, and approval. A gate measures that the change stays small.',
      include: ['../shared'],
      variables: {
        test_command: VARIABLES.test_command,
        test_report: VARIABLES.test_report,
        ...SECURITY_VARIABLES,
      },
      next: 'Start it with: lilcaddie start quick --goal "<the change>"  (or /lilcaddie-quick <the change> in your harness)',
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `commands/${named(FLOW)}.md`,
  `
---
description: "Make a small change through lilcaddie's short flow: plan, build, check, approval"
---
Make this small change: $ARGUMENTS

Follow these steps exactly, in order.

1. Call §loop_status§.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal. Do NOT start another run. Do nothing else.
3. ${APP_CONTEXT_STEP}
4. Call §loop_start§ with §loop§ set to §${FLOW}§ and §goal§ set to the
   change described above.
5. Read the phase that §loop_start§ returns. Load the skill it names and
   follow that skill exactly.
6. When the skill says to, call §loop_advance§. Then repeat step 5 for the
   next phase.

Rules:

- You MUST use the skill named by the current phase.
- This flow is for a small change. lilcaddie measures it: more than
  ${MAX_FILES} files, or a dependency, migration, deployment, secret,
  §.lilcaddie/§ or §.github/§ file, and the gate stops the run. When that
  happens, STOP and tell me; I decide whether to start the full flow. You
  MUST NOT split or move the edit to get past the gate.
- You MUST NOT skip a phase, reorder phases, or do a later phase's work early.
- You MUST NOT work around a gate that answers "not yet". Fix what it lists.
- You MUST STOP and tell me where things stand when: lilcaddie says a human is
  needed; a skill says to stop and ask; or you need an answer from me.
`
);
