/**
 * The guide's Terminology section, and the short glossary the viewer opens
 * from the top of every page. The glossary is the first table here, so the
 * two cannot say different things.
 */
import {table, text, topic, type DocSection} from '../model.js';

/**
 * The words the dashboard uses, each in a sentence, in the order a newcomer
 * meets them: [term, meaning].
 */
export const GLOSSARY: ReadonlyArray<readonly [term: string, meaning: string]> =
  [
    [
      'Workflow',
      'A way of doing one kind of job, written down once: a short list of phases, each with the checks that decide when it is finished. The project defines them.',
    ],
    [
      'Run',
      'One time a workflow was followed, for one goal. A run starts in the first phase and ends when the last one passes, or when it is stopped.',
    ],
    [
      'Phase',
      'One step of a workflow. The agent is told what to do in it, and cannot leave it until its checks pass.',
    ],
    [
      'Check',
      'Something that has to be true before a phase is finished: a command succeeds, a file exists, a person approves. looprig decides whether it is, not the agent. The engine calls a check a gate.',
    ],
    [
      'Evidence',
      'What the agent wrote down that it saw, so that a check can ask for it: the output of a test run, for instance.',
    ],
    [
      'Decision',
      'A question the agent put to itself and the answer it chose. A small one it settles alone; one that is hard to undo waits for a person.',
    ],
    [
      'The record',
      'Everything looprig wrote down as it happened, in order, each entry sealed to the one before so that none can be changed later. The engine calls it the ledger.',
    ],
  ];

export const TERMS: DocSection = {
  id: 'terms',
  title: 'Terminology',
  lead: 'Every word looprig uses, in a sentence. The dashboard speaks in ordinary words; the command line, the files and the agent’s tools use the engine’s.',
  topics: [
    topic(
      'terms-dashboard',
      'The words the dashboard uses',
      table(
        ['Word', 'Meaning'],
        ...GLOSSARY.map(([term, meaning]) => [`**${term}**`, meaning])
      )
    ),
    topic(
      'terms-engine',
      'The engine’s words',
      text(
        'These are the words in file names, commands, tool names and error messages.'
      ),
      table(
        ['Word', 'Meaning'],
        [
          '**Loop**',
          'A named sequence of phases, defined in a JSON file in `.looprig/loops/`. The dashboard calls it a workflow',
        ],
        [
          '**Phase**',
          'One step of a loop: instructions, exit gates, outputs to record, paths to protect',
        ],
        [
          '**Gate**',
          'A deterministic check that decides whether a phase may end. Pass or fail, plus a message written as a prompt for the agent. The dashboard calls it a check',
        ],
        [
          '**Run**',
          'One execution of a loop, for one goal. Its id looks like `r_mx0kibdq60f5e8`',
        ],
        ['**Goal**', 'What a run is for, in your words, given when it starts'],
        [
          '**Policy**',
          'What happens after gates are judged: advance, retry, go back to a phase, escalate to a person, or abort. A pure function of the results and the budgets',
        ],
        [
          '**Budget**',
          'The limits that stop a run going on forever: retries per phase, and gate evaluations per run',
        ],
        [
          '**Evidence**',
          'Something observed and recorded: a test run, a measurement. Each record has a kind, such as `test-run`',
        ],
        [
          '**Observed evidence**',
          'Evidence of a command looprig ran itself, with the exit code it saw. The rest is the agent’s word',
        ],
        [
          '**Output**',
          'A typed value a phase must record, such as a summary or a version. Routing reads these',
        ],
        [
          '**Decision**',
          'A recorded choice, with how reversible it is. Reversible ones apply; irreversible ones wait for a person',
        ],
        [
          '**Escalate**',
          'Hand a run to a person. The run waits until someone approves or aborts it',
        ],
        [
          '**Approval**',
          'A person letting a run or a decision go ahead, from their own terminal',
        ],
        [
          '**Protect** / **allow**',
          'Paths a phase must leave unchanged, and the only paths a phase may change',
        ],
        [
          '**Invariant**',
          'A protected path that holds in every phase of every loop, set for the project. No loop can relax it',
        ],
        [
          '**Break-glass**',
          'A person’s recorded permission to change an invariant file, for one run and a limited time',
        ],
        [
          '**Pin** / **repin**',
          'A run records the hash of everything that judges it. If one changes mid-run the run stops; `repin` is a person accepting the change for that run',
        ],
        [
          '**Orchestrator**',
          'Rules, in `.looprig/orchestrator.json`, that choose the next loop from recorded facts. It never asks a model',
        ],
        [
          '**Route**',
          'One of those rules: a condition, and the loop to go to when it holds',
        ],
        [
          '**Cursor**',
          'The one pointer to “where are we”: which run is current, or that the work is done or halted',
        ],
        [
          '**Epoch**',
          'One piece of work under the orchestrator. `looprig reset` begins a new one',
        ],
        [
          '**Artifact**',
          'A file rendered from the record by a template, such as a report. The same records give the same bytes',
        ],
        [
          '**Memory**',
          'A lesson kept for future sessions, in any harness: a fact, correction, decision, learning, preference or warning',
        ],
        [
          '**Ledger**',
          'The append-only record of every state change. Each event carries the hash of the one before',
        ],
        [
          '**Head**',
          'The hash of the newest ledger event. Kept somewhere safe, it proves later that the history is still the one you had',
        ],
        [
          '**Conformance**',
          'Nine numbered checks that the record backs what it claims',
        ]
      )
    ),
    topic(
      'terms-around',
      'What is around the engine',
      table(
        ['Word', 'Meaning'],
        [
          '**Harness**',
          'The program that runs the model and its tools: Claude Code, Codex CLI, Gemini CLI or OpenCode',
        ],
        [
          '**MCP server**',
          '`looprig-mcp`: how an agent in any harness reaches looprig, as a set of tools',
        ],
        [
          '**Hook**',
          'A point where the harness calls looprig by itself: when a session starts, before an edit, when the agent tries to stop',
        ],
        [
          '**Flow**',
          'A ready-made way of working that looprig ships: a loop, its gates, a skill per phase, start commands and a report template',
        ],
        [
          '**Skill**',
          'Instructions for one kind of task, in a `SKILL.md`. A phase can name the skill the agent should use',
        ],
        [
          '**Command**',
          'In a harness, a prompt you start with a slash, such as `/looprig-feature`. In a terminal, a `looprig` subcommand',
        ],
        [
          '**Sync**',
          'Writing the skills and commands kept in `.looprig/` out in each harness’s own layout',
        ],
        [
          '**Code map**',
          'An index of your source tree: where each name is defined and used, and which file imports which',
        ],
        [
          '**Application profile**',
          'What looprig derives about the application from its manifests: packages, entry points, build and test commands',
        ],
        [
          '**Context file**',
          '`CLAUDE.md`, `AGENTS.md` or `GEMINI.md`. looprig keeps a short block in each, between two markers',
        ],
        [
          '**Checkout**',
          'One working copy of a repository: the main one, or a git worktree. Each has its own record',
        ],
        ['**Application**', 'On the dashboard, a repository on your list'],
        [
          '**Sandbox**',
          'A Docker container that holds looprig and one repository, and nothing else of yours',
        ],
        [
          '**Hub**',
          'A small local server that hands agents’ messages to whoever is listening, after recording them',
        ],
        ['**Viewer**', 'The dashboard: the page `looprig view` opens']
      )
    ),
    topic(
      'terms-states',
      'How a run stands',
      table(
        ['The engine says', 'The dashboard says', 'Means'],
        ['`active`', 'Working', 'An agent can work on it now'],
        [
          '`paused`',
          'Paused',
          'Held by `looprig pause` until `looprig resume`',
        ],
        [
          '`escalated`',
          'Waiting on you',
          'Handed to a person: approve it or abort it',
        ],
        ['`completed`', 'Completed', 'Every gate of the last phase passed'],
        ['`failed`', 'Failed', 'Its policy ended it without completing'],
        ['`aborted`', 'Ended early', 'Ended by a person, or by `start --force`']
      ),
      text(
        'A run that is active, paused or escalated is **live**: a checkout has one live run at a time.'
      )
    ),
    topic(
      'terms-gates',
      'How a gate comes out',
      table(
        ['Outcome', 'Means', 'What happens'],
        [
          'Passed',
          'The check holds',
          'When every gate of the phase has passed, the run moves on',
        ],
        [
          'Failed',
          'The check does not hold, or the gate crashed or timed out',
          'The agent is told why and sent back; a retry is spent',
        ],
        [
          'Could not be judged',
          'The gate had nothing to judge with: a scanner is not installed, there is no git repository',
          'It still fails, but no retry is spent: the run goes straight to a person',
        ],
        [
          'Observed only',
          'The gate is in observe mode: evaluated and recorded, never blocking',
          'Nothing. It is how a new gate is tried before it is trusted',
        ]
      ),
      text(
        'A gate **fails closed**: nothing unevaluated ever counts as passed. A hook **fails open**: a broken hook never traps the agent.'
      )
    ),
    topic(
      'terms-decisions',
      'How a decision is settled',
      table(
        ['Term', 'Means'],
        ['**Two-way**', 'Easy to undo. It applies at once'],
        ['**One-way**', 'Hard to undo. It waits for a person'],
        [
          '`applied`',
          'Settled without a person: by the agent, or by the policy',
        ],
        [
          '`pending-approval`',
          'Waiting for you. `looprig approve <decision-id>` or `looprig reject <decision-id>`',
        ],
        ['`approved` / `rejected`', 'How a person settled it']
      )
    ),
    topic(
      'terms-files',
      'Where things live',
      table(
        ['Path', 'Holds'],
        ['`.looprig/loops/*.json`', 'The loops this project defines'],
        ['`.looprig/config.json`', 'The project’s policy and invariants'],
        [
          '`.looprig/orchestrator.json`',
          'The routes between loops, if you use them',
        ],
        [
          '`.looprig/gates/*.mjs`',
          'Custom gates: the only code among the definitions',
        ],
        ['`.looprig/artifacts/`', 'Artifact definitions and their templates'],
        [
          '`.looprig/skills/`, `.looprig/commands/`',
          'The one copy of each skill and command; `sync` writes them out per harness',
        ],
        [
          '`.looprig/schema/`',
          'JSON Schemas, so your editor can check definition files',
        ],
        [
          '`.looprig/state/looprig.db`',
          'The record: one SQLite file. Kept out of git',
        ],
        [
          '`.looprig/reports/`',
          'Reports rendered from the record. Never edit one',
        ],
        ['`.looprig/approvers.json`', 'Whose signature counts on an approval'],
        ['`.looprig/sandbox.json`', 'Says the record is kept in the sandbox'],
        [
          '`.looprig/sync.lock.json`',
          'What `sync` wrote, so it can tell its files from yours',
        ],
        [
          '`agents.toml`',
          'The harnesses in use, and commands to install; shared with dotagents',
        ],
        [
          '`docs/<area>/<slug>/`',
          'The documents one run of a flow writes, such as `docs/features/csv-export/`',
        ],
        [
          '`~/.looprig/bin/`',
          'Launchers for `looprig` and `looprig-mcp`, written by `looprig install`',
        ],
        ['`~/.looprig/keys/`', 'Your signing key'],
        [
          '`~/.looprig/applications.json`',
          'Your list of applications for the dashboard',
        ]
      )
    ),
  ],
};
