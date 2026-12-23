const P = require('./practices.cjs');
const {
  out,
  renderSkill,
  startCommand,
  shipLoop,
  gatesFor,
  standardsGate,
  REPORT_TAIL,
  TEST_GLOBS,
  VARIABLES,
  APP_CONTEXT_STEP,
  named,
} = require('./lib.cjs');

const FLOW = 'incident';
const AREA = 'incidents';
const F = `docs/${AREA}/<slug>`;
const g = gatesFor(AREA);
const MIN_OBSERVATIONS = 3;
const MIN_HYPOTHESES = 2;

const use = phase => `Use when a lilcaddie incident run is in its ${phase}`;
const quoted = names => names.map(name => `"${name}"`).join(', ');
const suite = (expect, proof) => {
  const gate = g.tests('__TEST_COMMAND__', expect);
  return {...gate, options: {...gate.options, proof}};
};

const PROOF = [`docs/${AREA}/*/proof/**`];
const KEPT = [...TEST_GLOBS, ...PROOF];
const ONGOING = {key: 'ongoing', equals: true};

const SECTIONS = {
  incident: ['Symptom', 'Impact', 'Timeline', 'Expected behaviour', 'Severity'],
  containment: ['Options', 'Chosen', 'State now', 'To undo'],
  evidence: [
    'Observations',
    'Recent changes',
    'Works and fails',
    'Not yet known',
  ],
  hypotheses: ['Hypotheses', 'Tests', 'Ruled out', 'Leading cause'],
  tests: ['Reproduction', 'Observed failure'],
  rootCause: ['Cause', 'Trigger', 'Why it was not caught', 'Where else'],
  verification: ['Symptom rechecked', 'Containment', 'Regression checks'],
  postmortem: [
    'Summary',
    'Timeline',
    'Root cause',
    'What went well',
    'What went badly',
    'Follow-ups',
  ],
};

const NOT_YOURS =
  'You MUST NOT run a command against a production system, a shared environment or anyone’s account: no deploy, no restart, no rollback, no change to a database, a queue, a flag service or a DNS record. Write the exact command and give it to the person.';
const NO_SECRETS =
  'You MUST NOT copy a password, a token, a key or a person’s private data out of a log into a document. Write §<redacted>§ in its place.';
const NO_GUESS =
  'You MUST NOT write a cause as a fact before a test has confirmed it. Until then it is a hypothesis, and is called one.';
const GATE_COMMANDS = what =>
  `Know the command lilcaddie itself runs at this phase's gate. Run the same one, so you see what the gate will see: ${what}. An empty command is not run.`;

const PHASES = [
  {
    id: 'triage',
    description: `${use('triage phase')}: writing down what is broken, who it hurts, when it began and whether it is still happening, before anyone looks for the cause.`,
    loop: {
      instructions: `Say what is wrong, exactly, before looking for why. Choose a slug and set it as the \`slug\` output first, then write docs/${AREA}/<slug>/incident.md with five sections: ${quoted(SECTIONS.incident)}. Number what should happen instead as AC-1, AC-2, …. Set \`severity\`, and set \`ongoing\` to whether people are still being hurt right now. Change no code and do not look for the cause yet.`,
      outputs: {
        slug: {
          pattern: '^[a-z][a-z0-9-]*$',
          description:
            "Short name for the incident, e.g. checkout-500s. It names the incident's folder.",
        },
        severity: {
          enum: ['low', 'medium', 'high', 'critical'],
          description: 'How bad it is for the people affected.',
        },
        ongoing: {
          type: 'boolean',
          description:
            'True if people are still being hurt right now. It decides whether the containment phase applies.',
        },
      },
      gates: [g.doc('incident', SECTIONS.incident, {ids: 'AC'})],
    },
    spec: {
      title: 'Triage',
      purpose:
        'Write down what is known before anything is touched: what people see, who is affected, when it began, and whether it is still happening. An investigation that starts from "it is probably the cache" finds the cache. One that starts from the symptom, stated exactly, finds the cause.',
      read: [
        APP_CONTEXT_STEP,
        'Read everything the person gave you: the report, the alert, the error message, the screenshot. Read it twice.',
        'Call §memory_recall§ with the name of the part that is failing. An earlier incident may have been recorded.',
      ],
      write: `Three outputs, §slug§, §severity§ and §ongoing§, and exactly one file: §${F}/incident.md§.`,
      template: `
# <Incident name>

## Symptom
What a person or a monitor sees, in their words: the message, the status code, the screen. Quote it exactly.

## Impact
Who is affected and how many: every user, one customer, one region, one job. What they cannot do. What still works.

## Timeline
- 2026-03-04 09:12 UTC — first report, from <where>.
- 2026-03-04 09:20 UTC — <what was noticed or done>.
State the time zone. Mark a time you are not sure of with "about".

## Expected behaviour
- AC-1 WHEN a signed-in user opens the checkout page THE SYSTEM SHALL answer 200 with the cart.

## Severity
low, medium, high or critical, and one sentence saying why. Whether it is still happening.
`,
      steps: [
        'Choose a slug: lower case, digits and hyphens. Call §output_set§ with key §slug§.',
        'Write "Symptom" from what was reported. Quote messages and codes exactly; do not tidy them.',
        'Write "Impact". If you do not know how many are affected, write "not known" and say what would tell you.',
        'Write "Timeline" with every time you have, each with its source. The time it began is the most useful fact in the document: a later phase sets it against what changed.',
        'Write "Expected behaviour" as numbered criteria, §AC-1§, §AC-2§, … with no gaps, each one something a test can check.',
        'Write "Severity", and call §output_set§ with key §severity§: §critical§ when most people cannot do what the application is for, or data is being lost; §high§ when many cannot, or there is no way round it; §medium§ when some cannot and there is a way round; §low§ when it is a nuisance.',
        'Call §output_set§ with key §ongoing§: §true§ if people are being hurt right now, §false§ if it has stopped or was only ever seen once. If you cannot tell, it is §true§.',
        'Call §loop_advance§.',
      ],
      must: [
        'Quote the symptom exactly as it was reported or logged.',
        'Give a source for every time in the timeline.',
        'Say plainly what is not known yet.',
      ],
      mustNot: [
        'You MUST NOT look for the cause in this phase, or name one.',
        'You MUST NOT change any file except the one this phase writes.',
        'You MUST NOT set §ongoing§ to §false§ because it would save a phase.',
        NO_SECRETS,
      ],
      stop: [
        'You cannot tell from the report what the person saw. Ask for the exact message, or the page and the time.',
        'The report describes two unrelated problems. Ask which one this run is for.',
      ],
      done: [
        'The §slug§, §severity§ and §ongoing§ outputs are set.',
        `§${F}/incident.md§ exists with the sections ${quoted(SECTIONS.incident)}, none of them empty.`,
        'It contains at least one id of the form §AC-<number>§.',
      ],
      handoff:
        'If §ongoing§ is true, the next phase stops the harm before anyone looks for the cause. If it is false, that phase stands down in one step.',
    },
  },
  {
    id: 'contain',
    description: `${use('contain phase')}: stopping the harm of an outage that is still happening with the smallest step that can be undone, before the cause is known.`,
    loop: {
      instructions: `If the incident is not still happening (\`ongoing\` is false), record evidence of kind \`containment\` saying so, and advance. Otherwise stop the harm first: write docs/${AREA}/<slug>/containment.md with four sections: ${quoted(SECTIONS.containment)}. Prefer the step that is easiest to undo: turn the change off, go back to the last version that worked. Anything outside this repository is the person's to run: give them the exact command and wait. Record what was done and what was seen afterwards as evidence of kind \`containment\`. Do not look for the cause yet.`,
      gates: [
        g.doc('containment', SECTIONS.containment, {onlyIf: ONGOING}),
        g.evidence('containment'),
      ],
    },
    spec: {
      title: 'Contain',
      purpose:
        'Stop the harm before understanding it. While people are being hurt, the fastest safe step is the one that puts things back as they were when they worked, not the one that fixes the cause: the cause is not known yet, and a fix written under pressure for a cause that was guessed makes a second incident. This phase stands down when nothing is happening any more.',
      read: [
        `Read §${F}/incident.md§, and the §ongoing§ output in §loop_status§.`,
        'Read what changed shortly before the first time in "Timeline": §git log§ since the day before, deployments, configuration, a dependency, a certificate or a quota that ran out.',
      ],
      write: `If §ongoing§ is false: no file, and one evidence record of kind §containment§. If it is true: exactly one file, §${F}/containment.md§, and one evidence record of kind §containment§.`,
      template: `
# <Incident name> — containment

## Options
- **C-1** Go back to the version before <commit>: §git revert <commit>§. Undone by reverting the revert.
- **C-2** Turn <flag> off. Undone by turning it on.
- **C-3** Do nothing until the cause is known. What that costs, for each hour.

## Chosen
The option, who ran it, and when. Why this one: what it stops, what it costs, how it is undone.

## State now
What a person sees now, checked after the step, with the time. Whether the harm has stopped, lessened or gone on.

## To undo
The exact step that removes the containment once the cause is fixed. "Nothing to undo" if the step was itself the way back to a good state.
`,
      steps: [
        'If the §ongoing§ output is §false§: call §evidence_add§ with kind §containment§ and the summary "Not ongoing: nothing to contain." Call §loop_advance§. Do nothing else in this phase.',
        'List the options under "Options", §C-1§, §C-2§, …, each with how it is undone. Always include doing nothing, with what it costs.',
        'Prefer, in this order: turning the suspect change off; going back to the last version that worked; taking load off the failing part. A forward fix is the last choice, and is not made in this phase.',
        'If the step is outside this repository (a deployment, a restart, a flag service, a database), write the exact command, tell the person, and STOP until they say it is done.',
        'If the step is a change in this repository that is undone by one command, such as a revert of one commit, make it in the working tree. Do not commit, push or deploy it: tell the person it is ready.',
        'After the step, look again at what "Symptom" describes, or ask the person to. Write "State now" with the time.',
        'Write "Chosen" and "To undo".',
        'Call §evidence_add§ with kind §containment§, the step taken in one line, and in §data§ the command and what was seen afterwards.',
        'Leave the §ongoing§ output as it is, even when the harm has stopped. It records how the incident stood when it was reported.',
        'Call §loop_advance§.',
      ],
      must: [
        'Choose the step that is easiest to undo among those that stop the harm.',
        'Say how each option is undone before choosing one.',
        'Check the symptom again after the step, and write down what was seen, not what was expected.',
      ],
      mustNot: [
        NOT_YOURS,
        'You MUST NOT write a fix for the cause in this phase. The cause is not known.',
        'You MUST NOT delete data, logs or a failing instance to make the symptom go away. The investigation needs them.',
        'You MUST NOT commit, push or merge.',
        NO_SECRETS,
      ],
      stop: [
        'The step that would stop the harm is outside this repository. Give the person the exact command and wait.',
        'Every option loses data or cannot be undone. Lay out the options and let the person choose.',
        'The step was taken and the harm has not lessened. Say so: the suspect change was not the cause.',
      ],
      done: [
        'At least one evidence record of kind §containment§ was added in this phase.',
        `If §ongoing§ is true: §${F}/containment.md§ exists with the sections ${quoted(SECTIONS.containment)}, none of them empty.`,
      ],
      handoff:
        'The next phase collects the facts. A containment that worked is itself a fact: it says which change the cause came in with.',
    },
  },
  {
    id: 'evidence',
    description: `${use('evidence phase')}: collecting what the logs, the record of changes and the running system actually show about an incident, before any explanation is offered.`,
    loop: {
      instructions: `Collect facts before explaining them. Write docs/${AREA}/<slug>/evidence.md with four sections: ${quoted(SECTIONS.evidence)}. Number each observation E-1, E-2, … with where it came from; there must be at least ${MIN_OBSERVATIONS}. Set what changed against when it began, and what works against what fails. Record the commands you ran as evidence of kind \`investigation\`. Offer no cause yet and change no code.`,
      gates: [
        g.doc('evidence', SECTIONS.evidence, {
          ids: 'E',
          minIds: MIN_OBSERVATIONS,
        }),
        g.evidence('investigation'),
      ],
    },
    spec: {
      title: 'Evidence',
      purpose:
        'Gather what is true before deciding what it means. Two questions find most causes: what changed just before it began, and what differs between a case that works and one that fails. Each fact is written with its source, so that a later phase can tell what was seen from what was assumed.',
      read: [
        `Read §${F}/incident.md§, and §${F}/containment.md§ if there is one.`,
        'Find the code the symptom comes from: §map_search§ for the words of the error message, §map_file§ for the file, §map_affected§ for what depends on it.',
      ],
      write: `Exactly one file: §${F}/evidence.md§. And at least one evidence record of kind §investigation§.`,
      template: `
# <Incident name> — evidence

## Observations
- **E-1** The log line at 09:12:04 UTC: §TypeError: cart.items is undefined§ in §src/checkout/total.ts:41§. Source: the log the person attached.
- **E-2** The first failing request is 09:11:58 UTC; none before it that day. Source: the same log.
- **E-3** §git log --since§ shows §a1b2c3d§ merged at 09:05 UTC, changing §src/cart/load.ts§. Source: git.

## Recent changes
Every change in the day before it began: commits, deployments, configuration, dependencies, data, and things that run out (certificates, quotas, disks). For each, the time and whether it reaches the failing part.

## Works and fails
| | Works | Fails |
| --- | --- | --- |
| Who | signed-out users | signed-in users with a saved cart |
| Where | staging | production |
| When | before 09:11 | after 09:11 |

## Not yet known
What you looked for and could not find, and what you have no way to see from here.
`,
      steps: [
        'Read the logs, the error and the stack around the first time in "Timeline". Write each thing you see as an observation, §E-1§, §E-2§, …, with its source. An observation is what was seen, never what it means.',
        `Collect at least ${MIN_OBSERVATIONS}. Look for the first failure, not the loudest: the earliest wrong thing is nearest the cause.`,
        'Write "Recent changes". Run §git log§ for the day before it began. Ask the person about anything git does not hold: deployments, configuration, data, an outside service. A change that does not reach the failing part is still listed, with why it does not.',
        'Write "Works and fails": for who, where, when and what input, one case that works beside one that fails. Where you have only failures, find a case that works.',
        'Try to see the symptom yourself, in a local run or a test. Write what you saw as an observation, including "could not make it happen locally".',
        'Write "Not yet known". If a log or a system you need is out of reach, name it and ask the person for it.',
        'Call §evidence_add§ with kind §investigation§, a one-line summary, and in §data§ the commands you ran with the lines of output that matter.',
        'Call §loop_advance§.',
      ],
      must: [
        'Give the source of every observation: the file and line, the command, the log, or the person who said it.',
        'Record what you looked at and found normal. It rules things out later.',
        'Keep observations and explanations apart. This document holds only the first.',
      ],
      mustNot: [
        NO_GUESS,
        'You MUST NOT change any application code or test in this phase.',
        'You MUST NOT write an observation you did not see yourself without saying who reported it.',
        NOT_YOURS,
        NO_SECRETS,
      ],
      stop: [
        'The logs or the system that would show what happened are out of your reach. Say exactly what you need: which log, which time span.',
        'Nothing you can see differs between a case that works and one that fails.',
      ],
      done: [
        `§${F}/evidence.md§ exists with the sections ${quoted(SECTIONS.evidence)}, none of them empty.`,
        `It contains at least ${MIN_OBSERVATIONS} ids of the form §E-<number>§.`,
        'At least one evidence record of kind §investigation§ was added in this phase.',
      ],
      handoff:
        'The next phase explains these observations, more than one way, and tests each explanation against them.',
    },
  },
  {
    id: 'hypotheses',
    description: `${use('hypotheses phase')}: writing down more than one explanation for an incident, saying what each predicts that the others do not, and testing them until one is left.`,
    loop: {
      instructions: `Explain the evidence more than one way, then find out which explanation is true. Write docs/${AREA}/<slug>/hypotheses.md with four sections: ${quoted(SECTIONS.hypotheses)}. Number at least ${MIN_HYPOTHESES} hypotheses H-1, H-2, …, each with what it predicts that the others do not and the cheapest test of that. Run the tests, cheapest first, and write what each showed. Record what you ran as evidence of kind \`hypothesis-test\`. Leave the code as you found it: remove any logging you added.`,
      gates: [
        g.doc('hypotheses', SECTIONS.hypotheses, {
          ids: 'H',
          minIds: MIN_HYPOTHESES,
        }),
        g.evidence('hypothesis-test'),
      ],
    },
    spec: {
      title: 'Hypotheses',
      purpose:
        'Do not fall for the first explanation. Write several, make each say what would be seen if it were true and the others false, and run the test that tells them apart. The explanation that survives a test which could have killed it is worth far more than the one that merely fits.',
      read: [
        `Read §${F}/incident.md§ and §${F}/evidence.md§.`,
        `Read §${F}/tests.md§ and §${F}/root-cause.md§ if they exist: the run has been here before, and the hypothesis that led last time did not hold. Do not choose it again.`,
        'Read the code the observations point at, whole, and what the suspect change did to it (§git show <commit>§).',
      ],
      write: `Exactly one file: §${F}/hypotheses.md§. And at least one evidence record of kind §hypothesis-test§.`,
      template: `
# <Incident name> — hypotheses

## Hypotheses
- **H-1** §a1b2c3d§ made §loadCart§ return §undefined§ for a cart saved before the change. Explains E-1, E-2, E-3. Predicts: a cart saved after the change loads. Test: load one of each locally.
- **H-2** The session store is dropping carts under load. Explains E-1. Does not explain E-2 (the sharp start). Predicts: failures follow traffic, not cart age. Test: set failures against requests each minute.

## Tests
- H-1: loaded a cart saved on 3 March and one saved on 4 March. The first fails with the error in E-1, the second loads. As predicted.
- H-2: failures do not follow traffic: 40 a minute at 09:15 and at 03:00.

## Ruled out
- H-2, by its test: the failure rate does not move with load.

## Leading cause
H-1. What it still does not explain, if anything.
`,
      steps: [
        `Write at least ${MIN_HYPOTHESES} hypotheses that differ in kind: a code change, a data or input nobody expected, configuration, something that ran out, an outside service, timing or load. Number them §H-1§, §H-2§, … with no gaps.`,
        'For each, name the observations (§E-§ ids) it explains and the ones it does not. A hypothesis that leaves the time it began unexplained is weak.',
        'For each, write what it predicts that the others do not, and the cheapest test of that prediction: one that could show it false.',
        'Run the tests, cheapest first. Halve the search where you can: §git bisect§ between the last version that worked and the first that failed; the failing input cut in half; one setting changed at a time.',
        'Write under "Tests" what each test showed, as it happened, including a test that came out against your favourite.',
        'Move each hypothesis a test contradicted to "Ruled out", with the test that did it.',
        'If every hypothesis is ruled out, write more. The observations are right; the explanations were wrong.',
        'Write "Leading cause": the one hypothesis left, and anything it still does not explain.',
        'Remove every log line, switch or scratch file you added to the application. §git status§ should show only files under the incident’s folder.',
        'Call §evidence_add§ with kind §hypothesis-test§, the leading hypothesis in one line, and in §data§ the commands you ran and their output.',
        'Call §loop_advance§.',
      ],
      must: [
        'Write the prediction before running the test.',
        'Change one thing at a time in a test, so that its result has one reading.',
        'Record the tests that came out against you as fully as the one that came out for you.',
      ],
      mustNot: [
        NO_GUESS,
        'You MUST NOT fix anything in this phase, even where the fix is obvious.',
        'You MUST NOT drop a hypothesis without a test or an observation that contradicts it.',
        'You MUST NOT leave diagnostic code in the application.',
        NOT_YOURS,
      ],
      stop: [
        'The test that would tell two hypotheses apart needs a system or data you cannot reach. Say which.',
        'Two hypotheses survive every test you can run.',
      ],
      done: [
        `§${F}/hypotheses.md§ exists with the sections ${quoted(SECTIONS.hypotheses)}, none of them empty.`,
        `It contains at least ${MIN_HYPOTHESES} ids of the form §H-<number>§.`,
        'At least one evidence record of kind §hypothesis-test§ was added in this phase.',
      ],
      handoff:
        'The next phase turns the leading cause into a test that fails. If no such test can be written, the run comes back here.',
    },
  },
  {
    id: 'reproduce',
    description: `${use('reproduce phase')}: writing a test that fails because of an incident’s leading cause, so the failure can be made to happen at will.`,
    loop: {
      instructions: `Make it happen on demand. Write a test that fails because of the leading cause in hypotheses.md, one for each criterion in incident.md, and list them in docs/${AREA}/<slug>/tests.md with two sections: ${quoted(SECTIONS.tests)}. Run the suite: it must FAIL. Record the failing run as evidence of kind \`reproduction\`. Fix nothing yet.`,
      gates: [
        g.doc('tests', SECTIONS.tests),
        g.trace('incident', 'AC', ['tests']),
        suite('fail', 'record-red'),
        g.evidence('reproduction'),
      ],
      onFail: {retry: 2, then: {goto: 'hypotheses'}},
    },
    spec: {
      title: 'Reproduce',
      purpose:
        'Turn the explanation into a test that fails. Until the failure can be made to happen at will, the cause is still a belief, and a fix for it cannot be checked. The same test, kept, is what stops this incident happening twice.',
      read: [
        `Read §${F}/incident.md§ and §${F}/hypotheses.md§.`,
        'Read the tests that already cover the failing code, and how they are run.',
        GATE_COMMANDS('the tests, §__TEST_COMMAND__§'),
      ],
      write: `Test files, where this repository keeps its tests, and exactly one document: §${F}/tests.md§. And at least one evidence record of kind §reproduction§.`,
      template: `
# <Incident name> — tests

## Reproduction
- AC-1 → §src/cart/load.test.ts§, "loads a cart saved before the items field existed". Arranges the input from E-1.

## Observed failure
The command, and the lines of its output that show each new test failing, with the message. It should be the message in "Symptom", or one step before it.
`,
      steps: [
        'Write one test for each §AC-§ id in §incident.md§. Arrange exactly the condition the leading cause names: the old data, the input, the order of events. Assert the expected behaviour.',
        'Write the test at the lowest level that shows the failure: the function that goes wrong, not the whole application.',
        'Run the test command. Each new test must fail, and fail with the incident’s own error. A test that fails for another reason (a typo, a missing import) reproduces nothing.',
        'If the test passes, the leading cause is not the cause, or not all of it. Do not bend the test until it fails. Call §loop_advance§: after this phase has failed three times the run returns to the §hypotheses§ phase, which is the intended outcome.',
        `Write §${F}/tests.md§, naming every §AC-§ id beside its test.`,
        'Call §evidence_add§ with kind §reproduction§, a one-line summary, and in §data§ the command and the failing output.',
        'Call §loop_advance§.',
      ],
      must: [
        'Make each test fail for the reason the incident happened.',
        'Leave every existing test as it is.',
        'Name each test so that its name says what broke.',
      ],
      mustNot: [
        'You MUST NOT fix the cause in this phase. The suite must fail when you advance.',
        'You MUST NOT write a test that fails by construction, such as one that asserts §false§.',
        'You MUST NOT weaken, skip, rename or delete an existing test.',
        'You MUST NOT copy production data that names a person into a test. Build the smallest input with the same shape.',
      ],
      stop: [
        'The failure needs something a test here cannot arrange: a real outside service, production data, hours of load. Say what, and what a person could run instead.',
        'The test command does not run in this repository.',
      ],
      done: [
        `§${F}/tests.md§ exists with the sections ${quoted(SECTIONS.tests)}, none of them empty.`,
        '§tests.md§ names every §AC-§ id in §incident.md§.',
        'lilcaddie ran the test command and it FAILED, with at least one failing test where a report is set.',
        'At least one evidence record of kind §reproduction§ was added in this phase.',
      ],
      handoff: `lilcaddie records the failing tests under §${F}/proof/§. They must pass, unchanged in name, before this run can finish. The next phase follows the failing test to the first wrong step.`,
    },
  },
  {
    id: 'root-cause',
    description: `${use('root-cause phase')}: following an incident’s failing test to the first wrong step, and saying why nothing caught it and where else the same mistake lies.`,
    loop: {
      instructions: `Follow the failing test to the first wrong step, and keep asking why until the answer is something that can be changed. Write docs/${AREA}/<slug>/root-cause.md with four sections: ${quoted(SECTIONS.rootCause)}. Answer every hypothesis in hypotheses.md by its id: confirmed, or ruled out and by what. Record what you ran as evidence of kind \`investigation\`. Leave nothing fixed.`,
      protect: PROOF,
      gates: [
        g.doc('root-cause', SECTIONS.rootCause),
        g.trace('hypotheses', 'H', ['root-cause']),
        g.evidence('investigation'),
        standardsGate(AREA, 'resolve', {doc: 'root-cause'}),
      ],
    },
    spec: {
      title: 'Root cause',
      purpose:
        'Find the first thing that went wrong, not the last. The line that threw is where the damage showed; the cause is the earlier step that made that line wrong, and behind it the reason nothing stopped it on the way to people. Fixing only where it showed leaves the cause in place for the next incident.',
      read: [
        `Read §${F}/hypotheses.md§ and §${F}/tests.md§.`,
        'Run the failing test and read its failure. Follow the value that is wrong backwards, a step at a time, to the first place it is wrong.',
      ],
      write: `Exactly one file: §${F}/root-cause.md§. And at least one evidence record of kind §investigation§.`,
      template: `
# <Incident name> — root cause

## Cause
The first wrong step: the file, the function, and what it does that it should not. Then the chain from there to the symptom, one step to a line. Which hypothesis this is (H-1), and how every other one (H-2, …) was ruled out.

## Trigger
What made it happen now and not before: the change, the input, the date, the load. Why it did not happen in the cases that work.

## Why it was not caught
Which check should have stopped it and did not: a test that does not exist, a review that could not have seen it, a rollout to everyone at once, a monitor that stayed quiet. Facts about the system, never about a person.

## Where else
Every other place with the same mistake, found by searching, each with its file. "Nowhere else", with what you searched for.

## Capabilities
- none
`,
      steps: [
        'Run the failing test. From the line that fails, follow the wrong value back to the first step that made it wrong. That step is the cause; write it under "Cause" with the chain forward to the symptom.',
        'Ask why of that step, and of each answer, until you reach something a change to this repository or to how it is run can prevent. Stop there; do not stop at "a person made a mistake".',
        'Name every §H-§ id from §hypotheses.md§ under "Cause": the one confirmed, and each one ruled out with what ruled it out.',
        'Write "Trigger". Check it against "Works and fails" in §evidence.md§: the cause must fail every failing case and pass every working one. If it does not, it is not the whole cause.',
        'Write "Why it was not caught", about checks and not about people.',
        'Search for the same mistake elsewhere: §map_refs§ on the function, a search for the same pattern. Write "Where else".',
        P.CAPABILITIES_STEP,
        'Tag what the code the fix will change does, not what the whole application does.',
        'Call §evidence_add§ with kind §investigation§, the cause in one line, and in §data§ what you ran.',
        'If the cause is a lasting fact about this code, call §memory_write§ with it as one sentence.',
        'Call §loop_advance§.',
      ],
      must: [
        'Trace the cause from the failing test, in the code, not from the commit message of the suspect change.',
        'Show that the cause accounts for every case that fails and none that works.',
        'Write about the system. An incident review that names a person finds nothing that can be fixed.',
      ],
      mustNot: [
        'You MUST NOT fix anything in this phase.',
        'You MUST NOT stop at the line that threw the error.',
        `You MUST NOT edit anything under §${F}/proof/§. It is protected: lilcaddie wrote it.`,
        'You MUST NOT name or blame a person.',
      ],
      stop: [
        'The cause is outside this repository: a dependency, an outside service, the platform. Say what it is and what this repository could do about it.',
        'The cause you found does not explain a case in "Works and fails".',
      ],
      done: [
        `§${F}/root-cause.md§ exists with the sections ${quoted(SECTIONS.rootCause)}, none of them empty.`,
        '§root-cause.md§ names every §H-§ id in §hypotheses.md§.',
        P.CAPABILITIES_DONE,
        P.OBLIGATIONS_FIXED_DONE,
        'At least one evidence record of kind §investigation§ was added in this phase.',
      ],
      handoff:
        'The next phase makes the smallest change that removes this cause, everywhere "Where else" lists it.',
    },
  },
  {
    id: 'fix',
    description: `${use('fix phase')}: making the smallest change that removes an incident’s cause everywhere it lies, with the tests that reproduce it left untouched.`,
    loop: {
      instructions:
        'Make the smallest change that removes the cause in root-cause.md, in every place "Where else" lists. Do not edit the tests: they are protected in this phase. Run the whole suite: it must pass, and every test that failed before must pass now. Record the run as evidence of kind `test-run`. Set `summary` to one sentence saying what was changed.',
      protect: KEPT,
      outputs: {summary: {description: 'One sentence: what was changed.'}},
      gates: [suite('pass', 'require-green'), g.evidence('test-run')],
      onFail: {retry: 3, then: {goto: 'root-cause'}},
    },
    spec: {
      title: 'Fix',
      purpose:
        'Remove the cause, and nothing else. A fix made after an incident is read by people who want to know exactly what changed and why, and is the change most likely to be reverted in a hurry. Keep it small enough to read in one sitting, and let the tests written before it say that it works.',
      read: [
        `Read §${F}/root-cause.md§ and §${F}/tests.md§.`,
        'Call §map_affected§ on each file you will change, to know what depends on it.',
        P.OBLIGATIONS_READ,
        GATE_COMMANDS('the tests, §__TEST_COMMAND__§'),
      ],
      write:
        'Application code only. One output, §summary§. And at least one evidence record of kind §test-run§.',
      steps: [
        P.OBLIGATIONS_BEFORE_STEP,
        'Change the first wrong step named under "Cause", so that the wrong value is never made. Guarding the line that threw is not the fix.',
        'Make the same change in every place "Where else" lists.',
        'Run the whole test command. Every test must pass, the reproduction tests among them.',
        'If a reproduction test still fails, the cause is not fully removed. If it can only pass by changing the test, the test or the cause is wrong: call §loop_advance§ and let the phase fail; after four failures the run returns to the §root-cause§ phase.',
        'Call §evidence_add§ with kind §test-run§, a one-line summary, and in §data§ the command and the end of its output.',
        'Call §output_set§ with key §summary§: one sentence saying what was changed.',
        'Call §loop_advance§.',
      ],
      must: [
        'Fix the cause where it starts.',
        'Keep the change to what the cause needs. Note anything else you would change as a follow-up for the postmortem.',
        'Run the whole suite, not only the new tests.',
      ],
      mustNot: [
        'You MUST NOT change, skip, rename or delete a test. They are protected in this phase.',
        'You MUST NOT catch and hide the error in place of removing its cause.',
        'You MUST NOT tidy, rename or restructure code the cause does not touch.',
        'You MUST NOT add a dependency.',
        'You MUST NOT commit, push, merge or deploy.',
      ],
      stop: [
        'The fix needs a change to data that already exists, a migration, or a step outside this repository. Say what, and wait.',
        'The smallest fix changes behaviour another caller relies on.',
      ],
      done: [
        'lilcaddie ran the test command and it passed; where a report is set, every test that failed in the §reproduce§ phase now passes, unchanged in name.',
        'No test file was changed in this phase.',
        'The §summary§ output is set.',
        'At least one evidence record of kind §test-run§ was added in this phase.',
      ],
      handoff:
        'The next phase checks the original symptom, as the people affected would meet it, and takes the containment off.',
    },
  },
  {
    id: 'verify',
    description: `${use('verify phase')}: checking that an incident’s symptom is gone as the people affected would meet it, and that the containment can come off.`,
    loop: {
      instructions: `Prove the symptom is gone, the way the people affected would meet it. Go back to "Symptom" in incident.md and do what they did. Run the integration tests. Write docs/${AREA}/<slug>/verification.md with three sections: ${quoted(SECTIONS.verification)}, naming every criterion from incident.md. Say whether the containment is taken off, or what a person must do to take it off. Record what you observed as evidence of kind \`verification\`.`,
      protect: KEPT,
      gates: [
        g.doc('verification', SECTIONS.verification),
        g.trace('incident', 'AC', ['verification']),
        g.tests('__INTEGRATION_COMMAND__', 'pass'),
        g.evidence('verification'),
        standardsGate(AREA, 'enforce', {doc: 'root-cause'}),
      ],
      onFail: {retry: 2, then: {goto: 'fix'}},
    },
    spec: {
      title: 'Verify',
      purpose:
        'Check the thing that was reported, not the thing that was fixed. The tests show that the cause is gone; this phase shows that the symptom people saw is gone with it, and that the temporary step taken to contain it is not left in place by accident.',
      read: [
        `Read §${F}/incident.md§, §${F}/root-cause.md§, and §${F}/containment.md§ if there is one.`,
        GATE_COMMANDS('the integration tests, §__INTEGRATION_COMMAND__§'),
      ],
      write: `Exactly one file: §${F}/verification.md§. And at least one evidence record of kind §verification§.`,
      template: `
# <Incident name> — verification

## Symptom rechecked
- AC-1: opened the checkout page as a signed-in user with a cart saved on 3 March, in a local run. 200, with the cart. Before the fix the same step gave the error in "Symptom".

## Containment
Whether the step in containment.md is still in place. If it must come off: the exact step, and who does it. "There was none" if the incident was not ongoing.

## Regression checks
The integration tests, with the command and the result. Each case in "Works and fails" that worked before, checked again. What could not be checked from here, and how a person can check it.
`,
      steps: [
        'For each §AC-§ id in §incident.md§, do what the affected people did, in a local run or the nearest thing to one, and write what you saw under "Symptom rechecked". Use the failing case from "Works and fails".',
        'Check the cases that worked before the incident still work. Write them under "Regression checks".',
        'Run the integration test command and write its result.',
        P.OBLIGATIONS_CHECK_STEP,
        'If there was a containment made in this repository (a revert, a switch turned off) and the fix replaces it, undo it as "To undo" says, and run the tests again. If it is outside this repository, write the exact step for the person under "Containment".',
        'Write plainly what you could not check: production itself is the person’s to look at, after they deploy.',
        'Call §evidence_add§ with kind §verification§, a one-line summary, and in §data§ what you did and saw.',
        'Call §loop_advance§.',
      ],
      must: [
        'Recheck the symptom with the case that failed, not a fresh one.',
        'Say what was seen, with the command or the steps, for every criterion.',
        'Say what remains for a person to check after deploying.',
      ],
      mustNot: [
        'You MUST NOT report a criterion as met because the unit tests pass. Do the step.',
        'You MUST NOT change application code here beyond undoing the containment. A problem found here goes back to the §fix§ phase: call §loop_advance§ and let this phase fail.',
        'You MUST NOT change, skip or delete a test.',
        NOT_YOURS,
      ],
      stop: [
        'The symptom is still there with the fix in place.',
        'Nothing short of production can show whether the symptom is gone. Say what the person should look at once it is deployed, and what result means it worked.',
      ],
      done: [
        `§${F}/verification.md§ exists with the sections ${quoted(SECTIONS.verification)}, none of them empty.`,
        '§verification.md§ names every §AC-§ id in §incident.md§.',
        'lilcaddie ran the integration test command and it passed.',
        P.OBLIGATIONS_PASS_DONE,
        'At least one evidence record of kind §verification§ was added in this phase.',
      ],
      handoff:
        'The last phase writes the postmortem and asks a person to approve.',
    },
  },
  {
    id: 'postmortem',
    description: `${use('postmortem phase')}: writing a blameless account of an incident with follow-ups that would stop the next one, and showing a person the result for them to approve.`,
    loop: {
      ...shipLoop(null, FLOW),
      instructions: `Write docs/${AREA}/<slug>/postmortem.md with six sections: ${quoted(SECTIONS.postmortem)}. It is blameless: it is about checks and systems, never a person. Number the follow-ups FU-1, FU-2, …, each one something that would have stopped this incident or shortened it. Show the person what happened and what was changed, pointing at report.md, then end your turn. Only a human approves.`,
      protect: KEPT,
      gates: [
        g.doc('postmortem', SECTIONS.postmortem, {ids: 'FU'}),
        {type: 'artifact', name: `${FLOW}-report`},
        {type: 'approval'},
      ],
    },
    spec: {
      title: 'Postmortem',
      purpose:
        'Write the account someone will read in a year, when it happens again. It says what happened, why, and what would have stopped it, in terms of the system and its checks. Then a person decides whether the fix ships.',
      read: [
        `Read every document in §${F}/§: §incident.md§, §evidence.md§, §hypotheses.md§, §root-cause.md§, §verification.md§, and §containment.md§ if there is one.`,
        'Read the change itself: §git diff§.',
      ],
      write: `Exactly one file: §${F}/postmortem.md§. lilcaddie renders §report.md§ beside it from its own record.`,
      template: `
# <Incident name> — postmortem

## Summary
Three sentences: what people saw and for how long, what caused it, what was changed.

## Timeline
- 09:05 UTC — the change that triggered it was merged.
- 09:11 UTC — first failure.
- 09:12 UTC — first report.
- 09:40 UTC — contained, by <step>.
- 14:10 UTC — cause confirmed by a failing test.
How long until it was noticed, until it was contained, until the cause was known.

## Root cause
The cause and the trigger from root-cause.md, in a paragraph a person outside the team can follow.

## What went well
What shortened it: a log line that named the file, a revert that was one command.

## What went badly
What lengthened it or let it through: no test for old data, a rollout to everyone at once, an alert that came from a customer.

## Follow-ups
- **FU-1** Add a test fixture of a cart saved before each schema change. Stops: this class of bug. Size: small.
- **FU-2** Alert on the checkout error rate. Shortens: time to notice. Size: medium.
`,
      steps: [
        'Write "Summary", then "Timeline" from §incident.md§ with what happened since: contained, cause confirmed, fixed. Work out the three spans: to notice, to contain, to know the cause.',
        'Write "Root cause" from §root-cause.md§ in plain words.',
        'Write "What went well" and "What went badly", each about a check, a tool or a habit of the system.',
        'Write "Follow-ups", §FU-1§, §FU-2§, …: one for each line of "Why it was not caught" and each thing that lengthened the incident. Each says what it would stop or shorten. These are proposals; do none of them here.',
        'For each lasting fact a later session should know (where this kind of failure shows, what to check first), call §memory_write§ with one sentence.',
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        'Tell the person: what happened, the cause in one sentence, the files changed, whether a containment is still in place, and what they should watch after deploying.',
        'Say plainly what was not shown: the fix was checked here, not in production.',
        'End your turn. The person approves with §lilcaddie approve§ from their own terminal. After they have approved, call §loop_advance§ once more.',
      ],
      must: [
        'Write about systems and checks. Where a person acted, say what they knew at the time and what the system showed them.',
        'Give every follow-up a reason: what it would have stopped or shortened.',
        'Tell the person if a containment is still in place.',
      ],
      mustNot: [
        'You MUST NOT name or blame a person.',
        'You MUST NOT change application code or tests in this phase. The fix is approved as it was verified.',
        'You MUST NOT do a follow-up here. Each is a piece of work of its own.',
        'You MUST NOT edit §report.md§: an edited report fails its gate.',
        'You MUST NOT commit, push, merge or deploy unless the person asks.',
        NO_SECRETS,
      ],
      stop: ['You have shown the result. Stop and wait for the person.'],
      done: [
        `§${F}/postmortem.md§ exists with the sections ${quoted(SECTIONS.postmortem)}, none of them empty.`,
        'It contains at least one id of the form §FU-<number>§.',
        'The report is rendered and unedited.',
        'A human has approved this phase.',
      ],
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
      description: `An outage or a failure nobody can explain yet, from the first report to a postmortem: say exactly what is wrong, stop the harm if it is still happening, collect the facts, test more than one explanation, make the failure happen in a test, find the first wrong step, fix it, check the symptom is gone. Each run leaves its documents in docs/${AREA}/<slug>/.`,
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
        'Investigate and resolve an outage or an unexplained failure: triage, containment while it is still happening, evidence, competing hypotheses tested until one is left, a failing test, the root cause, the fix, and a blameless postmortem with follow-ups.',
      include: ['../shared'],
      variables: {
        test_command: VARIABLES.test_command,
        test_report: VARIABLES.test_report,
        integration_command: VARIABLES.integration_command,
        integration_report: VARIABLES.integration_report,
      },
      next: 'Start it with: lilcaddie start incident --goal "<what is broken>"  (or /lilcaddie-incident <what is broken> in your harness). The agent changes nothing outside the repository: a rollback, a restart or a deploy is yours to run.',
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
      description: `What an ${FLOW} run did, phase by phase, rendered from the ledger.`,
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `artifacts/${FLOW}-report.md`,
  `
# {{outputs.slug}} — incident report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}} · **Severity:** {{outputs.severity}} · **Ongoing when reported:** {{outputs.ongoing}}

**Summary:** {{outputs.summary}}

The account of the incident is in §postmortem.md§ beside this report: what
happened, the cause, and the follow-ups. What was seen is in §evidence.md§,
the explanations tried in §hypotheses.md§, and the cause in §root-cause.md§.
${REPORT_TAIL}`
);
out(
  FLOW,
  `commands/${named(FLOW)}.md`,
  `\n---\ndescription: "Investigate and resolve an outage or an unexplained failure, from first report to postmortem, through lilcaddie"\n---\n${startCommand(
    FLOW,
    'what is broken'
  ).trim()}\n`
);
