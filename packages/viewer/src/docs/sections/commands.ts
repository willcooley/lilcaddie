/**
 * The guide's Commands section: every `looprig` command, the commands a
 * harness gets, and the agent's tools.
 *
 * A test in apps/cli holds this to the command line: every command
 * `looprig help` lists has a row here, and every row names a real command.
 */
import {code, note, table, text, topic, type DocSection} from '../model.js';

export const COMMANDS: DocSection = {
  id: 'commands',
  title: 'Commands',
  lead: 'Every command, grouped by what you are trying to do. `looprig <command> --help` shows a command’s full usage.',
  topics: [
    topic(
      'commands-start',
      'The seven to know first',
      table(
        ['Command', 'Does'],
        ['`looprig setup`', 'Sets this repository up'],
        ['`looprig doctor`', 'Checks it is set up to work'],
        ['`looprig start <loop> --goal "…"`', 'Starts a piece of work'],
        ['`looprig status`', 'Where it stands, and what to do now'],
        ['`looprig advance`', 'Asks looprig to judge the phase and move on'],
        ['`looprig view`', 'Opens the dashboard'],
        ['`looprig ask "<question>"`', 'How to do something with looprig']
      ),
      text(
        'Exit codes are the same everywhere: `0` ok, `1` error, `2` “not yet” (gates failing, or a verification that did not hold).'
      )
    ),
    topic(
      'commands-setup',
      'Install, set up, keep working',
      table(
        ['Command', 'Does'],
        [
          '`looprig install [--project] [--harness <name>] [--no-hooks] [--force] [--dry-run]`',
          'Installs looprig for you, in every repository on this machine: launchers for `looprig` and `looprig-mcp`, its own commands and skill, and the MCP entry and hooks in each harness’s own settings. `--project` installs into this repository instead',
        ],
        [
          '`looprig uninstall [--harness <name>]`',
          'Takes out what `install` put in your home directory. Leaves every repository, and anything you changed, as it is',
        ],
        [
          '`looprig setup [--project] [--harness <name>] [--no-hooks] [--no-context-files] [--sandbox] [--force] [--dry-run]`',
          'Sets a repository up for the harnesses in use: project, MCP entry, hooks, commands, skills, code map, application profile, and looprig’s block in each context file',
        ],
        [
          '`looprig update [--harness <name>] [--no-context-files]`',
          'After upgrading looprig, or when the repository has changed: refreshes everything `setup` wrote. Leaves your edits alone',
        ],
        [
          '`looprig doctor`',
          'Checks the repository is set up to work, and says what to do about anything that is not. Changes nothing',
        ],
        [
          '`looprig ask "<question>" [--more]`',
          'Answers a question about using looprig from its guide. A search, not a model: the same question gets the same answer, with no network',
        ],
        [
          '`looprig commands install [--check] [--force] [--no-sync]`',
          'Installs the commands `agents.toml` declares, then writes them out for each harness',
        ]
      )
    ),
    topic(
      'commands-flows',
      'Flows',
      table(
        ['Command', 'Does'],
        ['`looprig flow list`', 'Lists the flows that come with looprig'],
        [
          '`looprig flow install <name|folder> [--set <key>=<value>] [--no-scanners] [--force]`',
          'Installs a flow into this project: its loop, gates, skills, commands and templates. Names any tool it needs that is missing',
        ],
        [
          '`looprig flow new <name>`',
          'Starts a flow of your own: a three-phase loop, a skill and a command to edit',
        ]
      )
    ),
    topic(
      'commands-definitions',
      'Definitions, and where things stand',
      table(
        ['Command', 'Does'],
        ['`looprig init`', 'Creates `.looprig/` here, with an example loop'],
        [
          '`looprig validate`',
          'Checks every definition and gives each problem the line it is on. Changes nothing',
        ],
        [
          '`looprig schema <kind>` / `looprig schema --write`',
          'Prints the JSON Schema of a definition file, or writes them all into the project for editors',
        ],
        [
          '`looprig status`',
          'Where things stand: cursor, run, phase, gates, and what is waiting',
        ],
        [
          '`looprig loops`',
          'Lists the loops this project defines, and their phases',
        ]
      )
    ),
    topic(
      'commands-run',
      'Run a loop',
      table(
        ['Command', 'Does'],
        [
          '`looprig start <loop> [--goal <text>] [--force]`',
          'Starts a loop. `--force` aborts a live run first',
        ],
        [
          '`looprig check`',
          'Evaluates the current phase’s gates without moving the run',
        ],
        [
          '`looprig advance`',
          'Evaluates the gates and applies the policy: move on, retry, go back, escalate',
        ],
        ['`looprig pause`', 'Holds the active run'],
        ['`looprig resume`', 'Releases a paused run'],
        [
          '`looprig abort [<run-id>] [--reason <text>]`',
          'Ends a live run without completing it',
        ],
        [
          '`looprig route [--dry-run]`',
          'Lets the orchestrator choose the next loop. `--dry-run` says which route would match, and why',
        ],
        [
          '`looprig reset [--goal <text>]`',
          'Begins a new piece of work after the orchestrator is done or halted',
        ]
      )
    ),
    topic(
      'commands-human',
      'What only a person decides',
      text(
        'These refuse to run inside an agent process. With a signing key enrolled, each is signed.'
      ),
      table(
        ['Command', 'Does'],
        [
          '`looprig trust`',
          'Lists what this repository’s loops and gates would run, and records that you agree to run them. Asked again whenever those files change',
        ],
        [
          '`looprig approve [<run-id>|<decision-id>] [--note <text>] [--by <name>]`',
          'Approves a decision, or a run and its pending decisions',
        ],
        [
          '`looprig reject <decision-id> [--note <text>] [--by <name>]`',
          'Rejects a pending decision',
        ],
        [
          '`looprig break-glass --reason <text> [--path <glob>] [--minutes <n>] [<run-id>]`',
          'Allows a change to an invariant file, for one run and a limited time',
        ],
        [
          '`looprig repin [<run-id>] [--note <text>]`',
          'Accepts, for one run, a change to the policy, the invariants or a custom gate',
        ],
        [
          '`looprig key init [--no-passphrase]`',
          'Creates your signing key, so what you approve is signed',
        ],
        [
          '`looprig key protect`',
          'Gives your signing key a passphrase, or changes it. Needs a terminal',
        ],
        [
          '`looprig key enroll [--name <name>]`',
          'Enrolls your key in this repository: from now on its approvals must be signed',
        ],
        [
          '`looprig key show`',
          'Prints your public signing key. Anyone may run this one',
        ]
      )
    ),
    topic(
      'commands-record',
      'Record what happened',
      table(
        ['Command', 'Does'],
        [
          '`looprig evidence add <kind> <summary> [--data <text>]`',
          'Records evidence for the current phase',
        ],
        [
          '`looprig observe --kind <kind> [--cwd <dir>] [--timeout-ms <n>] -- <command>`',
          'Runs a command and records what it did: evidence looprig saw itself',
        ],
        [
          '`looprig output set <key> <value>`',
          'Sets a declared output of the current phase',
        ],
        [
          '`looprig decide <question> --chosen <text> --rationale <text> --reversibility two-way|one-way`',
          'Records a decision. Also takes `--confidence` and `--option`',
        ],
        [
          '`looprig memory add <content> [--kind <kind>] [--scope <scope>] [--key <key>] [--tag <tag>]`',
          'Keeps a lesson for future sessions',
        ],
        [
          '`looprig memory recall [<query>] [--scope <scope>] [--limit <n>]`',
          'Searches what earlier sessions learned',
        ]
      )
    ),
    topic(
      'commands-code',
      'Know the code',
      table(
        ['Command', 'Does'],
        [
          '`looprig index [--full]`',
          'Brings the code map up to date with the source tree',
        ],
        [
          '`looprig context`',
          'What looprig knows about this application: packages, commands, what imports what, and the notes written about it',
        ],
        [
          '`looprig map search <name> [--kind <kind>] [--limit <n>]`',
          'Finds where something is defined',
        ],
        [
          '`looprig map file <path>`',
          'Outlines a file: what it defines, imports and is imported by',
        ],
        [
          '`looprig map refs <name> [--limit <n>]`',
          'Finds where a name is used. Matched by name alone',
        ],
        [
          '`looprig map affected <path> [--depth <n>] [--limit <n>]`',
          'Lists the files that depend on a file',
        ]
      )
    ),
    topic(
      'commands-watch',
      'Watch the work, and let agents talk',
      table(
        ['Command', 'Does'],
        [
          '`looprig view [--port <n>] [--no-open] [--add <repository>] [--forget <repository>]`',
          'Opens the dashboard: a live, read-only page of the work, across the repositories on your list',
        ],
        [
          '`looprig hub`',
          'Runs the hub: agents’ messages are recorded, then handed at once to whoever is listening',
        ],
        [
          '`looprig hub status`',
          'Whether this project’s hub is running, and how many listen',
        ],
        ['`looprig hub send <to> <text>`', 'Sends a message to an agent'],
        [
          '`looprig hub listen [--to <name>] [--after <n>]`',
          'Prints messages as they are sent',
        ],
        [
          '`looprig a2a [--port <n>]`',
          'Serves the project’s agents over the Agent2Agent protocol, on this machine',
        ]
      )
    ),
    topic(
      'commands-audit',
      'Check the record',
      table(
        ['Command', 'Does'],
        [
          '`looprig ledger query [--run <run-id>] [--kind <kind>] [--text <text>] [--after <seq>] [--limit <n>]`',
          'Reads the record of what happened',
        ],
        [
          '`looprig ledger verify [--expect-head <hash>]`',
          'Checks the ledger has not been altered, and still holds a head hash you kept',
        ],
        [
          '`looprig conformance`',
          'Checks the record backs what it claims: nine numbered checks',
        ],
        [
          '`looprig artifact render <name>`',
          'Renders an artifact from the current run',
        ],
        [
          '`looprig artifact verify`',
          'Checks every artifact is unedited and reproducible',
        ],
        [
          '`looprig activity [--errors] [--tool <name>] [--source mcp|cli|harness] [--run <run-id>]`',
          'Every tool call and command, newest first',
        ],
        [
          '`looprig activity summary [--run <run-id>]`',
          'Calls and errors per tool and command',
        ],
        [
          '`looprig tune report`',
          'How phases came out, beside the instructions and memories an agent was shown',
        ]
      )
    ),
    topic(
      'commands-wiring',
      'Wire a harness in',
      text(
        '`setup` does all of this for you. These are for doing one part by hand. Each works on your own harness settings unless `--project` says this repository’s.'
      ),
      table(
        ['Command', 'Does'],
        [
          '`looprig sync [--check] [--force] [--harness <name>]`',
          'Writes `.looprig/skills` and `.looprig/commands` out for each harness. `--check` only reports, and exits 2 on drift',
        ],
        [
          '`looprig mcp config <harness> [--sandbox]`',
          'Prints the MCP server entry to add to a harness’s configuration',
        ],
        [
          '`looprig hooks config <harness>`',
          'Prints the hook settings without writing them',
        ],
        [
          '`looprig hooks install <harness> [--all]`',
          '**Human only.** Merges looprig’s hooks into a harness’s settings. `--all` adds the two that record every tool call',
        ],
        [
          '`looprig hooks uninstall <harness>`',
          '**Human only.** Removes exactly what `hooks install` added',
        ]
      )
    ),
    topic(
      'commands-sandbox',
      'The sandbox',
      table(
        ['Command', 'Does'],
        [
          '`looprig sandbox build [--harness <name>] [--print]`',
          'Builds the sandbox image. `--print` shows the Dockerfile and builds nothing',
        ],
        [
          '`looprig sandbox on [--fresh]`',
          'Keeps this repository’s record in the sandbox. The record so far is taken along, unless `--fresh`',
        ],
        ['`looprig sandbox off`', 'Keeps the record in the repository again'],
        [
          '`looprig sandbox stop`',
          'Stops this repository’s helper container; the next command starts it again',
        ],
        [
          '`looprig sandbox run [--state volume] -- <command>`',
          'Runs a command in the sandbox: a container that holds this repository and nothing else of yours',
        ]
      ),
      note(
        'Four more are run by a harness or by looprig itself, not by you: `looprig hook`, `looprig sandbox mcp`, `looprig sandbox serve` and `looprig sandbox adopt`.'
      )
    ),
    topic(
      'commands-harness',
      'Commands in your harness',
      text(
        'After `looprig setup` (or `looprig sync`), these are available in the harness itself. Each asks looprig what the application is before it acts.'
      ),
      table(
        ['Command', 'Does'],
        ['`/looprig-feature <idea>`', 'Starts the `feature` flow'],
        [
          '`/looprig-feature-clarify`',
          'Asks the open questions in a feature’s specification',
        ],
        ['`/looprig-bug <what is wrong>`', 'Starts the `bug` flow'],
        ['`/looprig-migrate`', 'Starts the `migration` flow'],
        ['`/looprig-tech-debt`', 'Starts the `tech-debt` flow'],
        ['`/looprig-product-idea`', 'Starts the `product-idea` flow'],
        ['`/looprig-security`', 'Starts the `security` flow'],
        [
          '`/looprig-onboard`',
          'Surveys the application and records what it is',
        ],
        [
          '`/looprig-teach <file>`',
          'Starts the `teach` flow for an instruction file',
        ],
        [
          '`/looprig-next`',
          'Continues the current run: do the phase and advance',
        ],
        [
          '`/looprig-status`',
          'Shows where the current run stands, changing nothing',
        ],
        [
          '`/looprig-audit`',
          'Audits the current run for gaps and contradictions, changing nothing',
        ],
        [
          '`/looprig-create`',
          'Designs a loop of your own with you, and writes it once you agree',
        ],
        [
          '`/looprig-visual <screen>`',
          'Takes screenshots of a user interface, holds each to the rules of good interface design, and reports what breaks them. In a run, the pictures and findings show on the run’s page',
        ],
        ['`/looprig-help <question>`', 'Answers a question about using looprig']
      ),
      note(
        'A flow’s command exists once that flow is installed. Codex has no project command format looprig knows of, so it gets skills only.'
      )
    ),
    topic(
      'commands-tools',
      'The agent’s tools',
      text('Over MCP, an agent in any harness has twenty tools:'),
      table(
        ['Tool', 'Does'],
        [
          '`loop_status`',
          'Where the work stands and what to do now. Called first, every session',
        ],
        ['`loop_start`', 'Starts a named loop'],
        [
          '`loop_advance`',
          'Declares the phase finished; looprig judges and decides',
        ],
        [
          '`loop_route`',
          'Lets the orchestrator choose the next loop (`dry_run` to preview)',
        ],
        ['`gate_check`', 'Evaluates the gates without moving the run'],
        ['`evidence_add`', 'Records something observed'],
        [
          '`evidence_observe`',
          'Has looprig run a command and record the result it saw itself',
        ],
        ['`output_set`', 'Sets a declared output'],
        [
          '`decision_record`',
          'Records a choice, with reversibility and confidence',
        ],
        ['`memory_write`', 'Keeps a lesson for future sessions'],
        [
          '`memory_recall`',
          'Searches what earlier sessions learned, and what is attached to a file',
        ],
        [
          '`app_context`',
          'What the application is: packages, commands, structure, written notes',
        ],
        ['`map_search`', 'Finds where a class, function or type is defined'],
        [
          '`map_file`',
          'Outlines a file: definitions, imports, importers, attached memory',
        ],
        ['`map_refs`', 'Finds where a name is used'],
        ['`map_affected`', 'Lists the files that depend on a file'],
        [
          '`map_refresh`',
          'Brings the code map up to date and reports what it holds',
        ],
        ['`artifact_render`', 'Renders an artifact'],
        ['`ledger_query`', 'Reads the history'],
        ['`agent_send`', 'Sends a message to another agent, in any harness']
      ),
      text('There is deliberately no tool for approving anything.')
    ),
    topic(
      'commands-environment',
      'Environment variables',
      table(
        ['Variable', 'Effect'],
        [
          '`LOOPRIG_ROOT`',
          'Use this directory as the project, instead of searching upward',
        ],
        ['`LOOPRIG_DB`', 'Use this file as the store'],
        [
          '`LOOPRIG_JOURNAL`',
          '`wal` to opt in to WAL journaling; the default is `delete`',
        ],
        [
          '`LOOPRIG_KEYS`',
          'Keep your signing key in this directory instead of `~/.looprig/keys`',
        ],
        [
          '`LOOPRIG_APPLICATIONS`',
          'Keep your list of applications in this file instead of `~/.looprig/applications.json`',
        ],
        [
          '`LOOPRIG_AGENT`',
          'The agent name a session sends and listens as, such as `claude:reviewer`',
        ],
        [
          '`NO_COLOR` / `FORCE_COLOR`',
          'Turn the colour of the command line off, or on where it would be off',
        ],
        [
          '`LOOPRIG_SANDBOX`',
          'Set to `1` inside the sandbox image. Do not set it yourself',
        ]
      ),
      code('sh', 'LOOPRIG_ROOT=/path/to/repository looprig status')
    ),
  ],
};
