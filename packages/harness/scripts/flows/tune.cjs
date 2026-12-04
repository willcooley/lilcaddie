const {
  out,
  renderSkill,
  startCommand,
  shipLoop,
  REPORT_TAIL,
  named,
} = require('./lib.cjs');

const FLOW = 'tune';
const AREA = 'tune';
const F = `docs/${AREA}/<slug>`;
const MIN_CASES = 3;
const MIN_HOLDOUT = 1;
const TIMES = 3;
const ROUNDS = 2;
const MARGIN = 0.05;
const TOKEN_RISE = 0.1;
const CANDIDATES = 4;
const MAX_LINES = 40;

const use = phase => `Use when a lilcaddie tune run is in its ${phase}`;
const custom = (name, options = {}) => ({
  type: 'custom',
  name,
  options: {area: AREA, ...options},
});
const MEASURING = {
  lilcaddie: '__LILCADDIE_COMMAND__',
  agent: '__AGENT_COMMAND__',
  times: TIMES,
  rounds: ROUNDS,
};
const CASES = [`docs/${AREA}/*/tune.json`, '.lilcaddie/cases/**'];
const BAR = [
  ...CASES,
  `docs/${AREA}/*/proof/**`,
  `docs/${AREA}/*/runs/baseline/**`,
];
const MINUTES =
  'An agent does every case again, several times, so it can take an hour or more. Wait for it. Do NOT call it a second time while you wait.';
const NOT_JUDGED =
  'lilcaddie answers that a gate could not be judged: a command does not run, a case could not be done again, or the definitions changed. Tell the user exactly what it said.';

const VARIABLES = {
  lilcaddie_command: {
    description:
      'How lilcaddie itself is run from a shell in this repository. The gates run `<this> tune replay ...` once for every replay. `lilcaddie flow install` fills it in with the lilcaddie that did the installing.',
    default: 'lilcaddie',
  },
  agent_command: {
    description:
      "The command that starts the agent whose text is being tuned, on one case. lilcaddie runs it in a throwaway copy of the repository in which the case's run has been started, and judges the gates itself when it ends; {lilcaddie} is replaced by lilcaddie_command. The default drives Claude Code in the sandbox, where the copy is all it can change. Use another model for the session that proposes the changes.",
    default:
      '{lilcaddie} sandbox run --in-place --state bind --network allow -- lilcaddie drive --rounds 6',
  },
};

const PHASES = [
  {
    id: 'cases',
    description: `${use('cases phase')}: agreeing with a person which past runs a change to lilcaddie's own instructions will be measured on.`,
    loop: {
      instructions: `Agree what a change to this project's instructions will be measured on. Choose a slug and set it as the \`slug\` output first. Write docs/${AREA}/<slug>/tune.json: at least ${MIN_CASES} frozen cases (runs kept with lilcaddie case freeze), at least ${MIN_HOLDOUT} of them held out. Show it to the person and end your turn. Only a human approves the cases: they decide what "better" means, and an agent does each of them again many times.`,
      outputs: {
        slug: {
          pattern: '^[a-z][a-z0-9-]*$',
          description:
            "Short name for what is being tuned, e.g. build-instructions. It names the run's folder.",
        },
      },
      gates: [
        custom('tune-defined', {
          minCases: MIN_CASES,
          minHoldout: MIN_HOLDOUT,
        }),
        {type: 'approval'},
      ],
    },
    spec: {
      title: 'Cases',
      purpose:
        'Choose the past runs a change will be measured on. A case is a run that completed, kept with its goal and the commit it began at: its work can be done again, and the run’s own gates say how it went. Everything after this phase is measured on these cases, so cases that do not look like the usual work tune the text for the wrong thing. A person approves them before any agent is started.',
      read: [
        'Read the goal. It says which text is to be made better: a phase’s instructions in a loop, or a skill.',
        'Run §lilcaddie tune report§. It sets how phases came out beside each version of the instructions and each memory shown, and lists the checks that failed repeatedly. That is where the text is weakest.',
        'List the cases there are: the files in §.lilcaddie/cases/§. Each is one completed run: its §loop§, §goal§, §commit§ and how often each gate failed.',
        'Call §memory_recall§ with the loop’s name. An earlier run may have recorded what agents get wrong in it.',
      ],
      write: `Exactly one file: §${F}/tune.json§, in this form:

§§§json
{
  "cases": [
    {"case": "r_mx81xifbe91e8b"},
    {"case": "r_mx81y2k04c7a11"},
    {"case": "r_mx820pq9d2e5f0", "holdout": true}
  ]
}
§§§`,
      steps: [
        'Choose a slug: lower case, digits and hyphens, e.g. §build-instructions§. Call §output_set§ with key §slug§.',
        `Choose at least ${MIN_CASES} cases, and at most 12, all of the loop whose text the goal names. Prefer cases whose gates failed before they passed: a case that went through at the first try leaves nothing to gain.`,
        'If there are too few cases, STOP and tell the person which completed runs could be kept: §lilcaddie ledger query --kind run.completed§ lists them, and a person or an agent keeps one with §lilcaddie case freeze <run-id>§.',
        `Mark about one case in three §"holdout": true§, at least ${MIN_HOLDOUT}. Choose ordinary cases for this, not the odd ones. lilcaddie scores them and never shows what their checks said, so they show whether the text got better or was only fitted to the other cases.`,
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        `Show the person the cases: each in one line with its goal, how many gate evaluations it took the first time, and whether it is held out. Say what a run costs: an agent does every case ${TIMES} times for the baseline and ${TIMES} times again for each candidate, of which there may be ${CANDIDATES}.`,
        'End your turn. The person approves with §lilcaddie approve§ from their own terminal, or tells you what to change. After they have approved, call §loop_advance§ once more.',
      ],
      must: [
        'Name each case by the id of the run it froze, as its file under §.lilcaddie/cases/§ is named.',
        'Choose cases that began at a commit this repository still has.',
      ],
      mustNot: [
        'You MUST NOT edit a file under §.lilcaddie/§ in this run, in any phase. A change is written as a candidate, measured, and put in place by a person.',
        'You MUST NOT edit or write a case file. A case is what a run recorded.',
        'You MUST NOT run the agent command or §lilcaddie tune replay§ yourself. lilcaddie runs them, and only its measurement counts.',
      ],
      stop: [
        `There are fewer than ${MIN_CASES} cases of the loop the goal names.`,
        'You have shown the cases. Stop and wait for the person.',
      ],
      done: [
        'The §slug§ output is set.',
        `§${F}/tune.json§ is JSON with a §cases§ list of at least ${MIN_CASES} and at most 12, each naming a case under §.lilcaddie/cases/§ that records a commit. It has no other keys.`,
        `At least ${MIN_HOLDOUT} case is held out, and at least one is not.`,
        'A human has approved this phase.',
      ],
      handoff:
        'The next phase has an agent do every case again with the text as it stands, and from then on §tune.json§ and the cases are protected.',
    },
  },
  {
    id: 'baseline',
    description: `${use('baseline phase')}: having lilcaddie do every case again with the instructions as they stand, to record the score a change has to beat.`,
    loop: {
      instructions:
        'lilcaddie has an agent do every case again, several times, with the text as it stands, each on a throwaway copy of the repository, and records the scores as the bar. Call loop_advance and wait: it can take an hour or more. Change no file.',
      protect: CASES,
      gates: [custom('tune-baseline', MEASURING)],
      onFail: {retry: 1, then: 'escalate'},
    },
    spec: {
      title: 'Baseline',
      purpose:
        'Find out how the agent does on the cases with the text exactly as it is. An agent does not do the same work the same way twice, so every case is done several times; the average is the score a change has to beat. lilcaddie measures it; you change nothing.',
      read: [
        `Read §${F}/tune.json§, to know the cases.`,
        'Know the command lilcaddie itself runs for the agent at this phase’s gate: §__AGENT_COMMAND__§. You do not run it.',
      ],
      write: `No file. lilcaddie writes §${F}/proof/baseline.json§ (the score on each case) and §${F}/runs/baseline/§ (how each replay went, for the cases not held out).`,
      steps: [
        `Call §loop_advance§. ${MINUTES}`,
        'If it answers that the run moved to the §propose§ phase, this phase is done: call §loop_status§ and use that phase’s skill.',
        'If it answers that the gate could not be judged, STOP. Tell the user exactly what it said. If no replay completed, open two or three files under §runs/baseline/§ and say what the checks last said: an agent command that does no work, or cases that cannot be done from where they began.',
      ],
      must: [
        'Leave every file as it is. This phase measures.',
        'Report what lilcaddie said word for word when it could not judge.',
      ],
      mustNot: [
        'You MUST NOT write a candidate before the baseline is measured.',
        `You MUST NOT edit §${F}/tune.json§ or a case. They were approved, and they are protected.`,
        'You MUST NOT run the agent command or §lilcaddie tune replay§ yourself, or write any file under §proof/§ or §runs/§.',
        'You MUST NOT call §loop_advance§ again and again to get a lower score to beat.',
      ],
      stop: [
        NOT_JUDGED,
        'The agent already completes the held-out cases at the first try: there is nothing to tune.',
      ],
      done: [
        `lilcaddie did every case again ${TIMES} times with the text as it stands, and at least one replay completed.`,
        'The score over the held-out cases is under 0.95, so that a change can be shown to do better.',
        `§${F}/proof/baseline.json§ records it.`,
      ],
      handoff:
        'The propose phase compares a candidate with what was recorded here. The cases and the baseline are protected from now on.',
    },
  },
  {
    id: 'propose',
    description: `${use('propose phase')}: proposing one change to a loop’s instructions or a skill, and having lilcaddie measure it against the text as it stands.`,
    loop: {
      instructions: `Propose one change to the text an agent is shown, and have it measured. Read what the checks said in docs/${AREA}/<slug>/runs/baseline/. Copy the one file you will reword from .lilcaddie/<path> to docs/${AREA}/<slug>/candidate/<path> (a skill's SKILL.md, or a loop file in which you change only "instructions"), and make one change of at most ${MAX_LINES} lines in the copy. Call loop_advance: lilcaddie has the agent do every case again with your change and answers with the scores. Edit nothing under .lilcaddie/. You have ${CANDIDATES} measurements.`,
      protect: BAR,
      gates: [
        custom('tune-won', {
          ...MEASURING,
          margin: MARGIN,
          tokenRise: TOKEN_RISE,
        }),
      ],
      onFail: {retry: CANDIDATES - 1, then: 'escalate'},
    },
    spec: {
      title: 'Propose',
      purpose:
        'Find the one thing the text does not say that cost the agent a failed check, say it, and let the measurement decide. You are not the agent being measured: you read what went wrong for it and change what it is told. One change at a time, because two changes measured together cannot be told apart, and a rewrite drifts toward short, general wording that loses what earlier runs taught.',
      read: [
        `Read §${F}/proof/baseline.json§: the score on each case with the text as it stands.`,
        `Read the files under §${F}/runs/baseline/§: for each replay of a case that is not held out, which checks failed and what each last said.`,
        'Read the text the agent was shown in the phase that failed: the phase’s §instructions§ in §.lilcaddie/loops/<loop>.json§, and the skill it names under §.lilcaddie/skills/§.',
        'Run §lilcaddie tune report§: the lessons drafted from checks that failed and then passed are candidates for a line of text.',
        `Read §${F}/results.json§ if it exists: the candidate measured before this one, and how it scored.`,
      ],
      write: `Exactly one file under §${F}/candidate/§: a copy of the file it rewords, at the same path it has under §.lilcaddie/§. For example §${F}/candidate/loops/change.json§ for §.lilcaddie/loops/change.json§.`,
      steps: [
        'Find the check that failed most across the cases you can read, and what it said. Find where the text the agent was shown should have told it, and did not: not said, said vaguely, buried, or contradicted elsewhere.',
        `Copy that one file from §.lilcaddie/<path>§ to §${F}/candidate/<path>§. Remove any other file from §${F}/candidate/§.`,
        `Make one change in the copy, of at most ${MAX_LINES} lines: state the rule the failing check enforces, where the agent will read it before it does the work. In a loop file change only the §instructions§ of a phase.`,
        `Call §loop_advance§. lilcaddie has the agent do every case again with the candidate. ${MINUTES}`,
        'If it answers that the run moved to the §ship§ phase, the candidate won: call §loop_status§ and use that phase’s skill.',
        'Otherwise it says why the candidate did not win and lists the cases that are not held out, worst first, with what a failing check last said. Read them. Decide whether the rule was wrong, in the wrong place, or too narrow.',
        'Copy the file again from §.lilcaddie/<path>§, so that the candidate starts from the text as it stands, and make one different change. Then go on from step 4.',
      ],
      must: [
        'Write every rule so that it holds for any work of that kind, in words that do not mention a case.',
        'Keep the file’s format: front matter, headings, placeholders, and in a loop file everything but the §instructions§ you reword.',
        'Change the candidate between two measurements. lilcaddie refuses to measure the same candidate twice, and runs nothing.',
      ],
      mustNot: [
        'You MUST NOT edit any file under §.lilcaddie/§. The candidate is the only place your change lives; a person puts it in place after it has won and been approved.',
        'You MUST NOT change a gate, a command, an output, a policy or the order of phases, in the candidate or anywhere. They decide what passes; a candidate that touches them is refused.',
        'You MUST NOT write a case’s goal, its answer or a check’s exact text into the candidate. The agent has to do the work, not recognise the case.',
        'You MUST NOT write a rule for a held-out case. You are shown only their score, on purpose: when it stays low while the other cases rise, your rule is too narrow. Make it more general.',
        `You MUST NOT edit §${F}/tune.json§, a case, or anything under §proof/§ or §runs/§. They are protected, and lilcaddie writes §runs/candidate/§ itself.`,
        'You MUST NOT run the agent command or §lilcaddie tune replay§ yourself. Only lilcaddie’s measurement counts, and each one costs the user money.',
      ],
      stop: [
        NOT_JUDGED,
        'Two candidates in a row score no better than the text as it stands. Tell the user which checks keep failing: telling the agent has not worked, and a check that runs earlier, or a different agent, might.',
        'The failing check is itself wrong, so text that satisfies it would make the work worse.',
      ],
      done: [
        `§${F}/candidate/§ holds one file that differs from §.lilcaddie/§: a skill, or a loop file in which only §instructions§ differ, changed by at most ${MAX_LINES} lines.`,
        `lilcaddie did every case again with it, and over the held-out cases it scores at least ${MARGIN.toFixed(2)} more than the text as it stands.`,
        'Over all the cases it scores no less than the text as it stands.',
        `Where tokens were recorded for both, a replay used no more than ${Math.round(TOKEN_RISE * 100)}% more with the candidate.`,
        'The cases and the baseline are unchanged.',
      ],
      handoff:
        'The ship phase asks a person to approve the candidate exactly as it was measured here. Changing it after this sends the run back to be measured again.',
    },
  },
  {
    id: 'ship',
    description: `${use('ship phase')}: showing a person the one change that won and the scores with and without it, for them to approve and put in place.`,
    loop: {
      ...shipLoop(null, FLOW),
      instructions:
        'The candidate won. Set `summary` to one sentence saying what the text now tells the agent that it did not before. Show the person the change and the scores, pointing at report.md, then end your turn. Only a human approves, and only a human puts the change in place: lilcaddie tune apply <slug>. Do not change the candidate: it is approved as it was measured.',
      protect: [...BAR, `docs/${AREA}/*/results.json`],
      outputs: {
        summary: {
          description:
            'One sentence: what the text now tells the agent that it did not before.',
        },
      },
      gates: [
        custom('tune-kept'),
        {type: 'artifact', name: `${FLOW}-report`},
        {type: 'approval'},
      ],
      onFail: {retry: 1, then: {goto: 'propose'}},
    },
    spec: {
      title: 'Ship',
      purpose:
        'Put the result in front of the person who owns the definitions: the one change, what the agent scored without it and with it, and what that does and does not show. They decide whether it replaces the text as it stands, and they put it in place themselves.',
      read: [
        `Read §${F}/results.json§ and §${F}/proof/baseline.json§: the scores.`,
        `Compare the file under §${F}/candidate/§ with the file it rewords under §.lilcaddie/§.`,
      ],
      write:
        'No file. lilcaddie renders §report.md§ in the run’s folder from its own record.',
      steps: [
        'Call §output_set§ with key §summary§: one sentence saying what the text now tells the agent that it did not before.',
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        'Tell the person: the change, as the lines added and removed; the score over the held-out cases and over all of them, with and without it; the tokens a replay used with and without it, or that they were not recorded; and how many candidates were measured before this one.',
        'Say plainly what was not shown: the score is for these cases, with this agent, each done a few times. A few cases show what happened, not what will.',
        'Tell the person how it is put in place: after approving, they run §lilcaddie tune apply <slug>§ in their own terminal, read the change, then §lilcaddie trust§ and §lilcaddie sync§.',
        'End your turn. The person approves with §lilcaddie approve§ from their own terminal. After they have approved, call §loop_advance§ once more.',
      ],
      must: [
        'Give the scores exactly as lilcaddie recorded them.',
        'Say how many times each case was done, and how many cases were held out.',
      ],
      mustNot: [
        'You MUST NOT change the candidate unless the person asks. It is approved as it was measured, and lilcaddie checks that it is the same.',
        'You MUST NOT put the candidate in place yourself, or edit any file under §.lilcaddie/§. §lilcaddie tune apply§ is a person’s to run.',
        `You MUST NOT edit §${F}/results.json§, §${F}/tune.json§, or anything under §proof/§ or §runs/§.`,
        'You MUST NOT edit §report.md§. It is rendered again, and an edited report fails its gate.',
        'You MUST NOT say the text is better in general. It scored better on these cases.',
      ],
      stop: ['You have shown the result. Stop and wait for the person.'],
      done: [
        'The §summary§ output is set.',
        `§${F}/candidate/§ is byte for byte what lilcaddie last measured, and §${F}/results.json§ records that measurement as a win.`,
        'The report is rendered and unedited.',
        'A human has approved this phase.',
      ],
      handoff:
        'Nothing follows this phase. A person puts the change in place with §lilcaddie tune apply <slug>§, and agrees to the definitions again with §lilcaddie trust§.',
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
      description: `Make the text an agent is shown here better, by measurement: agree which past runs to measure on, have an agent do them again with the text as it stands, then propose one change to a loop's instructions or a skill at a time until one does better on the cases held out. lilcaddie does every replay on a throwaway copy and judges it with the run's own gates. Each run leaves its documents in docs/${AREA}/<slug>/.`,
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
        "Tune lilcaddie's own text by measurement: replay frozen cases with a loop's instructions or a skill as they stand, then with one proposed change, and keep the change only if it wins on the cases held out.",
      include: ['../shared'],
      variables: VARIABLES,
      next: 'Keep some completed runs as cases first (lilcaddie case freeze <run-id>), then start it with: lilcaddie start tune --goal "<the text to make better>"  (or /lilcaddie-tune <the text> in your harness). lilcaddie starts the agent command itself, once for every replay: check it in .lilcaddie/loops/tune.json first.',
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
        'What a tune run did: the score with the text as it stood, each candidate’s, and the change that won, rendered from the ledger.',
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `artifacts/${FLOW}-report.md`,
  `
# {{outputs.slug}} — tune report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Summary:** {{outputs.summary}}

The scores are in the gate lines below: with the text as it stood under
"Baseline", and each candidate's under "Propose". The change that won is the
one file under §candidate/§, beside this report, set against the file of the
same path under §.lilcaddie/§; the cases are in §tune.json§. A person puts
the change in place with §lilcaddie tune apply {{outputs.slug}}§.
${REPORT_TAIL}`
);
out(
  FLOW,
  `commands/${named(FLOW)}.md`,
  `\n---\ndescription: "Make a loop's instructions or a skill better by measuring one change at a time on past runs, through lilcaddie"\n---\n${startCommand(
    FLOW,
    'the text to make better: a phase of a loop, or a skill,'
  ).trim()}\n`
);
