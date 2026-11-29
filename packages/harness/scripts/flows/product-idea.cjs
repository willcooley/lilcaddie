// The product-idea flow: from a rough idea to a go / no-go decision and a
// list of features ready to build. It produces documents, not code.
// In the text below, § stands for a backtick.
const {emit, gatesFor, startCommand, REPORT_TAIL} = require('./lib.cjs');

const F = 'docs/products/<slug>';
const g = gatesFor('products');
const fresh = (description, spec) => ({description, spec});
const use = phase => `Use when a looprig product-idea run is in its ${phase}`;
const NO_CODE =
  'You MUST NOT write, change or read source code in this flow. It produces documents only.';

emit({
  flow: 'product-idea',
  area: 'products',
  description:
    'Take a product idea to a decision: the problem and who has it, what already exists, the solution, a first version as a list of features, the riskiest assumptions, a one-page brief, an audit, and a human go or no-go.',
  loopDescription:
    'A product idea from a rough thought to a go or no-go decision. No code is written. Documents live in docs/products/<slug>/, and the first version comes out as a list of features, each ready for a feature run.',
  next: 'Start it with: looprig start product-idea --goal "<the idea>"  (or /looprig-product-idea <the idea> in your harness)',
  variables: {},
  replacements: [],
  report: `
# {{outputs.slug}} — product idea report

**Idea:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Recommendation:** {{outputs.recommendation}} · **Audit:** {{outputs.audit_verdict}}
${REPORT_TAIL}`,
  commands: [
    [
      'product-idea',
      'Take a product idea to a go or no-go decision, through looprig',
      startCommand('product-idea', 'the idea'),
    ],
  ],
  phases: [
    {
      id: 'idea',
      spec: fresh(
        `${use('idea phase')}: capturing a rough product idea in one page, before any research or design.`,
        {
          title: 'Idea',
          purpose:
            'Capture the idea as it stands, in one page, without improving it yet. Later phases test it; this one writes it down honestly.',
          read: ['Read the goal that §loop_status§ shows. Read nothing else.'],
          write: `Exactly one file: §${F}/idea.md§. And one output: §slug§.`,
          template: `
# <Product name>

## The idea
What it is, in two or three sentences a stranger would understand.

## Who has the problem
The specific kind of person or organisation. Not "everyone".

## What they do today
How they cope without this: the tool, the workaround, or nothing.

## Why now
What has changed that makes this possible or needed now.
`,
          steps: [
            'Choose a slug: two to four words, lower case, hyphens, starting with a letter. Example: §trail-conditions§.',
            'Call §output_set§ with key §slug§ and that value. Do this BEFORE writing any file.',
            `Create §${F}/idea.md§ with the four headings above.`,
            'Fill in every section in the user\'s own terms. Where the user has not said, write "Not stated" and ask (section 6).',
            'Call §loop_advance§.',
          ],
          must: [
            'Name one specific kind of person under "Who has the problem".',
            'Keep the whole file to one page.',
          ],
          mustNot: [
            'You MUST NOT add features, a business model or a technology the user did not mention.',
            'You MUST NOT judge the idea yet. That is what the later phases are for.',
            'You MUST NOT search online in this phase.',
            NO_CODE,
          ],
          stop: [
            'More than one section would be "Not stated". Ask the user those questions together, once.',
            'The goal describes two different products. Ask which one.',
          ],
          done: [
            'The §slug§ output is set and matches §^[a-z][a-z0-9-]*$§.',
            `§${F}/idea.md§ exists, with the sections "The idea", "Who has the problem", "What they do today", "Why now", none empty.`,
          ],
          handoff:
            'The problem phase reads §idea.md§ and turns its claims into assumptions to be tested.',
        }
      ),
      loop: {
        instructions:
          'Capture the idea in one page: what it is, who has the problem, what they do today, and why now. Choose a slug and set it as the `slug` output first: every later document lives in docs/products/<slug>/. Do not improve or judge the idea yet.',
        outputs: {
          slug: {
            pattern: '^[a-z][a-z0-9-]*$',
            description:
              "Short name for the product idea. It names the idea's folder.",
          },
        },
        gates: [
          g.doc('idea', [
            'The idea',
            'Who has the problem',
            'What they do today',
            'Why now',
          ]),
        ],
      },
    },
    {
      id: 'problem',
      spec: fresh(
        `${use('problem phase')}: stating the problem precisely, describing who has it, and listing every unproven belief the idea rests on.`,
        {
          title: 'Problem',
          purpose:
            'State the problem precisely, and separate what is known from what is believed. Most product ideas fail on a belief nobody checked.',
          read: [`Read §${F}/idea.md§.`],
          write: `Exactly one file: §${F}/problem.md§.`,
          template: `
# <Product name> — problem

## Problem statement
<Who> cannot <do what> because <why>, which costs them <what>.

## Users
- **Trail runner planning a weekend route** — wants to know which trails are passable before driving two hours.

## Evidence
What is actually known, and where it comes from: a conversation, a number, an observation. "None yet" if that is the truth.

## Assumptions
- **A-1** Runners will report conditions after a run without being paid.
- **A-2** A report more than three days old is still useful.
`,
          steps: [
            'Write the "Problem statement" as one sentence in the form shown. It describes the problem, not the product.',
            'List each kind of user under "Users", with what they are trying to get done.',
            'Write "Evidence": only what is known, each item with its source. Write "None yet" rather than something plausible.',
            'List every belief the idea depends on that has no evidence, numbered §A-1§, §A-2§, … Include beliefs about whether people have the problem, whether they would use this, whether it can be built, and whether it can pay for itself.',
            'Call §loop_advance§.',
          ],
          must: [
            'Write every assumption so that it could turn out to be false.',
            'Include at least one assumption about demand and one about feasibility.',
          ],
          mustNot: [
            'You MUST NOT describe the solution in the problem statement.',
            'You MUST NOT present a belief as evidence. If nobody observed it, it is an assumption.',
            'You MUST NOT invent a statistic, a quotation or a source.',
            NO_CODE,
          ],
          stop: [
            'You cannot say who has the problem.',
            'The user holds evidence you need: interviews, numbers, feedback. Ask for it.',
          ],
          done: [
            `§${F}/problem.md§ exists, with the sections "Problem statement", "Users", "Evidence", "Assumptions", none empty.`,
            'It contains at least two ids of the form §A-<number>§.',
          ],
          handoff:
            'The research phase looks for what already exists. The risks phase must say how every §A-§ id will be tested; a gate checks it.',
        }
      ),
      loop: {
        instructions:
          'Write problem.md: the problem in one sentence, the users, what is actually known with its source, and every unproven belief the idea rests on as numbered assumptions (A-1, ...). Keep belief and evidence apart.',
        gates: [
          g.doc(
            'problem',
            ['Problem statement', 'Users', 'Evidence', 'Assumptions'],
            {ids: 'A', minIds: 2}
          ),
        ],
      },
    },
    {
      id: 'research',
      spec: fresh(
        `${use('research phase')}: looking online for what already solves the problem, with evidence and sources, before a solution is designed.`,
        {
          title: 'Market research',
          purpose:
            'Find out what already exists before designing anything. If people already have a good answer, the idea needs to be better in a way that matters, or it needs to stop here.',
          read: [
            `Read §${F}/idea.md§ and §${F}/problem.md§.`,
            'Call §memory_recall§ with the subject of the idea.',
          ],
          write: `Exactly one file: §${F}/research.md§. And at least one evidence record of kind §research§.`,
          template: `
# <Product name> — research

## Question
What do people with this problem use today, and where does it fall short?

## Options
- **OPT-1** Do nothing: keep the current workaround.
- **OPT-2** <An existing product>
- **OPT-3** <Another existing product, or a general-purpose tool people bend to this>

## Comparison
| Option | Who it is for | What it does well | Where it falls short | Price | Signs of use |
| ------ | ------------- | ----------------- | -------------------- | ----- | ------------ |

## Recommendation
Where the real gap is, or that there is none. What would change this view.

## Sources
- https://example.com/product — features and pricing. Read on <date>.
`,
          steps: [
            'Always list "do nothing" as §OPT-1§: what people do today is the main competitor.',
            'Search online for existing products, open-source projects and general tools that people use for this problem. List each as §OPT-2§, §OPT-3§, …',
            'For each, open its own site and at least one independent page. Record who it is for, what it does well, where users say it falls short, its price, and signs of how much it is used.',
            'Fill in one row of "Comparison" per option. Write "not found" in a cell you could not establish.',
            'Write "Recommendation": where the gap is. If there is no real gap, say so plainly.',
            'List under "Sources" the address of every page a claim came from, with the date you read it.',
            'Call §evidence_add§ with kind §research§, a one-line summary, and the searches and pages in §data§.',
            'Call §loop_advance§.',
          ],
          must: [
            'Find at least three options, counting "do nothing".',
            'Give the address of the page for every claim about a product.',
            'Report honestly when an existing product already solves the problem well.',
            'Say what you could NOT find out.',
          ],
          mustNot: [
            'You MUST NOT state a price, a feature, a user count or a date from memory. Read it from the page, today.',
            'You MUST NOT invent a competitor, a source or a quotation.',
            'You MUST NOT describe a product you did not look up.',
            'You MUST NOT copy text from a page. Summarize it in your own words and give the address.',
            'You MUST NOT design the solution here.',
            NO_CODE,
          ],
          stop: [
            'You have no way to search or read pages online. Say so. Do NOT fill the document from memory.',
            'An existing product already does exactly this, well and cheaply. Tell the user before going further.',
          ],
          done: [
            `§${F}/research.md§ exists, with the sections "Question", "Options", "Comparison", "Recommendation", "Sources", none empty.`,
            'It contains at least three ids of the form §OPT-<number>§.',
            'It contains at least three different web addresses.',
            'At least one evidence record of kind §research§ was added in this phase.',
          ],
          handoff:
            'The solution phase must say how the idea differs from every §OPT-§ id; a gate checks each one is named.',
        }
      ),
      loop: {
        instructions:
          'Find out what already solves this problem. Search online; list the options including "do nothing"; compare them with evidence; and write research.md with the page each claim comes from. Record what you searched and found as evidence of kind `research`. If something already solves it well, say so.',
        gates: [
          g.doc(
            'research',
            ['Question', 'Options', 'Comparison', 'Recommendation', 'Sources'],
            {ids: 'OPT', minIds: 3, links: 3}
          ),
          g.evidence('research'),
        ],
      },
    },
    {
      id: 'solution',
      spec: fresh(
        `${use('solution phase')}: describing the product from the user's side and how it differs from every alternative the research found.`,
        {
          title: 'Solution',
          purpose:
            'Describe the product as its user would meet it, and say exactly how it is better than what they have now. If it is not better in a way they care about, this is where that shows.',
          read: [`Read §${F}/problem.md§ and §${F}/research.md§.`],
          write: `Exactly one file: §${F}/solution.md§.`,
          template: `
# <Product name> — solution

## Value proposition
For <user> who <need>, <product> is a <kind of thing> that <main benefit>. Unlike <the main alternative>, it <the difference>.

## How it works
1. The user opens …
2. …

## What makes it different
- Against OPT-1 (do nothing): …
- Against OPT-2: …
- Against OPT-3: …

## Not doing
What this deliberately will not be, even though someone will ask for it.
`,
          steps: [
            'Write the "Value proposition" as the two sentences shown, filled in.',
            'Write "How it works" as numbered steps from the user\'s side: what they do and what they get.',
            'Write one line under "What makes it different" for EVERY §OPT-§ id in the research, naming the id.',
            'Write at least two things under "Not doing".',
            'Call §loop_advance§.',
          ],
          must: [
            'Describe what the user sees and does.',
            'Name a difference the user from §problem.md§ would care about, for each option.',
          ],
          mustNot: [
            'You MUST NOT name a programming language, a framework, a database or an architecture. That belongs to the feature runs.',
            'You MUST NOT claim a difference the research does not support.',
            'You MUST NOT skip an option because the comparison is unflattering.',
            NO_CODE,
          ],
          stop: [
            'You cannot name a difference that matters against one of the options.',
            'The solution only works if an assumption in §problem.md§ is true, and it is the kind that is cheap to check first.',
          ],
          done: [
            `§${F}/solution.md§ exists, with the sections "Value proposition", "How it works", "What makes it different", "Not doing", none empty.`,
            'Every §OPT-<number>§ id in §research.md§ appears in §solution.md§.',
          ],
          handoff:
            'The scope phase cuts this down to the smallest version worth building.',
        }
      ),
      loop: {
        instructions:
          "Write solution.md from the user's side: the value proposition, how it works step by step, how it differs from every option the research found (name each OPT id), and what it will not do. No technology choices.",
        gates: [
          g.doc('solution', [
            'Value proposition',
            'How it works',
            'What makes it different',
            'Not doing',
          ]),
          g.trace('research', 'OPT', ['solution']),
        ],
      },
    },
    {
      id: 'scope',
      spec: fresh(
        `${use('scope phase')}: cutting the solution down to the smallest first version, as a numbered list of features with measurable success.`,
        {
          title: 'First version',
          purpose:
            'Cut the solution down to the smallest version that would show whether the idea works. Each feature listed here becomes one feature run later.',
          read: [`Read §${F}/problem.md§ and §${F}/solution.md§.`],
          write: `Exactly one file: §${F}/scope.md§.`,
          template: `
# <Product name> — first version

## Features
- **F-1** A runner can see the latest report for a trail. Serves: trail runner planning a route. Tests: A-2.
- **F-2** A runner can file a report in under a minute. Serves: runner after a run. Tests: A-1.

## Out of the first version
- Accounts and profiles: not needed to learn whether people report.

## Success measures
- 30 reports filed in the first month by people we did not ask personally.
- Half of the people who view a trail come back within two weeks.

## Order
F-2 before F-1: there is nothing to see until someone can report.
`,
          steps: [
            'List the features, numbered §F-1§, §F-2§, … Each is one thing a user can do, in one sentence.',
            'For each feature, say which user from §problem.md§ it serves and which §A-§ assumption it would test.',
            'Remove every feature that serves no user or tests no assumption. Move it to "Out of the first version" with the reason.',
            'Write "Success measures" as numbers with a time limit, that would be visible without asking anyone\'s opinion.',
            'Write "Order": which feature must exist before which.',
            'Call §loop_advance§.',
          ],
          must: [
            'Keep the first version to the fewest features that would test the riskiest assumption.',
            'Make every success measure a number and a date.',
            'State each feature as something a user does, not something the system has.',
          ],
          mustNot: [
            'You MUST NOT list more than seven features. If there are more, it is not a first version.',
            'You MUST NOT include a feature "because it is easy".',
            'You MUST NOT write a success measure that cannot be counted, such as "users like it".',
            NO_CODE,
          ],
          stop: [
            'The smallest useful version needs more than seven features.',
            'No success measure could be observed without building far more than the first version.',
          ],
          done: [
            `§${F}/scope.md§ exists, with the sections "Features", "Out of the first version", "Success measures", "Order", none empty.`,
            'It contains at least one id of the form §F-<number>§.',
          ],
          handoff:
            'The brief must list every §F-§ id. After a "go", each one is started as its own feature run.',
        }
      ),
      loop: {
        instructions:
          'Cut the solution to the smallest first version: features numbered F-1, F-2, ... (seven at most), each naming the user it serves and the assumption it tests; what is left out; success measures as numbers with dates; and the order to build in.',
        gates: [
          g.doc(
            'scope',
            [
              'Features',
              'Out of the first version',
              'Success measures',
              'Order',
            ],
            {ids: 'F'}
          ),
        ],
      },
    },
    {
      id: 'risks',
      spec: fresh(
        `${use('risks phase')}: deciding how each assumption will be tested cheaply, and what result would stop the idea.`,
        {
          title: 'Risks and tests',
          purpose:
            'For every belief the idea rests on, decide the cheapest way to find out whether it is true, and what answer would mean stopping. Decide this before building, while stopping is still cheap.',
          read: [
            `Read §${F}/problem.md§, §${F}/research.md§ and §${F}/scope.md§.`,
          ],
          write: `Exactly one file: §${F}/risks.md§.`,
          template: `
# <Product name> — risks

## Riskiest assumptions
| Assumption | If false | Cheapest test | Result that stops the idea |
| ---------- | -------- | ------------- | -------------------------- |
| A-1 | Nobody reports, so there is nothing to show | Ask 20 runners at one event to text a report | Fewer than 5 do |
| A-2 | Reports are useless by the time they are read | Compare 10 old reports with the trail | Most are wrong after 3 days |

## Feasibility
What could make this hard or impossible to build or run. What is not known.

## Costs
What it takes to build the first version and to keep it running: time, money, people, services.

## Order of testing
Which assumption to test first, and why: the one most likely to be false that is cheapest to check.
`,
          steps: [
            'Write one row for EVERY §A-§ id in §problem.md§.',
            'For each, write what happens to the idea if it is false.',
            'For each, write the cheapest test that needs NO product to be built: asking people, a manual version, a page with a sign-up, existing data.',
            'For each, write the result that would stop the idea, as a number decided now, before the test.',
            'Write "Feasibility" and "Costs". Write "Not known" where that is the truth.',
            'Write "Order of testing".',
            'Call §loop_advance§.',
          ],
          must: [
            'Cover every assumption.',
            'Give every test a stopping result decided in advance.',
            'Prefer a test that takes days over one that takes months.',
          ],
          mustNot: [
            'You MUST NOT propose "build it and see" as a test.',
            'You MUST NOT leave a stopping result vague, such as "low interest".',
            'You MUST NOT estimate a cost with false precision. Give a range, or write "Not known".',
            NO_CODE,
          ],
          stop: [
            'An assumption can only be tested by building most of the product.',
            'A cost or a legal question needs someone other than you to answer.',
          ],
          done: [
            `§${F}/risks.md§ exists, with the sections "Riskiest assumptions", "Feasibility", "Costs", "Order of testing", none empty.`,
            'Every §A-<number>§ id in §problem.md§ appears in §risks.md§.',
          ],
          handoff:
            'The brief carries the riskiest assumption and its test to the person deciding.',
        }
      ),
      loop: {
        instructions:
          'Write risks.md: for every assumption (each A id), what happens if it is false, the cheapest test that needs no product built, and the result that would stop the idea, decided now. Add feasibility, costs, and which assumption to test first.',
        gates: [
          g.doc('risks', [
            'Riskiest assumptions',
            'Feasibility',
            'Costs',
            'Order of testing',
          ]),
          g.trace('problem', 'A', ['risks']),
        ],
      },
    },
    {
      id: 'security',
      spec: fresh(
        `${use('security phase')}: listing the data the product would hold, the privacy and legal duties that brings, how it could be abused, and the security it would need, before a brief is written.`,
        {
          title: 'Security and privacy',
          purpose:
            'Work out, before anything is built, what the product would be trusted with and how it could be abused. A product that cannot be made safe at a reasonable cost should stop here, not after it is built.',
          read: [
            `Read §${F}/problem.md§, §${F}/solution.md§ and §${F}/scope.md§.`,
          ],
          write: `Exactly one file: §${F}/security.md§.`,
          template: `
# <Product name> — security and privacy

## Data handled
| Data | Whose | Why it is needed | How sensitive |
| ---- | ----- | ---------------- | ------------- |

## Privacy and regulation
The duties that data brings (for example GDPR, CCPA, HIPAA, PCI DSS, children's data), and which apply. "Not known" where a lawyer must answer.

## Abuse cases
- **AB-1** Someone files false reports to send runners onto a closed trail.
- **AB-2** …

## Security requirements
What the first version must do to be safe: who may see and change what, how people sign in, what is encrypted, what is logged. Relate each to the OWASP Top 10:2025 category it guards against (A01 to A10) where one applies.
`,
          steps: [
            'List every piece of data the first version would collect, store or show, in "Data handled".',
            'Write "Privacy and regulation". Write "Not known" where only a lawyer can say. Do not guess at the law.',
            'List the ways the product could be misused, numbered §AB-1§, §AB-2§, …: by its users, by outsiders, by someone who gains access.',
            'Write "Security requirements": for each abuse case, what the product must do to prevent or limit it, and the OWASP Top 10 category it relates to.',
            'Call §loop_advance§.',
          ],
          must: [
            'Include at least one abuse case by a legitimate user, not only by an outsider.',
            'Name the most sensitive piece of data plainly.',
          ],
          mustNot: [
            'You MUST NOT give legal advice. Name the regulation and say a lawyer must confirm it.',
            'You MUST NOT choose security technologies or products. That belongs to the feature runs.',
            'You MUST NOT play down a risk because it is inconvenient for the idea.',
            NO_CODE,
          ],
          stop: [
            "The product would hold health, payment, children's or government-identity data. Tell the user: this changes the cost of the idea and needs specialist advice.",
          ],
          done: [
            `§${F}/security.md§ exists, with the sections "Data handled", "Privacy and regulation", "Abuse cases", "Security requirements", none empty.`,
            'It contains at least one id of the form §AB-<number>§.',
          ],
          handoff:
            'The brief must carry the most serious abuse case and the privacy duties into "Risks". The audit checks it does.',
        }
      ),
      loop: {
        instructions:
          'Write security.md: the data the product would hold and how sensitive it is, the privacy and legal duties that brings, how it could be abused (numbered AB-1, ...), and the security the first version would need, related to the OWASP Top 10:2025 where one applies.',
        gates: [
          g.doc(
            'security',
            [
              'Data handled',
              'Privacy and regulation',
              'Abuse cases',
              'Security requirements',
            ],
            {ids: 'AB'}
          ),
        ],
      },
    },
    {
      id: 'brief',
      spec: fresh(
        `${use('brief phase')}: writing the one-page brief a person will decide from, with a clear recommendation.`,
        {
          title: 'Brief',
          purpose:
            'Write the one page a person will decide from. Everything in it comes from the earlier documents; nothing new is introduced here.',
          read: [
            `Read every document in §${F}/§: §idea.md§, §problem.md§, §research.md§, §solution.md§, §scope.md§, §risks.md§, §security.md§.`,
          ],
          write: `Exactly one file: §${F}/brief.md§. And one output: §recommendation§.`,
          template: `
# <Product name> — brief

## Summary
Three sentences: the problem, the product, the recommendation.

## Problem and users
From problem.md.

## What exists
From research.md: the main alternatives and the gap.

## Solution
The value proposition, from solution.md.

## First version
- F-1 …
- F-2 …
Success measures, from scope.md.

## Risks
The riskiest assumption, its test, and the result that would stop the idea, from risks.md.

## Open questions
What is still not known.

## Recommendation
go, no-go or more-research, and the reason in two sentences.
`,
          steps: [
            'Write each section from the document named under it. Shorten; do not add.',
            'List EVERY §F-§ id from §scope.md§ under "First version".',
            'Under "Risks", name EVERY §AB-§ abuse case from §security.md§ by its id, and the privacy duties.',
            'Write "Open questions": everything marked "Not known", "Not stated" or "not found" in the earlier documents.',
            'Decide the recommendation: §go§ if the gap is real and the riskiest assumption can be tested cheaply; §no-go§ if something already solves it or a stopping result is already met; §more-research§ if a question must be answered first.',
            'Call §output_set§ with key §recommendation§ and exactly one of §go§, §no-go§, §more-research§.',
            'Call §loop_advance§.',
          ],
          must: [
            'Keep it to one page.',
            'State the strongest reason AGAINST the idea as plainly as the reasons for it.',
            'Make the recommendation follow from the earlier documents.',
          ],
          mustNot: [
            'You MUST NOT introduce a fact, a number or a claim that is not in an earlier document.',
            'You MUST NOT recommend §go§ to be encouraging. §no-go§ and §more-research§ are useful answers.',
            'You MUST NOT hide an open question.',
            NO_CODE,
          ],
          stop: ['The earlier documents contradict each other.'],
          done: [
            `§${F}/brief.md§ exists, with the sections "Summary", "Problem and users", "What exists", "Solution", "First version", "Risks", "Open questions", "Recommendation", none empty.`,
            'Every §F-<number>§ id in §scope.md§ appears in §brief.md§.',
            'Every §AB-<number>§ id in §security.md§ appears in §brief.md§.',
            'The §recommendation§ output is §go§, §no-go§ or §more-research§.',
          ],
          handoff:
            'The audit checks the brief against the documents it summarizes. Then a person decides.',
        }
      ),
      loop: {
        instructions:
          'Write brief.md: the one page a person decides from, drawn only from the earlier documents, listing every feature of the first version (each F id), the riskiest assumption and its test, and the open questions. Set `recommendation` to go, no-go or more-research.',
        outputs: {
          recommendation: {
            enum: ['go', 'no-go', 'more-research'],
            description:
              "What the documents support. The decision itself is a human's.",
          },
        },
        gates: [
          g.doc('brief', [
            'Summary',
            'Problem and users',
            'What exists',
            'Solution',
            'First version',
            'Risks',
            'Open questions',
            'Recommendation',
          ]),
          g.trace('scope', 'F', ['brief']),
          g.trace('security', 'AB', ['brief']),
        ],
      },
    },
    {
      id: 'audit',
      spec: fresh(
        `${use('audit phase')}: checking that the brief is consistent with the documents behind it and that every claim has a source.`,
        {
          title: 'Audit',
          purpose:
            'Check that the brief says what the documents behind it say, and that claims have sources. In this phase you are an auditor, not an author.',
          read: [`Read every document in §${F}/§, in full, the brief last.`],
          write: `Exactly one file: §${F}/audit.md§. And one output: §audit_verdict§.`,
          template: `
# <Product name> — audit

## Consistency
| Check | Result |
| ----- | ------ |
| Every assumption (A) has a test in risks.md | yes |
| Every option (OPT) is answered in solution.md | yes |
| Every feature (F) is in the brief | yes |
| The recommendation follows from the documents | yes |

## Evidence check
Each claim in the brief that has no source in research.md or problem.md. "Every claim is sourced" if none.

## Findings
| ID | Severity | Where | Problem | Recommendation |
| -- | -------- | ----- | ------- | -------------- |

## Verdict
pass or fail, and the reason in one sentence.
`,
          steps: [
            'Fill in the "Consistency" table. Write "no" wherever a check fails, with what is missing.',
            'Take each factual claim in the brief and find its source in an earlier document. List the ones with none under "Evidence check".',
            'Open two of the addresses under "Sources" in §research.md§ and confirm they say what the research claims.',
            'Write one row in "Findings" per problem, numbered §R-1§, §R-2§, … If there are none, write "No findings" under the table.',
            'Give each a severity: §Critical§ (an unsourced claim the recommendation rests on; a contradiction), §Important§, §Minor§.',
            'Call §output_set§ with key §audit_verdict§: §pass§ if no Critical and no Important finding exists, otherwise §fail§.',
            'Call §loop_advance§.',
          ],
          must: [
            'Base the verdict only on the tables.',
            'Say where each finding is.',
          ],
          mustNot: [
            'You MUST NOT edit any other document. They are protected in this phase.',
            'You MUST NOT fix what you find. Report it.',
            'You MUST NOT invent a finding. No findings is a valid result.',
            'You MUST NOT set §pass§ while a Critical or Important finding is open.',
            NO_CODE,
          ],
          stop: [
            'A source in the research does not say what the research claims. Set §fail§ and tell the user which.',
          ],
          done: [
            `§${F}/audit.md§ exists, with the sections "Consistency", "Evidence check", "Findings", "Verdict", none empty.`,
            'No other document in the folder changed since the phase began.',
            'The §audit_verdict§ output is §pass§.',
          ],
          handoff:
            'looprig renders §report.md§. The person deciding reads §brief.md§ and §audit.md§.',
        }
      ),
      loop: {
        instructions:
          'Read-only: change no other document. Check the brief against the documents behind it: every assumption tested, every option answered, every feature listed, every claim sourced. Write audit.md and set `audit_verdict`.',
        protect: [
          'docs/products/*/idea.md',
          'docs/products/*/problem.md',
          'docs/products/*/research.md',
          'docs/products/*/solution.md',
          'docs/products/*/scope.md',
          'docs/products/*/risks.md',
          'docs/products/*/security.md',
          'docs/products/*/brief.md',
        ],
        artifacts: ['product-idea-report'],
        outputs: {
          audit_verdict: {
            enum: ['pass', 'fail'],
            description:
              'pass only if the brief is consistent and its claims are sourced.',
          },
        },
        gates: [
          g.doc('audit', [
            'Consistency',
            'Evidence check',
            'Findings',
            'Verdict',
          ]),
          g.equals('audit_verdict', 'pass'),
        ],
        onFail: {retry: 1, then: 'escalate'},
      },
    },
    {
      id: 'decision',
      spec: fresh(
        `${use('decision phase')}: handing a finished, audited product brief to a human for the go or no-go decision.`,
        {
          title: 'Decision',
          purpose:
            "The idea has been examined and written up. Whether to build it is a human's decision, not yours.",
          read: [`Read §${F}/brief.md§ and §${F}/audit.md§.`],
          write: 'Nothing. You write no file in this phase.',
          steps: [
            'Call §loop_advance§ exactly once. It will answer that the run is escalated and needs human approval. That is the expected answer.',
            'Tell the user, in this order: (a) the idea in one sentence; (b) your recommendation and the single strongest reason for it; (c) the strongest reason against it; (d) the first assumption to test, and how; (e) the files to read: §brief.md§ and §audit.md§, with their paths; (f) that they record a "go" by running §looprig approve§ in their own terminal, and a "no-go" by running §looprig abort§.',
            'End your turn.',
            'Only after the user says they have approved: call §loop_advance§ again to complete the run. Then tell them each feature in §scope.md§ can be started with §/looprig-feature§, in the order §scope.md§ gives.',
          ],
          must: [
            'State the case against the idea as clearly as the case for it.',
            'Keep the message short: it points at the brief, it does not repeat it.',
          ],
          mustNot: [
            'You MUST NOT approve the run, or try any way of approving it.',
            'You MUST NOT start a feature run, or any other run, yourself.',
            'You MUST NOT begin building anything.',
            `You MUST NOT edit §${F}/report.md§. An edited report fails its gate.`,
            'You MUST NOT call §loop_advance§ repeatedly while waiting.',
            NO_CODE,
          ],
          stop: [
            'Always. This phase ends with you stopping and the user deciding.',
          ],
          done: [
            `§${F}/report.md§ is rendered and unedited.`,
            'A human has approved this phase.',
          ],
          handoff:
            'After a "go", each §F-§ feature in §scope.md§ becomes its own feature run, started by the user.',
        }
      ),
      loop: {
        instructions:
          'The idea is written up and audited. Give the person deciding the recommendation, the strongest reason for and against, and the first assumption to test, pointing at brief.md. Then end your turn. Only a human decides: approval is a "go".',
        artifacts: ['product-idea-report'],
        gates: [
          {type: 'artifact', name: 'product-idea-report'},
          {type: 'approval'},
        ],
      },
    },
  ],
});
