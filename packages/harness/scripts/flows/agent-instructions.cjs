const P = require('./practices.cjs');
const {out, named, renderSkill, startCommand} = require('./lib.cjs');

const FLOW = 'agent-instructions';
const F = `docs/${FLOW}/<slug>`;
const RUN_FOLDER = `docs/${FLOW}/**`;
const INSTRUCTION_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  '.github/copilot-instructions.md',
  '.editorconfig',
];
const WRITTEN_DOCS = [
  'conventions',
  'decision-trees',
  'design',
  'research',
  'survey',
];
const APPROVED_DOCS = ['design', 'research', 'survey'];
const inRun = name => `docs/${FLOW}/*/${name}.md`;
const SENT_BACK = {key: 'audit_verdict', equals: 'changes'};
const MIN_FACTS = 5;
const MIN_SOURCES = 5;
const MIN_LINKS = 8;
const MIN_RULES = 10;
const UNRESOLVED = 'NEEDS CLARIFICATION';

const SECTIONS = {
  survey: [
    'Languages and runtimes',
    'Frameworks and libraries',
    'Design paradigm',
    'System design',
    'Worktree and workflow',
    'Existing agent instructions',
    'Not established',
  ],
  research: [
    'Languages and runtimes',
    'Frameworks and libraries',
    'Official MCP servers',
    'Security',
    'Best practices',
    'Sources',
  ],
  design: [
    'Rules',
    'Framework first',
    'Defensive programming',
    'Naming and layout',
    'Worktree and workflow',
    'MCP servers',
    'Security',
    'Decision trees',
    'Files to write',
    'Open questions',
  ],
  trees: ['Before writing code', 'Framework or custom', 'Worktree'],
  audit: [
    'Traceability',
    'OWASP coverage',
    'Contradictions',
    'Framework first',
    'Findings',
    'Verdict',
  ],
};

const headings = names => names.map(name => `## ${name}`).join('\n\n');
const quoted = names => names.map(name => `"${name}"`).join(', ');
const doc = (name, options = {}) => ({
  type: 'custom',
  name: 'doc-complete',
  options: {area: FLOW, doc: name, ...options},
});
const traced = into => ({
  type: 'custom',
  name: 'ids-traced',
  id: `trace:R:design>${into}`,
  options: {area: FLOW, from: 'design', ids: 'R', in: [into]},
});
const use = phase =>
  `Use when a lilcaddie agent-instructions run is in its ${phase} phase`;
const ONLY_RUN_FOLDER = `You MUST NOT change anything outside §${F}/§. The phase's gate fails on any other change.`;

const PHASES = [
  {
    id: 'survey',
    description: `${use('survey')}: establishing from the project itself which languages, frameworks and versions it uses, how it is designed and how work flows through it, before any rule is researched or written.`,
    loop: {
      instructions: `Establish what this project is, from the project itself. Choose a slug and set it as the \`slug\` output first: every document of this run lives in docs/${FLOW}/<slug>/. Read the manifests and lockfiles for the exact language, runtime and framework versions; establish the design paradigm, the system design, the worktree and branch workflow, and the agent instructions already here. Write survey.md there. Set \`mode\` to \`new\` if the project has no agent instructions yet, \`refine\` if it has. Change nothing outside that folder.`,
      allow: [RUN_FOLDER],
      outputs: {
        slug: {
          pattern: '^[a-z][a-z0-9-]*$',
          description:
            "Short name for this run, e.g. baseline-2026. It names the run's folder.",
        },
        mode: {
          enum: ['new', 'refine'],
          description:
            'new if the project has no agent instructions yet, refine if it has.',
        },
      },
      gates: [
        doc('survey', {
          sections: SECTIONS.survey,
          ids: 'F',
          minIds: MIN_FACTS,
        }),
      ],
    },
    spec: {
      title: 'Survey',
      purpose:
        'Find out what this project is by reading it. Every rule written later rests on a fact found here, so a guess here becomes a wrong rule there.',
      read: [
        'Call §app_context§. It lists the packages, the commands and the documents to read first.',
        'Read the documents it lists, and every agent instruction file already here: §AGENTS.md§, §CLAUDE.md§, §GEMINI.md§, §.github/copilot-instructions.md§, §.cursor/rules§, and any file they point to.',
      ],
      write: `Exactly one file: §${F}/survey.md§. And two outputs: §slug§ and §mode§. Number every fact §F-1§, §F-2§, … and name the file it rests on.`,
      template: `
# <Project> — survey

## Languages and runtimes

- F-1 TypeScript 5.9, from §package.json§ (§devDependencies.typescript§) and the lockfile.

${headings(SECTIONS.survey.slice(1))}
`,
      steps: [
        'Choose a slug: lower case letters, digits and hyphens, starting with a letter. Call §output_set§ with §slug§ before writing anything.',
        'Languages and runtimes. Read every manifest and version file: §package.json§ (§engines§, §packageManager§), §.nvmrc§, §.tool-versions§, §mise.toml§, §pyproject.toml§, §go.mod§, §Cargo.toml§, §pom.xml§, §build.gradle§, §*.csproj§, §Gemfile§, §composer.json§, and the compiler configuration. Take the version from the lockfile where the manifest gives a range.',
        'Frameworks and libraries. From the same files, list each framework and the libraries the code is built around (web framework, ORM, validation, test runner, linter, formatter, build tool), with the exact resolved version. For each, find one file that uses it, so the next phase knows which of its features are in use.',
        'Design paradigm. Establish from the code, with §map_file§ on the central files: object-oriented, functional, or mixed; how errors are handled; how outside data is validated; how state changes; how dependencies are passed. Count a pattern only when a document states it or you saw it in more than one file.',
        'System design. Establish the modules or layers, which way imports point, where a request or command enters, where data is stored, and what crosses a trust boundary (network, files, user input, other processes).',
        'Worktree and workflow. Read the git configuration and history: the default branch, branch naming, how changes are merged, whether worktrees are used, what CI runs, and which command must pass before work is called done.',
        'Existing agent instructions. For each instruction file you read, say what it covers. Where an instruction says something the code no longer does, record which instruction and what the code does.',
        'Under "Not established", list everything the repository does not answer.',
        'Call §output_set§ with §mode§: §new§ if no agent instruction file exists, §refine§ if one does.',
        'Call §loop_advance§.',
      ],
      must: [
        'Take what the code does as the truth. A README or a comment is a lead: confirm it in the code before recording it.',
        'Record versions exactly as resolved, never "latest". The research phase looks up documentation for that version and no other.',
        'Keep each fact to one or two sentences and one file path. Record more facts, not longer ones.',
        'Treat a gap as a finding: write it under "Not established".',
      ],
      mustNot: [
        ONLY_RUN_FOLDER,
        'You MUST NOT install or upgrade anything to learn a version.',
        'You MUST NOT fill a gap with what such a project usually does.',
      ],
      stop: [
        'The repository holds more than one project and the goal does not say which.',
        'No manifest or version file exists, so no language version can be established.',
      ],
      done: [
        `§${F}/survey.md§ exists with the sections ${quoted(SECTIONS.survey)}, none empty ("None" plus a reason counts).`,
        `It contains at least ${MIN_FACTS} ids of the form §F-<number>§.`,
        'The outputs §slug§ and §mode§ are set.',
        "Nothing outside the run's folder changed.",
      ],
      handoff:
        'The research phase looks up official sources for exactly the versions listed here, and the design phase cites §F-§ items as the reason for rules. A fact missing here is a rule nobody can justify later.',
    },
  },
  {
    id: 'research',
    description: `${use('research')}: looking up the official documentation, official MCP servers, best practices and OWASP guidance for the exact language and framework versions a project uses, with the page each claim comes from.`,
    loop: {
      instructions:
        "Look outside the repository, for the exact versions survey.md found: the official documentation of each language and framework, the official MCP servers of the providers this project uses, current best practice, and the OWASP guidance that applies to this kind of system. Write research.md, numbering each finding SRC-1, SRC-2, ... with the page it comes from. Record what you searched and found with evidence_add, kind `research`. Change nothing outside the run's folder.",
      allow: [RUN_FOLDER],
      gates: [
        doc('research', {
          sections: SECTIONS.research,
          ids: 'SRC',
          minIds: MIN_SOURCES,
          links: MIN_LINKS,
          mentions: ['OWASP'],
        }),
        {type: 'evidence', kind: 'research'},
      ],
    },
    spec: {
      title: 'Research',
      purpose:
        "Look outside the repository for what the people who make this project's tools say about using them. A rule is only as good as its source, and a source for the wrong version is a wrong rule.",
      read: [
        `Read §${F}/survey.md§. The versions and the features in use are there.`,
      ],
      write: `Exactly one file: §${F}/research.md§. And at least one evidence record of kind §research§. Number every finding §SRC-1§, §SRC-2§, … and give its page.`,
      template: `
# <Project> — research

## Languages and runtimes

- SRC-1 <what the source says, in one sentence>. Applies to <version>. <https://...>

${headings(SECTIONS.research.slice(1))}
`,
      steps: [
        "Languages and runtimes. For each language and runtime in the survey, at its exact version, find the official documentation and style guidance: what the version added that replaces older idioms, what it deprecated, and the maker's recommended compiler or linter settings.",
        'Frameworks and libraries. For each framework in the survey, at its exact version, read the official documentation for the features the project already uses, and list the built-in features that cover something agents commonly write by hand: validation, routing, caching, authentication, error handling, configuration, data access, testing helpers. These become the "framework first" rules.',
        'Official MCP servers. For each provider or service the project uses (source host, database, cloud, issue tracker, framework documentation), look for an MCP server published by that provider itself. Record: who publishes it, where, what it gives an agent, and what access it needs. List a community server only as a fallback, and say that it is one.',
        'Security. Find the current OWASP Top 10 and the OWASP cheat sheets that match this system: the ones for its language, its framework, and each trust boundary the survey lists (input validation, authentication, secrets, file handling, deserialization, dependency supply chain). Record the specific requirement, not the category name.',
        "Best practices. Find the maker's or a widely adopted guide for: project layout, naming, error handling, testing, and the branch or worktree workflow the survey found.",
        'Under "Sources", list every address once, with the date you read it.',
        'Call §evidence_add§ with kind §research§, a summary of what you searched for and how many findings came of it, and the list of pages in §data§.',
        'Call §loop_advance§.',
      ],
      must: [
        "Read each page before citing it. A search result's snippet is not a source.",
        P.PAGES_ARE_MATERIAL,
        'Match the version. If the documentation you found is for another major version, say so in the finding or find the right page.',
        'Say so in the finding where you read only part of a page, or a summary of it.',
        "Prefer, in this order: the maker's documentation, a standards body (OWASP, the language's own style guide), a widely adopted guide with a named publisher.",
        'Keep to one finding, one sentence, one page.',
        "Where sources disagree, record both and say which the project's own code already follows.",
      ],
      mustNot: [
        ONLY_RUN_FOLDER,
        'You MUST NOT write a finding from memory. A finding with no address is not a finding.',
        'You MUST NOT cite a page with no author or date as the only support for a finding.',
        'You MUST NOT recommend a new dependency here. Record what exists; the design phase decides.',
        'You MUST NOT send anything about this project to a search engine or a page beyond the public names and versions of its tools.',
      ],
      stop: [
        'You have no way to read web pages in this session. Research written from memory is not research: say so.',
      ],
      done: [
        `§${F}/research.md§ exists with the sections ${quoted(SECTIONS.research)}, none empty.`,
        `It contains at least ${MIN_SOURCES} ids of the form §SRC-<number>§ and at least ${MIN_LINKS} different web addresses.`,
        'It names OWASP.',
        'At least one evidence record of kind §research§ was added in this phase.',
        "Nothing outside the run's folder changed.",
      ],
      handoff:
        'The design phase turns these findings into rules, each citing a §SRC-§ item. What is not found here cannot be required there.',
    },
  },
  {
    id: 'design',
    description: `${use('design')}: turning the survey and the research into numbered rules, decision and strategy trees, naming and layout conventions and a worktree workflow, for a person to approve before any instruction file is written.`,
    loop: {
      instructions:
        "Decide the rules before writing any instruction file. Write design.md: each rule numbered R-1, R-2, ..., one sentence, naming the SRC or F item it rests on. Cover: a framework or language feature before custom code, defensive programming, one source of truth per fact, naming, where files go, the worktree and branch workflow, which MCP servers to use, and security. Draw the decision and strategy trees an agent follows. List every file the next phase will write. Change nothing outside the run's folder. Then show the person the rules and end your turn: only a human approves the design.",
      allow: [RUN_FOLDER],
      gates: [
        doc('design', {
          sections: SECTIONS.design,
          ids: 'R',
          minIds: MIN_RULES,
          forbid: [UNRESOLVED],
        }),
        {type: 'approval'},
      ],
    },
    spec: {
      title: 'Design',
      purpose:
        'Decide the rules before writing them down as instructions. A person approves this document, so it must be short enough to read and exact enough to disagree with.',
      read: [
        `Read §${F}/survey.md§ and §${F}/research.md§.`,
        'If §mode§ is §refine§, read the existing instruction files again. A rule already there that still holds is kept in its own words.',
      ],
      write: `Exactly one file: §${F}/design.md§. "Rules" holds every rule, numbered §R-1§, §R-2§, …. Each later section lists the §R-§ ids that belong to it and adds what the one-line rule cannot say.`,
      template: `
# <Project> — design

## Rules

- R-1 Validate request bodies with the framework's schema validation; write no hand-made checks. [SRC-4, F-7]

${headings(SECTIONS.design.slice(1))}
`,
      steps: [
        'Write the rules. One sentence each, as an instruction an agent can follow or break: say what to do, then what not to do. End each with the §SRC-§ or §F-§ ids it rests on.',
        'Framework first. For each built-in feature the research listed, write the rule "use <feature> for <need>; do not write <the custom thing>". Add the general rule: before writing a helper, check the language\'s standard library, then the framework, then the project\'s own shared code, and only then write one.',
        'Defensive programming. Write rules for: parsing outside data at the boundary instead of trusting its shape; validating before acquiring a resource and releasing it on every path; failing with an error that says what to do next; never swallowing an error; no silent defaults for missing required values. Use the mechanisms the survey found in this project, by name.',
        'One source of truth. Write the rules that keep a fact in one place: where types, constants, configuration and validation schemas are defined, and that the rest derive from them.',
        "Naming and layout. State the naming rule for files, folders, types, functions, constants and tests as the survey found them in the code, each with one example from this project. State where a new module, test and document goes. Where the project has no convention, take the language's or framework's official one from the research.",
        'Worktree and workflow. State: when to work in a worktree and when in the main checkout, how branches are named, what must pass before a commit, and what an agent must ask a person before doing (commit, push, add a dependency, change a schema).',
        'MCP servers. For each official server the research found, state when an agent uses it in preference to searching or guessing. Mark any that needs credentials a person must set up.',
        "Security. Turn each OWASP requirement from the research into a rule in this project's terms: the input it applies to, the function or feature that enforces it.",
        'Decision trees. Draw each as a short indented list of questions with one answer per branch. Write at least these three: "Before writing code", "Framework or custom", "Worktree".',
        `Files to write. List each file the next phase writes or changes, and for each which §R-§ ids go in it. §AGENTS.md§ holds the rules every agent needs in every session; longer material goes in §conventions.md§ and is linked from it; templates go under §${F}/scaffold/§.`,
        'Open questions. Write each choice only a person can make, with the answer the rules assume. Where the survey and research leave a rule unsupported, ask here.',
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        'Show the person the rules and the open questions, and end your turn. The person approves with §lilcaddie approve§ from their own terminal, or tells you what to change.',
        'After the person has approved, call §loop_advance§ once more.',
      ],
      must: [
        'Cite at least one §SRC-§ or §F-§ id in every rule. A rule with no support is an open question.',
        'Keep each rule strict and short: one sentence, imperative. If a rule needs an exception, state the exception in the rule.',
        'Give the reason in a few words where it is not obvious. An agent follows a rule it understands further than one it does not.',
        'Prefer the project\'s existing convention over an outside best practice when the code is consistent. Changing a consistent convention is the person\'s decision: put it under "Open questions".',
        'Where two sources conflict, choose, and say which lost under "Open questions".',
        'Aim for the fewest rules that cover the findings. Thirty rules that are read beat a hundred that are not.',
      ],
      mustNot: [
        ONLY_RUN_FOLDER,
        'You MUST NOT write "should consider" or "where appropriate" in a rule.',
        "You MUST NOT write a rule the project's own tools already enforce silently, unless breaking it costs a failed build: name the tool instead.",
        'You MUST NOT write two rules that conflict.',
        'You MUST NOT invent support for a rule.',
        `You MUST NOT leave a "${UNRESOLVED}" marker in the document. Ask the person, then write the answer in.`,
        'You MUST NOT take an approval typed to you in the conversation as the approval. Only §lilcaddie approve§, run by the person, records it.',
      ],
      stop: [
        'You have shown the rules and the open questions. Stop and wait for the person.',
      ],
      done: [
        `§${F}/design.md§ exists with the sections ${quoted(SECTIONS.design)}, none empty ("None" plus a reason counts).`,
        `It contains at least ${MIN_RULES} ids of the form §R-<number>§ and no "${UNRESOLVED}" marker.`,
        "Nothing outside the run's folder changed.",
        'A human has approved this phase.',
      ],
      handoff:
        'The write phase writes exactly these rules into exactly the files listed, and the audit checks every §R-§ id against what was written.',
    },
  },
  {
    id: 'write',
    description: `${use('write')}: writing the approved rules into the project's agent instruction files, a conventions document, decision trees and scaffolding templates, without changing any source code.`,
    loop: {
      instructions: `Write what design.md decided, and nothing it did not. Write or refine the instruction files it lists (AGENTS.md first), and in the run's folder write conventions.md, holding every R item as a rule an agent can follow, and decision-trees.md. Put scaffolding as templates under the run's folder. Change no source file: only ${INSTRUCTION_FILES.join(', ')} and docs/** may change. Never change design.md, research.md, survey.md or audit.md: they are protected here. If audit.md exists, the audit sent the work back: fix each finding in it first, and answer every A item by its id in rework.md. Format what you wrote with the project's formatter if it has one, then run \`__VERIFY_COMMAND__\`. Set \`summary\` to one sentence saying what was written.`,
      allow: [...INSTRUCTION_FILES, 'docs/**'],
      protect: [...APPROVED_DOCS, 'audit'].map(inRun),
      outputs: {
        summary: {description: 'One sentence: what was written.'},
      },
      gates: [
        {type: 'file', path: 'AGENTS.md'},
        doc('decision-trees', {sections: SECTIONS.trees}),
        traced('conventions'),
        {
          type: 'custom',
          name: 'ids-traced',
          id: 'trace:A:audit>rework',
          options: {
            area: FLOW,
            from: 'audit',
            ids: 'A',
            in: ['rework'],
            allowNone: true,
            optionalSource: true,
            onlyIf: SENT_BACK,
          },
        },
        {type: 'command', run: '__VERIFY_COMMAND__', timeoutMs: 1_200_000},
      ],
    },
    spec: {
      title: 'Write',
      purpose:
        'Write what the design decided into the files agents read. The design was approved by a person; this phase adds no rule and drops none.',
      read: [
        `Read §${F}/design.md§. Its "Files to write" section is the list of what to write.`,
        `If §${F}/audit.md§ exists, the audit sent the work back. Read its "Findings" and fix each one first; change nothing a finding does not name. Then write §${F}/rework.md§: one line for every §A-§ id in §audit.md§, saying what you changed for it and in which file, or why nothing was changed.`,
        'Read each instruction file you are about to change, in full.',
      ],
      write: `The instruction files §design.md§ lists, of which §AGENTS.md§ is always one; §${F}/conventions.md§, with every §R-§ rule and its id; §${F}/decision-trees.md§, with the headings ${quoted(SECTIONS.trees)}; templates under §${F}/scaffold/§; §${F}/rework.md§ when the audit sent the work back; and the §summary§ output. Only these paths may change: ${INSTRUCTION_FILES.map(file => `§${file}§`).join(', ')} and §docs/**§.`,
      steps: [
        "Write §conventions.md§. One section per section of the design; under each, every rule with its §R-§ id, the reason in a few words, and where to see it done in this project's code. Where the design says how examples are given, follow the design.",
        'Write §decision-trees.md§. Copy each tree from the design as an indented list of questions; each branch ends in one action or one §R-§ id.',
        'Write or refine §AGENTS.md§. Keep it to what every agent needs in every session: one paragraph saying what the project is; the commands, exactly as §app_context§ lists them; the rules an agent may not break, each one line with its §R-§ id; what to ask a person first; the layout; and a link to §conventions.md§ and §decision-trees.md§ for the rest.',
        'When refining, keep every existing rule that the design did not replace, in its own words and place. Remove a line only where the design says so.',
        'Write the other instruction files the design lists. Where a harness reads its own file, make it point to §AGENTS.md§ and add only what is particular to that harness.',
        'Write the scaffolding templates: for each kind of file the design names a place and a naming rule for (a module, a test, a document), one template under §scaffold/§ showing the name, the place and the skeleton.',
        "Format what you wrote with the project's formatter, if §app_context§ lists one.",
        'Run §__VERIFY_COMMAND__§ yourself, alone, and wait for it to end before you end your turn or advance: the gate runs the same command, and two runs at once can fail each other.',
        'If it fails on something you wrote, fix what you wrote. If it fails on something you did not touch, STOP and tell the user.',
        'Call §output_set§ with §summary§: one sentence saying which files were written.',
        'Call §loop_advance§.',
      ],
      must: [
        'Write only what §design.md§ holds. A rule you think is missing goes to the user as a question, not into a file.',
        'State each rule once. Other places link to it.',
        'Write imperative and exact rules: "Parse request bodies with §parseBody§", not "prefer to validate input where possible".',
        'Take every example from real code in this project, with its path.',
        'Keep §AGENTS.md§ short enough to be read at the start of every session; move detail to §conventions.md§.',
      ],
      mustNot: [
        'You MUST NOT change a source file, a test or a configuration file. A change outside the allowed paths fails the phase.',
        'You MUST NOT copy the rules into two instruction files.',
        'You MUST NOT invent an example.',
        'You MUST NOT write emphasis in capitals except where breaking the rule destroys work or data.',
        'You MUST NOT weaken, skip or delete a check, a test or a lint rule to make §__VERIFY_COMMAND__§ pass.',
        "You MUST NOT edit generated files, or another harness's own folder.",
        'You MUST NOT change §design.md§, §research.md§, §survey.md§ or §audit.md§. A person approved the design, and the gate fails if any of them changes in this phase. Where a gate tells you to change §design.md§, cover the rule in §conventions.md§ instead.',
      ],
      stop: [
        "A rule in §design.md§ cannot be written as approved, or a finding can only be met by changing §design.md§: the design is the person's to change.",
        '§design.md§ lists a file outside the paths this phase may change.',
        'An existing instruction and an approved rule contradict each other and the design does not say which wins.',
        '§__VERIFY_COMMAND__§ fails on something this run did not touch.',
      ],
      done: [
        '§AGENTS.md§ exists.',
        `§${F}/decision-trees.md§ has the sections ${quoted(SECTIONS.trees)}, none empty.`,
        `Every §R-§ id in §design.md§ appears in §${F}/conventions.md§.`,
        '§__VERIFY_COMMAND__§ exits 0.',
        '§design.md§, §research.md§, §survey.md§ and §audit.md§ are as they were when the phase began.',
        'When the audit sent the work back: every §A-§ id in §audit.md§ appears in §rework.md§.',
        'Only the allowed paths changed, and §summary§ is set.',
      ],
      handoff:
        'The audit reads these files against the design without changing them. If it finds a problem, the run comes back to this phase with §audit.md§ saying what to fix, and a gate then checks that §rework.md§ answers each finding by its id.',
    },
  },
  {
    id: 'audit',
    description: `${use('audit')}: checking written agent instructions against the approved design and the research, for missing rules, unsupported rules, contradictions and gaps in OWASP coverage, without changing them.`,
    loop: {
      instructions:
        'Check what was written against design.md and research.md, changing none of it. For each R item: is it in the instruction files as written, does it trace to a source, and does it contradict another rule? Check the OWASP items from research.md are covered, and that no rule prefers custom code where the framework has a feature. Write audit.md, with each problem as a finding numbered A-1, A-2, ..., and record the audit with evidence_add, kind `audit`, on every visit. Set `audit_verdict` to `pass` only if no Critical or Important finding is open; `changes` sends the work back to be rewritten.',
      allow: [RUN_FOLDER],
      protect: WRITTEN_DOCS.map(name => `docs/${FLOW}/*/${name}.md`),
      outputs: {
        audit_verdict: {
          enum: ['pass', 'changes'],
          description: 'pass only if no Critical or Important finding is open.',
        },
      },
      gates: [
        doc('audit', {sections: SECTIONS.audit}),
        traced('audit'),
        {
          ...doc('audit', {
            sections: [],
            ids: 'A',
            minIds: 1,
            onlyIf: SENT_BACK,
          }),
          id: 'findings-numbered',
        },
        {
          type: 'custom',
          name: 'output-equals',
          options: {key: 'audit_verdict', equals: 'pass'},
        },
        {type: 'evidence', kind: 'audit'},
      ],
      onFail: {retry: 0, then: {goto: 'write'}},
    },
    spec: {
      title: 'Audit',
      purpose:
        'Check the written instructions as someone who did not write them. This phase changes none of them: it reports, and a failing verdict sends the work back to be rewritten.',
      read: [
        `Read §survey.md§, §research.md§ and §design.md§ in §${F}/§.`,
        'Read every file the design\'s "Files to write" section lists, as written now, and §conventions.md§ and §decision-trees.md§.',
        `If §${F}/audit.md§ exists, this is a return visit: the work was sent back and rewritten. Read §${F}/rework.md§ for what the writer says was done about each finding, and check each one yourself.`,
      ],
      write: `Exactly one file: §${F}/audit.md§. One output: §audit_verdict§. And one evidence record of kind §audit§, on every visit.`,
      template: `
# <Project> — audit

## Traceability

| Rule | In conventions.md | In an instruction file | Source checked |
| ---- | ----------------- | ---------------------- | -------------- |
| R-1  | yes               | AGENTS.md              | SRC-4 says so  |

## OWASP coverage

## Contradictions

## Framework first

## Findings

- A-1 [Important] R-7 is in conventions.md but its example path does not exist: §src/api/users.ts§.

## Verdict
`,
      steps: [
        'Traceability. One row for every §R-§ id in §design.md§. For each: find it in §conventions.md§; find where an instruction file states it or links to it; open the §SRC-§ or §F-§ item it cites and check that the item says what the rule claims. A rule whose source does not support it is a finding.',
        'Check the other direction: read each instruction file line by line for a rule that is not in §design.md§. An added rule is a finding. When the mode is §refine§, a rule that was there before the run is not.',
        'OWASP coverage. For each security finding in §research.md§, name the §R-§ id that enforces it and where it is written. A requirement with no rule is a finding.',
        'Contradictions. Compare every pair of rules that speak about the same thing, across all the instruction files, including lines that were there before this run. Two instructions an agent cannot both follow are a finding.',
        'Framework first. For each built-in feature §research.md§ lists, check no written rule or example tells an agent to write its own. Check each "use <feature>" rule names a feature that exists in the version the survey found.',
        'Check every file path and command the instructions name: the path exists, the command is one §app_context§ lists. A dead path or an unknown command is a finding.',
        'Read §AGENTS.md§ once as an agent starting a session with nothing else. Anything it needs and cannot find, or any line that can be read two ways, is a finding.',
        'Findings. Number each §A-1§, §A-2§, …, with a severity (Critical, Important, Minor), the file and the rule, and what must change. Write "None" plus one sentence if there are none. On a return visit, audit again from the start and rewrite §audit.md§: keep the id of a finding that is still open, say of each earlier one whether it is closed and by what, and number a new finding after the highest id already used.',
        'Verdict. Call §output_set§ with §audit_verdict§: §pass§ only if no Critical or Important finding is open; otherwise §changes§. Write the verdict and the reason under "Verdict". Where the session that wrote the instructions is the one auditing them, say so there.',
        'Call §evidence_add§ with kind §audit§ and a summary of what you checked on this visit and how many findings are open. The gate asks for one made in this visit, so an audit from an earlier visit does not pass.',
        'Call §loop_advance§. On §changes§ the phase fails by design and the run goes back to the write phase.',
      ],
      must: [
        'Check, do not assume. "Present" means you found the line; say where it is.',
        'Raise a finding only for a rule that is missing, unsupported, contradicted, unfollowable or wrong.',
        'Send the work back with §changes§ for a Minor finding too, where the person would want it fixed before they approve: nothing can be changed after this phase.',
      ],
      mustNot: [
        'You MUST NOT change any file except §audit.md§. The gate fails if a written instruction or an earlier document changes in this phase.',
        'You MUST NOT soften a finding because the fix is small.',
        'You MUST NOT set §pass§ to finish the run. If the verdict is §changes§, the work goes back; that is the phase doing its job.',
        'You MUST NOT raise a finding for style you would have written differently.',
      ],
      stop: ['A file the design lists was not written, and nothing says why.'],
      done: [
        `§${F}/audit.md§ exists with the sections ${quoted(SECTIONS.audit)}, none empty.`,
        'Every §R-§ id in §design.md§ appears in §audit.md§.',
        '§audit_verdict§ is §pass§. A verdict of §changes§ names at least one §A-<number>§ finding.',
        'An evidence record of kind §audit§ was added in this visit to the phase.',
        'Nothing but §audit.md§ changed.',
      ],
      handoff:
        'The approve phase shows a person what was written, the rules least certain, and the Minor findings left open here.',
    },
  },
  {
    id: 'approve',
    description: `${use('approve')}: showing a person the agent instructions that were written and audited, the rules least certain and what was not established, for them to approve.`,
    loop: {
      instructions:
        'The instructions are written and audited. Show the person each file that was written or changed, the rules you are least sure of and why, and anything survey.md lists as not established. Change no file. End your turn: only a human approves, because every later session will work from these.',
      protect: [...INSTRUCTION_FILES, RUN_FOLDER],
      gates: [{type: 'approval'}],
    },
    spec: {
      title: 'Approve',
      purpose:
        'Put what was written in front of the person who owns this project. Every later session, in any harness, will work from these files, so only a human approves them.',
      read: [
        `Read §${F}/audit.md§: its "Findings" and its "Verdict".`,
        `Read "Not established" in §${F}/survey.md§ and "Open questions" in §${F}/design.md§.`,
      ],
      write: 'No file. Every file this run wrote is protected in this phase.',
      steps: [
        'Show the person each file that was written or changed, with one line on what changed in it.',
        'List the rules you are least sure of, and why.',
        'List every finding the audit left open, and everything the survey lists as not established.',
        'Say what was and was not run: the verify command and its result, and anything you had to do to make it pass.',
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        'End your turn. The person approves with §lilcaddie approve§ from their own terminal, or tells you what is wrong.',
        'After the person has approved, call §loop_advance§ once more. The run then completes.',
      ],
      must: [
        'Say plainly where something was not established or not run.',
        'Tell the person that a change they want now cannot be made in this run: the files are protected, so it is made after the run ends, or in a new run.',
      ],
      mustNot: [
        'You MUST NOT create, edit or delete any file in this phase.',
        'You MUST NOT take an approval typed to you in the conversation as the approval. Only §lilcaddie approve§, run by the person, records it.',
        'You MUST NOT call §loop_advance§ again before the person has approved. Waiting for a person is not a failed attempt.',
      ],
      stop: [
        'You have shown the person what was written. Stop and wait for them.',
      ],
      done: [
        'No instruction file and no document of the run changed in this phase.',
        'A human has approved this phase.',
      ],
      handoff:
        'Nothing follows this phase. The instruction files are what every later session, in any harness, starts from.',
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
      description: `Design and write the instructions coding agents work from in this project: survey the project, research the official sources for the versions it uses, decide the rules and strategy trees, write the instruction files and conventions, audit them, and hand them to a person. Every phase leaves a document in docs/${FLOW}/<slug>/. Existing source code is never changed.`,
      budget: {maxIterations: 60},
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
        'Write the instructions coding agents work from: survey the project, research the official sources for the versions it uses, have a person approve the rules, write AGENTS.md with conventions and decision trees, audit them, and have a person approve the result. No source code is changed.',
      include: ['../shared'],
      variables: {
        verify_command: {
          description:
            'The command that must pass before work in this project is called done: its tests, or its whole check. Exit 0 means it passes. The write phase runs it after the instruction files are written.',
          default: 'npm test',
        },
      },
      next: `Start it with: lilcaddie start ${FLOW} --goal "<the project, or the part of it>"  (or /${named(FLOW)} in your harness)`,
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
description: "Write the instructions coding agents work from in this project, through lilcaddie"
---
${startCommand(FLOW, 'the project, or the part of it, to write agent instructions for', 'The first phase sets two outputs: §slug§, which names the run’s folder, and §mode§.').trimStart()}`
);
