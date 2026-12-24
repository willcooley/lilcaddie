import {bullets, code, table, text, topic, type DocSection} from '../model.js';

export const FAQ: DocSection = {
  id: 'faq',
  title: 'Common questions',
  lead: 'The questions people ask first, answered plainly, with what is not built or not tested said as such.',
  topics: [
    topic(
      'faq-what',
      'What is lilcaddie, in a sentence?',
      text(
        'lilcaddie is the control plane for coding agents: it holds the loop an agent works in (the phases, the checks that decide when each is finished, what happens when they fail, and a full record) in one file outside the agent harness, so the work is judged by something other than the agent and continues across sessions and tools.'
      )
    ),
    topic(
      'faq-harness',
      'Does it replace my harness, or run the model?',
      text(
        'No. Claude Code, Codex CLI, Gemini CLI, OpenCode or Copilot CLI still runs the model and its tools. lilcaddie plugs into the harness through MCP tools, hooks, skills and commands, and decides what happens around the agent’s own loop. lilcaddie makes no model calls of its own; the exceptions are the `teach` flow, which runs the model commands you give it, and the `tune` flow, which starts the agent command you give it.'
      )
    ),
    topic(
      'faq-ralph',
      'How is this different from a Ralph loop?',
      text(
        'A Ralph loop keeps one agent on one task by feeding it the same prompt again and again; it ends when a person stops it, or when the agent prints an agreed phrase. lilcaddie leaves the agent in its harness and holds it to something outside itself:'
      ),
      table(
        ['', 'Ralph loop', 'lilcaddie'],
        [
          'What repeats',
          'One prompt, for the whole job',
          'A named sequence of phases, each with its own instructions',
        ],
        [
          'When a pass ends',
          'The agent exits, or prints the completion phrase',
          'Every gate of the phase passes. lilcaddie runs the checks itself',
        ],
        [
          'Where the work is kept',
          'The session, and files the agent can rewrite',
          'One SQLite file outside the harness, with a hash-chained ledger',
        ],
        [
          'How long it runs',
          'Until stopped, or an iteration cap',
          'A policy: retry, go back, escalate to a person, or abort',
        ]
      ),
      text(
        'The two combine: a Ralph loop can be what keeps a harness turning, and lilcaddie what it is held to while it turns.'
      )
    ),
    topic(
      'faq-platforms',
      'Which harnesses and systems does it work with?',
      table(
        ['Thing', 'State'],
        [
          'Claude Code',
          'MCP tools driven by a model; every hook has run, in short sessions',
        ],
        [
          'Codex CLI, Gemini CLI, OpenCode, Copilot CLI',
          'Built from each vendor’s documentation; **not tried** in those harnesses',
        ],
        ['Windows 11', 'Where everything has been tested'],
        [
          'macOS, Linux',
          'The test suite runs on Linux in CI. **Nobody has used it there**: no harness, no sandbox, and macOS not at all',
        ],
        [
          'The sandbox',
          'lilcaddie’s server and record in it have been used by Claude Code, and Claude Code has worked inside it; **no other harness has**',
        ],
        [
          'The driver (`lilcaddie run`)',
          'Built, for the sandbox only. It has driven Claude Code through two small loops in a real container; **no other harness has been driven by it**',
        ],
        [
          'Published packages',
          'On npm: the CLI as `lilcaddie`, from 0.1.0, and the MCP server on its own as `@lilcaddie/mcp`, from 0.1.1',
        ]
      )
    ),
    topic(
      'faq-data',
      'Where is my data kept, and does anything leave my machine?',
      text(
        'Everything lilcaddie records is in one SQLite file in the repository, `.lilcaddie/state/lilcaddie.db`, or in a Docker volume on your machine if you use the sandbox. lilcaddie sends it nowhere unless you ask. The dashboard listens on `127.0.0.1` unless started with `--listen`, shows the record only to a page opened from the address it printed, and acts only through its own buttons. What looks like a secret is [taken out](#security-secrets) before anything is written.'
      ),
      text(
        'What does use the network is what you ask for: `lilcaddie commands install` uses your `git` to fetch commands, the security scanners download their rules and databases, and your harness talks to its model as it always does. `lilcaddie pr evidence --post` puts a run’s gate evidence on its pull request and `lilcaddie ci --status` sets a commit status, both through your own `gh`; the `pr-ready` gate reads the pull request through `gh`; and notices and the heartbeat go to the addresses in your `notify.json`.'
      )
    ),
    topic(
      'faq-commit',
      'What should I commit to git?',
      table(
        ['Path', 'Commit?'],
        [
          '`.lilcaddie/loops`, `config.json`, `orchestrator.json`, `gates`, `artifacts`, `skills`, `commands`, `schema`, `standards`',
          'Yes. They are the project’s definitions',
        ],
        [
          '`.lilcaddie/sync.lock.json` and the files `sync` wrote into `.claude/`, `.agents/` and so on',
          'Yes, so a clone works without running anything',
        ],
        [
          '`.lilcaddie/approvers.json`',
          'Yes. A new approver should arrive as a reviewable change',
        ],
        [
          '`.lilcaddie/state/`',
          'No. `lilcaddie init` writes a `.gitignore` that keeps it out',
        ],
        [
          'Settings `setup --project` wrote (`.mcp.json`, hook settings)',
          'Review first: they name lilcaddie by its full path on your machine',
        ]
      )
    ),
    topic(
      'faq-exit-2',
      'Why did `lilcaddie advance` exit with code 2?',
      text(
        'Code 2 means “not yet”, not an error: the phase’s gates did not all pass, so the run did not move. The output names each failing gate and says what to do. Fix that and advance again. `lilcaddie check` evaluates the gates without moving the run.'
      )
    ),
    topic(
      'faq-stuck',
      'The agent keeps being sent back. Will it loop forever?',
      text(
        'No. Every loop has budgets. By default a phase may fail its gates 3 times and be retried; the fourth failure hands the run to a person. A run also stops after 30 gate evaluations, counted from its start or from the last time you approved it. A gate that could not be judged at all, because a tool is missing, skips the retries and goes straight to you.'
      ),
      text('To step in sooner:'),
      code(
        'sh',
        [
          'lilcaddie status    # which gate fails, and its message',
          'lilcaddie pause     # hold the run while you look',
          'lilcaddie abort     # or end it',
        ].join('\n')
      )
    ),
    topic(
      'faq-waiting',
      'A run says “Waiting on you”. What do I do?',
      text(
        'Open it on the dashboard, or run `lilcaddie status`: it says why. Then either let it continue with `lilcaddie approve` or end it with `lilcaddie abort`. If what waits is a decision the agent raised, `lilcaddie approve <decision-id>` or `lilcaddie reject <decision-id>` settles it. See [Approve, reject or end a waiting run](#howto-approve).'
      )
    ),
    topic(
      'faq-self-approve',
      'Can the agent approve its own work?',
      text(
        'It is built not to. There is no agent tool for approving anything, and `approve`, `reject`, `break-glass`, `repin` and the rule-pack sign-offs refuse to run inside an agent process. `lilcaddie conformance` checks afterwards that none of them was recorded by an agent.'
      ),
      text(
        'That refusal is a guardrail, not authentication: an agent with a shell runs as you. To make an approval prove a person was there, sign with a key that has a passphrase; see [Check the record is what happened](#howto-verify).'
      )
    ),
    topic(
      'faq-dashboard-act',
      'Can I approve or start things from the dashboard?',
      text(
        'Four things, when you started the dashboard yourself at a terminal: approve a run or a decision, reject a decision, end a run, and agree to run a repository’s definitions. Each has a button beside its command, and asks before it acts. The Sandbox page has two more: stop sandbox containers, and clear what the sandbox left in Docker. Everything else, starting a run included, is a command the page shows with a Copy button, for you to run in a terminal. See [Buttons on the dashboard](#security-buttons) for what a button proves and when there are none.'
      )
    ),
    topic(
      'faq-dashboard-empty',
      'Why are Prompts or Token use empty on the dashboard?',
      text(
        'Both are recorded by lilcaddie’s hooks, so a run made without hooks shows neither. Token counts are read for Claude Code only, and the Token use page is listed once there is a reading. `lilcaddie doctor` says whether hooks are installed.'
      )
    ),
    topic(
      'faq-disconnected',
      'The dashboard says “Disconnected”.',
      text(
        'The page has lost the program that serves it, usually because the terminal running `lilcaddie view` was closed. Start `lilcaddie view` again and reload.'
      )
    ),
    topic(
      'faq-not-found',
      '`lilcaddie` is not recognised as a command.',
      text(
        'Install it with `npm install -g lilcaddie`, which puts it on your `PATH`, and open a new terminal. From a clone, building does not put it there: run `node /path/to/lilcaddie/apps/cli/dist/lilcaddie.js install --add-to-path`, which writes launchers to `~/.lilcaddie/bin` and puts that folder on your own `PATH`, or define a shell alias. See [Install it for yourself](#setup-path).'
      )
    ),
    topic(
      'faq-hooks',
      'Do I need the hooks?',
      text(
        'No, but they are what makes the rules hold without the agent’s cooperation. MCP tools rely on the agent choosing to call them. With hooks, the harness calls lilcaddie itself:'
      ),
      bullets(
        'the status is given when a session starts',
        'the agent is sent back if it tries to stop while gates fail',
        'an edit to a protected file is refused before it happens',
        'a command a gate wants observed is sent through `lilcaddie observe`',
        'each prompt is recorded, and a search for a name is answered from the code map'
      ),
      text(
        'Each hook call starts a process and takes about 120 ms. Hooks always exit 0 and fail open: a broken hook never traps the agent. The one exception: where a link keeps the project from loading, or the guard fails in a project that loads, a file write and a git command that throws changes away are refused, unless the guard only watches (monitor mode). Where a definition is merely broken, such as a loop file that is not valid JSON, nothing is guarded until it is mended. With the record in the sandbox, and no such link, nothing is guarded either while the sandbox does not start, or while you have not agreed to the definitions as they are now. In any project, nothing is guarded while its `.lilcaddie/sandbox.json` is broken, with such a link or without.'
      )
    ),
    topic(
      'faq-git',
      'Does my project have to be a git repository?',
      text(
        'No, but three things need one: `allow` (the only paths a phase may change), the freshness of observed evidence (“nothing was edited since”), and the dashboard’s view of checkouts. Without git, a gate that needs it cannot be judged, which fails and goes to a person.'
      )
    ),
    topic(
      'faq-edit-loop',
      'I edited a loop file and the run stopped. Why?',
      text(
        'A run is held to the rules it started under, because the shortest way past a failing gate would otherwise be to edit the gate. Put the file back and the run continues. If the change to a loop is meant, abort the run and start another; a change to the policy, an invariant, a custom gate or a [meaning file](#terms-engine) can instead be accepted for that run by a person with `lilcaddie repin`. See [Continue a run that stopped because its rules changed](#howto-drift).'
      )
    ),
    topic(
      'faq-scanner',
      'A security gate failed because a scanner is not installed.',
      text(
        'A missing scanner is never taken as “no findings”: the gate fails and the run goes to a person. Install the tool it names, or choose to do without it when you install the flow. See [Set up, change or do without the security scanners](#howto-scanners).'
      )
    ),
    topic(
      'faq-secure',
      'Does lilcaddie make an agent safe to run?',
      text(
        'No, and it does not claim to. lilcaddie takes measures around an agent’s work: gates it runs itself, rules about files, a hash-chained record, human-only commands and an optional Docker sandbox. They are made with best effort and each has limits, which [Security and sandboxes](#security-model) lists. Nothing is perfect: lilcaddie does not promise that an agent is prevented from doing anything, or that your code, keys or machine are secure. Read what an agent wrote before you run it.'
      )
    ),
    topic(
      'faq-tamper',
      'Is the record tamper-proof?',
      text(
        'No. It is built to show an edit, not to prevent one. Each event carries the hash of the one before, so an edit breaks the chain and `lilcaddie ledger verify` reports it. Someone who can write the file could rebuild the whole chain, which is why you keep a head hash somewhere the store’s writers cannot reach and check it with `--expect-head`. The sandbox adds distance by keeping the file where the agent has no path to it.'
      )
    ),
    topic(
      'faq-new-work',
      'How do I start over, or begin the next piece of work?',
      table(
        ['Situation', 'Do'],
        [
          'A run is live and you want a different one',
          '`lilcaddie start <loop> --goal "…" --force`, which aborts the live run first',
        ],
        ['A run finished', 'Start the next one. Nothing has to be cleared'],
        [
          'The orchestrator says done or halted',
          '`lilcaddie reset --goal "…"` begins a new piece of work',
        ],
        [
          'You want an empty record',
          'The record is `.lilcaddie/state/lilcaddie.db`. Deleting it deletes the history, and cannot be undone',
        ]
      )
    ),
    topic(
      'faq-own-loop',
      'Do I have to use the shipped flows?',
      text(
        'No. A loop is a JSON file you can write in a few minutes. Start from [Custom loop examples](#examples), from `lilcaddie flow new <name>`, or from `/lilcaddie-create` in your harness, which asks what the stages of your work are and what must be true to leave each one.'
      )
    ),
    topic(
      'faq-licence',
      'What does it cost, and what is the licence?',
      text(
        'lilcaddie costs nothing. It is open source, released under the MIT License. Anyone may use it, change it, share it and sell it, at work included, as long as the licence terms and the copyright notice go with any copy.'
      )
    ),
    topic(
      'faq-help',
      'Where do I get help?',
      code(
        'sh',
        [
          'lilcaddie ask "<your question>"   # searches this guide',
          'lilcaddie doctor                  # checks the setup, and says what to fix',
          'lilcaddie <command> --help        # one command’s usage',
        ].join('\n')
      ),
      text('In a harness, `/lilcaddie-help <question>` does the first for you.')
    ),
  ],
};
