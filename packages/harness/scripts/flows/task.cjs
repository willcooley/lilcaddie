const {
  emit,
  gatesFor,
  adapt,
  startCommand,
  shipLoop,
  buildLoop,
  handedOverReview,
  stepStarting,
  replacedIn,
  standardsGate,
  VARIABLES,
  SECURITY_VARIABLES,
  ACCESSIBILITY_VARIABLES,
  REVIEWED_REPORT_TAIL,
  APP_CONTEXT_STEP,
} = require('./lib.cjs');
const {SPECS, F: FEATURE_F} = require('./feature-specs.cjs');
const P = require('./practices.cjs');
const {TOOLS} = require('./security-phase.cjs');

const FLOW = 'task';
const AREA = 'tasks';
const F = `docs/${AREA}/<slug>`;
const g = gatesFor(AREA);
const MAX_FILES = 25;
const SIZE = {
  type: 'custom',
  name: 'change-size',
  options: {
    maxFiles: MAX_FILES,
    since: 'run',
    ignore: [`docs/${AREA}/`, '.lilcaddie/reports/'],
  },
};
const BUILD = 'build';
const TESTS = 'tests';
const use = phase => `Use when a lilcaddie task run is in its ${phase}`;
const SENSITIVE =
  'a dependency manifest, a lockfile, a migration, a deployment file, a secret file or a file under §.lilcaddie/§ or §.github/§';
const OUTGROWN = `If the work turns out to need more than ${MAX_FILES} files, or ${SENSITIVE}: STOP. Tell the person it has outgrown the task flow. They end this run and start §feature§ or §bug§. You MUST NOT split the edit or move it to get past the gate.`;
const fresh = (description, spec) => ({description, spec});

const REPLACEMENTS = [
  ['§implement§ phase', `§${BUILD}§ phase`],
  ['<Feature name>', '<Change name>'],
  ["The feature's code", 'The code of the change'],
  [', in the way the architecture describes', ''],
  [
    'Follow the conventions recorded in §investigation.md§.',
    'Follow the conventions of the code around each file you change.',
  ],
  [
    "You MUST NOT add a dependency without the user's agreement.",
    'You MUST NOT add a dependency. Work that needs one has outgrown this flow (section 6).',
  ],
  ['§spec.md§, §architecture.md§ or §tests.md§', '§spec.md§'],
  [
    'The next phase runs the whole test suite fresh. The review phase reads your changes against the plan.',
    'The next phase has a session that did not write the change review it against the spec.',
  ],
  [
    `${F}/architecture.md and the tests\nlisted for those criteria in ${F}/tests.md.`,
    `${F}/spec.md and the tests written\nfor those criteria.`,
  ],
  ['docs/features/', `docs/${AREA}/`],
  ['§report.md§ and §audit.md§', '§report.md§ and §review.md§'],
  ['extra features', 'unrelated changes'],
  ['feature', 'change'],
];
const WORDS = [[FEATURE_F, F], ...REPLACEMENTS];
/** A text the feature flow's skills hold, in this flow's words. */
const shared = value => adapt(value, WORDS);
/** The lines of a feature skill's list that begin with each of `starts`, in this flow's words. */
const lines = (from, ...starts) =>
  starts.map(start => stepStarting(shared(from), start));
/** `text` with `to` in place of `from`; throws when `from` is not in it. */
const reworded = (text, from, to) => replacedIn([text], [[from, to]])[0];

const SPEC = SPECS.spec.spec;
const PLAN = SPECS.plan.spec;
const WRITE_TESTS = SPECS.tests.spec;
const IMPLEMENT = SPECS.implement.spec;
const VERIFY = SPECS.verify.spec;
const SECURITY = SPECS.security.spec;
const ACCESSIBILITY = SPECS.accessibility.spec;
const SUITE_PASSES = stepStarting(
  SPECS['run-tests'].spec.done,
  "The project's test command exits with code 0"
);
const TESTS_UNTOUCHED = stepStarting(IMPLEMENT.done, 'No test file was');
const BACK_FROM_CHECK = 'BACK FROM CHECK';
const BACK_FROM_CHECK_STEP = `${BACK_FROM_CHECK}. If the §review_verdict§ output is §approve§ and every task in §plan.md§ is ticked, the run came back from the §check§ phase, and step 1 does not apply: the review approved the work, and then a scanner, the integration tests or a tool found a problem that no task names. Run the commands the §check§ phase runs, which that phase's skill lists under "Read first", and read what each one reports. Fix exactly that, in the files the plan's units own, even though no task names it. You still MUST NOT change a test, and if the fix needs a file that no unit owns, STOP (section 6). Then carry on with the steps below. The review is made again on what you changed.`;

const build = buildLoop(g, 'Build the change', TESTS);
const review = handedOverReview(g, {
  flow: FLOW,
  area: AREA,
  back: BUILD,
  file: `${FLOW}-review-instructions`,
  replacements: REPLACEMENTS,
});
const ship = shipLoop(g, FLOW);

emit({
  flow: FLOW,
  area: AREA,
  description: `A change too large for the quick flow that does not need the full one: a spec, a plan, the tests first, the build, a review by a session that did not write it, the scanners and the integration tests, and approval. For work of at most ${MAX_FILES} files that touches no dependency, migration, deployment or secret file; a gate measures that.`,
  loopDescription: `A change of middling size, from its spec to shipping approval, with three documents in docs/${AREA}/<slug>/: the spec, the plan and the review. For work of at most ${MAX_FILES} files that touches no dependency, migration, deployment or secret file; a gate measures that over the whole run, and anything larger goes to the feature or bug flow.`,
  next: `Start it by name with: lilcaddie start ${FLOW} --goal "<the change>"  (or /lilcaddie-${FLOW} <the change> in your harness)`,
  variables: {
    ...VARIABLES,
    ...SECURITY_VARIABLES,
    ...ACCESSIBILITY_VARIABLES,
  },
  replacements: REPLACEMENTS,
  reviewerTemplates: [review.template],
  report: `
# {{outputs.slug}} — task report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Summary:** {{outputs.summary}}

| Verdict     |                              |
| ----------- | ---------------------------- |
| Code review | {{outputs.review_verdict}} |
${REVIEWED_REPORT_TAIL}`,
  commands: [
    [
      FLOW,
      `Start a change of at most ${MAX_FILES} files through lilcaddie: spec, plan, tests, build, review, check, approval`,
      startCommand(FLOW, 'the change'),
    ],
  ],
  phases: [
    {
      id: 'spec',
      loop: {
        instructions: `Choose a slug and set it as the \`slug\` output first: every document of this run lives in docs/${AREA}/<slug>/. Write spec.md there: what must be true when this is done, as numbered acceptance criteria (AC-1, AC-2, ...) in WHEN ... THE SYSTEM SHALL ... form. Say what, never how. Set \`has_ui\` to whether a person will see a change on screen.`,
        outputs: {
          slug: {
            pattern: '^[a-z][a-z0-9-]*$',
            description:
              "Short name for the change, e.g. csv-export. It names the change's folder.",
          },
          has_ui: {
            type: 'boolean',
            description: 'True if the change alters something a person sees.',
          },
        },
        gates: [
          g.doc(
            'spec',
            ['Summary', 'Acceptance criteria', 'Non-goals', 'Open questions'],
            {ids: 'AC', forbid: ['NEEDS CLARIFICATION']}
          ),
          standardsGate(AREA, 'resolve'),
        ],
      },
      spec: fresh(
        `${use('specification phase')}: writing what must be true when the change is done, as numbered, testable acceptance criteria.`,
        {
          title: 'Specification',
          purpose:
            'State what must be true when the change is done, precisely enough that a test can decide it. It is the first of the three documents this flow asks of you, and the plan, the tests and the review are each held to it.',
          read: ['Read the goal that §loop_status§ shows.', APP_CONTEXT_STEP],
          write: `Exactly one file: §${F}/spec.md§. And two outputs: §slug§ and §has_ui§.`,
          template: `
# <Change name> — specification

## Summary
Two or three sentences: what changes for the user.

## Acceptance criteria
- **AC-1** WHEN a signed-in user requests an export THE SYSTEM SHALL return a CSV file of their orders.
- **AC-2** WHEN the export has no rows THE SYSTEM SHALL return a file with only the header row.
- **AC-3** IF the user is not signed in THEN THE SYSTEM SHALL refuse the request with status 401.

## Non-goals
What this will not do. Name specific things.

## Capabilities
- none

## Open questions
None.
`,
          steps: [
            ...lines(
              SPECS.idea.spec.steps,
              'Choose a slug:',
              'Call §output_set§ with key §slug§'
            ),
            stepStarting(SPEC.steps, 'Write the Summary.'),
            'Write one acceptance criterion for each behaviour the goal asks for. Number them §AC-1§, §AC-2§, §AC-3§, … with no gaps.',
            stepStarting(SPEC.steps, 'Add a criterion for each failure case'),
            'Write "Non-goals": what a reader might expect of this change and will not get.',
            P.CAPABILITIES_STEP,
            'Under "Open questions", write "None." once nothing is open. A question only the person can answer is asked now (section 6), and its answer is written into the criteria.',
            stepStarting(SPEC.steps, 'Call §output_set§ with key §has_ui§'),
            'Call §loop_advance§.',
          ],
          must: [
            ...lines(
              SPEC.must,
              'Write every criterion in one of exactly two forms',
              'Give every criterion exactly one behaviour',
              'Make every criterion observable',
              'Use the same word'
            ),
            ...P.SPEC_MUST,
          ],
          mustNot: [
            ...lines(
              SPEC.mustNot,
              'You MUST NOT describe how it will be built',
              'You MUST NOT renumber a criterion once written',
              'You MUST NOT write a criterion that cannot be tested',
              'You MUST NOT leave a §[NEEDS CLARIFICATION§ marker'
            ),
            'You MUST NOT change the slug after writing §spec.md§.',
            'You MUST NOT change any source file in this phase.',
          ],
          stop: [
            'The goal can be read in two ways that would produce different changes.',
            'A choice changes scope, security, privacy or what a person sees, and no safe default exists.',
            OUTGROWN,
          ],
          done: [
            stepStarting(SPECS.idea.spec.done, 'The §slug§ output is set'),
            `§${F}/spec.md§ exists.`,
            ...lines(
              SPEC.done,
              'It has the sections "Summary"',
              'It contains at least one id of the form §AC-<number>§',
              'It does not contain the text §NEEDS CLARIFICATION§',
              'The §has_ui§ output is set to a boolean',
              'It has a "Capabilities" section'
            ),
          ],
          handoff:
            'The plan MUST mention every §AC-§ id in this file, and the review answers every one of them. A gate compares them.',
        }
      ),
    },
    {
      id: 'plan',
      description: `${use('planning phase')}: reading the code a change touches, then breaking the change into atomic tasks grouped into work units that own separate files.`,
      over: {
        purpose:
          'Read the code the change touches, then break the work into atomic tasks, grouped into work units that each own their own files. Units that share no file can be built by separate workers at the same time without overlapping.',
        read: [
          'Read §{F}/spec.md§, in full.',
          'Find the code each acceptance criterion touches with §map_search§ and §map_file§. Read it, with what calls it and how it is tested today.',
          stepStarting(
            SPECS.investigate.spec.steps,
            "Read the repository's contributor instructions"
          ),
          P.OBLIGATIONS_READ,
        ],
        template: `
# <Change name> — plan

## Review of inputs
- spec.md against the code: every criterion has a place in the code, named in a task below. No conflicts.
- Size: 6 files with the tests, none of them a dependency, migration, deployment or secret file.
- Unknowns: none.

## Approach
One paragraph: the order of work, and why that order.

## Work units

### U-1 Export logic
Files: §src/orders/export.ts§, §src/orders/csv.ts§
Depends on: none
- [ ] T-1 [AC-1] Add §exportOrders§, returning one row per order for one user (§src/orders/export.ts§)
- [ ] T-2 [AC-2] Return only the header row when there are no orders (§src/orders/export.ts§)
- [ ] T-3 [AC-1] Add §toCsv§, quoting every field (§src/orders/csv.ts§)

### U-2 Export route
Files: §src/api/orders.ts§
Depends on: U-1
- [ ] T-4 [AC-1] Add §GET /orders/export§, calling §exportOrders§ (§src/api/orders.ts§)
- [ ] T-5 [AC-3] Refuse unauthenticated requests with status 401 (§src/api/orders.ts§)
`,
        steps: [
          'REVIEW. Check the spec against the code you read: (a) every acceptance criterion has a place in the code; (b) nothing in the code makes a criterion impossible; (c) the spec and the code use the same names for the same things.',
          ...lines(
            PLAN.steps,
            'Write what the review found under "Review of inputs"',
            'List every §AC-§ id from the spec.',
            'List every file any task touches.'
          ),
          P.OBLIGATIONS_PLAN_STEP,
          `SIZE. Count those files, and add the test files the next phase will write. Write the count under "Review of inputs". If it is more than ${MAX_FILES}, or one of the files is ${SENSITIVE}, the work has outgrown this flow: STOP (section 6).`,
          ...lines(
            PLAN.steps,
            'ISOLATE.',
            'Give each unit a heading',
            'Order the units',
            'Number the tasks',
            'Check: no file appears in two',
            'Write the Approach paragraph',
            'Call §loop_advance§.'
          ),
        ],
        mustNot: [
          ...lines(
            PLAN.mustNot,
            'You MUST NOT list the same file under two units.',
            'You MUST NOT list a folder in §Files:§',
            'You MUST NOT make a unit depend on a unit below it.',
            'You MUST NOT add a task that serves no acceptance criterion.',
            'You MUST NOT write tasks for tests.',
            'You MUST NOT write code in this phase.'
          ),
          'You MUST NOT change §spec.md§. If it is wrong, STOP.',
        ],
        stop: [
          'A criterion cannot be delivered with the code as it is.',
          stepStarting(PLAN.stop, 'Delivering the spec needs something'),
          OUTGROWN,
        ],
        handoff: `The §${TESTS}§ phase writes a failing test for each criterion. The §${BUILD}§ phase gives each work unit to one worker, which may touch only that unit's files.`,
      },
      loop: {
        instructions:
          'Read the code the change touches, and write what you find against the spec. Then break the work into atomic tasks, each a checkbox line `- [ ] T-1 [AC-1] ...`, grouped into work units `### U-1 <name>` that each own their files. No file may belong to two units, so that units can be built by separate workers without overlapping. Every acceptance criterion must be covered by a task.',
        gates: [
          g.doc('plan', ['Review of inputs', 'Approach', 'Work units'], {
            ids: 'T',
          }),
          g.units(),
          g.trace('spec', 'AC', ['plan']),
        ],
      },
    },
    {
      id: TESTS,
      loop: {
        instructions:
          'Write the tests before the code: Arrange, Act, Assert, and mostly unit tests, fewer integration tests, fewest end to end. Write no document. Then run them: they must FAIL, because the change is not made yet. The gate runs the test command itself.',
        gates: [g.tests('__TEST_COMMAND__', 'fail')],
      },
      spec: fresh(
        `${use('test-writing phase')}: writing failing tests for the acceptance criteria before the change is made.`,
        {
          title: WRITE_TESTS.title,
          purpose: WRITE_TESTS.purpose,
          read: [
            `Read §${F}/spec.md§ and §${F}/plan.md§.`,
            stepStarting(
              WRITE_TESTS.read,
              'Read up to two existing test files'
            ),
            P.OBLIGATIONS_READ,
          ],
          write: 'The test files themselves. No document.',
          steps: [
            ...lines(
              WRITE_TESTS.steps,
              'For each acceptance criterion, choose the LOWEST level',
              'Write the tests.'
            ),
            P.OBLIGATIONS_TEST_STEP,
            ...lines(
              WRITE_TESTS.steps,
              "Run the project's test command.",
              'Confirm the new tests FAIL.',
              'Confirm each new test fails because the behaviour is missing'
            ),
            'Call §loop_advance§. The gate runs the test command itself.',
          ],
          must: [
            'Write at least one test for every §AC-§ id in §spec.md§, and name the id in the name of the test or in a comment beside it.',
            P.TEST_LEVELS,
            ...lines(
              WRITE_TESTS.must,
              'Put exactly one action',
              'Name each test for the behaviour',
              'Assert on outcomes a caller can observe'
            ),
            ...P.TEST_FIRST_MUST,
            ...P.TEST_MUST,
          ],
          mustNot: shared(WRITE_TESTS.mustNot),
          stop: [...WRITE_TESTS.stop, OUTGROWN],
          done: [
            stepStarting(
              WRITE_TESTS.done,
              "The project's test command exits with a non-zero code"
            ),
          ],
          handoff: shared(WRITE_TESTS.handoff),
        }
      ),
    },
    {
      id: BUILD,
      base: 'implement',
      description: `${use('build phase')}: building planned work units against tests that already exist, within the size a task is allowed, delegating each unit to a subagent where the harness has them.`,
      over: {
        read: [
          `Read §{F}/spec.md§ and §{F}/plan.md§, and the tests the §${TESTS}§ phase wrote.`,
          P.OBLIGATIONS_READ,
        ],
        steps: [
          BACK_FROM_CHECK_STEP,
          ...shared(IMPLEMENT.steps).flatMap(step =>
            step.startsWith('Call §output_set§ with key §summary§')
              ? [
                  'Run the whole test command, not only the tests of each unit, and read the output.',
                  step,
                ]
              : [step]
          ),
        ],
        mustNot: replacedIn(shared(IMPLEMENT.mustNot), [
          [
            'no unrelated changes.',
            `no unrelated changes. The one exception is the ${BACK_FROM_CHECK} step: what the §check§ phase found is fixed though no task names it.`,
          ],
        ]),
        stop: [
          ...lines(
            IMPLEMENT.stop,
            'A unit needs to change a file owned by another unit',
            'A test is wrong.'
          ),
          OUTGROWN,
        ],
        done: [
          ...shared(IMPLEMENT.done),
          `The run changed at most ${MAX_FILES} files since it began, the documents in §{F}/§ not counted, and none of them is ${SENSITIVE}.`,
          SUITE_PASSES,
        ],
      },
      loop: {
        ...build,
        instructions: `${build.instructions} Keep the whole run to at most ${MAX_FILES} files, and to no dependency, migration, deployment or secret file: the gate measures this from git, counting every file changed since the run began, and runs the tests itself.`,
        gates: [SIZE, ...build.gates, g.tests('__TEST_COMMAND__', 'pass')],
      },
    },
    {
      id: 'review',
      description: `${use('code review phase')}: having a session that did not write the change review it from the instructions lilcaddie writes, which hold only the specification and the change.`,
      over: review.over,
      loop: {
        ...review.loop,
        instructions: reworded(
          review.loop.instructions,
          '`changes` sends the work back.',
          `\`changes\` sends the work back to the \`${TESTS}\` phase, and from there to \`${BUILD}\`.`
        ),
      },
    },
    {
      id: 'check',
      loop: {
        instructions:
          'Run the security scanners the project has set and the integration tests: the gate runs both itself and requires them clean. If the work has a user interface (`has_ui` is true), take screenshots of each state a user sees into the screenshots/ folder of the run folder, and run the accessibility tool. Write no document. The gate also counts again every file the run changed since it began. A failure sends the work back.',
        gates: [
          SIZE,
          g.security({tools: TOOLS, mode: 'clean'}),
          g.tests('__INTEGRATION_COMMAND__', 'pass'),
          g.shots(),
          g.accessibility(),
          standardsGate(AREA, 'enforce'),
        ],
        onFail: {retry: 2, then: {goto: BUILD}},
      },
      spec: fresh(
        `${use('check phase')}: running the security scanners and the integration tests over a reviewed change, and for work with a user interface taking screenshots and running the accessibility tool, before a person is asked to approve it.`,
        {
          title: 'Check',
          purpose:
            'Run the checks that need the whole change in place: the security scanners, the integration tests and, for work with a user interface, screenshots and the accessibility tool. lilcaddie runs each of them itself, so this phase asks for no document and nothing rests on what you say.',
          read: [`Read §${F}/spec.md§.`],
          write: `No document. If §has_ui§ is §true§: screenshots in §${F}/screenshots/§.`,
          steps: [
            stepStarting(SECURITY.steps, 'Run each scanner the loop file sets'),
            ...lines(
              VERIFY.steps,
              "Run the project's integration test command.",
              'Where the project uses rule packs (',
              'If the §has_ui§ output is §true§: capture one screenshot',
              'Open and LOOK AT each screenshot.'
            ),
            'If the §has_ui§ output is §true§: run the accessibility tool against every screen this change touches, set to check WCAG 2.2 level AA. Use the command the loop file sets ("Read first" shows it), or a tool this project already has. Then go through each of those screens using only the keyboard.',
            `Call §loop_advance§. If a scanner, the integration tests or a tool found a problem in this change, do not fix it here: call §loop_advance§ each time it refuses, until the run returns to the §${BUILD}§ phase.`,
          ],
          must: [
            'Read the full output of every command you run.',
            stepStarting(SECURITY.must, 'Report a scanner you could not run'),
          ],
          mustNot: [
            stepStarting(
              shared(VERIFY.mustNot),
              'You MUST NOT change any code or test in this phase.'
            ),
            ...lines(
              SECURITY.mustNot,
              'You MUST NOT turn a scanner off',
              'You MUST NOT install a scanner.'
            ),
            ...lines(
              VERIFY.mustNot,
              'You MUST NOT save a screenshot',
              'You MUST NOT reuse a screenshot',
              'You MUST NOT update a baseline or snapshot image'
            ),
            'You MUST NOT write a document in this phase.',
          ],
          stop: [
            ...lines(
              SECURITY.stop,
              'A scanner the loop file sets is not installed.',
              'You find a secret, a key or a credential'
            ),
            'A scanner reports something in code this change did not touch. Tell the person: it is theirs to triage.',
            'The work has a user interface and you cannot run it: no browser, no credentials, no data, no server.',
            stepStarting(
              ACCESSIBILITY.stop,
              'The work has a user interface and no accessibility tool'
            ),
          ],
          done: [
            stepStarting(SECURITY.done, 'Every scanner the loop file sets'),
            ...lines(
              VERIFY.done,
              "The project's integration test command exits with code 0",
              'If §has_ui§ is §true§: at least one real screenshot'
            ),
            stepStarting(
              ACCESSIBILITY.done,
              'If §has_ui§ is §true§ and the loop file sets an accessibility command'
            ),
            TESTS_UNTOUCHED,
            `The run still changed at most ${MAX_FILES} files since it began, the documents in §${F}/§ not counted, and none of them is ${SENSITIVE}.`,
          ],
          handoff: `The last phase waits for a person to approve the change. If this phase fails three times, the run returns to the §${BUILD}§ phase, and the review is made again on what is changed there.`,
        }
      ),
    },
    {
      id: 'ship',
      description: `${use('ship phase')}: handing a finished, reviewed and checked change to a human for the decision to ship.`,
      over: {
        purpose:
          "The work is built, reviewed and checked. Whether it ships is a human's decision, not yours.",
        read: ['Read §{F}/review.md§ and §{F}/report.md§.'],
      },
      loop: {
        ...ship,
        instructions: reworded(
          ship.instructions,
          'finished and audited',
          'finished, reviewed and checked'
        ),
      },
    },
  ],
});
