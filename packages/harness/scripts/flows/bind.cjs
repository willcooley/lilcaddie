const {out, named, renderSkill, APP_CONTEXT_STEP} = require('./lib.cjs');

const FLOW = 'bind';
const DIR = '.lilcaddie/standards/bindings';
const MIN_FINDINGS = 3;
const use = phase => `Use when a lilcaddie bind run is in its ${phase}`;

const PHASES = [
  {
    id: 'survey',
    description: `${use('survey phase')}: establishing which framework and language a project uses, and where each concept the rule packs check lives in it, before a binding is drafted.`,
    loop: {
      instructions:
        'Establish the framework and language this project uses, and for each concept the rule packs check (`lilcaddie standards concepts`), where it is or would be in this code. Record each finding with evidence_add, kind "survey", naming the files it rests on. Change no file.',
      gates: [{type: 'evidence', kind: 'survey', min: MIN_FINDINGS}],
    },
    spec: {
      title: 'Survey',
      purpose:
        'A binding says what each concept of the rule packs is in this framework, and how to find it in the code. It is only as good as what you establish here, from the code itself.',
      read: [
        'Call §app_context§. Read the packages, the commands and the documents it lists.',
        'Run §lilcaddie standards concepts§ and read every concept and its hints.',
        'Run §lilcaddie standards list§. If §lilcaddie standards example <framework>§ has this framework, run it and read the example.',
      ],
      write: `No file. At least ${MIN_FINDINGS} evidence records of kind §survey§.`,
      steps: [
        'Establish the framework, its version and the language, from the manifest (§package.json§, §pom.xml§, §build.gradle§, §pyproject.toml§, …). Record it with §evidence_add§, kind §survey§, naming the file.',
        'For each concept, find where the code does it today: the file, and the line that shows it. Use §map_search§ and §map_file§. Where the code does not do it yet, say so. Record one finding for each concept, or one for several that live together.',
        'Establish how the service is started for a test, the address it listens on, and how a test account logs in, if it has accounts. Record it.',
        'Establish the language the project’s own code can be called from, for the adapter. Record it.',
        'Call §loop_advance§.',
      ],
      must: [
        'Name, in every finding, at least one file it rests on.',
        'Say "not in the code" where a concept is absent. An absent concept is a finding, not a gap to fill.',
      ],
      mustNot: [
        'You MUST NOT create, edit or delete any file in this phase.',
        'You MUST NOT write a password, a key or a token into a finding.',
      ],
      stop: [
        'The project uses more than one framework for its services, and it is not clear which one the binding is for.',
      ],
      done: [
        `At least ${MIN_FINDINGS} evidence records of kind §survey§ were recorded in this phase.`,
      ],
      handoff:
        'The next phase writes the binding from these findings. A concept you did not locate cannot be checked.',
    },
  },
  {
    id: 'draft',
    description: `${use('draft phase')}: writing a binding that maps each concept of the rule packs to a framework, with a check and good and bad samples for each, and the adapter that hands cases to the project’s code.`,
    loop: {
      instructions: `Write the binding as one JSON file in ${DIR}/, named after the framework. For each concept, give what it means here, a check, and good and bad samples the check must tell apart; name the endpoints, the service and the adapter. Write the adapter from \`lilcaddie standards adapter <language>\`. standards_check_binding tries it; the gate passes only when every check tells its samples apart.`,
      gates: [{id: 'binding-valid', type: 'standards', stage: 'bindings'}],
    },
    spec: {
      title: 'Draft the binding',
      purpose:
        'Turn the survey into a binding a person can approve: for each concept, what it is in this framework and a fixed check that finds it, proven on samples. The checks you write here judge every later feature, so a check that passes bad code does lasting harm.',
      read: [
        'Call §ledger_query§ with kind §evidence.added§ and read the survey’s findings.',
        'Run §lilcaddie standards example <framework>§ for the nearest framework there is, and read its shape.',
      ],
      write: `One file, §${DIR}/<framework>.json§. And the adapter, where the project has code the library’s cases can be sent to: a script in the project, run by the command the binding names.`,
      steps: [
        `Create §${DIR}/<framework>.json§ with §framework§, §language§ and §detect§ (the manifest file, and a pattern found in it).`,
        'For each concept the survey located, add an entry under §concepts§: §means§ (what it is in this framework, one sentence), §check§ (a §grep§ over the paths where it lives, or a §command§ such as a dependency rule), and §samples§: at least one §good§ file that does it and one §bad§ file that does not, each as a path and its content.',
        'Make each check fail its bad sample and pass its good one. Prefer a check that names the framework’s own construct over one that matches any text.',
        'Under §endpoints§, say how to send each request the library names (§lilcaddie standards concepts§ lists them with §standards_explain§): method, path, and the body. Write a test account’s password as §"<the test account’s password>"§, never a real one.',
        'Under §service§, give §baseUrl§, the address the service listens on in a test, and §sessionCookie§, the name of its session cookie.',
        'Run §lilcaddie standards adapter <language>§, save it in the project, fill in each operation by calling the project’s own code, name the command that runs it under §adapter.command§, and list every file that command runs under §adapter.files§. The approval covers those files too.',
        'Call §standards_check_binding§. Fix every check it says cannot tell its samples apart.',
        'Call §loop_advance§.',
      ],
      must: [
        'Map only concepts the library defines; §standards_check_binding§ names any it does not.',
        'Leave a concept out where the code does not have it. It is then not judged, and the feature that needs it fails until it exists.',
        'Keep each sample small: the lines that show the concept, and no more.',
      ],
      mustNot: [
        'You MUST NOT write a check that matches anything, such as §.§, to get past the samples.',
        'You MUST NOT put a real password, key or token in the binding.',
        'You MUST NOT approve the binding, or edit lilcaddie’s record of approvals. A person approves it.',
        'You MUST NOT change any file except the binding and the adapter.',
      ],
      stop: [
        'A concept can only be checked by running a program that is not installed. Name the program and stop: installing it is the person’s decision.',
      ],
      done: [
        `§${DIR}/<framework>.json§ exists and is valid.`,
        'Every grep check passes its good samples and fails its bad ones.',
      ],
      handoff:
        'A person reads the binding next and approves it exactly as it stands. Its command checks run on their samples only after that.',
    },
  },
  {
    id: 'approve',
    description: `${use('approval phase')}: handing a drafted binding to a person, who approves it exactly as it stands, after which its command checks are tried on their samples.`,
    loop: {
      instructions:
        'Show the person the binding: each concept, its check and its samples, the endpoints and the adapter. Say which checks you are least sure of. A person approves the binding with `lilcaddie standards approve <file> --reason "<what they checked>"`, and then the run with `lilcaddie approve`, both in their own terminal; then call loop_advance, and the command checks are tried on their samples.',
      gates: [
        {id: 'binding-approved', type: 'standards', stage: 'approved'},
        {type: 'approval'},
      ],
    },
    spec: {
      title: 'Approval',
      purpose:
        'Only a person approves a binding. Its hash is recorded, and from then on the rule packs judge the project through it. A binding that changes needs approving again.',
      read: [`Read §${DIR}/<framework>.json§.`],
      write: 'No file, unless the person asks for a change.',
      steps: [
        'Show the person each concept: what it means here, its check and its samples.',
        'Show the endpoints, the service, the adapter command and the files under adapter.files: the person’s approval covers what those files say.',
        'List the two or three checks you are least sure of, and why.',
        'Tell the person to run §lilcaddie standards approve .lilcaddie/standards/bindings/<framework>.json --reason "<what you checked>"§ in their own terminal, which approves the binding, and then §lilcaddie approve§, which ends the run. End your turn.',
        'If they ask for a change, make it, call §standards_check_binding§, show it again and end your turn: the approval is of the file as it stands.',
        'After they have approved both, call §loop_advance§. It runs every check, the command checks too, on its samples. If one cannot tell them apart, fix it and ask for both approvals again.',
      ],
      must: ['Show the binding as it is in the file, not a summary of it.'],
      mustNot: [
        'You MUST NOT run §lilcaddie standards approve§ or §lilcaddie approve§ yourself. Both refuse an agent.',
        'You MUST NOT change the binding after the person approved it, except at their request.',
      ],
      stop: ['You have shown the binding. Stop and wait for the person.'],
      done: [
        'A person approved the binding exactly as it stands, and approved the run.',
        'Every check, the command checks too, tells its samples apart.',
      ],
      handoff:
        'Every feature run from now on is checked through this binding at verification.',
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
        'Write the binding the rule packs judge a project through: what each concept is in its framework, a fixed check for each proven on good and bad samples, the endpoints and the adapter. A person approves it exactly as it stands.',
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
        'Bind the rule packs to this project’s framework: survey it, draft a binding whose checks are proven on samples, and have a person approve it.',
      include: ['../shared'],
      variables: {},
      next: 'Start it with: lilcaddie start bind --goal "<the framework>"  (or /lilcaddie-bind <the framework> in your harness)',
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
description: "Bind the rule packs to this project's framework, through lilcaddie"
---
Bind the rule packs to this project's framework. $ARGUMENTS

Follow these steps exactly, in order.

1. Call §loop_status§.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal. Do NOT start another run. Do nothing else.
3. ${APP_CONTEXT_STEP}
4. Call §loop_start§ with §loop§ set to §${FLOW}§ and §goal§ set to
   "Bind the rule packs to $ARGUMENTS", or to "Bind the rule packs to this
   project's framework" if I named none.
5. Read the phase that §loop_start§ returns. Load the skill it names and
   follow that skill exactly.
6. When the skill says to, call §loop_advance§. Then repeat step 5 for the
   next phase.

Rules:

- You MUST use the skill named by the current phase. You MUST NOT work from
  memory of what a phase involves.
- You MUST NOT approve the binding. A person does, in their own terminal.
- You MUST NOT skip a phase, reorder phases, or do a later phase's work early.
- You MUST NOT work around a gate that answers "not yet". Fix what it lists.
- You MUST STOP and tell me where things stand when: lilcaddie says a human is
  needed; a skill says to stop and ask; or you need an answer from me.
`
);
