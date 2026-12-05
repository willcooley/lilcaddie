const P = require('./practices.cjs');
const {
  out,
  renderSkill,
  startCommand,
  shipLoop,
  gatesFor,
  VARIABLES,
  REPORT_TAIL,
  TEST_GLOBS,
  APP_CONTEXT_STEP,
  named,
} = require('./lib.cjs');

const FLOW = 'testing';
const AREA = 'testing';
const F = `docs/${AREA}/<slug>`;
const g = gatesFor(AREA);

const use = phase => `Use when a lilcaddie testing run is in its ${phase}`;
const quoted = names => names.map(name => `"${name}"`).join(', ');
const doc = name => `docs/${AREA}/*/${name}.md`;

const ONLY_HERE = [`docs/${AREA}/**`];
const PROOF = `docs/${AREA}/*/proof/**`;
const RUNS = 5;

const SECTIONS = {
  survey: ['Scope', 'Commands', 'Inventory', 'Shape today', 'Known trouble'],
  flaky: ['Runs', 'Flaky tests', 'Failing every time', 'Not reproduced'],
  stabilized: ['Fixes', 'Application changes', 'Left unfixed'],
  structure: [
    'Pyramid as found',
    'Changes',
    'Removed or merged',
    'Pyramid now',
    'Left as it is',
  ],
  scenarios: ['Sources', 'Scenarios', 'Defects found', 'Not covered'],
  review: ['Scope', 'Probes', 'Findings', 'Verdict'],
  strengthened: ['Answers', 'Left as it is'],
  verification: [
    'Stability',
    'Shape',
    'What the suite now catches',
    'Defects for a person',
    'Not done',
  ],
};

const repeat = (expect, extra = {}) => ({
  type: 'custom',
  name: 'tests-repeat',
  options: {
    area: AREA,
    command: '__TEST_COMMAND__',
    report: '__TEST_REPORT__',
    expect,
    runs: RUNS,
    ...extra,
  },
});
const traceAny = (from, ids, into) => {
  const gate = g.trace(from, ids, into);
  return {...gate, options: {...gate.options, allowNone: true}};
};

const GATE_COMMAND =
  'Know the command lilcaddie itself runs at this phase’s gate: the tests, §__TEST_COMMAND__§. Run the same one, so you see what the gate will see.';
const GATE_REPEATS = `Know what lilcaddie itself does at this phase's gate: it runs the tests, §__TEST_COMMAND__§, ${RUNS} times in a row and compares the result of every test across the runs. Run the same command, so you see what the gate will see.`;

const NO_CHANGE = `You MUST NOT change any file outside §${F}/§ in this phase: no test, no source, no configuration. lilcaddie checks this from git when you advance.`;
const TESTS_NOT_APP =
  'You MUST NOT change what the application does. This run changes tests. The one exception is a seam a test cannot do without: a clock, a random source or an address passed in where it was reached for directly, with the behaviour unchanged for every existing caller. Name each such change in this phase’s document.';
const NO_HIDING = [
  'You MUST NOT make a test pass by running it again: no retry setting, no retry loop, no "flaky" marker that reruns it.',
  'You MUST NOT skip, disable, comment out or delete a test to get a passing run. A test that should go is named in this phase’s document with the reason.',
  'You MUST NOT make a test pass by waiting longer: no added sleep, no raised time limit, unless you measured that the work itself needs the time and you say so.',
];
const NO_DEPENDENCY =
  'You MUST NOT add or upgrade a dependency, a test library or a tool. If the work needs one, STOP: that is the person’s decision.';
const UNRELATED_FILE =
  'The gate says a file outside this run’s folder changed, and it is something the test command itself writes (a report, a coverage folder, a snapshot). Say which file: it belongs in §.gitignore§, and adding it is the person’s decision.';
const DEFECT_RULE =
  'A test that fails because the APPLICATION is wrong has found a defect. Do not fix the application and do not weaken the test. Keep the test, marked with the test runner’s own "expected to fail" marker (for example §it.fails§ in Vitest, §test.failing§ in Jest, §xfail§ in pytest) and a comment naming its §D-§ id, so the suite passes today and the marker complains on the day the defect is fixed. Never use skip for this.';

const AAA_RULES = [
  'Arrange, Act, Assert, in that order and once each: the set-up, then ONE action on the code under test, then the checks of what that action did. A test with two actions is two tests.',
  'Name each test for the behaviour it proves and the situation it proves it in ("refuses an order with no lines"), not for the function it calls.',
  'No branch and no loop inside a test. A test that decides what to check can decide to check nothing.',
  'Write every expected value as a literal worked out by hand from what the code is meant to do. You MUST NOT compute it with the code under test, with a copy of its formula, or by pasting what a run printed.',
  'Check what the action returned or changed. A check that a stand-in was called is allowed only where the call IS the behaviour: a message sent, a payment requested.',
];

const PYRAMID_RULES = [
  'A unit test runs one unit with nothing outside the process: no file, no network, no database, no clock. An integration test runs several real parts together or one part against something real: a database, the file system, another process. An end-to-end test runs the whole program the way a user or a caller reaches it.',
  P.TEST_LEVELS,
  'Keep at the higher level only what that level alone can prove: that the parts are connected, that a real database accepts the query, that the program starts and one whole journey works.',
];

const PHASES = [
  {
    id: 'survey',
    description: `${use('survey phase')}: choosing the part of a test suite to improve and counting what is there, level by level, before any test is changed.`,
    loop: {
      instructions: `Say which tests this run improves and count what is there. Choose a slug and set it as the \`slug\` output first, then write docs/${AREA}/<slug>/survey.md with five sections: ${quoted(SECTIONS.survey)}. Record the counts as evidence of kind \`inventory\`. Change no test and no code.`,
      allow: ONLY_HERE,
      outputs: {
        slug: {
          pattern: '^[a-z][a-z0-9-]*$',
          description:
            "Short name for the part of the suite being improved, e.g. orders-tests. It names the run's folder.",
        },
      },
      gates: [g.doc('survey', SECTIONS.survey), g.evidence('inventory')],
    },
    spec: {
      title: 'Survey',
      purpose:
        'Decide which tests this run improves, and write down what is there now: how many tests at each level, how long they take, and what is already known to be wrong. Everything later is measured against this page, so it holds counts, not impressions.',
      read: [
        APP_CONTEXT_STEP,
        'Read the goal. Find with §map_search§ the code it names, and the tests of that code.',
        'Call §memory_recall§ with "flaky test" and with the subject of the goal. An earlier session may have recorded a test that fails now and then.',
      ],
      write: `One output, §slug§, one file, §${F}/survey.md§, and at least one evidence record of kind §inventory§.`,
      template: `
# <Part of the suite> — survey

## Scope
The tests this run improves, as folders or patterns, and the code they test. What is left out, and why.

## Commands
- The whole suite: §__TEST_COMMAND__§ — 3 min 10 s.
- One file: §npx vitest run src/orders/list.test.ts§.
- In another order, if the runner can: §npx vitest run --sequence.shuffle§.

## Inventory
| Level | Files | Tests | Time | Where they live |
| ----- | ----- | ----- | ---- | --------------- |
| Unit | 41 | 388 | 9 s | beside the source, §*.test.ts§ |
| Integration | 12 | 74 | 95 s | §test/integration/§ |
| End to end | 9 | 61 | 86 s | §e2e/§ |

## Shape today
What the counts say, in two or three sentences: where the time goes, and which level carries checks a lower one could.

## Known trouble
Tests people already distrust: skipped, marked to retry, commented out, or named in an issue or a note. One line each, with the file.
`,
      steps: [
        'Choose a slug: lower case, digits and hyphens. Call §output_set§ with key §slug§.',
        'Write "Scope". If the goal names no part of the suite, take the whole suite when it runs in under ten minutes; otherwise take the part the goal is closest to and say what is left out.',
        'Write "Commands": the command that runs the whole suite, how to run one file and one test, and how to run in a different or shuffled order if the test runner can. Run each once, so that what you write is known to work, and give the time the suite took.',
        `Classify every test file in scope by what it really does, not by its folder or its name. ${PYRAMID_RULES[0]}`,
        'Fill in "Inventory" from that, one row per level, with counts you counted.',
        'Search the tests in scope for skip markers, retry settings, sleeps and commented-out tests. List each under "Known trouble" with its file. Write "None found" and what you searched for if there are none.',
        'Write "Shape today".',
        'Call §evidence_add§ with kind §inventory§, a one-line summary of the counts, and in §data§ the commands you ran and the real output the counts come from.',
        'Call §loop_advance§.',
      ],
      must: [
        'Count. Every number on the page comes from a command you ran or a list you made in this session.',
        'Classify a test by what it touches when it runs. A file called §unit§ that opens a database is an integration test.',
        ...P.TRUTH_MUST,
      ],
      mustNot: [
        NO_CHANGE,
        'You MUST NOT judge or fix anything here. This phase reports what exists.',
        'You MUST NOT estimate a count or a time.',
      ],
      stop: [
        'There are no tests in the part of the code the goal names. Say so: writing a first suite is a different piece of work.',
        'The test command does not run here, or needs a service, an account or a credential you do not have.',
        'The suite takes so long that five runs in a row are not practical. Say how long one run takes; the person narrows the scope or lowers the number of runs in the loop file.',
        UNRELATED_FILE,
      ],
      done: [
        'The §slug§ output is set.',
        `§${F}/survey.md§ exists with the sections ${quoted(SECTIONS.survey)}, none of them empty.`,
        'At least one evidence record of kind §inventory§ was added in this phase.',
        `Nothing outside §docs/${AREA}/§ was changed.`,
      ],
      handoff:
        'The next phase hunts for flaky tests inside this scope. The restructuring phase starts from the "Inventory" table and must end with a better one.',
    },
  },
  {
    id: 'flaky',
    description: `${use('flaky diagnosis phase')}: finding the tests that pass on one run and fail on another, reproducing each, and tracing each to its cause before anything is fixed.`,
    loop: {
      instructions: `Find the flaky tests and diagnose each one. Run the suite repeatedly, and each suspect alone and in another order. Write flaky.md with four sections: ${quoted(SECTIONS.flaky)}. Number each flaky test F-1, F-2, … with the exact name the test report gives it, how to reproduce it, and its cause. Record the repeated runs as evidence of kind \`flaky-run\`. Change no test and no code: lilcaddie runs the suite ${RUNS} times itself and every test it sees change must be named.`,
      allow: ONLY_HERE,
      protect: [doc('survey')],
      gates: [
        g.doc('flaky', SECTIONS.flaky),
        repeat('find', {doc: 'flaky'}),
        g.evidence('flaky-run'),
      ],
      onFail: {retry: 3, then: 'escalate'},
    },
    spec: {
      title: 'Flaky tests: diagnosis',
      purpose:
        'Find every test that does not give the same answer on every run, and find out why, before touching any of them. A flaky test is fixed by removing its cause. A fix made before the cause is known is a guess, and the usual guess (run it again, wait longer) hides a real fault in the test or in the application.',
      read: [
        `Read §${F}/survey.md§: the scope, the commands, and "Known trouble".`,
        GATE_REPEATS,
      ],
      write: `Exactly one file: §${F}/flaky.md§. And at least one evidence record of kind §flaky-run§. lilcaddie writes §${F}/proof/flaky.json§ itself: what it saw over its own runs.`,
      template: `
# <Part of the suite> — flaky tests

## Runs
| What was run | Times | Failed runs |
| ------------ | ----- | ----------- |
| §__TEST_COMMAND__§ | 10 | 3 |
| the same, shuffled | 5 | 4 |
| §orders.test.ts§ alone | 20 | 0 |

## Flaky tests

### F-1 §orders › lists the newest order first§
- **Seen:** failed 3 of 10 whole-suite runs; never alone.
- **Reproduce:** run §orders.test.ts§ after §import.test.ts§: fails every time.
- **Cause:** shared state. §import.test.ts§ leaves two orders in the table; this test assumes it is empty.
- **Kind:** order and shared state.
- **Where the fault is:** the tests (no clean-up in §import.test.ts§, line 88).
- **Fix to make:** each test creates and removes its own rows.

## Failing every time
Tests that failed on every run: broken, not flaky. The exact name of each, and what it reports.

## Not reproduced
Tests under "Known trouble" in the survey that did not fail here, with how many times and in which ways each was run.
`,
      steps: [
        `Run the whole suite at least ${RUNS} times in a row. Note for each run which tests failed. Where the test runner writes a report, compare the reports; do not rely on reading the output.`,
        'If the runner can change the order of tests, or run them in parallel and in sequence, run each way at least three times. A test that passes only in one order is flaky.',
        'Take every test that failed at least once, and every test under "Known trouble" in the survey. Run each one ALONE at least ten times. Then run its file alone.',
        'For a test that fails only in company, find the test that spoils it: run it after each half of the tests that ran before it, and halve again, until one remains.',
        'Read the test and the code it runs, and find the cause. It is one of these kinds. TIME: it reads the clock, the date or the time zone, or waits a fixed time for work to finish. ORDER AND SHARED STATE: it needs another test to have run, or not to have; they share a variable, a file, a row, a port, a cache. CONCURRENCY: work is started and not waited for, or two things race for one resource. RANDOMNESS: a random value with no fixed seed, or an order that is not promised (a set, a map, a directory listing). OUTSIDE WORLD: the network, another service, the speed of the machine, the locale. LEAKS: a timer, a handle, a listener or a server left open by an earlier test. If it fits none, say what you saw and write "cause not found".',
        'Prove the cause: change the condition you blame and show the result follow it. Make the test fail every time (set the clock, fix the order, slow the racing side) or pass every time. Do this in a scratch copy of the test under this run’s folder, or by a setting on the command line; the tests themselves stay as they are.',
        'Decide where the fault is: in the test, or in the application. A race in the application that a test happens to expose is a defect in the application, and the test is right.',
        'Write each flaky test under "Flaky tests" as §### F-<n> <its exact name in the test report>§, with the six lines of the template.',
        'Write "Failing every time" and "Not reproduced". Write "None" plus what you ran if a section has nothing.',
        'Call §evidence_add§ with kind §flaky-run§, a one-line summary, and in §data§ the commands and the real counts of each repeated run.',
        `Call §loop_advance§. lilcaddie runs the suite ${RUNS} times itself. If it names a test that §flaky.md§ does not, that test is flaky too: diagnose it the same way, add it, and advance again.`,
        'If a test is flaky for a reason a later session would trip over, call §memory_write§ with one self-contained sentence naming the test and the cause.',
      ],
      must: [
        'Name every flaky test exactly as the test report names it, so that lilcaddie can find it.',
        'Reproduce before you explain. A cause you did not make happen on purpose is a guess: write "cause not proven" beside it.',
        'Say for each one how often it failed and out of how many runs.',
        'Say for each one whether the fault is in the test or in the application.',
        ...P.TRUTH_MUST,
      ],
      mustNot: [
        NO_CHANGE,
        'You MUST NOT fix anything here, however small. The fix is the next phase, after the cause is written down.',
        'You MUST NOT call a test "probably fine" because it passed. Passing ten times shows it did not fail ten times; say that.',
        'You MUST NOT leave out a test lilcaddie saw change because you could not reproduce it. Name it, and write what you tried.',
        `You MUST NOT edit §${F}/proof/flaky.json§ or §${F}/survey.md§.`,
      ],
      stop: [
        'A flaky test’s cause is in the application: a real race, a real leak. Report it. The person decides whether this run goes on with the tests, or stops for the application to be fixed first.',
        'A test needs something outside this machine to run at all.',
        'The suite hangs on some runs and you cannot find what hangs.',
        UNRELATED_FILE,
      ],
      done: [
        `§${F}/flaky.md§ exists with the sections ${quoted(SECTIONS.flaky)}, none of them empty.`,
        `lilcaddie ran the tests ${RUNS} times, and §flaky.md§ contains the exact name of every test whose result changed between those runs and of every test that failed in all of them.`,
        'At least one evidence record of kind §flaky-run§ was added in this phase.',
        `Nothing outside §docs/${AREA}/§ was changed.`,
      ],
      handoff:
        'The next phase fixes each §F-§ item. From there on §flaky.md§ and the record lilcaddie made are protected, and every test named in that record must pass on every run, under the same name.',
    },
  },
  {
    id: 'stabilize',
    description: `${use('stabilize phase')}: removing the diagnosed cause of each flaky test so that it gives the same result on every run, without retries, skips or longer waits.`,
    loop: {
      instructions: `Fix each flaky test by removing the cause flaky.md gives for it. No retry, no skip, no longer wait, no renamed test. Write stabilized.md with three sections: ${quoted(SECTIONS.stabilized)}, answering every F id. lilcaddie then runs the suite ${RUNS} times: every run must pass, every test must give the same result each time, and every test it recorded as flaky must pass in all of them.`,
      protect: [doc('survey'), doc('flaky'), PROOF],
      gates: [
        g.doc('stabilized', SECTIONS.stabilized),
        traceAny('flaky', 'F', ['stabilized']),
        repeat('steady', {kept: true}),
      ],
      onFail: {retry: 3, then: {goto: 'flaky'}},
    },
    spec: {
      title: 'Flaky tests: the fix',
      purpose:
        'Make every flaky test give the same answer on every run by removing its cause. The suite is only worth running when a failure means something is wrong. lilcaddie judges this phase by running the suite several times itself.',
      read: [
        `Read §${F}/flaky.md§: each §F-§ item, its cause and the fix it names.`,
        GATE_REPEATS,
      ],
      write: `Changes to tests and their helpers, and exactly one document: §${F}/stabilized.md§.`,
      template: `
# <Part of the suite> — flaky tests fixed

## Fixes
- **F-1** §import.test.ts§ now removes the orders it creates; §orders.test.ts§ creates the two it needs. Failed 0 of 20 whole-suite runs afterwards, 0 of 10 shuffled.
- **F-2** The test passed the clock in (§now: () => FIXED§) instead of reading it. Failed 0 of 20.

## Application changes
Every line changed outside the tests, with why the test could not do without it and why no caller sees a difference. "None." if there are none.

## Left unfixed
An §F-§ item whose cause is a defect in the application, or was not found: its id, what was done instead, and what the person has to decide.
`,
      steps: [
        'Take the §F-§ items one at a time. For each, make the fix its diagnosis names, by its kind. TIME: pass the clock in and set it; wait for the condition (the promise, the event, the row), never for a number of milliseconds. ORDER AND SHARED STATE: each test creates what it needs and removes it; nothing is shared that a test can change. CONCURRENCY: wait for everything the test started before it checks and before it ends. RANDOMNESS: fix the seed, or sort before comparing what has no promised order. OUTSIDE WORLD: put a stand-in where the test leaves this machine, and only there. LEAKS: close in the test’s own clean-up everything it opened, on the failing path too.',
        'After each fix, run that test alone ten times, then in the company that used to break it. Both must pass every time. If not, the diagnosis was wrong: say so under "Left unfixed" and STOP.',
        'For a test listed under "Failing every time": find out whether the test or the application is wrong. If the test, correct it. If the application, see the next step.',
        `${DEFECT_RULE} List it under "Left unfixed" with a §D-§ id, and STOP to tell the person before you advance.`,
        `When every item is done, run the whole suite ${RUNS} times, and in a shuffled order where the runner can. Every run must pass.`,
        'Write §stabilized.md§: one line for every §F-§ id under "Fixes" or under "Left unfixed", with the runs that show it.',
        'Call §loop_advance§.',
      ],
      must: [
        'Remove the cause that was diagnosed. If the fix you want to make does not match the diagnosis, the diagnosis is not finished.',
        'Keep the name of every test that was recorded as flaky. lilcaddie looks for it by name.',
        'Answer every §F-§ id from §flaky.md§ in §stabilized.md§.',
        ...P.TEST_MUST.slice(2, 3),
      ],
      mustNot: [
        ...NO_HIDING,
        TESTS_NOT_APP,
        NO_DEPENDENCY,
        'You MUST NOT weaken what a test checks to make it steady: no looser comparison, no removed assertion.',
        `You MUST NOT edit §flaky.md§, §survey.md§ or anything under §${F}/proof/§. They are protected.`,
      ],
      stop: [
        'A test is flaky because the application has a race, a leak or another real defect. Report it with what shows it.',
        'A fix needs a change to the application that an existing caller could notice.',
        'A fix needs a new dependency or a new tool.',
        'After its fix a test still fails now and then.',
      ],
      done: [
        `§${F}/stabilized.md§ exists with the sections ${quoted(SECTIONS.stabilized)}, none of them empty, and names every §F-§ id in §flaky.md§.`,
        `lilcaddie ran the tests ${RUNS} times: no test failed, every test gave the same result in each run, and every test it recorded as flaky or failing passed in all of them under its recorded name.`,
        '§survey.md§, §flaky.md§ and the record are unchanged.',
      ],
      handoff:
        'With the suite steady, a failure from here on means a change broke something. The next phase changes the shape of the tests and relies on that.',
    },
  },
  {
    id: 'structure',
    description: `${use('structure phase')}: moving each check to the lowest level of the testing pyramid that can prove it and rewriting tests as Arrange, Act, Assert, without losing anything the suite catches.`,
    loop: {
      instructions: `Reshape the tests in scope. Pyramid: move each check to the lowest level that can prove it, so there are more unit tests than integration tests and more of those than end-to-end tests. Arrange, Act, Assert: one action per test, expected values written out, nothing a reader needs hidden in a helper. Lose nothing the suite catches. Write structure.md with five sections: ${quoted(SECTIONS.structure)}, and record what you compared as evidence of kind \`structure\`. The suite must pass.`,
      protect: [doc('survey'), doc('flaky'), doc('stabilized'), PROOF],
      gates: [
        g.doc('structure', SECTIONS.structure),
        g.tests('__TEST_COMMAND__', 'pass'),
        g.evidence('structure'),
      ],
      onFail: {retry: 3, then: 'escalate'},
    },
    spec: {
      title: 'Structure: the pyramid, and Arrange, Act, Assert',
      purpose:
        'Give the suite the shape that keeps it fast and readable: many small tests that say exactly what broke, fewer that check the parts are connected, and a handful that run the whole program. And give each test one shape, so a reader can see in a glance what is set up, what is done, and what is expected. Nothing the suite catches today may be lost on the way.',
      read: [
        `Read §${F}/survey.md§, above all "Inventory" and "Shape today".`,
        'Read every test file in scope before changing any. Know what each test proves.',
        GATE_COMMAND,
      ],
      write: `Changes to tests and their helpers, one document, §${F}/structure.md§, and at least one evidence record of kind §structure§.`,
      template: `
# <Part of the suite> — structure

## Pyramid as found
The "Inventory" table from the survey, and each thing wrong with it: a check made at a higher level that a lower one can prove, the same check made at two levels, a seam between two parts that no test crosses.

## Changes
- **S-1** (pyramid) Eleven end-to-end tests of order validation became unit tests of §validateOrder§ in §validate.test.ts§. One end-to-end test stays: a refused order shows its message.
- **S-2** (AAA) §"creates and cancels an order"§ did two things. It is now §"creates an order"§ and §"cancels an open order"§.
- **S-3** (AAA) The expected total in §totals.test.ts§ was computed with the same formula as the code. It is now the literal §42.50§, worked out by hand.

## Removed or merged
| Test | What it proved | Where that is proved now |
| ---- | -------------- | ------------------------ |

## Pyramid now
The same table, counted again after the changes, with the time each level takes.

## Left as it is
What breaks a rule below and was not changed, with the reason: for example an end-to-end test that is the only proof the program starts.
`,
      steps: [
        'Copy the "Inventory" table under "Pyramid as found". Then go through the integration and end-to-end tests in scope one by one and ask of each: what does it prove, and what is the lowest level that can prove the same? List every one whose answer is a lower level than it has.',
        'Look for the opposite fault too: two parts each tested alone, with a stand-in for the other on both sides, and no test in which the real two meet. List each such seam.',
        'PYRAMID. For each listed check: write it at the lower level first, and see it pass. Then prove it catches what the old test caught: break the code the way the old test would notice, see the NEW test fail, and put the code back. Only then remove the check from the higher level, or the whole test if nothing else was in it. Add one integration test for each seam you listed.',
        'AAA. Go through every test in scope against the rules under "You MUST". Rewrite each test that breaks one: split a test with two actions; replace a computed expected value with a literal; move back into the test the input and the expected value that a helper or a shared set-up hides; replace a check that cannot fail with one that compares exact values; remove branches and loops.',
        'Before you change a test, write down one small change to the code that makes it fail. After you change it, that same change must still make it fail. Check this for real on every test you move down a level and on every test you split; put the code back each time.',
        'Number each change §S-1§, §S-2§, … under "Changes", marked (pyramid) or (AAA), one line each. Changes of the same kind to tests of the same code are one item.',
        'Fill in "Removed or merged": one row for every test that no longer exists under its old name, with where what it proved is proved now.',
        'Count again and fill in "Pyramid now" in the form of the "Inventory" table.',
        'Write "Left as it is". If the tests in scope already follow every rule, write "Nothing to change" under "Changes" with what you checked, and change nothing.',
        'Run the whole suite. Call §evidence_add§ with kind §structure§, a one-line summary, and in §data§ the counts before and after and, for each test moved or split, the change to the code that was shown to fail it.',
        'Call §loop_advance§.',
      ],
      must: [
        ...PYRAMID_RULES,
        ...AAA_RULES,
        ...P.TEST_MUST,
        'Account under "Removed or merged" for every test that is gone.',
      ],
      mustNot: [
        TESTS_NOT_APP,
        ...P.TEST_MUST_NOT,
        ...NO_HIDING,
        NO_DEPENDENCY,
        'You MUST NOT remove a check from a higher level before the lower-level test that replaces it has been seen to fail on broken code.',
        'You MUST NOT leave broken code behind. After every deliberate break, restore the file and confirm with §git diff§ that only tests changed.',
        'You MUST NOT rewrite a test only to make it look different. A test that already follows the rules stays as it is.',
        `You MUST NOT edit §survey.md§, §flaky.md§, §stabilized.md§ or anything under §${F}/proof/§.`,
      ],
      stop: [
        'A check can only move down a level if the application is restructured to let a unit be run alone. Say which, and what it would take: that is another run.',
        'A rewritten test fails and the old one passed: either the old test proved nothing or the application is wrong. Say which test.',
        'Following a rule would mean deleting a test with nothing to replace it.',
      ],
      done: [
        `§${F}/structure.md§ exists with the sections ${quoted(SECTIONS.structure)}, none of them empty.`,
        'The tests pass when lilcaddie runs them.',
        'At least one evidence record of kind §structure§ was added in this phase.',
        'The earlier documents and the record are unchanged.',
      ],
      handoff:
        'The next phase adds tests the suite never had. It places each at the lowest level that can prove it and writes it as Arrange, Act, Assert, by the same rules.',
    },
  },
  {
    id: 'scenarios',
    description: `${use('scenarios phase')}: writing tests from situations that really happen to the software, with the expected result decided before the code is run, to find defects nobody knows about.`,
    loop: {
      instructions: `Write tests from what really happens to this software, to find what nobody knows is broken. Gather situations from the history of fixes, the documentation, the public interface and the data it meets. Decide each expected result from what the software is meant to do, BEFORE running it. Write scenarios.md with four sections: ${quoted(SECTIONS.scenarios)}; number the scenarios SC-1, SC-2, … and each defect found D-1, D-2, …. A test that finds a defect stays, marked as expected to fail; do not fix the application. Set \`defects_found\` to how many there are. Record the runs as evidence of kind \`scenario\`. The suite must pass.`,
      protect: [doc('survey'), doc('flaky'), doc('stabilized'), PROOF],
      outputs: {
        defects_found: {
          type: 'number',
          description:
            'How many defects in the application the scenario tests found: the number of D- items in scenarios.md. 0 if none.',
        },
      },
      gates: [
        g.doc('scenarios', SECTIONS.scenarios, {ids: 'SC', minIds: 5}),
        g.tests('__TEST_COMMAND__', 'pass'),
        g.evidence('scenario'),
      ],
      onFail: {retry: 3, then: 'escalate'},
    },
    spec: {
      title: 'Scenarios: tests that look for what nobody knows',
      purpose:
        'Find defects the developer does not know about. Tests written by the person who wrote the code check what that person thought of. This phase starts from the other end: what really happens to the software, in the hands of real users with real data, and what it promised to do then. Each scenario’s expected result is decided before the code is run, so the test can disagree with the code. A scenario that fails has done its job.',
      read: [
        `Read §${F}/survey.md§ and §${F}/structure.md§: what is tested, at which level.`,
        'Read what the software promises: its README and documentation, the comments and types of its public interface, its error messages. These say what SHOULD happen; the code says what does.',
        GATE_COMMAND,
      ],
      write: `New tests, one document, §${F}/scenarios.md§, one output, §defects_found§, and at least one evidence record of kind §scenario§.`,
      template: `
# <Part of the suite> — scenarios

## Sources
- §git log --grep=fix -- src/orders§: 14 fixes in a year, 6 of them about dates.
- §README.md§, "Importing orders": promises a file of any size is read.
- The types of §importOrders§: accepts a §string§ with no stated limit.

## Scenarios

### SC-1 A shop in Auckland imports orders on the day the clocks go back
- **Why it is likely:** 6 of the last 14 fixes were about dates; no test sets a time zone.
- **Expected, and where that comes from:** every order keeps its local date (README, "Dates are the shop's own").
- **Level and test:** unit, §dates.test.ts§, §"keeps the local date across the end of daylight saving"§.
- **Result:** FAILED as written: the order moves to the day before. Defect D-1.

### SC-2 Two people cancel the same order at the same moment
- **Why it is likely:** …
- **Expected, and where that comes from:** …
- **Level and test:** …
- **Result:** passed. Shown able to fail: with the check in §cancel.ts§ line 31 removed, it fails.

## Defects found
- **D-1** (from SC-1) Orders imported in the hour the clocks go back are dated a day early. Seen with §TZ=Pacific/Auckland§, input §2026-04-05T02:30§. The test is kept as expected to fail in §dates.test.ts§.

## Not covered
Situations that are likely and were not tested here, with what each would need.
`,
      steps: [
        'Gather sources, and list each under "Sources" with what it told you. (a) The history of fixes: §git log§ for the code in scope, reading what broke before; faults come back, and come in families. (b) What the software promises: documentation, interface, error messages. (c) An issue tracker or a support log, if you can read one. (d) The data it meets: read the formats it accepts and where the input comes from. (e) §memory_recall§ with the subject of the code.',
        'Write candidate situations from the sources, each as one sentence about a real person or a real caller doing a real thing: "A user pastes a list copied from a spreadsheet, with a blank last line." Go through these families and take from each whatever applies to this code. REAL DATA: empty, one item, very many; text with accents, emoji, right-to-left script, a byte-order mark, Windows line endings; duplicates; the largest value and one more. TIME: midnight, the end of a month, a leap day, the change to and from daylight saving, two time zones, a clock that goes backwards. SEQUENCES: the same thing done twice; done, undone and done again; steps in an unusual order; a second action before the first has finished. INTERRUPTION: a failure half-way through, then a retry; a file that ends early; a process that is stopped and started. TWO AT ONCE: two callers on the same record. OLD AND NEW: data written by an earlier version; a setting that is missing. REFUSALS: a caller who may not; input that is almost valid.',
        'Choose the scenarios most likely to find something: prefer where fixes cluster, where the survey shows few tests, where the code handles input from outside, and where a promise in the documentation has no test. At least five; number them §SC-1§, §SC-2§, … .',
        'For each scenario, BEFORE running anything, write "Expected, and where that comes from": the exact result, and the sentence of the documentation, the type, the error message or the earlier fix it follows from. If nothing says what should happen, write "not specified" and ask the person; do not make the code’s present behaviour the expectation.',
        'Write each test at the lowest level that can prove it, as Arrange, Act, Assert, with the expected value as a literal. Use real-looking input: the names, sizes and shapes the sources show.',
        'Run each new test. If it PASSES: prove it can fail. Break the code in the one place the scenario is about, see the test fail, restore the code, and note the break under "Result". A test that still passes on broken code proves nothing: rewrite it.',
        'If it FAILS: read the code and decide which is wrong. If the test is wrong (your expectation had no source, or you misread the source), correct the test and say so. If the application does not do what it promised, that is a defect: number it §D-1§, §D-2§, … under "Defects found" with the smallest input that shows it and what was expected.',
        DEFECT_RULE,
        'Where one rule must hold for every input of a kind and the repository ALREADY has a library that generates test inputs, write that rule as one test over generated inputs, with a fixed seed.',
        'Write "Not covered".',
        'Call §output_set§ with key §defects_found§ and the number of §D-§ items, 0 if none.',
        'Run the whole suite. Call §evidence_add§ with kind §scenario§, a one-line summary (how many scenarios, how many defects), and in §data§ the real output of the run and of each deliberate break.',
        'For each defect, call §memory_write§ with one self-contained sentence: what is wrong, the input that shows it, and the test that is waiting for the fix.',
        'Call §loop_advance§.',
      ],
      must: [
        'Decide and write the expected result before the code is run, and name where it comes from.',
        'Start every scenario from something that happens outside the code: a user, a caller, a file, a clock. Not from a line of the code you want to cover.',
        'Show for every new test that passes that it fails when the code is broken in the place it is about.',
        'Report a defect exactly as it was seen, with the smallest input that shows it.',
        ...AAA_RULES,
        ...P.TEST_MUST.slice(0, 5),
      ],
      mustNot: [
        'You MUST NOT fix a defect you find. A defect is this phase’s result. Fixing it is another run, which the person starts.',
        'You MUST NOT change an expectation to match what the code does, unless you can name the source that says the code is right.',
        'You MUST NOT write a test whose expected value came from running the code.',
        'You MUST NOT skip a failing scenario test, delete it, or leave it failing. It is corrected, or it is kept as expected to fail with its §D-§ id.',
        'You MUST NOT use real customer data, a production system or a credential. Make input that looks real.',
        TESTS_NOT_APP,
        ...P.TEST_MUST_NOT,
        NO_DEPENDENCY,
        'You MUST NOT leave broken code behind. After every deliberate break, restore the file and confirm with §git diff§ that only tests and this run’s folder changed.',
        `You MUST NOT edit the earlier documents or anything under §${F}/proof/§.`,
      ],
      stop: [
        'Nothing says what the software should do in a situation that matters: no documentation, no type, no message. Ask the person what is right.',
        'A defect loses or corrupts stored data, or lets a caller do what they may not. Tell the person at once, before going on.',
        'The test runner has no way to mark a test as expected to fail. Ask the person how a known defect is to be kept in the suite.',
        'A scenario can only be tested with a service, an account or a new dependency.',
      ],
      done: [
        `§${F}/scenarios.md§ exists with the sections ${quoted(SECTIONS.scenarios)}, none of them empty, and at least five numbered §SC-<n>§ items.`,
        'The §defects_found§ output is set to a number.',
        'The tests pass when lilcaddie runs them: a test that found a defect is marked as expected to fail, not skipped.',
        'At least one evidence record of kind §scenario§ was added in this phase.',
      ],
      handoff:
        'The next phase reviews every test in scope as an adversary, these new ones included. The last phase gives the person each §D-§ item, to fix in a run of its own.',
    },
  },
  {
    id: 'review',
    description: `${use('adversarial review phase')}: attacking the tests in scope by breaking the code on purpose to see whether any test notices, and recording every weakness found.`,
    loop: {
      instructions: `Review the tests as someone who wants them to be wrong. Break the application on purpose, one small change at a time, and see whether any test fails; restore the code after each. Write review.md with four sections: ${quoted(SECTIONS.review)}. Number each break P-1, P-2, … with whether a test caught it, and each weakness W-1, W-2, …. Record the real output of the probes as evidence of kind \`probe\`. Change no test and leave no break behind: lilcaddie checks from git that nothing outside docs/${AREA}/ differs when you advance.`,
      allow: ONLY_HERE,
      protect: [
        doc('survey'),
        doc('flaky'),
        doc('stabilized'),
        doc('structure'),
        doc('scenarios'),
        PROOF,
      ],
      gates: [
        g.doc('review', SECTIONS.review, {ids: 'P', minIds: 5}),
        g.evidence('probe'),
      ],
    },
    spec: {
      title: 'Adversarial review',
      purpose:
        'Find out whether the tests would notice if the code were wrong, by making it wrong. A reviewer who reads tests asks "does this look right?". An adversary asks "how can this code be broken with every test still passing?", and then tries it. Every break no test notices is a hole in the suite, found here instead of by a user.',
      read: [
        `Read §${F}/survey.md§ for the scope, and §${F}/structure.md§ and §${F}/scenarios.md§ for what was changed and added.`,
        'Read the tests in scope and the code they test, as if someone else had written both.',
        'If your harness has subagents, give this whole phase to one that has seen none of the earlier phases, with this skill and the scope. A reviewer who wrote the tests defends them.',
      ],
      write: `Exactly one file: §${F}/review.md§. And at least one evidence record of kind §probe§. Every change made to the code while probing is undone before you advance.`,
      template: `
# <Part of the suite> — adversarial review

## Scope
The test files and the code reviewed, and how the places to probe were chosen.

## Probes
| Id | File and line | The break | Caught by | Result |
| -- | ------------- | --------- | --------- | ------ |
| P-1 | §cancel.ts:31§ | removed the check that the order is open | §"refuses to cancel a shipped order"§ | caught |
| P-2 | §totals.ts:12§ | §>=§ became §>§ | nothing | SURVIVED |
| P-3 | §import.ts:54§ | error swallowed: returns §[]§ | nothing | SURVIVED |

## Findings
- **W-1** (Critical, from P-2) No test has an order exactly at the free-shipping limit. Needs: one test at the limit and one a cent under.
- **W-2** (Important, from P-3) A failed import is indistinguishable from an empty one in every test. Needs: a test that the failure is reported.
- **W-3** (Important) §"saves the order"§ checks only that §save§ was called, not what was stored.
- **W-4** (Minor) Three tests are named after functions, not behaviour.

## Verdict
How many probes were caught and how many survived, the worst hole, and whether the suite can be trusted for this code today.
`,
      steps: [
        'Run the suite once and confirm it passes, and that §git status§ shows nothing changed outside this run’s folder. If not, STOP.',
        'Choose where to probe: the code with the most at stake (money, permissions, stored data, input from outside), the code every test added or changed in this run is about, and the places where the tests looked thin when you read them. At least five places; more for a larger scope.',
        'For each place, make ONE small wrong change of a kind a tired developer could make: turn a comparison round or move it by one; remove a check or a line; return a constant or an empty result; swap two arguments; drop the handling of a failure; forget to wait for something. Run the tests that should notice, then the whole suite if they do not. Write the row under "Probes": §P-<n>§, where, the break, and the test that failed or "nothing".',
        'After EVERY probe, restore the file (§git checkout -- <file>§, or undo exactly your edit) and confirm with §git diff§ that the code is as it was. Never have two breaks in place at once.',
        'If the repository ALREADY has a mutation-testing tool, run it on the scope as well and add the mutants that survived as further rows.',
        'For every probe that survived, write a finding §W-<n>§ naming the probe, what no test checks, and the test that is needed.',
        'Then read the tests themselves as an adversary and add a finding for each of these: a test that cannot fail (no comparison with an exact value; only "is defined", "does not throw", "was called"); an expected value produced by the code or by a copy of its formula; a stand-in for the very thing under test; a test that passes when run alone but needs another to have run; a wait for a fixed time; a missing refusal (the allowed case is tested, the forbidden one is not); a boundary with no test exactly at it; a name that says something the test does not prove; a scenario test marked as expected to fail with no §D-§ id.',
        'Mark each finding Critical (a defect in money, permissions or stored data would pass unnoticed), Important (a likely defect would pass unnoticed, or a test proves nothing), or Minor.',
        'Write "Verdict".',
        'Call §evidence_add§ with kind §probe§, a one-line summary (how many probes, how many survived), and in §data§ the real output of the test run for each probe.',
        'Run §git status§ once more: nothing outside this run’s folder may differ. Then call §loop_advance§.',
      ],
      must: [
        'Really make each break and really run the tests. A probe you only thought about is not a probe.',
        'Record a probe that was caught as well as one that survived. The count of both is the result.',
        'Restore the code after every probe, and check that you did.',
        ...P.REVIEW_MUST.slice(0, 1),
        'Write each finding so that someone who did not see the probe can write the missing test from it.',
      ],
      mustNot: [
        'You MUST NOT change, add or remove a test in this phase. The next phase does that, from your findings.',
        `You MUST NOT leave any change outside §${F}/§ when you advance. lilcaddie checks this from git.`,
        'You MUST NOT choose only breaks you expect to be caught.',
        'You MUST NOT soften a finding because the hole is old, or because it is in a test this run wrote.',
        'You MUST NOT report a survivor as "probably covered elsewhere". Run the whole suite and know.',
        `You MUST NOT edit the earlier documents or anything under §${F}/proof/§.`,
      ],
      stop: [
        'The suite does not pass before any probe is made.',
        'A probe shows that the application is already wrong: the "break" changes nothing because the code never did the right thing. Report it as a defect.',
        'You cannot restore the code to how it was.',
        UNRELATED_FILE,
      ],
      done: [
        `§${F}/review.md§ exists with the sections ${quoted(SECTIONS.review)}, none of them empty, and at least five numbered §P-<n>§ probes.`,
        'At least one evidence record of kind §probe§ was added in this phase.',
        `Nothing outside §docs/${AREA}/§ differs from how it was when the phase began: every probe was undone and no test was changed.`,
      ],
      handoff:
        'The next phase answers every §W-§ finding: a gate checks that each one is named there, with the test that closes it or the reason it stays.',
    },
  },
  {
    id: 'strengthen',
    description: `${use('strengthen phase')}: closing each hole an adversarial review found in the tests, and proving each is closed by repeating the break that got through.`,
    loop: {
      instructions: `Close the holes the review found. For each W finding, write or correct the test it asks for, then repeat the break that survived and see the test fail; restore the code. Write strengthened.md with two sections: ${quoted(SECTIONS.strengthened)}, answering every W id. Record the repeated probes as evidence of kind \`probe\`. The suite must pass.`,
      protect: [
        doc('survey'),
        doc('flaky'),
        doc('stabilized'),
        doc('structure'),
        doc('scenarios'),
        doc('review'),
        PROOF,
      ],
      outputs: {
        defects_found: {
          type: 'number',
          required: false,
          description:
            'Raised by one for each defect in the application that a test written in this phase uncovers.',
        },
      },
      gates: [
        g.doc('strengthened', SECTIONS.strengthened),
        traceAny('review', 'W', ['strengthened']),
        g.tests('__TEST_COMMAND__', 'pass'),
        g.evidence('probe'),
      ],
      onFail: {retry: 3, then: 'escalate'},
    },
    spec: {
      title: 'Strengthen',
      purpose:
        'Close each hole the review found, and prove it is closed the same way it was found: by making the break again and watching a test fail this time.',
      read: [
        `Read §${F}/review.md§: every row under "Probes" marked as survived, and every §W-§ finding.`,
        GATE_COMMAND,
      ],
      write: `New and corrected tests, one document, §${F}/strengthened.md§, and at least one evidence record of kind §probe§.`,
      template: `
# <Part of the suite> — strengthened

## Answers
- **W-1** Added §"ships free at exactly the limit"§ and §"charges shipping one cent under the limit"§ in §totals.test.ts§. P-2 repeated: now caught by the first.
- **W-2** Added §"reports a file that cannot be read"§. P-3 repeated: caught.
- **W-3** §"saves the order"§ now reads the order back and compares it whole.

## Left as it is
- **W-4** Renaming left for the team: the names are used in a dashboard. (Minor.)
`,
      steps: [
        'Take the findings in order: Critical, then Important, then Minor.',
        'For each one, write the test it asks for, or correct the test it names, at the lowest level that can prove it, as Arrange, Act, Assert, with the expected value worked out by hand from what the code is meant to do.',
        'Run the new test: it must pass on the code as it is. If it FAILS, the hole was hiding a defect in the application: do not fix the application; keep the test as expected to fail, give the defect the next free §D-§ id, add it to your answer, and raise the §defects_found§ output by one with §output_set§.',
        'For a finding that came from a probe: make that same break again, run the test, and see it fail. Restore the code and confirm with §git diff§. If the test still passes on the broken code, it does not close the hole: write it again.',
        'Write one line for every §W-§ id under "Answers", or under "Left as it is" with the reason. Every Critical and Important finding MUST be under "Answers".',
        'Run the whole suite. Call §evidence_add§ with kind §probe§, a one-line summary, and in §data§ the real output of each repeated probe.',
        'Call §loop_advance§.',
      ],
      must: [
        'Answer every §W-§ id from §review.md§ in §strengthened.md§.',
        'Repeat the probe behind each finding that has one, and see it caught.',
        ...AAA_RULES,
        ...P.TEST_MUST.slice(0, 5),
      ],
      mustNot: [
        'You MUST NOT leave a Critical or Important finding under "Left as it is".',
        'You MUST NOT fix a defect in the application that a new test uncovers.',
        TESTS_NOT_APP,
        ...P.TEST_MUST_NOT,
        ...NO_HIDING,
        NO_DEPENDENCY,
        'You MUST NOT leave broken code behind. After every repeated probe, restore the file and confirm with §git diff§.',
        `You MUST NOT edit §review.md§, the other earlier documents or anything under §${F}/proof/§.`,
      ],
      stop: [
        'A finding cannot be closed without changing what the application does or how it is built.',
        'A finding is wrong: the probe was caught after all, or the test it calls weak is not. Say which and why; the person decides.',
        'A new test uncovers a defect that loses or corrupts stored data, or lets a caller do what they may not.',
      ],
      done: [
        `§${F}/strengthened.md§ exists with the sections ${quoted(SECTIONS.strengthened)}, neither of them empty, and names every §W-§ id in §review.md§.`,
        'The tests pass when lilcaddie runs them.',
        'At least one evidence record of kind §probe§ was added in this phase.',
        'The earlier documents and the record are unchanged.',
      ],
      handoff:
        'The next phase changes nothing. lilcaddie runs the finished suite several times, and you write down what it is now worth.',
    },
  },
  {
    id: 'verify',
    description: `${use('verification phase')}: proving that an improved test suite is steady over repeated runs and writing down what it now catches and what it still does not.`,
    loop: {
      instructions: `Change nothing. lilcaddie runs the finished suite ${RUNS} times: every run must pass and every test must give the same result each time. Write verification.md with five sections: ${quoted(SECTIONS.verification)}, from the earlier documents and from runs you make now. Set \`summary\` to one sentence. Record the runs as evidence of kind \`verification\`.`,
      allow: ONLY_HERE,
      protect: [
        ...TEST_GLOBS,
        ...Object.keys(SECTIONS).slice(0, 7).map(doc),
        PROOF,
      ],
      outputs: {
        summary: {
          description:
            'One sentence: what changed in the suite, and how many defects it found.',
        },
      },
      gates: [
        g.doc('verification', SECTIONS.verification),
        repeat('steady'),
        g.evidence('verification'),
      ],
      onFail: {retry: 2, then: {goto: 'flaky'}},
    },
    spec: {
      title: 'Verification',
      purpose:
        'Show that the suite, as it now stands, can be trusted: it gives the same answer every time, and it notices when the code is wrong. And say plainly what it still does not cover. This page is what the person approves.',
      read: [
        `Read every document under §${F}/§.`,
        'Call §loop_status§ for the §defects_found§ output as it was recorded.',
        GATE_REPEATS,
      ],
      write: `Exactly one file: §${F}/verification.md§. One output: §summary§. And at least one evidence record of kind §verification§.`,
      template: `
# <Part of the suite> — verification

## Stability
The suite run ${RUNS} times, and shuffled where the runner can: failed runs out of how many. Each test that was flaky, and how many times it has now passed in a row.

## Shape
| Level | Tests before | Tests now | Time before | Time now |
| ----- | ------------ | --------- | ----------- | -------- |

## What the suite now catches
The probes: how many were made, how many were caught at first, how many are caught now. The scenarios added, in a line each.

## Defects for a person
- **D-1** Orders imported in the hour the clocks go back are dated a day early. Test waiting: §dates.test.ts§, §"keeps the local date across the end of daylight saving"§. To fix: §/lilcaddie-bug Orders imported as daylight saving ends are dated a day early§.

## Not done
What is still weak, untested or left as it was, taken from "Left unfixed", "Left as it is" and "Not covered" in the earlier documents.
`,
      steps: [
        `Run the whole suite ${RUNS} times, and in a shuffled order where the runner can. Note the failed runs: there must be none.`,
        'Write "Stability" from those runs.',
        'Count the tests at each level again and fill in "Shape", with the "Inventory" of the survey as the "before".',
        'Write "What the suite now catches" from §review.md§, §strengthened.md§ and §scenarios.md§.',
        'Write "Defects for a person": every §D-§ item from §scenarios.md§ and §strengthened.md§, each with the test that is waiting for it and the command that starts a run to fix it. Write "None found." if there are none.',
        'Write "Not done". Leave nothing out to make the page look better.',
        'Call §output_set§ with key §summary§: one sentence saying what changed in the suite and how many defects it found.',
        'Call §evidence_add§ with kind §verification§, a one-line summary, and in §data§ the real output of the repeated runs.',
        'Call §loop_advance§.',
      ],
      must: [
        'Take every number from a run or a count made in this phase, or from an earlier document of this run, and say which.',
        'List every defect, and everything left undone.',
        ...P.TRUTH_MUST.slice(0, 1),
      ],
      mustNot: [
        NO_CHANGE,
        'You MUST NOT fix a test that fails here. A failure sends the run back to the diagnosis of flaky tests, which is where it belongs.',
        'You MUST NOT describe the suite as complete, or the code as free of defects. Say what was checked.',
        `You MUST NOT edit the earlier documents or anything under §${F}/proof/§.`,
      ],
      stop: [
        'A test fails or changes its result during the repeated runs. Call §loop_advance§ and let the run go back; do not patch it here.',
        UNRELATED_FILE,
      ],
      done: [
        `§${F}/verification.md§ exists with the sections ${quoted(SECTIONS.verification)}, none of them empty.`,
        `lilcaddie ran the tests ${RUNS} times: no test failed and every test gave the same result in each run.`,
        'The §summary§ output is set, and at least one evidence record of kind §verification§ was added in this phase.',
        `Nothing outside §docs/${AREA}/§ was changed, and no test was changed.`,
      ],
      handoff:
        'The last phase shows this page to a person, who approves the changed suite and decides what happens to each defect.',
    },
  },
  {
    id: 'ship',
    description: `${use('approval phase')}: showing a person what changed in a test suite and each defect it found, for them to approve.`,
    loop: {
      ...shipLoop(null, FLOW),
      instructions:
        'The suite is improved and verified. Show the person what changed and every defect found, pointing at verification.md and report.md, then end your turn. Only a human approves. Change nothing.',
      allow: ONLY_HERE,
      protect: [...TEST_GLOBS, ...Object.keys(SECTIONS).map(doc), PROOF],
      onFail: {retry: 1, then: 'escalate'},
    },
    spec: {
      title: 'Approval',
      purpose:
        'Put the result in front of the person who owns the suite: what is steadier, what was moved, what was added, and above all each defect the new tests found. You report; they approve, and they decide what is fixed.',
      read: [
        `Read §${F}/verification.md§.`,
        'Call §loop_status§ for the §summary§ and §defects_found§ outputs as they were recorded.',
      ],
      write:
        'No file. lilcaddie renders §report.md§ in the run’s folder from its own record.',
      steps: [
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        'Tell the person, in this order: every defect found, by its §D-§ id, with the input that shows it and the test that is waiting for the fix; the flaky tests and what caused each; how the pyramid changed, in counts; how many probes the suite caught at first and catches now; and what is not done.',
        'For each defect, give the command that starts a run to fix it, for them to run or to ask you for. Say that the test for it is in the suite, marked as expected to fail, and that the marker is removed as part of the fix.',
        'Say plainly what this run did not do: it fixed no defect in the application, and a suite that caught these probes can still miss others.',
        'End your turn. The person approves with §lilcaddie approve§ from their own terminal. After they have approved, call §loop_advance§ once more.',
      ],
      must: [
        'Name every defect first, before anything that went well.',
        'Give counts as they were recorded.',
      ],
      mustNot: [
        'You MUST NOT change any test, any code or any document in this phase. They are protected, and §report.md§ is rendered: an edited report fails its gate.',
        'You MUST NOT start fixing a defect. A new run does that, after the person has decided.',
        'You MUST NOT commit, push or open a pull request unless the person asks.',
      ],
      stop: ['You have shown the result. Stop and wait for the person.'],
      done: [
        'The report is rendered and unedited.',
        'The tests and the documents of this run are unchanged.',
        'A human has approved this phase.',
      ],
      handoff:
        'Nothing follows this phase. Each defect is fixed in a run of its own, which starts from the test that is waiting for it.',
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
      description: `Make a test suite worth trusting: flaky tests found by repeated runs, diagnosed and fixed at the cause; each check moved to the lowest level of the testing pyramid that can prove it, each test written as Arrange, Act, Assert; new tests from real-world scenarios that look for defects nobody knows about; and an adversarial review that breaks the code on purpose to see whether a test notices. It fixes tests, not the application: a defect it finds is kept as a test expected to fail, for a person to act on. Each run leaves its documents in docs/${AREA}/<slug>/.`,
      budget: {maxIterations: 80},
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
        'Improve a test suite: find and fix flaky tests, apply the testing pyramid and Arrange, Act, Assert, add tests from real-world scenarios that look for unknown defects, and review the tests adversarially by breaking the code on purpose.',
      include: ['../shared'],
      variables: {
        test_command: VARIABLES.test_command,
        test_report: VARIABLES.test_report,
      },
      next: `Start it with: lilcaddie start testing --goal "<the tests to improve>"  (or /lilcaddie-testing <the tests> in your harness). lilcaddie runs test_command ${RUNS} times in three of the phases: set test_report so that it can see which test changed between runs, and keep that report and anything else the tests write out of git (.gitignore), since four phases may change nothing outside docs/${AREA}/.`,
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `artifacts/${FLOW}-report.json`,
  JSON.stringify(
    {
      $schema: '../schema/artifact.schema.json',
      output: `docs/${AREA}/{{outputs.slug}}/report.md`,
      template: `${FLOW}-report.md`,
      description:
        'What a testing run did to a test suite and how many defects it found, phase by phase, rendered from the ledger.',
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `artifacts/${FLOW}-report.md`,
  `
# {{outputs.slug}} — testing report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Defects found in the application:** {{outputs.defects_found}}

**Summary:** {{outputs.summary}}

What the suite is now worth, each defect and what is not done are in
§verification.md§, beside this report. The counts before are in §survey.md§,
the flaky tests and their causes in §flaky.md§ and §stabilized.md§, the
reshaping in §structure.md§, the scenarios and the defects they found in
§scenarios.md§, and the probes in §review.md§ and §strengthened.md§.
${REPORT_TAIL}`
);
out(
  FLOW,
  `commands/${named(FLOW)}.md`,
  `\n---\ndescription: "Improve a test suite: flaky tests, the testing pyramid, Arrange-Act-Assert, real-world scenarios and an adversarial review, through lilcaddie"\n---\n${startCommand(
    FLOW,
    'the tests to improve'
  ).trim()}\n`
);
