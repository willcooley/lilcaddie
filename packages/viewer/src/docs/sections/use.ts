import {
  bullets,
  code,
  note,
  steps,
  table,
  text,
  topic,
  type DocSection,
} from '../model.js';

export const USE: DocSection = {
  id: 'use',
  title: 'How to use it',
  lead: 'What lilcaddie does while an agent works, a first run, a loop run by hand, the same thing with an agent, and how to read the dashboard.',
  topics: [
    topic(
      'use-idea',
      'The idea in one minute',
      text(
        'An agent harness runs a loop: prompt, act, stop. lilcaddie decides what happens around that loop: what the agent is told on entry, what must be true before it may stop, what happens when it is not, and what comes next.'
      ),
      steps(
        '**A workflow is written down once**, as a short list of phases. Each phase has instructions and the checks that decide when it is finished. lilcaddie calls a workflow a loop and a check a gate.',
        '**You start a run** of it, with a goal.',
        '**The agent does the current phase** and records what it saw.',
        '**The agent asks to advance.** lilcaddie runs the checks itself. If they pass, the run moves on. If they fail, the agent is told what is wrong and sent back.',
        '**A person decides what only a person may.** A run that keeps failing, or reaches an approval, waits for you.'
      ),
      text(
        'Everything is kept in one SQLite file outside the harness, so the work survives a session and can continue in another tool. lilcaddie, not the agent, decides whether a phase is finished.'
      )
    ),
    topic(
      'use-first-run',
      'Your first run',
      text(
        'Once the repository is set up and you have run `lilcaddie trust`, say what you want changed. You do not name a flow:'
      ),
      code(
        'sh',
        'lilcaddie start --goal "Emails with a plus sign cannot log in"'
      ),
      text('With no loop named, `start` begins `quick` and says so:'),
      code(
        'text',
        'No loop was named: starting `quick`, the short flow for a small change. For larger work, name the loop: lilcaddie start <loop>'
      ),
      text(
        'Then open the repository in your harness and run `/lilcaddie-next`. The agent does each phase and asks lilcaddie to advance. You can also start from the harness, with `/lilcaddie-quick <the change>`. The last phase waits for `lilcaddie approve`, which only you can type.'
      ),
      text(
        '`quick` is for a change of at most ten files. When the work is larger, name the flow that fits it:'
      ),
      table(
        ['The change', 'Start it with'],
        ['At most ten files', '`lilcaddie start --goal "<what to change>"`'],
        ['At most 25 files', '`lilcaddie start task --goal "<the change>"`'],
        [
          'Larger, or with a dependency, a migration, a deployment or a secret in it',
          '`lilcaddie start feature --goal "<your idea>"`',
        ]
      ),
      text(
        '`task` is not installed by `init` or `setup`: `lilcaddie flow install task` adds it. [Pick a ready-made flow](#use-flows) says what each of the three does.'
      ),
      text(
        'Where the project has no `quick` loop, as in one set up before `init` installed it, `start` with no loop named refuses. It says how to install `quick`, or to name one of the project’s loops. `setup`, run in such a project, prints the command that installs `quick` before the step that starts with a goal. A bare `lilcaddie start`, with neither a loop nor `--goal`, is refused as a usage error and starts nothing.'
      )
    ),
    topic(
      'use-first-loop',
      'Your first loop, by hand',
      text(
        'To see how a gate judges a phase, run the example loop by hand. If you ran `lilcaddie setup`, you already have it. Otherwise create it:'
      ),
      code('sh', 'lilcaddie init'),
      text(
        'That writes `.lilcaddie/loops/example.json`: one phase, finished when evidence of kind `done` has been recorded. lilcaddie runs nothing a repository defines until you have agreed to it, so say so once, then start a run and ask to advance:'
      ),
      code(
        'sh',
        [
          'lilcaddie trust   # lists what lilcaddie would run; see Security',
          'lilcaddie start example --goal "Try lilcaddie"',
          'lilcaddie advance',
        ].join('\n')
      ),
      text(
        'Nothing has been recorded, so lilcaddie answers “not yet” and exits with code 2:'
      ),
      code(
        'text',
        [
          'retry: Gates failed (attempt 1 of 4).',
          '✗ evidence:done — Found 0 "done" evidence record(s) in this phase; 1 required. ...',
        ].join('\n')
      ),
      text('Record the evidence and advance again:'),
      code(
        'sh',
        [
          'lilcaddie evidence add done "Ran the example by hand"',
          'lilcaddie advance',
        ].join('\n')
      ),
      code('text', 'completed: All exit gates of the final phase passed.'),
      text(
        'The run rendered a report at `.lilcaddie/reports/<run-id>.md`, and everything that happened is in the record:'
      ),
      code(
        'sh',
        ['lilcaddie ledger query', 'lilcaddie ledger verify'].join('\n')
      ),
      text(
        'That is the whole model. An agent does the same thing through tools instead of a terminal.'
      )
    ),
    topic(
      'use-agent',
      'Working with an agent',
      text(
        'After `lilcaddie setup`, open your harness in the repository and start work with a command. Each of these starts a run of a ready-made flow:'
      ),
      code(
        'text',
        [
          '/lilcaddie-quick Emails with a plus sign cannot log in',
          '/lilcaddie-feature Export the orders table as CSV',
          '/lilcaddie-bug Login fails for emails with a plus sign',
        ].join('\n'),
        'In the harness'
      ),
      text('From then on the agent works the same way every session:'),
      steps(
        'It calls `loop_status` first. The answer says which phase the run is in, what to do now, the checks that must pass, and what earlier sessions learned.',
        'It does the phase, recording evidence (`evidence_add`, `evidence_observe`) and the values the phase asks for (`output_set`).',
        'It calls `loop_advance`. lilcaddie runs the checks and answers with the new status: the next phase, or why this one is not done.'
      ),
      table(
        ['Command in the harness', 'Does'],
        [
          '`/lilcaddie-next`',
          'Continues the current run: do the phase and advance',
        ],
        ['`/lilcaddie-status`', 'Shows where the run stands, changing nothing'],
        [
          '`/lilcaddie-audit`',
          'Looks for gaps and contradictions in the run, changing nothing',
        ],
        ['`/lilcaddie-create`', 'Helps you write a loop of your own'],
        [
          '`/lilcaddie-visual <screen>`',
          'Reviews a screen from screenshots, with or without a run',
        ],
        ['`/lilcaddie-view`', 'Opens the dashboard in your browser, read-only'],
        ['`/lilcaddie-brief`', 'Catches you up in a few lines'],
        ['`/lilcaddie-report`', 'Says what happened over the last day'],
        ['`/lilcaddie-doctor`', 'Checks the repository is set up to work'],
        [
          '`/lilcaddie-help <question>`',
          'Answers a question about using lilcaddie, from this guide',
        ]
      ),
      text(
        'With hooks installed, the harness calls lilcaddie by itself: the status is given when a session starts, the agent is sent back if it tries to stop while checks fail, and an edit to a protected file is refused before it happens. Without hooks, all of that depends on the agent choosing to ask.'
      ),
      note(
        'Close the session, open another harness, and the work continues: the next session’s first `loop_status` reads the same record.'
      )
    ),
    topic(
      'use-flows',
      'Pick a ready-made flow',
      text(
        'A flow is a ready-made way of working: a loop, the checks that judge each phase, one skill per phase telling the agent exactly what to do, the commands that start it, and a report template. lilcaddie ships eighteen. `setup` installs `quick`, `feature` and `onboard`. Install the others when you want them:'
      ),
      code(
        'sh',
        [
          'lilcaddie flow list',
          'lilcaddie flow install bug --set test_command="pnpm test"',
        ].join('\n')
      ),
      table(
        ['Flow', 'Start it with', 'For'],
        [
          '`quick`',
          '`/lilcaddie-quick <the change>`',
          'A small change of at most ten files: a one-page plan, the change and its tests, the scanners, approval. A gate counts the files changed since the run began and stops the run for you when there are more, or when one is a dependency, migration, deployment or secret file',
        ],
        [
          '`task`',
          '`/lilcaddie-task <the change>`',
          'A change too large for `quick` that does not need `feature`, of at most 25 files: a spec, a plan, the tests written first, the build, a code review by a separate session, the scanners and the integration tests, approval. The same gate counts the files and refuses the same kinds of file. Once a person has set a risk profile, it is also [held to published rules](#standards-phases)',
        ],
        [
          '`feature`',
          '`/lilcaddie-feature <idea>`',
          'Building something new, from an idea to a shipping approval. No limit on its size. Once a person has set a risk profile, it is also [held to published rules and architecture patterns](#standards-phases)',
        ],
        [
          '`bug`',
          '`/lilcaddie-bug <what is wrong>`',
          'Fixing something broken, starting from a failing test',
        ],
        [
          '`incident`',
          '`/lilcaddie-incident <what is broken>`',
          'An outage, or a failure nobody can explain yet: contain it, test more than one explanation, fix the cause, write the postmortem',
        ],
        [
          '`migration`',
          '`/lilcaddie-migrate`',
          'Moving to another library, framework or version, behaviour unchanged',
        ],
        [
          '`tech-debt`',
          '`/lilcaddie-tech-debt`',
          'Restructuring code, behaviour unchanged',
        ],
        [
          '`product-idea`',
          '`/lilcaddie-product-idea`',
          'Deciding whether an idea is worth building',
        ],
        [
          '`security`',
          '`/lilcaddie-security`',
          'Assessing a codebase by OWASP standards',
        ],
        [
          '`onboard`',
          '`/lilcaddie-onboard`',
          'Recording what the application is, for every later session',
        ],
        [
          '`teach`',
          '`/lilcaddie-teach <file>`',
          'Making a cheaper model follow an instruction file as well as a stronger one',
        ],
        [
          '`tune`',
          '`/lilcaddie-tune <the text>`',
          'Making a loop’s instructions or a skill better, one measured change at a time',
        ],
        [
          '`perf`',
          '`/lilcaddie-perf <the function>`',
          'Making one algorithm faster: a reference it is checked against, worst cases, and timings lilcaddie runs itself against the original',
        ],
        [
          '`spike`',
          '`/lilcaddie-spike <the work>`',
          'Finding out whether new work can be done before building it: questions, experiments with real output, what it would touch, and findings with a verdict. It changes no application code',
        ],
        [
          '`testing`',
          '`/lilcaddie-testing <the tests>`',
          'Making a test suite worth trusting: flaky tests found by repeated runs and fixed at the cause, the testing pyramid and Arrange, Act, Assert, tests from real-world scenarios, and an adversarial review that breaks the code on purpose. A defect it finds is handed to you, not fixed',
        ],
        [
          '`pr-sync`',
          '`/lilcaddie-pr-sync [<number>]`',
          'A pull request with review comments, conflicts or both: the base merged in and each conflict resolved, each comment investigated and fixed or answered. Nothing is pushed or posted until you approve',
        ],
        [
          '`agent-instructions`',
          '`/lilcaddie-agent-instructions <the project>`',
          'Writing or refining the instructions coding agents work from: the project surveyed, official sources for the versions it uses, rules and decision trees you approve, then `AGENTS.md`, conventions and templates, audited against those rules. It changes no source code',
        ],
        [
          '`bind`',
          '`/lilcaddie-bind <the framework>`',
          'Binding the rule packs to your framework: what each concept is in it, a check for each proven on good and bad samples, and the adapter. You approve the binding exactly as it stands',
        ]
      ),
      text(
        'The first three are sized to the change. `lilcaddie start --goal "<what to change>"`, with no flow named, starts `quick`. `task` and `feature` are started by name, and `task` is installed with `lilcaddie flow install task`. lilcaddie does not move a run from one flow to a larger one: when a change outgrows its flow the gate stops the run, and you end that run and start the larger flow. `task` is built and tested, and has not been run by a model.'
      ),
      text(
        'From a terminal, any of them starts by name with `lilcaddie start <flow> --goal "<what you want>"`. Every run writes its documents into its own folder, `docs/<area>/<slug>/`, and every flow ends with an approval only a person can give.'
      )
    ),
    topic(
      'use-waiting',
      'When a run waits on you',
      text('A run waits for a person in three cases:'),
      bullets(
        '**Its checks kept failing.** By default a phase may fail 3 times and be retried; the fourth failure hands the run to you.',
        '**A phase asks for approval**, as the last phase of every shipped flow does.',
        '**The agent recorded a decision that is hard to undo.** It waits until you approve or reject it.'
      ),
      text(
        'The dashboard lists these under “Waiting on you”, each with the command that settles it. In a terminal:'
      ),
      code(
        'sh',
        [
          'lilcaddie status                       # what is waiting, and why',
          'lilcaddie approve                      # let the run continue',
          'lilcaddie reject <decision-id>         # refuse a pending decision',
          'lilcaddie abort --reason "Not needed"  # end the run',
        ].join('\n')
      ),
      text(
        'Three kinds of request wait there too: a memory an agent asked to have retired, a waiver an agent recorded that you have not confirmed, and lessons lilcaddie drafted from check results. Of these, only a waiver holds up a run. `lilcaddie brief` lists them all.'
      ),
      note(
        '`approve`, `reject`, `break-glass` and `repin` refuse to run inside an agent process. There is deliberately no agent tool for approving anything.'
      )
    ),
    topic(
      'use-dashboard',
      'Reading the dashboard',
      text(
        '`lilcaddie view` opens it. It is laid out like the editor it sits beside: a column down the left with the repository and branch, five areas (Now, Work, Runs, Workflows, Record) and the runs working now by name, and the pages of an area as tabs above it. It is read at three widths, each a click from the next: every application on your list, the checkouts of one repository, and one run told from start to finish.'
      ),
      table(
        ['Page', 'Answers'],
        [
          '**Work › All applications**',
          'How does work stand in every repository on my list?',
        ],
        [
          '**Work › This repository**',
          'What is each checkout (git worktree) of this repository doing, on which branch?',
        ],
        [
          '**Work › Architecture**',
          'What is the application made of, which part depends on which, what could be better, and which of the project’s own rules hold? Open a part to see what is inside it. The rules are checked by `lilcaddie map check`, which waits for `lilcaddie trust`: an agreement you gave before lilcaddie had that check covers the loops and gates only, so give it once more',
        ],
        [
          '**Now**',
          'Does anything need me, what is working now, what is going in my other checkouts and applications, and how did the latest runs end? At the top, how much of your subscription is used and left, as a burn-down of each 5-hour and weekly limit a harness reports: Claude Code’s once `lilcaddie statusline install` has made lilcaddie its status line, and Codex’s from its session files; then the tokens Claude Code, Codex and Gemini CLI have used over the last 24 hours or 7 days, counted from the session files each keeps on this machine. Only Claude Code’s have been read on a real machine',
        ],
        [
          '**Runs**',
          'Every run, sortable and searchable. Open one to read it start to finish. Its page lists the documents the run wrote (the reports lilcaddie rendered and the files in the run’s folder, such as the spec and the plan) and opens each to be read there. Where the run wrote a system design (`design.md`, which the feature flow writes), the page shows it near the top with its diagrams drawn. Its page draws what the run reached for as a network that lights up: the agent in the middle, its tools around it, and beyond them the files of your code map, gathered by where they are in the repository and joined by their imports. Each call the hooks recorded travels as a pulse from the agent through the tool to what it reached; a working run plays each call as it happens, and “Play it back” replays a finished one from its first call, in half a minute at most. “Hold it still” stops the movement. A call that failed travels in red. It shows what the agent asked its tools for, not what a model computed, and a harness with no hooks installed shows only lilcaddie’s own tools',
        ],
        [
          '**Work › Who is working**',
          'Which sessions were heard from in the last day, across my applications?',
        ],
        [
          '**Work › Sandbox**',
          'Which sandbox containers are there, and what did the sandbox leave in Docker?',
        ],
        [
          '**Runs › Teaching**',
          'How a student model is scoring against a teacher, measurement by measurement. The tab appears once a run has taught',
        ],
        [
          '**Runs › Agents**',
          'What agents said to each other, and which tasks were handed over. The tab appears once an agent has spoken',
        ],
        [
          '**Workflows**',
          'What the project defines: each workflow’s phases and what each one checks',
        ],
        [
          '**Decisions**',
          'Every question an agent raised, and how it was settled',
        ],
        ['**Prompts**', 'What people typed into a harness'],
        [
          '**Activity**',
          'What happened, as sentences, each opening to exactly what was recorded',
        ],
        [
          '**Token use**',
          'Tokens used, in total and by workflow and run. Listed once there is a reading',
        ],
        ['**The last day**', 'What happened over the last day, as one page'],
        ['**Docs**', 'This guide']
      ),
      text(
        'The dashboard uses ordinary words and keeps lilcaddie’s own terms a hover or a click away: a run that is `escalated` reads “Waiting on you”. **What the words mean**, at the top of every page, opens a short glossary; [Terminology](#terms) has the full list.'
      ),
      text(
        'Keep at most five tabs of one dashboard open in a browser. Each holds a connection for as long as it is open, and browsers allow six to one address: with six tabs open, a page waits for its answer until you close one.'
      ),
      table(
        ['Key', 'Does'],
        [
          '`Ctrl K` / `⌘K`',
          'Opens the palette: type to jump to any workflow or run',
        ],
        [
          '`G` then a letter',
          'Goes to a page. Hover over a page’s name to see its letter',
        ],
        ['`/`', 'Focuses the search, on the Workflows page'],
        ['`J` `K`', 'Moves down and up the workflows'],
        ['`Esc`', 'Closes what is open']
      ),
      note(
        'Wherever a page asks you to do something, it gives the command as a terminal line with a Copy button. In a dashboard you started yourself at a terminal, four of them also have a button that does the same thing after asking you: approve, reject, end a run, and agree to definitions. The Sandbox page has two more: stop sandbox containers, and clear what the sandbox left in Docker. Starting a run stays at the command line. The dashboard listens on `127.0.0.1` unless started with `--listen`. See [Buttons on the dashboard](#security-buttons).'
      )
    ),
    topic(
      'use-finished',
      'When a run ends',
      table(
        ['It ended as', 'Means', 'What next'],
        [
          'Completed',
          'Every check of the last phase passed',
          'Read its report; start the next piece of work',
        ],
        [
          'Ended early',
          'A person or `start --force` aborted it',
          'Start another run when you are ready',
        ],
        [
          'Failed',
          'Its policy said to stop instead of handing it to a person',
          'Read why on the run’s page, then start another',
        ]
      ),
      text(
        'With an orchestrator, `lilcaddie route` chooses the next loop from what was recorded; see [Chain loops together](#howto-route). After the orchestrator says the work is done or halts, `lilcaddie reset` begins a new piece of work.'
      )
    ),
  ],
};
