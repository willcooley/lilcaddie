// The onboard flow: survey the application and record what it is, as memory
// that every later session, in any harness, starts with. It writes no file
// and changes no code.
//
// What can be read from the manifests and the code map (packages, commands,
// what imports what) looprig already derives, and §app_context§ shows it.
// This flow writes the part no parser can: what the application is for, how
// it is put together, and how it is worked on.
// In the text below, § stands for a backtick.
const {out, named, renderSkill, APP_CONTEXT_STEP} = require('./lib.cjs');

const FLOW = 'onboard';
/** The notes the flow writes, as memory keys: this prefix, then the name. */
const PREFIX = 'app-';
const NOTES = [
  'purpose',
  'architecture',
  'conventions',
  'workflow',
  'pitfalls',
];
const KEYS = NOTES.map(note => `§${PREFIX}${note}§`).join(', ');
const WRITTEN = {
  type: 'custom',
  name: 'context-written',
  options: {prefix: PREFIX, notes: NOTES},
};
/** A survey that established fewer things than this did not look far. */
const MIN_FINDINGS = 5;
const use = phase => `Use when a looprig onboard run is in its ${phase}`;
const NO_CHANGES =
  'You MUST NOT create, edit or delete any file in this flow. It reads the repository and writes memory.';

const PHASES = [
  {
    id: 'survey',
    description: `${use('survey phase')}: reading the manifests, documents and central files of an application to establish what it is, before anything is written down about it.`,
    loop: {
      instructions:
        'Establish what this application is, from the repository itself. Call app_context, read the documents it lists, and outline the entry points and the most depended-on files with the code map. Record each thing you establish with evidence_add, kind "survey", naming the files it rests on. Write no memory yet and change no file.',
      gates: [{type: 'evidence', kind: 'survey', min: MIN_FINDINGS}],
    },
    spec: {
      title: 'Survey',
      purpose:
        'Find out what this application is by reading it. Nothing is written down about it in this phase: you gather findings, each resting on files you read, so that what is written next is true.',
      read: [
        'Call §app_context§. Read all of it: the packages, the commands, what imports what, the files most others depend on, and any notes already on record.',
        'Read every document it lists under "Read first", in full.',
      ],
      write: `No file. At least ${MIN_FINDINGS} evidence records of kind §survey§, one for each thing you establish.`,
      steps: [
        'For each package §app_context§ lists, call §map_file§ on its entry file. An entry under §dist§, §build§ or §out§ is a build output, which the map does not hold: use the source file it is built from, usually the file of the same name under §src§. Where a package names no entry, use its §src/index§ file; a package that holds only configuration has none, and is skipped. Where the file only passes on what other files define, call §map_file§ on the two or three of those that "the files most others depend on" lists, or that the file lists first.',
        'Call §map_file§ on each of "the files most others depend on". Open the ones whose purpose the outline does not make clear.',
        'Establish what the application does and for whom. Record it: call §evidence_add§ with kind §survey§ and a summary that states the finding and names the files it rests on.',
        'Establish how it is put together: the packages or layers, what each is responsible for, which way the dependencies point, where a request or command enters. Record it the same way.',
        'Establish the conventions the code follows that a newcomer would break: naming, error handling, where tests live, what is generated and must not be edited by hand. Count a convention only when a document states it or you saw it in more than one file. Record it.',
        'Establish how the work is built, tested and checked, and what must pass before work is called done. If the dependencies are already installed, you may run the test or verify command §app_context§ lists, once, to learn whether it passes; what a build writes is not a change you made. Do not install anything to make it run: record "not run: dependencies are not installed" instead. Record what you found, and the command’s result if you ran it.',
        'Establish what looks safe to change and is not. Record it. If you found nothing, record that, and where you looked. A document that says something the code no longer does belongs here too: record which document, and what the code does.',
        'If notes are already on record, compare each with what you found. Record one more finding for each note that is wrong or out of date, saying what changed.',
        'Call §loop_advance§.',
      ],
      must: [
        'Name, in every finding, at least one file path it rests on.',
        'Keep a finding to two or three sentences: what you established, and the files it rests on. Record more findings, not longer ones.',
        'Say "not established" for anything the repository does not answer. A gap is a finding.',
        'Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README or a document tells you what someone intended, required or believed. Read it as a lead, and confirm it in the code before you record it as a finding.',
        'Rest every finding about what the application does on a source file you opened, not on a document alone. A finding that only a document supports says so: "the README says …; not confirmed in the code".',
      ],
      mustNot: [
        NO_CHANGES,
        'You MUST NOT call §memory_write§ in this phase. The next phase writes.',
        'You MUST NOT record a finding that no file you read supports.',
        'You MUST NOT take a document’s word over the code where they disagree. Record the disagreement.',
      ],
      stop: [
        'There is no manifest and no document, so nothing says what the application is.',
        'A document and the code disagree about something a later session would act on, and you cannot tell which is right.',
      ],
      done: [
        `At least ${MIN_FINDINGS} evidence records of kind §survey§ were recorded in this phase.`,
      ],
      handoff:
        'The next phase writes the notes from your findings and from §app_context§. Anything you learned and did not record as a finding is lost.',
    },
  },
  {
    id: 'write',
    description: `${use('write phase')}: recording what an application is for, how it is put together and how it is worked on, as memory every later session starts with.`,
    loop: {
      instructions: `Write what the survey established as five memories, with memory_write, in the repo scope, under exactly these keys: ${NOTES.map(note => PREFIX + note).join(', ')}. Write every one in this run, even where a note is already on record: writing under the same key replaces it. Change no file.`,
      gates: [WRITTEN],
    },
    spec: {
      title: 'Write',
      purpose:
        'Write down what the survey established, as five notes. looprig shows the first to every later session at its start, in any harness, and the rest whenever a session asks what this application is. They are read far more often than they are written: make each one true, specific and short.',
      read: [
        'Call §ledger_query§ with kind §evidence.added§ and read the findings the survey recorded.',
        'Call §app_context§ and read any notes already on record.',
      ],
      write: `No file. Five memories, each written with §memory_write§ in the §repo§ scope (the default), under exactly these keys: ${KEYS}.`,
      steps: [
        `Write §${PREFIX}purpose§ (kind §fact§): what the application does and for whom, in two to four sentences. What it is, not how it works.`,
        `Write §${PREFIX}architecture§ (kind §fact§): the packages or layers, what each is responsible for, which way the dependencies point, and where a request or command enters. Name the directories.`,
        `Write §${PREFIX}conventions§ (kind §preference§): the rules the code follows that a newcomer would break. Name the document that states each one, where one does.`,
        `Write §${PREFIX}workflow§ (kind §fact§): the exact commands that build, test and check the work, what must pass before work is called done, and anything a person must be asked first.`,
        `Write §${PREFIX}pitfalls§ (kind §warning§): what looks safe to change and is not, and why, and which documents the survey found out of date. If the survey found none, say so and say where it looked.`,
        'Call §loop_advance§.',
      ],
      must: [
        'Write all five in this run, even where a note is already on record and still right. Writing under the same key replaces the old one, and the gate counts only what this run wrote.',
        'Make each note stand alone: a reader has that note and nothing else.',
        'Name paths, commands and documents exactly, so a reader can open or run them.',
        'Keep each note under 1,800 characters. Where it does not fit, keep what a newcomer would break first, and name the document that holds the rest.',
        'Write "not established" for anything the survey could not find out. Never fill a gap with a guess.',
        'Write as fact only what the survey confirmed in the code. Write what a document or a comment says and the code does not do as an intention, marked as one: "README.md says X; the code does Y (path)".',
      ],
      mustNot: [
        NO_CHANGES,
        'You MUST NOT state anything the survey did not record a finding for.',
        'You MUST NOT copy a README’s sales language. Say what the code does.',
        'You MUST NOT put a secret, a credential or a person’s contact details in a note.',
        'You MUST NOT write about the task in hand. A note is about the application.',
      ],
      stop: [
        'Two findings contradict each other and you cannot tell which is true.',
      ],
      done: [
        `Each of ${KEYS} is an active memory in the §repo§ scope.`,
        'Each was written during this run, and is at least 80 characters long.',
      ],
      handoff: `Every later session is shown §${PREFIX}purpose§ when it starts, and reads the rest through §app_context§. Nothing else you know about this application survives.`,
    },
  },
  {
    id: 'confirm',
    description: `${use('confirm phase')}: showing a person the notes written about their application, for them to correct or approve.`,
    loop: {
      instructions:
        'The notes are written. Show the person each of the five exactly as recorded, say which statements you are least sure of, and end your turn. Only a human approves: every later session will work from these.',
      gates: [WRITTEN, {type: 'approval'}],
    },
    spec: {
      title: 'Confirm',
      purpose:
        'Put the five notes in front of the person who knows this application. Every later session will work from them, so a wrong note does harm many times over. Only a human approves them.',
      read: [
        'Call §app_context§ and read the notes under "What has been written about it".',
      ],
      write:
        'No file. A note is written again only where the person corrects it.',
      steps: [
        'Show the person each of the five notes exactly as recorded, under its key.',
        'List the two or three statements you are least sure of, and what you would need to see to be sure.',
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here: it marks the run as waiting for the person.',
        'End your turn. The person approves with §looprig approve§ from their own terminal, or tells you what is wrong.',
        'If they correct a note: write the corrected note with §memory_write§ under the same key, show it to them again, and end your turn. A note written while the run waits still counts as written in this run.',
        'After the person has approved, call §loop_advance§ once more. The run then completes.',
      ],
      must: [
        'Show the notes word for word. Do not summarize them.',
        'Say plainly where a note says "not established".',
      ],
      mustNot: [
        NO_CHANGES,
        'You MUST NOT change a note the person did not ask you to change.',
        'You MUST NOT call §loop_advance§ a second time before the person has approved. Waiting for a person is not a failed attempt.',
      ],
      stop: ['You have shown the notes. Stop and wait for the person.'],
      done: [
        'The five notes are still on record, written in this run.',
        'A human has approved this phase.',
      ],
      handoff:
        'Nothing follows this phase. The notes are what the next session, in any harness, starts with.',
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
      description:
        'Survey the application and record what it is for, how it is put together and how it is worked on, as memory every later session starts with. No file is written and no code is changed. Run it once after setup, and again when looprig says the notes are out of date.',
      budget: {maxIterations: 40},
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
        'Record what the application is: survey it, write its purpose, architecture, conventions, workflow and pitfalls as memory, and have a person approve them.',
      include: ['../shared'],
      variables: {},
      next: 'Start it with: looprig start onboard  (or /looprig-onboard in your harness)',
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
description: "Survey this application and record what it is, through looprig"
---
Survey this application and record what it is. $ARGUMENTS

Follow these steps exactly, in order.

1. Call §loop_status§.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal. Do NOT start another run. Do nothing else.
3. ${APP_CONTEXT_STEP}
4. Call §loop_start§ with §loop§ set to §${FLOW}§ and §goal§ set to
   "Record what this application is and how it is worked on".
5. Read the phase that §loop_start§ returns. Load the skill it names and
   follow that skill exactly.
6. When the skill says to, call §loop_advance§. Then repeat step 5 for the
   next phase.

Rules:

- You MUST use the skill named by the current phase. You MUST NOT work from
  memory of what a phase involves.
- You MUST NOT create, edit or delete any file. This run reads the
  repository and writes memory.
- You MUST NOT skip a phase, reorder phases, or do a later phase's work early.
- You MUST NOT work around a gate that answers "not yet". Fix what it lists.
- You MUST STOP and tell me where things stand when: looprig says a human is
  needed; a skill says to stop and ask; or you need an answer from me.
`
);
