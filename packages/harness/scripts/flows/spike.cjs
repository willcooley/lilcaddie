const P = require('./practices.cjs');
const {
  out,
  renderSkill,
  startCommand,
  shipLoop,
  gatesFor,
  REPORT_TAIL,
  APP_CONTEXT_STEP,
  named,
} = require('./lib.cjs');

const FLOW = 'spike';
const AREA = 'spikes';
const F = `docs/${AREA}/<slug>`;
const g = gatesFor(AREA);

const use = phase => `Use when a lilcaddie spike run is in its ${phase}`;
const quoted = names => names.map(name => `"${name}"`).join(', ');
const doc = name => `docs/${AREA}/*/${name}.md`;

const ONLY_HERE = [`docs/${AREA}/**`];
const VERDICTS = ['go', 'go-with-changes', 'no-go', 'inconclusive'];

const SECTIONS = {
  question: ['Proposal', 'Questions', 'What would settle each', 'Out of scope'],
  investigation: [
    'How it works today',
    'Relevant code',
    'Constraints',
    'Unknowns',
  ],
  research: ['Question', 'Options', 'Comparison', 'Recommendation', 'Sources'],
  experiments: ['Experiments', 'Not tried'],
  impact: [
    'Files and modules touched',
    'Behaviour that changes',
    'Risks',
    'Data and migrations',
    'Rollback',
  ],
  findings: [
    'Answers',
    'Feasibility',
    'Issues',
    'Impact and effort',
    'Recommendation',
    'Not established',
    'Next step',
  ],
};

const NO_APP_CHANGE = `You MUST NOT change any file outside §${F}/§: no source, no test, no configuration, no dependency. A spike finds out; it builds nothing. lilcaddie checks this from git at every phase.`;
const QUESTIONS_FROZEN = `You MUST NOT edit §${F}/question.md§. It is protected from the investigation on, so that the questions cannot be reworded to fit what was found.`;
const WRONG_QUESTION =
  'A question turns out to be the wrong one to ask, or a more important one has appeared. Say which and why. The person decides whether this run goes on as it is or is ended and started again with better questions.';

const PHASES = [
  {
    id: 'question',
    description: `${use('question phase')}: writing down what is being considered and the numbered questions an investigation has to answer before anyone decides to build it.`,
    loop: {
      instructions: `Say what is being considered and what has to be found out. Choose a slug and set it as the \`slug\` output first, then write docs/${AREA}/<slug>/question.md with four sections: ${quoted(SECTIONS.question)}. Number the questions Q-1, Q-2, …: each one something evidence can answer. Change no code: a spike writes only under docs/${AREA}/.`,
      allow: ONLY_HERE,
      outputs: {
        slug: {
          pattern: '^[a-z][a-z0-9-]*$',
          description:
            "Short name for what is being investigated, e.g. offline-sync. It names the spike's folder.",
        },
      },
      gates: [g.doc('question', SECTIONS.question, {ids: 'Q', minIds: 1})],
    },
    spec: {
      title: 'Question',
      purpose:
        'Write down what is being considered and exactly what has to be found out before anyone commits to building it. A spike without a question becomes an unfinished build. Everything after this phase answers these questions and nothing else, so they have to be the ones the decision turns on.',
      read: [
        APP_CONTEXT_STEP,
        'Read the goal. Find with §map_search§ the part of the code it is about, and outline those files with §map_file§: enough to ask good questions, no more.',
        'Call §memory_recall§ with the subject of the work. An earlier spike or run may already have answered part of it.',
      ],
      write: `One output, §slug§, and exactly one file: §${F}/question.md§.`,
      template: `
# <Work being considered> — question

## Proposal
What is being considered, in a paragraph: what would exist afterwards that does not now, and who wants it.

## Questions
- **Q-1** Can the export run inside the request, or does 50,000 rows need a background job?
- **Q-2** Does the storage layer allow reading rows as a stream?
- **Q-3** What else reads the order tables and would see a change?

## What would settle each
- Q-1: a timing of the existing query on 50,000 rows. Under 2 seconds settles it as "inside the request".
- Q-2: the driver's documentation, and one script that streams a table.
- Q-3: the list of callers from the code map.

## Out of scope
What this spike will not look into, and when it stops: e.g. at most one prototype for each question.
`,
      steps: [
        'Choose a slug: lower case, digits and hyphens. Call §output_set§ with key §slug§.',
        'Write "Proposal": what would be built, stated as a result and not as a design.',
        'Write "Questions", numbered §Q-1§, §Q-2§, … with no gaps. Cover what a decision needs: whether it can be done at all here (feasibility), what stands in the way (issues), what it would touch and could break (impact), and roughly how much work it is. Three to seven questions; put the one most likely to stop the work first.',
        'Write "What would settle each": for every question, the evidence that would answer it, and where a number decides, the number.',
        'Write "Out of scope": what is left alone, and the limit on effort.',
        'Call §loop_advance§.',
      ],
      must: [
        'Write each question so that evidence can answer it: a reading of the code, a command’s output, a measurement, a page.',
        'Name, for every question, what would settle it before you look. An answer chosen after looking proves little.',
        'Ask the question most likely to end the work first.',
      ],
      mustNot: [
        NO_APP_CHANGE,
        'You MUST NOT write a question nobody could answer with evidence ("is it a good idea?").',
        'You MUST NOT answer the questions here, or propose a design.',
        'You MUST NOT ask more than seven questions. A longer list is two spikes.',
      ],
      stop: [
        'The goal does not say what is being considered clearly enough to ask what must be found out. Ask the person.',
        'The work is small and plainly possible: there is nothing to find out. Say so; the person may end this run and start a build instead.',
      ],
      done: [
        'The §slug§ output is set.',
        `§${F}/question.md§ exists with the sections ${quoted(SECTIONS.question)}, none of them empty.`,
        'It has at least one numbered §Q-<n>§ item.',
        `Nothing outside §docs/${AREA}/§ was changed.`,
      ],
      handoff:
        'From the next phase on §question.md§ is protected. The experiments and the findings must each answer every §Q-§ id: a gate checks it.',
    },
  },
  {
    id: 'investigate',
    description: `${use('investigation phase')}: establishing from the code itself how the part a proposal touches works today, before judging whether the proposal can be built.`,
    loop: {
      instructions:
        'Find out how the code the proposal touches works today, from the code. Write investigation.md, and record what you ran or read as evidence of kind `investigation`. Change no code.',
      allow: ONLY_HERE,
      protect: [doc('question')],
      gates: [
        g.doc('investigation', SECTIONS.investigation),
        g.cites('investigation'),
        g.evidence('investigation'),
      ],
    },
    spec: {
      title: 'Investigation',
      purpose:
        'Establish how the code works today, from the code itself. Not from memory, not from its documentation, not from what it should do. Whether the proposal can be built depends on what is really there.',
      read: [
        `Read §${F}/question.md§.`,
        'Call §memory_recall§ with the subject of the proposal as the query. Read what it returns.',
      ],
      write: `Exactly one file: §${F}/investigation.md§. And at least one evidence record of kind §investigation§.`,
      template: `
# <Work being considered> — investigation

## How it works today
The current behaviour, traced through the code, naming functions and files.

## Relevant code
- §src/orders/list.ts§ — §listOrders§: builds the query the proposal would reuse.
- §test/orders/list.test.ts§ — how this area is tested today.

## Constraints
What the existing code forces: conventions, shared types, limits, repository rules.

## Unknowns
What you could not establish, and what it would take to find out.
`,
      steps: [
        'For each question, find with §map_search§ where in the code its answer lies. Open and read those files.',
        'For each file, call §map_affected§: read what calls it and what it calls.',
        'Find the most similar thing that already exists. Read how it is built and how it is tested.',
        "Read the repository's contributor instructions (§AGENTS.md§, §CLAUDE.md§, §CONTRIBUTING.md§) if they exist: a rule there can make a proposal impossible as stated.",
        'Run one command that shows the current behaviour: an existing test, the program, or a query.',
        'Call §evidence_add§ with kind §investigation§, a one-line summary, and the command and its real output in §data§.',
        'Write §investigation.md§ with the four headings above.',
        'If you learned something a future session would trip over, call §memory_write§ with one self-contained sentence.',
        'Call §loop_advance§.',
      ],
      must: [
        'Name the file for every claim you make about the code.',
        'List under "Relevant code" every file the proposal would need to touch, with one line saying why.',
        'List under "Unknowns" everything you assumed but did not confirm.',
        ...P.INVESTIGATE_MUST,
        ...P.TRUTH_MUST,
      ],
      mustNot: [
        'You MUST NOT state anything about a file you did not open.',
        ...P.TRUTH_MUST_NOT,
        NO_APP_CHANGE,
        QUESTIONS_FROZEN,
        'You MUST NOT propose a solution or judge feasibility here. This phase reports what exists.',
        'You MUST NOT paste a paraphrase into §evidence_add§. Paste the real output.',
      ],
      stop: [
        'You cannot find the code the proposal is about after searching.',
        WRONG_QUESTION,
      ],
      done: [
        `§${F}/investigation.md§ exists.`,
        `It has the sections ${quoted(SECTIONS.investigation)}, and none is empty.`,
        'At least one evidence record of kind §investigation§ was added in this phase.',
        P.CITES_DONE('investigation.md'),
        `§question.md§ is unchanged, and nothing outside §docs/${AREA}/§ was changed.`,
      ],
      handoff:
        'The research, the experiments and the impact analysis read §investigation.md§. The files you list are where the impact analysis starts.',
    },
  },
  {
    id: 'research',
    description: `${use('research phase')}: looking online for how others have done the work being considered and which widely used packages already do it, with evidence, so its feasibility is judged against real options.`,
    loop: {
      instructions:
        'Look outside the repository: how do others do this, and which widely used packages already do it? Search online, compare at least two options with evidence of how well used and maintained each is, and write research.md with the page each claim comes from. Record what you searched and found as evidence of kind `research`. Install nothing.',
      allow: ONLY_HERE,
      protect: [doc('question')],
      gates: [
        g.doc('research', SECTIONS.research, {
          ids: 'OPT',
          minIds: 2,
          links: 2,
        }),
        g.evidence('research'),
      ],
    },
    spec: {
      title: 'Research',
      purpose:
        'Look outside the repository before judging whether this can be done. Someone has usually tried it: their approach, the package they used and the trouble they met are evidence a prototype would take days to produce.',
      read: [
        `Read §${F}/question.md§ and §${F}/investigation.md§.`,
        'Call §memory_recall§ with the subject of the work. An earlier session may have recorded a preference or a package to avoid.',
      ],
      write: `Exactly one file: §${F}/research.md§. And at least one evidence record of kind §research§.`,
      template: `
# <Work being considered> — research

## Question
The question from question.md that looking outside can answer, by its id, in a sentence.

## Options
- **OPT-1** Build it with what the repository already has. No new dependency.
- **OPT-2** Use the §csv-stringify§ package.
- **OPT-3** Use the §papaparse§ package.

## Comparison
| Option | Weekly downloads | Stars | Last release | Licence | Fits our code? | Known trouble |
| ------ | ---------------- | ----- | ------------ | ------- | -------------- | ------------- |
| OPT-1 | n/a | n/a | n/a | n/a | yes: no dependency | more to write and test |
| OPT-2 | 3.1 million | 4,100 | 2 months ago | MIT | yes: streams | none found |
| OPT-3 | 4.6 million | 12,900 | 14 months ago | MIT | partly: browser-first | open issue on large files |

## Recommendation
OPT-2, because … . What would change this recommendation: … .

## Sources
- https://www.npmjs.com/package/csv-stringify — downloads, last release, licence. Read on <date>.
- https://github.com/adaltas/node-csv — stars, open issues, upkeep. Read on <date>.
`,
      steps: [
        'Write under "Question" the question, by its §Q-§ id, that looking outside can answer. If several can, take the one the decision turns on most.',
        'Search online for how this is usually done. Search for the approach AND for packages, in the language and framework the investigation found. Search too for reports of it going wrong: issues, post-mortems, migration notes.',
        'Always include one option that adds NO dependency: doing it with what the repository already has. Number the options §OPT-1§, §OPT-2§, … with no gaps.',
        'For each package, open its registry page and its repository. Record: downloads, stars, the date of the last release, the licence, and whether it is still maintained. Take each number from the page, on the day you read it.',
        'For each option, read enough of its documentation to say whether it fits the code the investigation described, and what trouble others report with it.',
        'Fill in one row of "Comparison" per option. Write "not found" in a cell you could not establish.',
        'Write "Recommendation": the option you would try first, the reason, and what evidence would change your mind.',
        'List under "Sources" the address of every page a claim came from, with what it supports and the date you read it.',
        'Call §evidence_add§ with kind §research§, a one-line summary, and in §data§ the searches you ran and the pages you opened.',
        'If you learned a lasting fact about a package (it is unmaintained, its licence cannot be used here), call §memory_write§ with one sentence.',
        'Call §loop_advance§.',
      ],
      must: [
        'Compare at least two options, and always the no-dependency one.',
        'Give evidence of use and upkeep for every package: downloads or stars, and the date of the last release.',
        'Give the address of the page for every number and every claim.',
        'State the licence of every package.',
        ...P.RESEARCH_MUST,
        'Say what you could NOT find out.',
      ],
      mustNot: [
        'You MUST NOT state a number, a version, a date or a licence from memory. Read it from the page, today.',
        'You MUST NOT recommend a package you did not look up.',
        'You MUST NOT invent a source, or cite a page you did not open.',
        'You MUST NOT install, add or try out any package in this phase.',
        NO_APP_CHANGE,
        QUESTIONS_FROZEN,
        'You MUST NOT copy text from a page. Summarize it in your own words and give the address.',
      ],
      stop: [
        'You have no way to search or read pages online. Say so. Do NOT fill the document from memory.',
        'Every option found is unmaintained, or has a licence the project cannot use.',
        'The best option needs a paid service, an account or a credential.',
      ],
      done: [
        `§${F}/research.md§ exists.`,
        `It has the sections ${quoted(SECTIONS.research)}, and none is empty.`,
        'It contains at least two ids of the form §OPT-<number>§.',
        'It contains at least two different web addresses.',
        'At least one evidence record of kind §research§ was added in this phase.',
      ],
      handoff:
        'The experiments try the option recommended here where a question needs it. The findings MUST answer every §OPT-§ id: a gate checks that each one is named, recommended or ruled out.',
    },
  },
  {
    id: 'experiment',
    description: `${use('experiment phase')}: answering each open question of an investigation by the cheapest means that gives real evidence, from running an existing command to a throwaway prototype kept out of the application.`,
    loop: {
      instructions: `Answer each question in question.md by the cheapest means that gives real evidence: run something that exists, measure, or write a throwaway prototype under docs/${AREA}/<slug>/prototype/. Write experiments.md with two sections: ${quoted(SECTIONS.experiments)}. Number the experiments E-1, E-2, … and name the Q id each one answers; every Q id must appear, tried or under "Not tried" with the reason. Record each real output as evidence of kind \`experiment\`. Change no application code and install nothing.`,
      allow: ONLY_HERE,
      protect: [doc('question')],
      gates: [
        g.doc('experiments', SECTIONS.experiments, {ids: 'E', minIds: 1}),
        g.trace('question', 'Q', ['experiments']),
        g.evidence('experiment'),
      ],
    },
    spec: {
      title: 'Experiments',
      purpose:
        'Replace opinion with something that was run. For each question still open, do the smallest thing that could prove the answer wrong: often one command, sometimes thirty lines of throwaway code. The prototype is not the start of the build. It lives in the spike’s folder, proves one point, and is never moved into the application.',
      read: [
        `Read §${F}/question.md§, above all "What would settle each".`,
        `Read §${F}/investigation.md§ and §${F}/research.md§: some questions are answered already, and those need only the evidence named.`,
      ],
      write: `§${F}/experiments.md§, any throwaway code under §${F}/prototype/§, and at least one evidence record of kind §experiment§.`,
      template: `
# <Work being considered> — experiments

## Experiments

### E-1 [Q-1] Time the existing query on 50,000 rows
- **Method:** §node ${F}/prototype/time-query.mjs§, which calls §listOrders§ on a generated table.
- **Result:** 1.4 s, 1.5 s, 1.4 s over three runs.
- **Shows:** the export fits inside a request at this size.
- **Does not show:** behaviour under concurrent exports.

### E-2 [Q-2] Stream a table through the driver
- **Method:** …
- **Result:** …
- **Shows:** …
- **Does not show:** …

## Not tried
- Q-3: answered by the code map in investigation.md; no experiment needed.
- Anything a question needed that could not be tried here, and what it would take.
`,
      steps: [
        'List the questions. For each, decide the cheapest means that gives evidence, in this order: (a) it is already answered by the investigation or the research, with evidence; (b) run a command that exists; (c) measure something that exists; (d) write a throwaway prototype.',
        `Write a prototype only for (d), under §${F}/prototype/§. It may import the application’s code to call it, and it changes none of it. Keep each one to the one point it proves.`,
        'Run each experiment. Where a number decides, run it three times and give all three.',
        'After each run, call §evidence_add§ with kind §experiment§, a one-line summary naming the §E-§ id, and the command and its real output in §data§.',
        'Write each experiment under "Experiments" as §### E-<n> [Q-<n>] <what was tried>§, with its method, its result, what it shows and what it does not show.',
        'Write "Not tried": every question that had no experiment, by its §Q-§ id, with the reason; and anything that could not be tried here, with what it would take.',
        'Call §loop_advance§.',
      ],
      must: [
        'Give every experiment an id §E-<n>§ and the §Q-§ id it answers.',
        'Name every §Q-§ id from §question.md§ in §experiments.md§: under an experiment, or under "Not tried".',
        'Report a result that goes against the proposal exactly as it came out. A spike that finds the work cannot be done has succeeded.',
        'Say for each experiment what it does not show. A prototype on ten rows says nothing about ten million.',
        'Make an experiment repeatable: the command, the input, and a fixed seed where anything is random.',
      ],
      mustNot: [
        NO_APP_CHANGE,
        QUESTIONS_FROZEN,
        'You MUST NOT install or add a dependency to try it. If a question can only be answered with a package installed, that is the person’s decision: stop and ask.',
        'You MUST NOT polish a prototype: no error handling, no tests, no structure beyond what the one point needs.',
        'You MUST NOT state a result you did not see. Paste the real output into §evidence_add§.',
        'You MUST NOT use real customer data, a production system or a credential in an experiment.',
      ],
      stop: [
        'A question can only be answered by changing the application, installing a package, or reaching a service or a credential. Say which question and what it needs.',
        'The first experiment shows the proposal cannot be done as stated. Record it, say so, and ask whether to go on to the remaining questions or straight to the findings.',
        WRONG_QUESTION,
      ],
      done: [
        `§${F}/experiments.md§ exists with the sections ${quoted(SECTIONS.experiments)}, neither of them empty.`,
        'It has at least one numbered §E-<n>§ item, and it names every §Q-§ id in §question.md§.',
        'At least one evidence record of kind §experiment§ was added in this phase.',
        `§question.md§ is unchanged, and nothing outside §docs/${AREA}/§ was changed.`,
      ],
      handoff:
        'The impact analysis and the findings read §experiments.md§. The prototype stays in the spike’s folder as a record; a later build starts from the findings, not from it.',
    },
  },
  {
    id: 'impact',
    description: `${use('impact analysis phase')}: working out what building a proposal would touch and what it could break, from what an investigation and its experiments established.`,
    loop: {
      instructions:
        'Work out what building this would touch, as if it were about to be built by the option the evidence favours. Write impact.md and set `risk`. Change no code.',
      allow: ONLY_HERE,
      protect: [doc('question')],
      outputs: {
        risk: {
          enum: ['low', 'medium', 'high'],
          description:
            'How much could go wrong if this were built, judged from impact.md.',
        },
      },
      gates: [g.doc('impact', SECTIONS.impact)],
    },
    spec: {
      title: 'Impact analysis',
      purpose:
        'Work out everything building this would touch and everything it could break, while it is still only a proposal. This is the part of a spike a person most often decides on: not whether it can be done, but what it would cost the rest of the system.',
      read: [
        `Read §${F}/question.md§, §${F}/investigation.md§, §${F}/research.md§ and §${F}/experiments.md§.`,
      ],
      write: `Exactly one file: §${F}/impact.md§. And one output: §risk§.`,
      template: `
# <Work being considered> — impact

## Files and modules touched
| File or module | New, changed or removed | What depends on it |
| -------------- | ----------------------- | ------------------ |

## Behaviour that changes
What an existing user or caller would see differ.

## Risks
| Risk | Likelihood | Effect | How it would be caught |
| ---- | ---------- | ------ | ---------------------- |

## Data and migrations
Schema, stored data and configuration changes.

## Rollback
How this would be undone after it had shipped.
`,
      steps: [
        'Take the option the experiments and the research favour. Say in the first line of "Files and modules touched" which one the analysis assumes.',
        'For each file under "Relevant code" in the investigation, call §map_affected§: list everything that imports it, calls it, or reads what it writes.',
        'Fill in "Files and modules touched", one row per file.',
        P.OUTSIDE_STEP,
        P.NOT_TOUCHED_STEP,
        'Write "Behaviour that changes". If the work would only add, write "Nothing existing changes" and say how you know.',
        'Write at least one row under "Risks". For each, say how it would be caught. If the option needs a new dependency, add a row for the risk of depending on it. Add a row for each thing an experiment did not show.',
        'Write "Data and migrations" and "Rollback". Write "None" plus one sentence if there is nothing.',
        'Call §output_set§ with key §risk§ and exactly one of §low§, §medium§, §high§.',
        'Call §loop_advance§.',
      ],
      must: [
        'Give every risk a concrete way it would be caught: a named test, a check, a review step.',
        'Mark as "one-way" anything that could not be undone: deleting data, changing a public interface, a migration.',
        ...P.TRUTH_MUST,
        'Choose §high§ if anything is one-way or touches authentication, payments, or stored user data.',
      ],
      mustNot: [
        NO_APP_CHANGE,
        QUESTIONS_FROZEN,
        'You MUST NOT write "no risks". If you find none, you have not looked: list what you checked.',
        'You MUST NOT choose §low§ to make the proposal look better.',
      ],
      stop: [
        'Building this would break something another team or system depends on.',
        'There would be no way to roll the change back.',
      ],
      done: [
        `§${F}/impact.md§ exists.`,
        `It has the sections ${quoted(SECTIONS.impact)}, and none is empty.`,
        'The §risk§ output is set to §low§, §medium§ or §high§.',
      ],
      handoff:
        'The findings bring §impact.md§ together with the experiments into one answer.',
    },
  },
  {
    id: 'findings',
    description: `${use('findings phase')}: bringing an investigation together into one page that answers every question, names the issues, and recommends whether to build, with a verdict.`,
    loop: {
      instructions: `Bring it together. Write findings.md with seven sections: ${quoted(SECTIONS.findings)}. Answer every Q id from question.md with the evidence for it, and answer every OPT id from research.md: recommended or ruled out. Set \`verdict\` to go, go-with-changes, no-go or inconclusive, and \`summary\` to one sentence. Change no other document.`,
      allow: ONLY_HERE,
      protect: [
        doc('question'),
        doc('investigation'),
        doc('research'),
        doc('experiments'),
        doc('impact'),
      ],
      outputs: {
        verdict: {
          enum: VERDICTS,
          description:
            'go: build it as proposed. go-with-changes: build it, differently from the proposal. no-go: do not build it. inconclusive: the spike could not tell.',
        },
        summary: {
          description:
            'One sentence: whether the work can be done, and the one fact that decides it.',
        },
      },
      gates: [
        g.doc('findings', SECTIONS.findings),
        g.trace('question', 'Q', ['findings']),
        g.trace('research', 'OPT', ['findings']),
      ],
    },
    spec: {
      title: 'Findings',
      purpose:
        'Give the person one page to decide from. Each question gets its answer and the evidence behind it; the issues are named; the cost is sized; and one recommendation is made, with what would change it. The verdict follows the evidence, including when the evidence says no.',
      read: [
        `Read §${F}/question.md§, §${F}/investigation.md§, §${F}/research.md§, §${F}/experiments.md§ and §${F}/impact.md§, in full.`,
      ],
      write: `Exactly one file: §${F}/findings.md§. And two outputs: §verdict§ and §summary§.`,
      template: `
# <Work being considered> — findings

## Answers
- **Q-1** Yes: the export fits inside a request up to 50,000 rows (E-1: 1.4 s).
- **Q-2** Yes, with the driver's cursor (E-2).
- **Q-3** Two callers read the order tables; neither changes (investigation.md, "Relevant code").

## Feasibility
Whether it can be built here, in a paragraph, and the one fact that decides it.

## Issues
- **I-1** (blocker / serious / minor) What stands in the way, where it was seen, and what would remove it.

## Impact and effort
What it touches and the risk, from impact.md, in two or three sentences. Its size: small (one short change), medium (one feature run) or large (several runs), and what the size rests on.

## Recommendation
Build it, build it differently, or do not, in one sentence. Then each option: OPT-2 recommended, because …; OPT-1 ruled out, because …; OPT-3 ruled out, because … . What evidence would change this recommendation.

## Not established
What the spike did not find out, and what it would take.

## Next step
If the verdict is to build: the goal to start the build with, as one sentence. Otherwise: what would have to change for the answer to be different.
`,
      steps: [
        'Write "Answers": one line for every §Q-§ id in §question.md§, each with its answer and the evidence, by §E-§ id or by document and section. Where the evidence does not settle a question, write "Not settled" and say what is missing.',
        'Write "Feasibility" from the answers: can it be built here, and what decides it.',
        'Write "Issues", numbered §I-1§, §I-2§, … and marked blocker, serious or minor: everything found that stands in the way, with where it was seen. Write "None found" and what you checked if there are none.',
        'Write "Impact and effort" from §impact.md§. Size the work as small, medium or large, and say what the size rests on: the number of files and modules touched, and the risks.',
        'Write "Recommendation". Answer every §OPT-§ id in §research.md§: recommended, or ruled out with the reason.',
        'Write "Not established" and "Next step".',
        'Call §output_set§ with key §verdict§ and exactly one of §go§, §go-with-changes§, §no-go§, §inconclusive§. Choose §go§ only when every question is settled and no issue is a blocker; §go-with-changes§ when it should be built in a way the proposal did not say; §no-go§ when a blocker has no remedy worth its cost; §inconclusive§ when a question the decision turns on is not settled.',
        'Call §output_set§ with key §summary§: one sentence saying whether the work can be done and the fact that decides it.',
        'If the spike established a lasting fact about this code (a limit, a rule, a dead end), call §memory_write§ with it as one self-contained sentence.',
        'Call §loop_advance§.',
      ],
      must: [
        'Give the evidence for every answer: an §E-§ id, or the document and section it comes from.',
        'Name every §Q-§ id from §question.md§ and every §OPT-§ id from §research.md§.',
        'Let the verdict follow the answers. A blocker with no remedy is §no-go§, however much is wanted.',
        'Write the page so that a person who reads only it can decide.',
      ],
      mustNot: [
        NO_APP_CHANGE,
        `You MUST NOT edit §question.md§, §investigation.md§, §research.md§, §experiments.md§ or §impact.md§. They are protected in this phase: if one is wrong, STOP.`,
        'You MUST NOT state an answer no evidence supports. Write "Not settled".',
        'You MUST NOT choose §go§ to please, or soften a blocker into a minor issue.',
        'You MUST NOT start building, or write a plan for the build. That is another run.',
      ],
      stop: [
        'An earlier document is wrong and the findings would rest on it. Say which and why.',
        'Two pieces of evidence contradict each other and you cannot tell which holds.',
      ],
      done: [
        `§${F}/findings.md§ exists with the sections ${quoted(SECTIONS.findings)}, none of them empty.`,
        'It names every §Q-§ id in §question.md§ and every §OPT-§ id in §research.md§.',
        'The §verdict§ output is set to §go§, §go-with-changes§, §no-go§ or §inconclusive§, and the §summary§ output is set.',
        'The earlier documents are unchanged.',
      ],
      handoff:
        'The last phase shows the findings to a person. The decision to build is theirs.',
    },
  },
  {
    id: 'decide',
    description: `${use('decide phase')}: showing a person what an investigation found and recommends, for them to decide whether the work is built.`,
    loop: {
      ...shipLoop(null, FLOW),
      instructions:
        'The investigation is finished. Show the person the verdict, the answers and the issues, pointing at findings.md and report.md, then end your turn. Only a human approves, and the decision to build is theirs. Change no document.',
      allow: ONLY_HERE,
      protect: Object.keys(SECTIONS).map(doc),
      onFail: {retry: 1, then: {goto: 'findings'}},
    },
    spec: {
      title: 'Decide',
      purpose:
        'Put the findings in front of the person who decides. A spike ends in a decision, not in code: build it, build it differently, drop it, or look further. You report; they decide.',
      read: [
        `Read §${F}/findings.md§.`,
        'Call §loop_status§ for the §verdict§, §risk§ and §summary§ outputs as they were recorded.',
      ],
      write:
        'No file. lilcaddie renders §report.md§ in the spike’s folder from its own record.',
      steps: [
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        'Tell the person, in this order: the verdict and the one fact that decides it; the answer to each question in a line; every issue marked blocker or serious; the risk and the size of the work; and what was not established.',
        'Give the next step exactly as §findings.md§ has it. If the verdict is to build, give the command that starts the build with that goal, for them to run or to ask you for.',
        'Say plainly what the spike did not do: it built nothing, and a prototype that worked once is not a tested feature.',
        'End your turn. The person approves with §lilcaddie approve§ from their own terminal: that accepts the findings as the record of this investigation. After they have approved, call §loop_advance§ once more.',
        'If the person disagrees with a finding or asks for more: change no document, and do not call §loop_advance§ to go back. While the run waits for their approval it judges nothing and does not move. Tell them the choice is theirs: end this run with §lilcaddie abort§ and start a new spike whose goal says what is wrong or missing, or approve it as it stands. Then end your turn.',
      ],
      must: [
        'Give the verdict exactly as it was recorded, first.',
        'Name every blocker, even under a verdict to build.',
      ],
      mustNot: [
        NO_APP_CHANGE,
        `You MUST NOT edit any document under §${F}/§ in this phase. They are protected, and §report.md§ is rendered: an edited report fails its gate.`,
        'You MUST NOT start the build. A new run starts it, after the person has decided.',
        'You MUST NOT present the recommendation as the decision. The person decides.',
      ],
      stop: ['You have shown the findings. Stop and wait for the person.'],
      done: [
        'The report is rendered and unedited.',
        'The six documents of the spike are unchanged.',
        'A human has approved this phase.',
      ],
      handoff:
        'Nothing follows this phase. If the work is built, it is a new run that starts from §findings.md§.',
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
      description: `Find out whether a piece of work can be done, and what it would cost, before anyone builds it: numbered questions, how the code works today, what others do, experiments with real output, what it would touch, then one page of findings with a verdict for a person to decide on. A spike changes nothing outside docs/${AREA}/. Each run leaves its documents in docs/${AREA}/<slug>/.`,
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
        'Investigate new work before committing to it: questions, how the code works today, research, experiments, impact analysis, then findings with a go or no-go verdict a person decides on. It changes no application code.',
      include: ['../shared'],
      variables: {},
      next: `Start it with: lilcaddie start spike --goal "<the work you are considering>"  (or /lilcaddie-spike <the work> in your harness). A spike may write only under docs/${AREA}/, which lilcaddie checks from git: run it in a git repository.`,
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
        'What a spike found: its verdict, the risk of building, and each phase with its evidence, rendered from the ledger.',
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `artifacts/${FLOW}-report.md`,
  `
# {{outputs.slug}} — spike report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Verdict:** {{outputs.verdict}} · **Risk if built:** {{outputs.risk}}

**Summary:** {{outputs.summary}}

The answer to each question, the issues and the recommendation are in
§findings.md§, beside this report. The questions are in §question.md§, how
the code works today in §investigation.md§, the options in §research.md§,
what was tried in §experiments.md§ and §prototype/§, and what building it
would touch in §impact.md§.
${REPORT_TAIL}`
);
out(
  FLOW,
  `commands/${named(FLOW)}.md`,
  `\n---\ndescription: "Investigate new work before building it: feasibility, issues and impact, with a verdict, through lilcaddie"\n---\n${startCommand(
    FLOW,
    'the work being considered'
  ).trim()}\n`
);
