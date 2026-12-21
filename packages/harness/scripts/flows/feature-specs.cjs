const P = require('./practices.cjs');
const F = 'docs/features/<slug>';
const SPECS = {};
const CLARIFY_CATEGORIES = [
  'Behaviour in scope',
  'Terms and data',
  'What a person sees',
  'Limits of speed, size and load',
  'Failure cases',
  'Who may do it',
  'Other systems it meets',
  'How done is recognised',
];
const CLARIFY_LIMIT = 'three';
function skill(id, description, spec) {
  SPECS[id] = {description, spec};
}

skill(
  'idea',
  'Use when a lilcaddie feature run is in its idea phase: turning a goal into a one-page idea before any specification is written.',
  {
    title: 'Idea',
    purpose:
      'Turn the goal into a one-page idea that is small enough to specify.',
    read: ['Read the goal that §loop_status§ shows. Read nothing else yet.'],
    write: `Exactly one file: §${F}/idea.md§. And one output: §slug§.`,
    template: `
# <Feature name>

## Problem
What is wrong or missing today, and how you know. One paragraph.

## Who it is for
The person or system that benefits, and what they are trying to do.

## Success looks like
Two to five outcomes a person could observe.

## Out of scope
What this will not do. Name specific things.
`,
    steps: [
      'Choose a slug: two to four words, lower case letters, digits and hyphens, starting with a letter. Example: §csv-export§.',
      'Call §output_set§ with key §slug§ and that value. Do this BEFORE writing any file.',
      `Create §${F}/idea.md§ with the four headings above.`,
      'Fill in every section. A section with nothing to say gets the word "None" and one sentence saying why.',
      'Call §loop_advance§.',
    ],
    must: [
      'Describe what is wanted and why.',
      'Keep the whole file to one page.',
      'Name at least one specific thing under "Out of scope".',
    ],
    mustNot: [
      'You MUST NOT mention files, functions, libraries, databases or designs. This phase is not about how.',
      'You MUST NOT read or search the code in this phase.',
      'You MUST NOT change the slug after writing §idea.md§.',
    ],
    stop: [
      'The goal can be read in two ways that would produce different features.',
      'The idea does not fit on one page. It is then more than one feature: ask which part comes first.',
    ],
    done: [
      'The §slug§ output is set and matches §^[a-z][a-z0-9-]*$§.',
      `§${F}/idea.md§ exists.`,
      'It has the sections "Problem", "Who it is for", "Success looks like", "Out of scope", and none is empty.',
    ],
    handoff:
      'The specification phase reads §idea.md§ and nothing else from you. Anything you know that is not in that file is lost.',
  }
);

const VERIFICATION_KINDS = ['test', 'command', 'hand'];
const TASTE_WORDS = [
  'easy',
  'easily',
  'simple',
  'simply',
  'fast',
  'quick',
  'quickly',
  'slow',
  'clean',
  'intuitive',
  'user-friendly',
  'friendly',
  'nice',
  'good',
  'better',
  'robust',
  'seamless',
  'smooth',
  'appropriate',
  'reasonable',
  'sensible',
  'efficient',
  'elegant',
  'clear',
  'clearly',
  'properly',
  'correctly',
  'gracefully',
];
const CLAIM_WORDS = [
  'secure',
  'safe',
  'thread-safe',
  'scalable',
  'reliable',
  'performant',
  'compatible',
  'atomic',
  'idempotent',
  'consistent',
  'deterministic',
  'never',
  'always',
];
const EMPTY_VERIFICATIONS = [
  'manual testing',
  'manual test',
  'tested manually',
  'code review',
  'review',
  'inspection',
  'works as expected',
  'as expected',
  'n/a',
  'none',
  'todo',
  'tbd',
  'see above',
];
const MAX_CRITERIA = 200;
const COMPLIANCE_SECTION = 'Spec compliance';
const QUALITY_SECTION = 'Code quality';
const NOT_REVIEWED = 'Not reviewed';
const VERIFIED_BY = VERIFICATION_KINDS.map(kind => `§Verified by ${kind}:§`);
const VERIFIED_BY_ANY = `${VERIFIED_BY.slice(0, -1).join(', ')} or ${VERIFIED_BY.at(-1)}`;

skill(
  'spec',
  'Use when a lilcaddie feature run is in its specification phase: writing what must be true when the feature is done, as numbered, testable acceptance criteria.',
  {
    title: 'Specification',
    purpose:
      'State what must be true when the feature is done, precisely enough that a test can decide it. Every later phase is checked against this file.',
    read: [`Read §${F}/idea.md§.`],
    write: `Exactly one file: §${F}/spec.md§. And one output: §has_ui§.`,
    template: `
# <Feature name> — specification

## Summary
Two or three sentences: what changes for the user.

## Acceptance criteria
- **AC-1** WHEN a signed-in user requests an export THE SYSTEM SHALL return a CSV file of their orders.
  Verified by test: an export for a user with two orders returns a header row and two rows.
- **AC-2** WHEN the export has no rows THE SYSTEM SHALL return a file with only the header row.
  Verified by test: an export for a user with no orders returns one line.
- **AC-3** IF the user is not signed in THEN THE SYSTEM SHALL refuse the request with status 401.
  Verified by command: §curl -i <host>/orders/export§ without a session prints §HTTP/1.1 401§.

## Non-goals
What this will not do.

## Capabilities
- none

## Assumptions
Defaults you chose where the idea was silent. "None" if there are none.

## Clarifications
${CLARIFY_CATEGORIES.map(name => `- ${name}: clear`).join('\n')}

Nothing needed asking.

## Open questions
None.
`,
    steps: [
      'Write the Summary.',
      'Write one acceptance criterion for each behaviour in the idea. Number them §AC-1§, §AC-2§, §AC-3§, … with no gaps.',
      'Add a criterion for each failure case: empty input, missing input, not allowed, too large, wrong type.',
      `Under every criterion, write one line that says how it is verified. Begin it ${VERIFIED_BY_ANY}, then name the test, the command and what it prints, or the steps a person takes and what they see.`,
      'Write Non-goals from the idea\'s "Out of scope".',
      P.CAPABILITIES_STEP,
      P.LEAVE_PATTERNS_STEP,
      'CLARIFY. Read your draft once for each line under "Clarifications" in the template, looking only for what is unclear about that one thing: a criterion two people would test differently, a missing case, one word used for two things, a choice the idea did not make.',
      'For every unclear point, follow "When you do not know" below. Then write "Clarifications": one line for each category with exactly one word, §clear§ if you found nothing, §assumed§ if you took a default, §asked§ if you asked about it.',
      'If you asked nothing, write "Nothing needed asking." under the category lines. A specification with nothing unclear is a good result, not a missed step.',
      'Call §output_set§ with key §has_ui§: the boolean §true§ if a person will see any change on a screen, otherwise the boolean §false§. Pass a boolean, not the text "true".',
      'Call §loop_advance§.',
    ],
    must: [
      'Write every criterion in one of exactly two forms: "**WHEN** <trigger> **THE SYSTEM SHALL** <response>" or "**IF** <condition> **THEN THE SYSTEM SHALL** <response>".',
      'Give every criterion exactly one behaviour. A criterion containing "and" MUST be split in two.',
      'Make every criterion observable from outside the code: an output, a response, a stored value, something on screen.',
      'Use the same word for the same thing throughout.',
      ...P.SPEC_MUST,
      `Give every criterion a verification that someone can carry out, of one of exactly three kinds: ${VERIFIED_BY_ANY}.`,
      `Verify by test or by command, not by hand, every criterion that uses one of these words, because a person looking cannot prove what they claim: ${CLAIM_WORDS.join(', ')}.`,
    ],
    mustNot: [
      'You MUST NOT describe how it will be built. No files, functions, libraries or data structures.',
      'You MUST NOT renumber a criterion once written. Later documents refer to it by id.',
      'You MUST NOT write a criterion that cannot be tested, such as "the code is clean" or "it is fast".',
      `You MUST NOT use any of these words of taste in a criterion: ${TASTE_WORDS.join(', ')}. Say what a person would observe instead, with a number where there is one. A word inside quotation marks or code marks, as text the system shows, is not counted.`,
      `You MUST NOT write a verification that says only one of these, which name nothing to run or do: ${EMPTY_VERIFICATIONS.join(', ')}.`,
      'You MUST NOT leave a §[NEEDS CLARIFICATION§ marker in the file.',
      `You MUST NOT ask more than ${CLARIFY_LIMIT} questions in this phase, because each one stops the person's work. Where you found more points than that, ask about the ${CLARIFY_LIMIT} that most change scope, security, privacy or what a person sees, and record each of the others under "Assumptions" with the default you took, marked as not confirmed.`,
      'You MUST NOT ask a second question before the first is answered.',
      'You MUST NOT renumber a criterion when an answer adds one: give it the next unused id.',
    ],
    stop: [
      'A person is here to answer, AND a choice changes scope, security, privacy or what a person sees, AND no safe default exists. Ask as "How to ask" below says, and wait for the answer.',
    ],
    done: [
      `§${F}/spec.md§ exists.`,
      'It has the sections "Summary", "Acceptance criteria", "Non-goals", "Open questions", and none is empty.',
      'It contains at least one id of the form §AC-<number>§.',
      'It does not contain the text §NEEDS CLARIFICATION§.',
      'It has a "Clarifications" section in which every one of the eight categories has a line with the word §clear§, §asked§ or §assumed§.',
      'Every line there that begins §- Q§ carries §Answer:§ with an answer after it.',
      'If no line there begins §- Q§, the section says "Nothing needed asking."',
      `Every criterion has a line under it that begins ${VERIFIED_BY_ANY}, and says more after that than one of the stock phrases listed in section 5.`,
      'No criterion uses a word of taste listed in section 5, outside quotation marks and code marks.',
      'No criterion that uses a word listed in section 4 as needing proof is verified by hand.',
      `It has at most ${MAX_CRITERIA} criteria.`,
      'The §has_ui§ output is set to a boolean.',
      'It has a "Capabilities" section listing one tag to a bullet, or §- none§.',
    ],
    handoff:
      'The plan, the tests and the final audit MUST each mention every §AC-§ id in this file. A gate compares them.\n\n### When you do not know\n\n- Where a point has a reasonable default, do not ask about it: take the default, and write it under "Assumptions". A question the person could answer with "whatever is usual" costs them more than it saves.\n- Where no safe default exists and a person is here: ask, as "How to ask" says.\n- Where no safe default exists and nobody is here to answer (you were told so when you were started): do not wait for a person. Write the question under "Clarifications" with the answer you would recommend, marked "not confirmed by a person", apply that answer, and carry on. The person reads the record later and can correct it.\n\n### How to ask\n\n- Ask at most ' +
      CLARIFY_LIMIT +
      ' questions.\n- Ask one question at a time, and wait for its answer before asking the next: an answer often settles the next question.\n- Offer two or three concrete answers, each with a letter, so that a reply of one letter is enough.\n- Say which answer you recommend, and why, in one sentence.\n- A reply of a letter, or of "recommended", is an answer.\n\n### How to record an answer\n\n- Write one line under "Clarifications" holding the question, the answer and the date, in this form: §- Q (2026-01-31): the question? A: first answer. B: second answer. → Answer: B, second answer. Criteria: AC-4, AC-9.§\n- After §Criteria:§ give the id of each acceptance criterion the answer added or changed, so a reader can see what the answer did.\n- Apply the answer to the criteria at once. A criterion it adds takes the next unused id; no existing id changes.\n- If no question was asked, write "Nothing needed asking." instead.',
  }
);

skill(
  'investigate',
  'Use when a lilcaddie feature run is in its investigation phase: establishing from the code itself how things work today, before planning a change.',
  {
    title: 'Investigation',
    purpose:
      'Establish how the code works today, from the code itself. Not from memory, not from its documentation, not from what it should do.',
    read: [
      `Read §${F}/spec.md§.`,
      'Call §memory_recall§ with the subject of the feature as the query. Read what it returns.',
    ],
    write: `Exactly one file: §${F}/investigation.md§. And at least one evidence record of kind §investigation§.`,
    template: `
# <Feature name> — investigation

## How it works today
The current behaviour, traced through the code, naming functions and files.

## Relevant code
- §src/orders/list.ts§ — §listOrders§: builds the query this would reuse.
- §test/orders/list.test.ts§ — how this area is tested today.

## Constraints
What the existing code forces: conventions, shared types, limits, repository rules.

## Unknowns
What you could not establish, and what it would take to find out.
`,
    steps: [
      'Search the code for where each acceptance criterion would be implemented. Open and read those files.',
      'For each file, find what calls it and what it calls. Read those too.',
      'Find the most similar feature that already exists. Read how it is built and how it is tested.',
      P.LAYOUT_STEP,
      "Read the repository's contributor instructions (§AGENTS.md§, §CLAUDE.md§, §CONTRIBUTING.md§) if they exist.",
      'Run one command that shows the current behaviour: an existing test, the program, or a query.',
      'Call §evidence_add§ with kind §investigation§, a one-line summary, and the command and its real output in §data§.',
      'Write §investigation.md§ with the four headings above.',
      'If you learned something a future session would trip over, call §memory_write§ with one self-contained sentence.',
      'Call §loop_advance§.',
    ],
    must: [
      'Name the file for every claim you make about the code.',
      'List every file the feature will need to touch under "Relevant code", with one line saying why.',
      'List under "Unknowns" everything you assumed but did not confirm.',
      ...P.INVESTIGATE_MUST,
      ...P.TRUTH_MUST,
    ],
    mustNot: [
      'You MUST NOT state anything about a file you did not open.',
      ...P.TRUTH_MUST_NOT,
      'You MUST NOT change any code, test or configuration in this phase.',
      'You MUST NOT propose a solution. This phase reports what exists.',
      'You MUST NOT paste a paraphrase into §evidence_add§. Paste the real output.',
    ],
    stop: [
      'You cannot find where the feature belongs after searching.',
      'The code contradicts the spec in a way that makes a criterion impossible.',
    ],
    done: [
      `§${F}/investigation.md§ exists.`,
      'It has the sections "How it works today", "Relevant code", "Constraints", "Unknowns", and none is empty.',
      'At least one evidence record of kind §investigation§ was added in this phase.',
      P.CITES_DONE('investigation.md'),
    ],
    handoff:
      "Impact analysis and planning read §investigation.md§. The file paths you list are where the plan's tasks will point.",
  }
);

skill(
  'impact',
  'Use when a lilcaddie feature run is in its impact analysis phase: working out what a change will touch and what could break, before planning it.',
  {
    title: 'Impact analysis',
    purpose:
      'Work out everything this change touches and everything it could break, before it is made.',
    read: [
      `Read §${F}/spec.md§, §${F}/investigation.md§ and §${F}/research.md§.`,
    ],
    write: `Exactly one file: §${F}/impact.md§. And one output: §risk§.`,
    template: `
# <Feature name> — impact

## Files and modules touched
| File or module | New, changed or removed | What depends on it |
| -------------- | ----------------------- | ------------------ |

## Behaviour that changes
What an existing user or caller will see differ.

## Risks
| Risk | Likelihood | Effect | How it will be caught |
| ---- | ---------- | ------ | --------------------- |

## Data and migrations
Schema, stored data and configuration changes.

## Rollback
How this is undone after it has shipped.
`,
    steps: [
      'For each file under "Relevant code" in the investigation, search for everything that imports it, calls it, or reads what it writes.',
      'Fill in "Files and modules touched", one row per file.',
      P.OUTSIDE_STEP,
      P.NOT_TOUCHED_STEP,
      'Write "Behaviour that changes". If the change only adds, write "Nothing existing changes" and say how you know.',
      'Write at least one row under "Risks". For each, say how it will be caught. If the research recommends a new dependency, add a row for the risk of depending on it.',
      'Write "Data and migrations" and "Rollback". Write "None" plus one sentence if there is nothing.',
      'Call §output_set§ with key §risk§ and exactly one of §low§, §medium§, §high§.',
      'Call §loop_advance§.',
    ],
    must: [
      'Give every risk a concrete way it will be caught: a named test, a check, a review step.',
      'Mark as "one-way" anything that cannot be undone: deleting data, changing a public interface, a migration.',
      ...P.TRUTH_MUST,
      'Choose §high§ if anything is one-way or touches authentication, payments, or stored user data.',
    ],
    mustNot: [
      'You MUST NOT change any code in this phase.',
      'You MUST NOT write "no risks". If you find none, you have not looked: list what you checked.',
      'You MUST NOT choose §low§ to make later phases easier.',
    ],
    stop: [
      'The change would break something another team or system depends on.',
      'There is no way to roll the change back.',
    ],
    done: [
      `§${F}/impact.md§ exists.`,
      'It has the sections "Files and modules touched", "Behaviour that changes", "Risks", "Data and migrations", "Rollback", and none is empty.',
      'The §risk§ output is set to §low§, §medium§ or §high§.',
    ],
    handoff:
      'The plan reads §impact.md§. Every risk needs a task or a test that addresses it.',
  }
);

skill(
  'plan',
  'Use when a lilcaddie feature run is in its planning phase: reviewing the specification, investigation and impact analysis, then breaking the feature into atomic tasks grouped into work units that own separate files.',
  {
    title: 'Plan',
    purpose:
      'Review what the earlier phases produced, then break the work into atomic tasks, grouped into work units that each own their own files. Units that share no file can be built by separate workers at the same time without overlapping.',
    read: [
      `Read §${F}/spec.md§ (what), §${F}/investigation.md§ (where), §${F}/research.md§ (which options exist) and §${F}/impact.md§ (what to watch), in full.`,
      `If §${F}/plan-audit.md§ exists, this is a revision: read it, and fix every finding it lists.`,
      P.OBLIGATIONS_READ,
    ],
    write: `Exactly one file: §${F}/plan.md§.`,
    template: `
# <Feature name> — plan

## Review of inputs
- spec.md against investigation.md: every criterion has a place in the code. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. No conflicts.
- research.md against investigation.md: the recommended option fits the conventions found. No conflicts.
- Unknowns carried forward: none.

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
      'REVIEW. Compare the four documents with each other. Check: (a) every acceptance criterion has a place in the code that the investigation found; (b) every risk in the impact analysis is covered by a criterion or can be covered by a task; (c) no "Unknown" in the investigation blocks a criterion; (d) the option the research recommends fits the constraints the investigation found; (e) the documents use the same names for the same things.',
      'Write what the review found under "Review of inputs", one line per check. Write "No conflicts" where there are none. If a check fails in a way you cannot resolve by planning, STOP and tell the user which check failed and why.',
      'List every §AC-§ id from the spec. For each, write the tasks that deliver it.',
      'For each risk in §impact.md§, confirm a task addresses it. If none does, add one.',
      P.OBLIGATIONS_PLAN_STEP,
      'List every file any task touches.',
      'ISOLATE. Group the tasks into work units so that every file belongs to EXACTLY ONE unit. Two tasks that touch the same file MUST be in the same unit.',
      'Give each unit a heading §### U-<n> <name>§, then a line §Files:§ listing every file it owns in backticks, then a line §Depends on:§ naming the units it needs finished first, or §none§.',
      'Order the units so each depends only on units above it. Order the tasks inside a unit so each depends only on tasks above it.',
      'Number the tasks §T-1§, §T-2§, … from top to bottom, with no gaps.',
      'Check: no file appears in two §Files:§ lines. Check: every §AC-§ id appears in at least one task.',
      'Write the Approach paragraph, saying which units can be built at the same time.',
      'Call §loop_advance§.',
    ],
    must: [
      'Write every task as exactly: §- [ ] T-<n> [AC-<n>] <what to do> (<files>)§. A task that serves several criteria names each in its own brackets: §[AC-1] [AC-2]§. A gate reads these lines.',
      'Put every task under a §### U-<n>§ heading. A task outside a unit fails the gate.',
      'Give every unit both a §Files:§ line and a §Depends on:§ line, directly under its heading.',
      "List in §Files:§ every file the unit's tasks create or change, each in backticks, as a path from the repository root.",
      'Make each task one change with one reason. A task containing "and" MUST be split.',
      'Keep units as independent as the code allows: prefer §Depends on: none§, so more can be built at the same time.',
      'Leave every checkbox unticked: §[ ]§.',
      ...P.PLAN_MUST,
    ],
    mustNot: [
      'You MUST NOT list the same file under two units. If two units need one file, merge them, or move the work so that only one touches it.',
      'You MUST NOT list a folder in §Files:§ when another unit owns a file inside it.',
      'You MUST NOT make a unit depend on a unit below it.',
      'You MUST NOT add a task that serves no acceptance criterion.',
      'You MUST NOT write tasks for tests. Tests have their own phase.',
      'You MUST NOT write code in this phase.',
      'You MUST NOT change §spec.md§, §investigation.md§, §research.md§ or §impact.md§. If one is wrong, STOP.',
      'You MUST NOT plan around a package or an approach that §research.md§ does not list. If you need one, STOP.',
    ],
    stop: [
      'The review finds the earlier documents contradict each other.',
      'A criterion cannot be delivered with the code as the investigation describes it.',
      'A risk in the impact analysis has no criterion and no task can cover it.',
      'Delivering the spec needs something the spec lists as a non-goal.',
    ],
    done: [
      `§${F}/plan.md§ exists.`,
      'It has the sections "Review of inputs", "Approach" and "Work units", and none is empty.',
      'It contains at least one id of the form §T-<number>§.',
      'It has at least one §### U-<number>§ unit; every task line is inside a unit; every unit has tasks, a §Files:§ line with at least one backticked path, and a §Depends on:§ line.',
      "No file is owned by two units, and no unit owns a folder that holds another unit's file.",
      'Every unit depends only on units written above it.',
      'Every §AC-<number>§ id that appears in §spec.md§ also appears in §plan.md§.',
    ],
    handoff:
      "The architecture phase reads the plan. The audit phase checks it against the spec. The §implement§ phase gives each work unit to one worker, which may touch only that unit's files.",
  }
);

skill(
  'architecture',
  'Use when a lilcaddie feature run is in its architecture phase: fixing the shape of the solution and recording the decisions behind it.',
  {
    title: 'Architecture',
    purpose:
      'Fix the shape of the solution and record why, so the choices can be understood without this conversation.',
    read: [
      `Read §${F}/spec.md§, §${F}/investigation.md§, §${F}/research.md§, §${F}/impact.md§ and §${F}/plan.md§.`,
      P.OBLIGATIONS_READ,
    ],
    write: `Two files: §${F}/architecture.md§, then §${F}/design.md§. One §decision_record§ call per decision. And, where the project uses rule packs, a §- pattern: <id>§ line in §${F}/spec.md§ for each library pattern the design uses. The headings below are those of §architecture.md§; step @step(Write §${F}/design.md§: the system design) gives those of §design.md§.`,
    template: `
# <Feature name> — architecture

## Approach
The solution in one paragraph, and how it fits what already exists.

## Components
- §src/orders/export.ts§ — builds the rows. New.
- §src/api/orders.ts§ — the route. Changed.

## File placement
- §src/orders/export.ts§ — used by: orders only. Kind: source. Role: builds data for a route. Copies: §src/orders/list.ts§, beside it.

## Data flow
1. The browser requests §GET /orders/export§.
2. …

## Decisions
- **D-1** Use OPT-2, the §csv-stringify§ package. Why: widely used, maintained, and it streams. Reversible: yes, it sits behind one module.
- **D-2** Stream the file instead of building it in memory. Why: exports reach hundreds of thousands of rows. Reversible: yes.

## Alternatives rejected
- OPT-1, write it by hand: rejected because quoting rules are easy to get wrong.
- OPT-3, §papaparse§: rejected because it is browser-first and its last release is over a year old.
`,
    steps: [
      'Write "Approach" and "Components". One line per component.',
      P.PLACEMENT_STEP,
      'Write "Data flow" as numbered steps following one request from start to finish.',
      'List every real choice under "Decisions", numbered §D-1§, §D-2§, …, each with its reason and whether it can be undone.',
      'For EACH decision, call §decision_record§ with: §question§, §chosen§, §rationale§, §options§, §reversibility§ (§two-way§ or §one-way§) and §confidence§ (0 to 1).',
      'Answer EVERY option in §research.md§ by its id. The one you choose goes under "Decisions" ("D-1 Use OPT-2 …"). Every other one goes under "Alternatives rejected", by id, with the specific reason it lost.',
      P.PATTERNS_STEP,
      'If the architecture means a task should change, edit that task line in §plan.md§ now.',
      `Write §${F}/design.md§: the system design, which a person who has read nothing else reads first. It is the same design as §architecture.md§ told from further away, in plain words, with pictures. Give it exactly three sections, in this order. "What it does": two or three sentences on what a user can do once this exists. "The parts": a diagram of the components and what connects them, then one line for each box saying what it is and whether it is new or changed. "How it flows": a diagram following one request from start to finish, then one sentence on what it shows.`,
      'Draw every diagram in §design.md§ in Mermaid, as a fenced block whose opening line is three backticks followed by the word §mermaid§. Start "The parts" with the line §flowchart LR§ and write one line per connection, such as §route[Orders route] --> export[Export builder]§. Start "How it flows" with §sequenceDiagram§ and write one line per step, such as §Browser->>Orders route: GET /orders/export§. Name each box with the words "Components" uses. A diagram has at most twelve boxes: one that needs more is two diagrams.',
      'Call §loop_advance§.',
    ],
    must: [
      'Follow the conventions the investigation found. Any departure MUST be a recorded decision with a reason.',
      'Set §reversibility§ to §one-way§ for anything expensive or impossible to undo: a data migration, a public interface, a new dependency others will build on.',
      'Choose the smallest design that meets the acceptance criteria.',
      'Name every §OPT-§ id from §research.md§ in this file, as chosen or as rejected.',
      'Record adding any new dependency as a decision, and tell the user: a dependency needs their agreement.',
      ...P.ARCHITECTURE_MUST,
    ],
    mustNot: [
      'You MUST NOT label a one-way decision §two-way§ to avoid waiting for a human.',
      'You MUST NOT design for a need that no acceptance criterion states.',
      ...P.ARCHITECTURE_MUST_NOT,
      'You MUST NOT choose a package or an approach that §research.md§ did not examine. If you need one, STOP.',
      'You MUST NOT leave an option from the research unanswered. Rejecting it with a reason is required.',
      'You MUST NOT put in §design.md§ a part, a step or a decision that §architecture.md§ does not have.',
      'You MUST NOT write code in this phase.',
      'You MUST NOT change anything in §spec.md§ but the §- pattern: <id>§ lines under its "Capabilities" heading.',
      'You MUST NOT tag a pattern to look thorough. A tag is a decision to build it, and its checks then have to pass.',
    ],
    stop: [
      '§decision_record§ answers that a decision needs human approval. Tell the user which decision is waiting, then carry on with work that does not depend on it.',
      'No design meets every criterion.',
    ],
    done: [
      `§${F}/architecture.md§ exists.`,
      'It has the sections "Approach", "Components", "File placement", "Data flow", "Decisions", "Alternatives rejected", and none is empty.',
      'Every §OPT-<number>§ id that appears in §research.md§ also appears in §architecture.md§.',
      '§plan.md§ still isolates the work, and every file in one of its §Files:§ lines that does not exist yet is named, by that exact path, under "File placement".',
      `§${F}/design.md§ exists, has the sections "What it does", "The parts", "How it flows" with none empty, and holds at least one Mermaid diagram that is not empty.`,
      'Where the project uses rule packs: every library pattern the design uses is tagged in §spec.md§, and lilcaddie has fixed what the work owes again, with those patterns in it.',
    ],
    handoff:
      'The plan audit reads §architecture.md§ and §plan.md§ together and reports where they disagree.',
  }
);

skill(
  'plan-audit',
  'Use when a lilcaddie feature run is in its plan audit phase: checking the plan against the specification and the architecture before any code is written.',
  {
    title: 'Audit the plan',
    purpose:
      'Check that the spec, the plan and the architecture agree, before anything is built on them. In this phase you are an auditor, not an author.',
    read: [
      `Read §${F}/spec.md§, §${F}/plan.md§ and §${F}/architecture.md§, in full.`,
      P.OBLIGATIONS_READ,
    ],
    write: `Exactly one file: §${F}/plan-audit.md§. And one output: §plan_verdict§.`,
    template: `
# <Feature name> — plan audit

## Spec coverage
| Criterion | Tasks | Covered? |
| --------- | ----- | -------- |
| AC-1 | T-1, T-2 | yes |

## Architecture conformance
Each task that does not fit the architecture's components or decisions. "All tasks conform" if none.

## Findings
| ID | Severity | Where | Problem | Recommendation |
| -- | -------- | ----- | ------- | -------------- |

## Verdict
pass or revise, and the reason in one sentence.
`,
    steps: [
      'Write one row in "Spec coverage" for EVERY §AC-§ id in the spec. Write "no" where no task delivers it.',
      'Check for gaps: a criterion with no task; a risk in the impact analysis that nothing addresses.',
      P.OBLIGATIONS_AUDIT_STEP,
      'Check for extras: a task or component that serves no criterion.',
      'Check for contradictions: the plan and the architecture describing different things; one thing under two names.',
      'Check for vagueness: a criterion no test could decide; a task that could not be ticked.',
      'Check placement: every file a task creates has a line under "File placement" in §architecture.md§ at the same path, and that line names an existing file it copies.',
      'Check repetition: no task writes something that "Relevant code" in §investigation.md§ lists as already existing.',
      'Check the edges of the design: every step of "Data flow" where data arrives from outside names where it is checked and where the caller is judged, and every step that reads something of uncontrolled size names its limit.',
      'Write one row in "Findings" per problem, with an id §F-1§, §F-2§, … If there are none, write "No findings" under the table.',
      'Give each finding a severity: §Critical§ (a gap or a contradiction), §Important§ (must be fixed before building), §Minor§ (noted only).',
      'Call §output_set§ with key §plan_verdict§: §pass§ if no Critical and no Important finding exists, otherwise §revise§.',
      'Call §loop_advance§.',
    ],
    must: [
      'Base the verdict only on the Findings table.',
      'Say where each finding is: the document and the id (§plan.md T-3§, §spec.md AC-2§).',
      'Say what to do about each finding.',
    ],
    mustNot: [
      'You MUST NOT edit §spec.md§, §plan.md§ or §architecture.md§. They are protected in this phase, and any change to them fails the gate.',
      'You MUST NOT fix the problems you find. Report them. The fix happens in the planning phase.',
      'You MUST NOT invent a finding. No findings is a valid result.',
      'You MUST NOT set §pass§ while a Critical or Important finding is open.',
    ],
    stop: [
      'The spec itself is wrong or contradicts itself. Only the user can change what is wanted.',
    ],
    done: [
      `§${F}/plan-audit.md§ exists.`,
      'It has the sections "Spec coverage", "Architecture conformance", "Findings", "Verdict", and none is empty.',
      'Every §AC-<number>§ id in §spec.md§ appears in §plan-audit.md§.',
      '§spec.md§, §plan.md§ and §architecture.md§ are byte-for-byte as they were when the phase began.',
      'The §plan_verdict§ output is §pass§. With §revise§, this phase does not pass: after it fails twice, the run returns to the planning phase, which is the intended outcome.',
    ],
    handoff:
      'On §pass§, the test-writing phase begins. On §revise§, the planning phase reads §plan-audit.md§ and fixes every finding.',
  }
);

skill(
  'tests',
  'Use when a lilcaddie feature run is in its test-writing phase: writing failing tests for the acceptance criteria before the feature is implemented.',
  {
    title: 'Write the tests',
    purpose:
      'Write the tests before the code, and see them fail. A test written first checks what the spec says; a test written afterwards only checks what the code does.',
    read: [
      `Read §${F}/spec.md§, §${F}/plan.md§, §${F}/architecture.md§ and the "Risks" table in §${F}/impact.md§.`,
      P.OBLIGATIONS_READ,
      'Read up to two existing test files near the code you will change, and copy their conventions.',
    ],
    write: `The test files themselves, and exactly one document: §${F}/tests.md§. And at least one evidence record of kind §test-run§.`,
    template: `
# <Feature name> — tests

## Unit
- AC-1 §test/orders/export.test.ts§ — "returns one row per order"
- AC-2 §test/orders/export.test.ts§ — "returns only the header when there are no orders"

## Integration
- AC-1, AC-3 §test/api/orders.test.ts§ — "GET /orders/export returns the file"; "refuses when not signed in"

## End to end
None: the integration tests exercise the only path a user takes.
`,
    steps: [
      'For each acceptance criterion, choose the LOWEST level that can prove it: unit, then integration, then end to end.',
      'Write the tests. Each test has three parts, in this order, each marked with a comment: §// Arrange§, §// Act§, §// Assert§.',
      'Write a test for each risk in the impact analysis that a test can catch.',
      P.OBLIGATIONS_TEST_STEP,
      "Run the project's test command.",
      'Confirm the new tests FAIL. Read each failure message.',
      'Confirm each new test fails because the behaviour is missing, NOT because of a typo, a missing import or a syntax error. Fix any that fail for the wrong reason.',
      'Call §evidence_add§ with kind §test-run§, a summary giving the counts, and the real output in §data§.',
      'Write §tests.md§, listing every test under its level with the §AC-§ ids it proves.',
      'Call §loop_advance§.',
    ],
    must: [
      P.TEST_LEVELS,
      'Put exactly one action in the Act part of each test.',
      "Name each test for the behaviour it checks, using the spec's words.",
      'Assert on outcomes a caller can observe: return values, responses, stored state.',
      'Mention every §AC-§ id from the spec in §tests.md§.',
      'Write "None" plus one sentence of explanation under a level that has no tests.',
      ...P.TEST_FIRST_MUST,
      ...P.TEST_MUST,
    ],
    mustNot: [
      'You MUST NOT write any of the feature in this phase. Not a stub, not "enough to compile".',
      'You MUST NOT write a test that passes now. A passing test is testing something else.',
      'You MUST NOT assert on how the code is arranged inside: private functions, call counts of internals, exact log text.',
      ...P.TEST_MUST_NOT,
      'You MUST NOT skip, disable or mark as expected-to-fail any test.',
      'You MUST NOT weaken or delete an existing test.',
      'You MUST NOT rename, skip or delete a test after this phase. Where the loop file names a test report, lilcaddie records the name of every failing test in §proof/tests.json§ and requires each one, by that name, to pass before the run can finish.',
      'You MUST NOT create, edit or delete anything in a §proof/§ folder. lilcaddie writes those records and checks them.',
    ],
    stop: [
      'A criterion cannot be tested at any level. The spec is then not testable: say which criterion.',
      'The project has no way to run tests.',
    ],
    done: [
      `§${F}/tests.md§ exists.`,
      'It has the sections "Unit", "Integration", "End to end", and none is empty.',
      'Every §AC-<number>§ id in §spec.md§ appears in §tests.md§.',
      "The project's test command exits with a non-zero code, without timing out.",
      'At least one evidence record of kind §test-run§ was added in this phase.',
    ],
    handoff:
      'The §implement§ phase must make these tests pass WITHOUT editing them: test files are protected there. If a test proves to be wrong, the run comes back to this phase.',
  }
);

skill(
  'implement',
  'Use when a lilcaddie feature run is in its build phase: building planned work units against tests that already exist, delegating each unit to a subagent where the harness has them.',
  {
    title: 'Build',
    purpose:
      'Make the failing tests pass, one work unit at a time. Each unit owns its files, so units can be built by separate workers without overlapping.',
    read: [
      `Read §${F}/plan.md§, §${F}/architecture.md§ and §${F}/tests.md§.`,
      `If §${F}/review.md§ exists, this is a rework: read its Findings and fix every Critical and Important one, in the unit that owns the file.`,
      P.OBLIGATIONS_READ,
    ],
    write: `The feature's code. Ticks in §${F}/plan.md§. And one output: §summary§.`,
    steps: [
      "List the work units in §plan.md§ that still have unticked tasks, with each unit's §Files:§ and §Depends on:§.",
      'Decide how you will work. If your harness gives you a way to start subagents (for example an Agent or Task tool), you MUST use Mode A. If it does not, use Mode B.',
      'MODE A, delegated. Take every unit whose dependencies are all finished. Start ONE subagent per unit, at the same time. Give each subagent the brief in "The subagent brief" below, filled in for its unit, and nothing less.',
      "MODE A, continued. When a subagent finishes: list the files that changed. If it changed any file that is not in its unit's §Files:§, undo those changes and send that unit back. Then run the tests that cover the unit and read the output.",
      'MODE B, alone. Take the first unit with unticked tasks. Do its tasks in order, changing ONLY the files in its §Files:§. Run the tests that cover it and read the output.',
      'For each task whose work is done and whose tests you have seen pass, tick it: change §- [ ]§ to §- [x]§ on that one line. Only YOU tick tasks; a subagent never does.',
      'Repeat from step @step(MODE A, delegated.) (Mode A) or step @step(MODE B, alone.) (Mode B) until no task is unticked.',
      'Call §output_set§ with key §summary§ and one sentence saying what was built.',
      'Call §loop_advance§.',
    ],
    must: [
      'Finish every unit a unit depends on before starting it.',
      'Start units that do not depend on each other at the same time, when you have subagents.',
      "Check every unit's changed files against its §Files:§ line before ticking anything.",
      'Build what the plan says, in the way the architecture describes.',
      'Follow the conventions recorded in §investigation.md§.',
      'Record any choice the plan did not make, with §decision_record§.',
      ...P.BUILD_MUST,
    ],
    mustNot: [
      'You MUST NOT let two workers change the same file. One file, one unit, one worker.',
      'You MUST NOT change a file that no unit owns. If the work needs one, STOP (section 6).',
      'You MUST NOT give a subagent more than one unit, or a unit to more than one subagent.',
      'You MUST NOT add, change, rename or delete any test file. They are protected in this phase, and any change to them fails the gate.',
      'You MUST NOT tick a task you have not checked, or whose tests you have not seen pass.',
      "You MUST NOT accept a subagent's report as proof. Read the diff and run the tests yourself.",
      'You MUST NOT do work no task asks for: no refactoring, no clean-up, no extra features.',
      'You MUST NOT make a test pass by special-casing its inputs.',
      "You MUST NOT add a dependency without the user's agreement.",
      'You MUST NOT edit §spec.md§, §architecture.md§ or §tests.md§, or the §Files:§ and §Depends on:§ lines of §plan.md§.',
    ],
    stop: [
      'A unit needs to change a file owned by another unit, or by no unit. The plan is wrong: say which file and which units. Do not change it.',
      'A test is wrong. Say which test and why. Do not edit it and do not bend the code to satisfy it. Then call §loop_advance§: after repeated failures the run returns to an earlier phase, and §loop_status§ says which.',
      'A task needs a new dependency, a data migration, or a change to a public interface that the architecture did not record.',
    ],
    done: [
      `§${F}/plan.md§ still isolates the work: every task is in a unit and no file is owned by two units.`,
      'It contains at least one task line, and every task line is ticked.',
      'No test file was added, changed or removed since the phase began.',
      'The §summary§ output is set.',
    ],
    handoff:
      "The next phase runs the whole test suite fresh. The review phase reads your changes against the plan.\n\n### The subagent brief\n\nGive each subagent exactly this, with the parts in angle brackets filled in:\n\n§§§text\nYou are building ONE work unit of a larger feature. Other workers are building\nother units at the same time, in other files.\n\nYour unit: <U-n and its name>\nYou may create or change ONLY these files: <the unit's Files: list>\nYour tasks, in order:\n<the unit's task lines, copied exactly>\n\nThe acceptance criteria these serve:\n<the text of each AC the tasks name, copied from spec.md>\n\nRead before you start: docs/features/<slug>/architecture.md and the tests\nlisted for those criteria in docs/features/<slug>/tests.md.\n\nRules:\n- You MUST NOT create, change or delete any file outside the list above.\n- You MUST NOT change any test file. The tests are fixed; make them pass.\n- You MUST NOT edit plan.md or any file under docs/features/ or .lilcaddie/.\n- You MUST NOT call loop_advance, output_set, or any other lilcaddie tool.\n- You MUST NOT do anything your tasks do not ask for.\n- If you cannot finish without touching another file, STOP and say which\n  file and why. Do not touch it.\n\nRules for the code:\n" +
      P.CODE_RULES_BRIEF +
      '\n\nWhen you finish, report: each task and whether it is done, every file you\nchanged, the test command you ran, and its exact result.\n§§§',
  }
);

skill(
  'run-tests',
  'Use when a lilcaddie feature run is in its test-run phase: running the whole test suite fresh and recording the real result.',
  {
    title: 'Run the tests',
    purpose:
      'Establish, with evidence, that the WHOLE test suite passes. Not only the tests written for this feature.',
    phase: 'run-tests',
    read: ['Read nothing. Go to the steps.'],
    write: 'No file. At least one evidence record of kind §test-run§.',
    steps: [
      "Run the project's full test command now. Do not reuse an earlier result.",
      'Read the entire output.',
      'Note the exit code, the number of tests passed, failed and skipped.',
      'Call §evidence_add§ with kind §test-run§, a summary containing those numbers, and the real output in §data§.',
      'Call §loop_advance§. The gate runs the suite itself.',
    ],
    must: [
      'Report the result exactly, whether it passed or failed.',
      'Report a test that fails only sometimes as a finding, by name.',
    ],
    mustNot: [
      'You MUST NOT add, change, rename or delete any test file. They are protected in this phase.',
      'You MUST NOT change any code in this phase. A failure is fixed in the §implement§ phase.',
      'You MUST NOT skip or disable a test.',
      'You MUST NOT re-run until it passes and report only the pass.',
      'You MUST NOT say "tests pass" unless you ran them in this phase and the exit code was 0.',
    ],
    stop: ['The test command cannot be run at all on this machine.'],
    done: [
      "The project's test command exits with code 0, without timing out.",
      'No test file was added, changed or removed since the phase began.',
      'At least one evidence record of kind §test-run§ was added in this phase.',
    ],
    handoff:
      'On a pass, code review begins. After three failures, the run returns to the §implement§ phase with the failing output as its instructions.',
  }
);

function reviewSpec(staged) {
  const template = staged
    ? `
# <Feature name> — code review

## Scope
The commits or files reviewed, and the documents they were reviewed against.

## ${COMPLIANCE_SECTION}
- AC-1 met — §src/orders/export.ts:12§ returns one row per order; the test "exports two orders" shows it.
- AC-2 not met — a customer name with a comma is split across two columns (§src/orders/export.ts:40§).

## ${QUALITY_SECTION}
${NOT_REVIEWED}: AC-2 is not met.

## Findings
| ID | Severity | Where | Problem | Recommendation |
| -- | -------- | ----- | ------- | -------------- |
| R-1 | Critical | §src/orders/export.ts:40§ | AC-2 is not met: a comma in a customer name breaks the row | Quote every field |

## Verdict
approve or changes, and the reason in one sentence.
`
    : `
# <Feature name> — code review

## Scope
The commits or files reviewed, and the documents they were reviewed against.

## Findings
| ID | Severity | Where | Problem | Recommendation |
| -- | -------- | ----- | ------- | -------------- |
| R-1 | Important | §src/orders/export.ts:40§ | A comma in a customer name breaks the row | Quote every field |

## Verdict
approve or changes, and the reason in one sentence.
`;
  const firstSteps = staged
    ? [
        `Stage 1, spec compliance. For each acceptance criterion of §spec.md§, find the code that delivers it and decide whether it does, including its failure cases. Under "${COMPLIANCE_SECTION}", write one line per criterion: its id, then §met§ or §not met§, then the file and line, and for §met§ what shows it (a test, or what you ran).`,
        'Each criterion that is not met is also a §Critical§ finding: give it a row in "Findings" with an §R-§ id.',
        `If any criterion is not met, stop the review here: write "${NOT_REVIEWED}" under "${QUALITY_SECTION}", followed by the ids that are not met, and set §review_verdict§ to §changes§. Code that does not do what was asked is changed before its quality is judged.`,
        `Stage 2, code quality, only once every criterion is met. Do passes 2 to 10 below, then write under "${QUALITY_SECTION}" what you checked and what you found, in a few lines.`,
      ]
    : [
        'Pass 1, correctness: for each acceptance criterion, find the code that delivers it and decide whether it does, including its failure cases.',
      ];
  return {
    title: 'Code review',
    purpose:
      'Review the change as someone who did not write it and does not yet trust it.',
    read: [
      `Read §${F}/spec.md§, §${F}/plan.md§ and §${F}/architecture.md§.`,
      "Get the full diff of this feature's changes. Read every line of it.",
    ],
    write: `Exactly one file: §${F}/review.md§. And one output: §review_verdict§.`,
    template,
    steps: [
      ...firstSteps,
      'Pass 2, edges: for each input, consider empty, missing, very large, malformed, concurrent and not-permitted.',
      'Pass 3, verification gap: find behaviour that changed and that no test would catch if it broke.',
      'Pass 4, fit: check the code follows the architecture and the surrounding conventions, and contains nothing no task asked for.',
      ...P.REVIEW_STEPS,
      'Write one row per problem, with an id §R-1§, §R-2§, … If there are none, write "No findings" under the table.',
      'Give each a severity: §Critical§ (wrong behaviour, data loss, a security hole, a criterion not met), §Important§ (a real problem soon, changed behaviour with no test, or anything passes 5 to 10 found in code this work added), §Minor§ (style or naming).',
      'Call §output_set§ with key §review_verdict§: §approve§ if no Critical and no Important finding exists, otherwise §changes§.',
      'Call §loop_advance§.',
    ],
    must: [
      ...(staged
        ? [
            `Answer every acceptance criterion under "${COMPLIANCE_SECTION}" before judging anything else.`,
          ]
        : []),
      'Give a file and line for every finding.',
      P.CITES_MUST,
      ...P.REVIEW_MUST,
      'Say what to do about every finding.',
      'Base the verdict only on the Findings table.',
    ],
    mustNot: [
      'You MUST NOT change any code or test in this phase. Report; the §implement§ phase fixes.',
      'You MUST NOT invent a finding. No findings is a valid result.',
      'You MUST NOT set §approve§ while a Critical or Important finding is open.',
      'You MUST NOT set §changes§ without at least one finding that has an §R-<n>§ id. The phases the work returns to answer each finding by that id, and a gate checks that they did.',
      'You MUST NOT defer a problem this change introduced. Only a problem that already existed may be noted for later.',
      'You MUST NOT review from a summary of the changes. Read the diff.',
      ...(staged
        ? [
            'You MUST NOT write §met§ for a criterion whose code you did not find and read.',
            `You MUST NOT write "${NOT_REVIEWED}" under "${QUALITY_SECTION}" when every criterion is met: then the code quality stage is due.`,
          ]
        : []),
    ],
    stop: ['You cannot obtain the diff of the changes.'],
    done: [
      `§${F}/review.md§ exists.`,
      ...(staged
        ? [
            `It has the sections "Scope", "${COMPLIANCE_SECTION}", "${QUALITY_SECTION}", "Findings", "Verdict", and none is empty.`,
            `Every acceptance criterion of §spec.md§ has a line under "${COMPLIANCE_SECTION}" saying §met§, and no other id of its kind is answered there. A criterion not met fails this phase, which is the intended outcome: the work goes back.`,
            `Once every criterion is met, "${QUALITY_SECTION}" does not begin with "${NOT_REVIEWED}".`,
          ]
        : [
            'It has the sections "Scope", "Findings", "Verdict", and none is empty.',
          ]),
      'The §review_verdict§ output is §approve§. With §changes§, this phase does not pass: after it fails twice, the run is sent back to be changed, which is the intended outcome.',
    ],
    handoff:
      'On §approve§, verification begins. On §changes§, the build phase reads §review.md§ and fixes every Critical and Important finding; the suite and the review then run again.',
  };
}

skill(
  'review',
  'Use when a lilcaddie feature run is in its code review phase: reviewing a finished change against its plan and specification as someone who did not write it.',
  reviewSpec(true)
);

// The review in one stage, for a flow whose review is not held to criteria.
const SINGLE_STAGE_REVIEW = reviewSpec(false);

skill(
  'verify',
  'Use when a lilcaddie feature run is in its verification phase: proving a built feature works as a user would meet it, with screenshots and integration tests.',
  {
    title: 'Visual and functional verification',
    purpose:
      'Prove the feature works as a user would meet it. Passing tests show the code does what the tests say; this shows it does what the spec says.',
    read: [`Read §${F}/spec.md§ and §${F}/review.md§.`],
    write: `Exactly one file: §${F}/verification.md§. Screenshots in §${F}/screenshots/§ if the feature has a user interface. One output, §verify_verdict§. And at least one evidence record of kind §verification§.`,
    template: `
# <Feature name> — verification

## Functional checks
| Criterion | What I did | What happened | ${P.EVIDENCE_COLUMN} | ${P.RESULT_ANSWER.column} |
| --------- | ---------- | ------------- | -------- | ------ |
| AC-1 | Requested /orders/export as a signed-in user | Received orders.csv with 3 rows | #12, §screenshots/export-button.png§ | pass |

## Visual checks
- §screenshots/export-button.png§ — the Export button, enabled, in the orders toolbar.
- §screenshots/export-empty.png§ — the empty state.

## Integration tests
The command run, its exit code, and the counts of passed and failed.
`,
    steps: [
      'Start the feature for real: run the program, call the endpoint, or open the page.',
      'For EACH acceptance criterion, perform its trigger and observe the response yourself. Write one row per criterion.',
      P.CRITERION_EVIDENCE_STEP,
      'Perform each failure case in the spec and observe the response.',
      "Run the project's integration test command. Read the output.",
      P.OBLIGATIONS_CHECK_STEP,
      'If the §has_ui§ output is §true§: capture one screenshot for each state a user sees (normal, empty, error) into the §screenshots/§ folder, as §.png§ files.',
      'Open and LOOK AT each screenshot. Confirm it shows the feature, not a blank page, a spinner or an error.',
      P.VISUAL_REVIEW_STEP,
      'List each screenshot under "Visual checks" with what it shows. If §has_ui§ is §false§, write "No user interface."',
      P.VERIFY_VERDICT_STEP,
      'Call §loop_advance§.',
    ],
    must: [
      'Observe every result yourself, in this phase.',
      'Write "fail" in the Result column for anything that did not behave as the criterion says.',
      'Say exactly what you could not verify, and why, under the relevant heading.',
      ...P.VERIFY_MUST,
    ],
    mustNot: [
      'You MUST NOT write "pass" for anything you did not observe.',
      'You MUST NOT name evidence that does not show the row it stands in. The gate checks that it is there; only you can see that it is the right one.',
      'You MUST NOT write "it should work" or any other prediction in place of an observation.',
      'You MUST NOT change any code or test in this phase. A failure is fixed in the §implement§ phase.',
      'You MUST NOT save a screenshot you have not looked at.',
      'You MUST NOT reuse a screenshot from before the latest change.',
      'You MUST NOT update a baseline or snapshot image to make a visual difference pass. If the difference is intended, STOP and ask the user.',
    ],
    stop: [
      'You cannot run the feature: no browser, no credentials, no data, no server.',
      'A criterion fails. Record it as "fail", set §verify_verdict§ to §fail§, and call §loop_advance§ each time it refuses, until the run returns to the §implement§ phase.',
    ],
    done: [
      `§${F}/verification.md§ exists.`,
      'It has the sections "Functional checks", "Visual checks", "Integration tests", and none is empty.',
      P.criterionShownDone('AC', 'spec', P.RESULT_ANSWER),
      "The project's integration test command exits with code 0, without timing out.",
      `If §has_ui§ is §true§: at least one real screenshot exists in §${F}/screenshots/§: a real image, at least 200 by 200 pixels, that is not one flat colour. lilcaddie opens each one. Where the loop file names a command that takes the screenshots, only the ones that command writes count.`,
      'At least one evidence record of kind §verification§ was added in this phase.',
      P.verifyVerdictDone('implement'),
    ],
    handoff:
      'The final audit reads §verification.md§ as the evidence for each acceptance criterion.',
  }
);

skill(
  'audit',
  'Use when a lilcaddie feature run is in its final audit phase: checking finished work against every earlier document before it is put up for shipping approval.',
  {
    title: 'Final audit',
    purpose:
      'Check the finished work against everything written before it. This is the last check before a human is asked to approve.',
    read: [
      `Read, in this order and in full: §${F}/spec.md§, §plan.md§, §architecture.md§, §tests.md§, §review.md§, §verification.md§.`,
    ],
    write: `Exactly one file: §${F}/audit.md§. And one output: §audit_verdict§.`,
    template: `
# <Feature name> — audit

## Traceability
| Criterion | Tasks | Tests | Verified by | Met? |
| --------- | ----- | ----- | ----------- | ---- |
| AC-1 | T-1, T-2 | export.test.ts; orders.test.ts | verification.md, functional check 1 | yes |

## Deviations
Everything built differently from the plan or the architecture, with the reason. Every review finding, with how it was resolved.

## Verdict
pass or fail, and the reason in one sentence.
`,
    steps: [
      'Write one row in "Traceability" for EVERY §AC-§ id in the spec.',
      'Complete: for each row, name the tasks, the tests and the verification check. Write "none" where one is missing.',
      'Correct: confirm what was verified is what the criterion says, not something near it.',
      'Coherent: confirm the code matches each decision in the architecture.',
      'Write "yes" in "Met?" ONLY where a task, a test and a verification all exist and you can point to each. Otherwise write "no".',
      'List every deviation and every review finding under "Deviations". Write "None" only if there are none.',
      'Call §output_set§ with key §audit_verdict§: §pass§ if every row says "yes" and every Critical and Important review finding is resolved, otherwise §fail§.',
      'Call §loop_advance§.',
    ],
    must: [
      'Point to the evidence for every "yes": a document and a place in it.',
      'Record as a deviation any document that no longer describes what was built.',
      'Base the verdict only on the Traceability table and the Deviations list.',
    ],
    mustNot: [
      'You MUST NOT fix anything in this phase. Not code, not tests, not earlier documents.',
      'You MUST NOT write "yes" for a row with missing evidence.',
      'You MUST NOT set §pass§ to finish the run. A failed audit escalates to a human, which is the correct outcome when something is not as claimed.',
      `You MUST NOT edit §${F}/report.md§. It is rendered by lilcaddie.`,
    ],
    stop: [
      'An earlier document is missing.',
      'A row is "no". Set §audit_verdict§ to §fail§, call §loop_advance§, and tell the user which criterion is not met and why.',
    ],
    done: [
      `§${F}/audit.md§ exists.`,
      'It has the sections "Traceability", "Deviations", "Verdict", and none is empty.',
      'Every §AC-<number>§ id in §spec.md§ appears in §audit.md§.',
      'Every task line in §plan.md§ is ticked.',
      'The §audit_verdict§ output is §pass§.',
    ],
    handoff: `lilcaddie renders §${F}/report.md§ from the record of this run. The person approving reads that file and §audit.md§.`,
  }
);

skill(
  'ship',
  'Use when a lilcaddie feature run has reached shipping approval: handing finished, audited work to a human for the decision to ship.',
  {
    title: 'Shipping approval',
    purpose:
      "The work is built, reviewed, verified and audited. Whether it ships is a human's decision, not yours.",
    read: [`Read §${F}/audit.md§ and §${F}/report.md§.`],
    write: 'Nothing. You write no file in this phase.',
    steps: [
      'Call §loop_advance§ exactly once. It will answer that the run is escalated and needs human approval. That is the expected answer.',
      'Tell the user, in this order: (a) what was built, in one sentence; (b) the two files to read, §report.md§ and §audit.md§, with their paths; (c) anything open: Minor findings, a decision awaiting them, anything you could not verify; (d) that they approve by running §lilcaddie approve§ in their own terminal.',
      'End your turn.',
      'Only after the user says they have approved: call §loop_advance§ again to complete the run.',
    ],
    must: [
      'State plainly anything that is unfinished or unverified. The person approving relies on it.',
      'Keep the message short: it points at the documents, it does not repeat them.',
    ],
    mustNot: [
      'You MUST NOT approve the run, or try any way of approving it. There is no tool for it, on purpose.',
      'You MUST NOT run §lilcaddie approve§ yourself.',
      'You MUST NOT push, publish, merge, tag, release or deploy anything.',
      `You MUST NOT edit §${F}/report.md§. An edited report fails its gate.`,
      'You MUST NOT call §loop_advance§ repeatedly while waiting.',
      'You MUST NOT start another run.',
    ],
    stop: ['Always. This phase ends with you stopping and the user deciding.'],
    done: [
      `§${F}/report.md§ is rendered and unedited.`,
      'A human has approved this phase.',
    ],
    handoff:
      'After approval the run completes. What happens next, a merge, a release, the next feature, is for the user to say.',
  }
);

module.exports = {
  SPECS,
  F,
  CLARIFY_CATEGORIES,
  VERIFICATION_KINDS,
  TASTE_WORDS,
  CLAIM_WORDS,
  EMPTY_VERIFICATIONS,
  MAX_CRITERIA,
  COMPLIANCE_SECTION,
  QUALITY_SECTION,
  NOT_REVIEWED,
  SINGLE_STAGE_REVIEW,
};
