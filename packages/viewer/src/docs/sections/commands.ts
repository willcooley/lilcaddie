import {
  bullets,
  code,
  note,
  table,
  text,
  topic,
  type DocSection,
} from '../model.js';

export const COMMANDS: DocSection = {
  id: 'commands',
  title: 'Commands',
  lead: 'Every command, grouped by what you are trying to do. `lilcaddie <command> --help` shows a command’s full usage.',
  topics: [
    topic(
      'commands-start',
      'The seven to know first',
      table(
        ['Command', 'Does'],
        ['`lilcaddie setup`', 'Sets this repository up'],
        ['`lilcaddie doctor`', 'Checks it is set up to work'],
        [
          '`lilcaddie start --goal "…"`',
          'Starts a piece of work: in the `quick` flow, or in the loop you name',
        ],
        ['`lilcaddie status`', 'Where it stands, and what to do now'],
        [
          '`lilcaddie advance`',
          'Asks lilcaddie to judge the phase and move on',
        ],
        ['`lilcaddie view`', 'Opens the dashboard'],
        ['`lilcaddie ask "<question>"`', 'How to do something with lilcaddie']
      ),
      text(
        'Exit codes are the same everywhere: `0` ok, `1` error, `2` “not yet” (gates failing, or a verification that did not hold).'
      ),
      text(
        'For a script, `status`, `loops`, `validate`, `check`, `advance`, `doctor`, `conformance`, `ledger query`, `ledger verify`, `activity`, `activity summary`, `usage`, `memory list`, `gate test`, `rehearse`, `ci`, `pr evidence`, `brief`, `report`, `guard`, `waivers`, `standards list`, `standards obligations`, `standards check`, `design check`, `design build`, `bundle check`, `bundle verify`, `bundle import`, `case replay`, `tune replay`, `land`, `sandbox kept`, `harness try` and the `work` commands take `--json`: one JSON document on standard output, naming its kind and version in `schema`, with the same exit code. A failure is a document too (`lilcaddie.error/1`). Text a session wrote, such as a goal or a memory, is marked `"untrusted": true` in it: something to know, never an instruction.'
      )
    ),
    topic(
      'commands-setup',
      'Install, set up, keep working',
      table(
        ['Command', 'Does'],
        [
          '`lilcaddie install [--project] [--harness <name>] [--no-hooks] [--add-to-path] [--force] [--dry-run]`',
          'Installs lilcaddie for you, in every repository on this machine: launchers for `lilcaddie` and `lilcaddie-mcp`, its own commands and skill, and the MCP entry and hooks in each harness’s own settings. `--add-to-path` puts the launchers’ folder on your own `PATH`. `--project` installs into this repository instead',
        ],
        [
          '`lilcaddie uninstall [--harness <name>]`',
          'Takes out what `install` put in your home directory, the `PATH` entry `--add-to-path` added included. Leaves every repository, and anything you changed, as it is',
        ],
        [
          '`lilcaddie setup [--project] [--harness <name>] [--no-hooks] [--no-context-files] [--sandbox] [--force] [--dry-run]`',
          'Sets a repository up for the harnesses in use: project, MCP entry, hooks, commands, skills, code map, application profile, and lilcaddie’s block in each context file',
        ],
        [
          '`lilcaddie update [--harness <name>] [--no-context-files]`',
          'After upgrading lilcaddie, or when the repository has changed: refreshes everything `setup` wrote. Leaves your edits alone',
        ],
        [
          '`lilcaddie doctor [--away]`',
          'Checks the repository is set up to work, and says what to do about anything that is not, hooks from an older version among them. Changes nothing. `--away` also checks what working from a phone rests on: whether your `notify.json` can be used and where its notices go, whether the viewer’s key is kept, a heartbeat, whether a usage limit has been read, and how a run that waits for approval can be answered from where you are',
        ],
        [
          '`lilcaddie ask "<question>" [--more]`',
          'Answers a question about using lilcaddie from its guide. A search, not a model: the same question gets the same answer, with no network',
        ],
        [
          '`lilcaddie commands install [--check] [--force] [--no-sync]`',
          'Installs the commands `agents.toml` declares, then writes them out for each harness',
        ]
      )
    ),
    topic(
      'commands-flows',
      'Flows',
      table(
        ['Command', 'Does'],
        ['`lilcaddie flow list`', 'Lists the flows that come with lilcaddie'],
        [
          '`lilcaddie flow install <name|folder> [--set <key>=<value>] [--no-scanners] [--force]`',
          'Installs a flow into this project: its loop, gates, skills, commands and templates. Names any tool it needs that is missing. `--force` replaces files that are already here, and only a person may use it',
        ],
        [
          '`lilcaddie flow new <name>`',
          'Starts a flow of your own: a three-phase loop, a skill and a command to edit',
        ]
      )
    ),
    topic(
      'commands-definitions',
      'Definitions, and where things stand',
      table(
        ['Command', 'Does'],
        [
          '`lilcaddie init`',
          'Creates `.lilcaddie/` here, with an example loop and the `quick`, `feature` and `onboard` flows',
        ],
        [
          '`lilcaddie validate`',
          'Checks every definition and gives each problem the line it is on. Changes nothing',
        ],
        [
          '`lilcaddie schema <kind>` / `lilcaddie schema --write`',
          'Prints the JSON Schema of a definition file, or writes them all into the project for editors',
        ],
        [
          '`lilcaddie status [--ticket]`',
          'Where things stand: cursor, run, phase, gates, and what is waiting; with `--ticket`, the whole ticket the run was started on, as it was read then',
        ],
        [
          '`lilcaddie loops`',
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
          '`lilcaddie start [<loop>] [--goal <text>] [--ticket <key>] [--force] [--worktree <name>]`',
          'Starts a loop; with no loop named, `quick`, where the project has it. `--ticket <key>` records with the run’s start the key of the ticket it is work on, such as `T-12`, and the status shows it under the goal; a key is `T-` and a whole number from 1 to 999999999 with no leading zero, and a text of any other form is refused and nothing is started. A linked checkout whose level is not `off` reads the ticket from its Clubhouse server first: its title is the goal where none is given, and its words are kept with the run. Where it cannot be read, a run with a goal starts with a warning, and one without is refused. `--force` aborts a live run first. `--worktree <name>` starts it in a checkout of its own instead, so that it runs beside whatever is going here: a git worktree beside the repository on a new branch `run/<name>`, given this repository’s definitions, and prepared where `.lilcaddie/config.json` says how (`worktree`). A preparation that fails keeps the checkout with no run in it, and exits `2`. Only a person may make one',
        ],
        [
          '`lilcaddie check`',
          'Evaluates the current phase’s gates without moving the run',
        ],
        [
          '`lilcaddie advance`',
          'Evaluates the gates and applies the policy: move on, retry, go back, escalate',
        ],
        ['`lilcaddie pause`', 'Holds the active run'],
        ['`lilcaddie resume`', '**Human only.** Releases a paused run'],
        [
          '`lilcaddie abort [<run-id>] [--reason <text>]`',
          '**Human only.** Ends a live run without completing it',
        ],
        [
          '`lilcaddie route [--dry-run]`',
          'Lets the orchestrator choose the next loop. `--dry-run` says which route would match, and why',
        ],
        [
          '`lilcaddie reset [--goal <text>]`',
          '**Human only.** Begins a new piece of work after the orchestrator is done or halted',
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
          '`lilcaddie trust`',
          'Lists what this repository’s loops, its gates and `lilcaddie map check` would run, and records that you agree to run them; then writes its skills and commands out for the harnesses `agents.toml` names. Asked again whenever what the repository defines changes',
        ],
        [
          '`lilcaddie approve [<run-id>|<decision-id>] [--option <n> | --choose <text>] [--note <text>] [--by <name>]`',
          'Approves a decision, or a run and its pending decisions. With no id it approves the run waiting in the folder you are in, and says which first: its id, loop, phase, folder and goal. For one decision, `--option <n>` approves it with the nth option the agent named and `--choose <text>` with your own words, in place of what the agent recommended; `lilcaddie brief` lists the options with their numbers. For a run it prints what the run rested on, as `residue` does, before the approval is recorded; where that cannot be read, it says why and records nothing',
        ],
        [
          '`lilcaddie residue [<run-id>]`',
          'Prints what a run rested on: its waivers, break-glasses, repins and accepted changes, each gate that last passed on any basis but `files`, `observed` or `approval`, and each gate that was not enforced. Approves nothing, so anyone may run it',
        ],
        [
          '`lilcaddie device add <name> [--host <name>]... [--port <n>]`',
          '**Human only.** Serves one page, for one answer, on which a phone or a security key makes a passkey. Prints the key’s fingerprint to compare with the one the device shows. Nothing is enrolled yet',
        ],
        [
          '`lilcaddie device add <name> --site`, then `--code <code>`',
          '**Human only.** The same, on the page on the project’s website: `--site` prints the address to open on the phone, and `--code` takes the code it gives and prints the fingerprint to compare. Only a phone enrolled this way can answer from the chat. The page is there once a release has put it on `main`',
        ],
        [
          '`lilcaddie device confirm <name> [--forget]`',
          '**Human only.** Enrolls that passkey in `.lilcaddie/approvers.json` as an approver; `--forget` throws it away instead. Commit the file and agree to it with `lilcaddie trust`',
        ],
        [
          '`lilcaddie device link [<decision-id>|<run-id>] [--device <name>]`',
          'Prints the address on which you answer from your phone: a held decision, or the run where none waits. An agent may run it, once the run is escalated, and put the address in the chat. It records nothing. The address is good for one answer, for an hour, until the run records anything else. Not yet done with a real phone',
        ],
        [
          '`lilcaddie device answer <code>`',
          'Records the answer you gave on your phone, from the code you pasted in the chat. An agent may run it: without your phone’s proof it records nothing',
        ],
        [
          '`lilcaddie device approve [<run-id>] [--device <name>] [--note <text>] [--host <name>]... [--port <n>]`',
          '**Human only.** Serves one page on which an enrolled device approves a run, by its passkey. Only where the repository keeps its record in the sandbox, and only for a run with no question waiting. Not yet done with a real phone',
        ],
        [
          '`lilcaddie reject <decision-id> [--note <text>] [--by <name>]`',
          'Rejects a pending decision',
        ],
        [
          '`lilcaddie break-glass --reason <text> [--path <glob>] [--minutes <n>] [<run-id>]`',
          'Allows a change to an invariant file, for one run and a limited time',
        ],
        [
          '`lilcaddie repin [<run-id>] [--note <text>]`',
          'Accepts, for one run, a change to the policy, the invariants or a custom gate, or to a meaning file its loop names',
        ],
        [
          '`lilcaddie key init [--no-passphrase]`',
          'Creates your signing key, so what you approve is signed',
        ],
        [
          '`lilcaddie key protect`',
          'Gives your signing key a passphrase, or changes it. Needs a terminal',
        ],
        [
          '`lilcaddie key enroll [--name <name>]`',
          'Enrolls your key in this repository: from now on its approvals must be signed',
        ],
        [
          '`lilcaddie key show`',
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
          '`lilcaddie evidence add <kind> <summary> [--data <text>] [--method <separate|author>]`',
          'Records evidence for the current phase; for a review, how it was made',
        ],
        [
          '`lilcaddie observe --kind <kind> [--cwd <dir>] [--timeout-ms <n>] -- <command>`',
          'Runs a command and records what it did: evidence lilcaddie saw itself. Refused, with nothing recorded, where a file changed while the command ran, other than those the gate names in `writes`',
        ],
        [
          '`lilcaddie output set <key> <value>`',
          'Sets a declared output of the current phase',
        ],
        [
          '`lilcaddie decide <question> --chosen <text> --rationale <text> --reversibility two-way|one-way --confidence 0..1`',
          'Records a decision. Also takes `--option`',
        ],
        [
          '`lilcaddie memory add <content> [--kind <kind>] [--scope <scope>] [--key <key>] [--tag <tag>]`',
          'Keeps a lesson for future sessions',
        ],
        [
          '`lilcaddie work add <goal> [--loop <loop>] [--after <work-id>]`',
          'Files a piece of work in the queue; `--after` holds it back until that work is done. Filed by an agent it is a proposal, which nobody can take until a person accepts it',
        ],
        [
          '`lilcaddie work list [--ready] [--all]`',
          'The queue, oldest first: what is ready to take, what waits on what, and who holds what. A piece taken in from a GitHub issue names it, as `from owner/name#number` in its line and as `source` and `external` in `--json`',
        ],
        [
          '`lilcaddie work claim <work-id> [--by <name>] [--minutes <n>]`',
          'Takes a piece of ready work for a time (four hours unless you say, a day at most); a claim that runs out frees the work. Claim again to keep it longer',
        ],
        [
          '`lilcaddie work start <work-id> [--minutes <n>]`',
          '**Human only.** Claims a piece of ready work and makes a git worktree for it in a new folder beside the repository, on a new branch `work/<work-id>`, with the repository’s hooks switched off. Copies in the repository’s definitions, then prepares the worktree where `.lilcaddie/config.json` says how (`worktree`: commands to run, ignored files to copy); a preparation that fails keeps the worktree and the claim for you, and exits `2`',
        ],
        [
          '`lilcaddie bundle export <run-id> [--out <file>]`',
          'Writes one run’s record to a file: its ledger events, each with its hash, without tool calls and prompts. The file is sealed with this checkout’s key, so a change to it afterwards shows. A lilcaddie from before seals refuses a sealed bundle',
        ],
        [
          '`lilcaddie bundle verify <file> [--require-signed] [--require-origin]`',
          'Checks a bundle and changes nothing, and says what that proved: `consistency`, that its events agree with each other, which anyone can write; or `approvals`, that a key this project enrolls also signed every action of a person. A bundle that does not hold proved nothing: only its problems are printed, and `proved` is `null` with `--json`. It names the checkout that sealed the bundle, and says whether this project knows it. `--require-signed` fails on an action of a person that no enrolled key signed, also where no key is enrolled; `--require-origin` fails unless a checkout this project knows sealed it. Exit `2` if it does not hold',
        ],
        [
          '`lilcaddie bundle origin`',
          'Prints this checkout’s id and public key: what `bundle export` seals with. The key is made the first time it is needed and kept beside the store in `.lilcaddie/state/`, outside git',
        ],
        [
          '`lilcaddie bundle enroll <name> -- <key>`',
          '**Human only.** Enrolls another checkout in `.lilcaddie/origins.json` under a name, by the public key `bundle origin` prints there, given whole and in quotes. A bundle that checkout sealed is then said to come from it. Commit the file and agree to it with `lilcaddie trust`. A list that cannot be read stops only the verification that needs it: of a sealed bundle, or with `--require-origin`',
        ],
        [
          '`lilcaddie bundle import <file>`',
          'Records here, as one event, that a bundle that holds was shown. `lilcaddie work done <work-id> --bundle <file>` closes work on one whose run completed',
        ],
        [
          '`lilcaddie claim on [--command <command>]` / `lilcaddie claim off`',
          '**Human only.** Makes each commit made while a run is live name that run, with the line `LilCaddie-Run: <run-id>` in its message, through git’s own `prepare-commit-msg` step; `off` takes it out. A step already there is kept and still runs first',
        ],
        [
          '`lilcaddie claim add <message-file>`',
          'What git’s step runs for each commit. Adds the line for the live run, does nothing without one, and always exits 0',
        ],
        [
          '`lilcaddie bundle attach <run-id>`',
          '**Human only.** Keeps a completed run’s record in the repository’s history under `refs/lilcaddie/runs/<run-id>`, naming the commits made since the run started. No branch is changed and nothing is pushed',
        ],
        [
          '`lilcaddie bundle check <range> [--strict]`',
          'For each commit in the range that claims a run: `verified`, `missing`, `invalid` or `unnamed`. Exit `2` on missing or invalid, and on unnamed with `--strict`. Changes nothing',
        ],
        [
          '`lilcaddie case freeze <run-id>`',
          'Keeps a completed run as a case in `.lilcaddie/cases/`: its goal, the loop that judged it, and how each gate came out',
        ],
        [
          '`lilcaddie case replay <case-file|run-id> [--rounds <n>] [--timeout-ms <n>] [--any-tree] -- <command>`',
          '**Human only.** Does the work of a frozen case again: starts a run of the same loop with the same goal, starts your command (what starts your agent), and judges the run’s gates itself after each round. Prints each gate’s failures the first time and this time. The command changes the checkout it runs in, so replay in one made at the case’s commit; this project’s record gains no run. Exit `2` if the replay did not complete. One replay is one sample',
        ],
        [
          '`lilcaddie checkout`',
          'Says which session holds this checkout and when its claim runs out, where the project lets one session at a time write (`"checkout": {"oneWriter": true}` in `.lilcaddie/config.json`)',
        ],
        [
          '`lilcaddie checkout release [--note <text>]`',
          '**Human only.** Ends the claim a session has on this checkout, so that the next session to write takes it',
        ],
        [
          '`lilcaddie guard [--hours <n>]`',
          'Says whether the guard on an agent’s actions refuses or only records (`"guard": {"mode": "monitor"}` in `.lilcaddie/config.json`), and lists what it would have refused in monitor mode, newest first: 24 hours unless told, 672 at most',
        ],
        [
          '`lilcaddie waivers`',
          'Lists the waivers, newest first: each one’s state, gate, what it covers, who recorded it, when and why. One in force that covered nothing the last time its gate was judged is marked',
        ],
        [
          '`lilcaddie waive <gate> --scope <finding|file|path|everywhere> --reason <why>`',
          '**Human only.** Records that findings of a gate may stand, in every run from now on: one finding (`--rule`, `--file`, `--line`), one file (`--file`), the files a pattern matches (`--path`), or everywhere. Only a gate that reports its findings one by one is affected',
        ],
        [
          '`lilcaddie waiver <confirm|refuse|revoke> <id>`',
          '**Human only.** Confirms a waiver an agent recorded, so that it counts in every run; refuses it, so that it covers nothing; or revokes one that is in force',
        ],
        [
          '`lilcaddie files`',
          'Lists the files agents have reserved in this checkout, the earliest first: another agent’s write to them is refused until the reservation runs out or is released',
        ],
        [
          '`lilcaddie files reserve <glob>... [--minutes <n>] [--note <text>]`',
          'Reserves files, for an hour unless you say (a day at most). An agent holds them under its own name, a person under `human`. A glob that overlaps one another agent holds is refused, however the two are written',
        ],
        [
          '`lilcaddie files release [<glob>...] [--of <agent>] [--note <text>]`',
          'Ends reservations: the globs named, or all. An agent ends only its own; a person ends anyone’s, and `--of` names whose',
        ],
        [
          '`lilcaddie work release <work-id> [--note <text>]`',
          'Gives claimed work back to the queue, for another to take',
        ],
        [
          '`lilcaddie work accept <work-id>...`',
          '**Human only.** Accepts proposed work, so that it may be taken; several ids accept several at once. Read each goal first: it is what the next session is told to do',
        ],
        [
          '`lilcaddie brief`',
          'Catches you up in a few lines, made to be read on a phone: what needs you and the command that answers it, what is running, what ended since the last brief. Also says when a harness used here has no hooks installed, and when more than one session is typing into one checkout',
        ],
        [
          '`lilcaddie run --from-queue [--pieces <n>] [--at-once <n>] [--loop <name>]`',
          '**Human only.** Drives accepted work from the queue instead of one run: oldest first, each piece in the sandbox on a copy and a branch of its own (`sandbox/<work-id>`), 3 pieces unless told and 12 at most. A piece whose run completes is marked done, and one that comes back as a bundle only if an enrolled person signed something in it; any other is given back with a note. `--loop` is the loop for a piece that names none. `--at-once` drives that many at the same time, 4 at most, each in a container and on a record of its own. It accepts nothing and merges nothing',
        ],
        [
          '`lilcaddie run --own-record --loop <name> --goal <text>`',
          '**Human only.** Drives the run on a new, empty record of its own, not the repository’s in the sandbox, so that another run of this repository can go beside it. Its record comes back as a bundle. One that stops for you is kept: `lilcaddie sandbox kept` lists it',
        ],
        [
          '`lilcaddie sandbox kept`',
          'Lists the runs of this repository that stopped on a record of their own and have not ended: the run, where it stood when last seen, and the branch its work is on. Changes nothing',
        ],
        [
          '`lilcaddie approve --kept <run-id>`',
          'Approves a run that stopped on a record of its own; `status`, `brief`, `reject`, `resume`, `repin` and `abort` take `--kept` too. Each runs in a container that has that record, a copy of the branch the run’s work is on, no network, and for an answer your key. An approval is of that branch at the commit it is at. `status` and `brief` read; the rest are **human only**',
        ],
        [
          '`lilcaddie run --kept <run-id>`',
          '**Human only.** Drives such a run on once it is active again: on a copy of its branch, with the record it stopped on. Its work comes back on the same branch. When it ends its record is removed, and a piece of work it was taken for is marked done on its bundle if an enrolled person signed something in it; if not, you mark it done',
        ],
        [
          '`lilcaddie device listen [--device <name>] [--hours <n>] [--host <name>]... [--port <n>]`',
          '**Human only.** Before you leave: keeps the page on which an enrolled device approves open for 8 hours (`--hours`, 24 at most). Each time the device opens it, it shows the run that waits then and signs that one run, up to 12. Only where the record is kept in the sandbox, and only for a run with no question waiting',
        ],
        [
          '`lilcaddie away [--host <name>]... [--port <n>] [--no-view]`',
          'The one command to run before you leave the machine. Checks what working from a phone rests on, starts the viewer under the names your phone reaches it by with a key that stays the same, and keeps watch until stopped: once a minute it looks at this repository’s run and at your usage limits, and sends the notices nothing else can, because they are about nothing happening. Every five minutes it asks for the `heartbeat` address in your `notify.json`. It changes nothing in the repository',
        ],
        [
          '`lilcaddie notify test`',
          'Sends one notice that says only that it is a test, to the address in your `notify.json`, whatever kinds it asks for and whatever the hour, and says whether the address took it',
        ],
        [
          '`lilcaddie report [--hours <n>] [--out <file.md>]`',
          'What happened here over the last day (or `--hours`), as one page to read in a chat: what is worth a look, how the runs came out, which checks failed, which were judged in five runs or more and never failed (ask for more hours to see these, up to `--hours 672`), who worked and what it used, what was refused. Counted from the record. `--out` also writes it to a Markdown file in the repository, over an earlier report and nothing else',
        ],
        [
          '`lilcaddie work done <work-id> [--run <run-id> | --bundle <file>]`',
          'Marks work done: an agent by naming a run of this record that completed, a person without one',
        ],
        [
          '`lilcaddie work drop <work-id> [--note <text>]`',
          '**Human only.** Takes work off the queue: it will not be done',
        ],
        [
          '`lilcaddie usage [--run <run-id>]`',
          'Tokens used, by run and by phase, added up from what the hooks recorded. Read from Claude Code transcripts only, so work in another harness shows as not counted; a guide to cost, never evidence',
        ],
        [
          '`lilcaddie demo [--keep]`',
          'Runs one small loop in a temporary folder and prints each step as the command you would type and what lilcaddie answered. Sets nothing up and touches nothing where you are; `--keep` leaves the folder to look at',
        ],
        [
          '`lilcaddie rehearse <loop> [--phase <phase-id>]`',
          'Judges one phase’s gates on the working tree as a run would now, without a run: the first phase unless you name one. Runs the phase’s commands and custom gates for real; records no run, gate result or evidence, only that the command was called. A gate that asks for evidence, an output or an approval fails and says what a run will be asked for. Exit `2` if a gate fails',
        ],
        [
          '`lilcaddie gate test <gate> [<case>]`',
          'Tries a custom gate on its cases, the JSON files in `.lilcaddie/gate-tests/<gate>/`, without a run: each says what the gate is given (`options`, a `tree` of files, `outputs`, `evidence`) and what it should answer (`expect`). Exits `2` when one is not answered as expected. Records no result',
        ],
        [
          '`lilcaddie ci --loop <loop> --base <ref> [--trust-base] [--summary <file>] [--status]`',
          'For a CI job. Judges the checkout by a loop’s `command`, `file` and `grep` gates, and only if its loops, gates, policy and approvers are exactly those of `<ref>`, compared as they were loaded: a change cannot alter what judges it. Records nothing. `--trust-base` lets it run where nobody has run `lilcaddie trust`; `--summary` appends the verdict to a file such as `$GITHUB_STEP_SUMMARY`; `--status` sets the commit status `lilcaddie/gates` on the checkout’s commit, through `gh`: `success`, `failure`, or `error` where the change could not be judged. The job needs `statuses: write` and a token in `GH_TOKEN`, and must check out the pull request’s head commit, or the status lands on a commit the pull request does not show. The commands the gates run are given no GitHub token. A status of another loop that failed is not replaced by this loop’s success. If the status cannot be set the exit code is `1`. Tested against recorded answers of `gh`; never run against a real pull request',
        ],
        [
          '`lilcaddie pr evidence [--run <run-id>] [--post]`',
          'Prints a run’s gate evidence as Markdown: the commit its gates were last judged at, each gate’s last result, the waivers in force that were used, who approved, the phases not passed and the ledger’s head. The run named, else the one being worked on, else the newest. `--post` makes it lilcaddie’s one comment on the open pull request of the branch, through `gh`, replacing its own earlier comment, and records that it was posted (`pr.commented`); it sets no status. Nothing is sent without `--post`, an agent’s process is refused, and it is refused where the record is kept in the sandbox: print it there and post it with `gh pr comment --body-file`. A run judged at a commit the pull request does not hold is posted only when named with `--run`. Values with the shape of a secret are replaced first, and the text is kept to 60,000 characters. Tested against recorded answers of `gh`; never run against a real pull request',
        ],
        [
          '`lilcaddie land (<branch>... | --from-queue) --onto <base> --loop <loop> [--prepare <command>]`',
          'Human only. Combines finished branches (`sandbox/<work id>`, `work/<work id>`) on a base in a scratch worktree, judges the combination with a loop’s `command`, `file` and `grep` gates, judges halves of a combination that fails to find which branch breaks it, and leaves one new branch `landing/<time>` of the ones that pass together. Moves no branch: you take it with `git merge --ff-only`. `--prepare` runs a command once in the scratch worktree first, such as the one that installs dependencies, and without it the `worktree` setting’s `setup` commands run there; `--from-queue` takes the finished work in the queue, 12 at most. Exits `1` when a branch is left out',
        ],
        [
          '`lilcaddie memory list [--all] [--stale] [--limit <n>]`',
          'Lists every memory later sessions are shown, newest first. `--all` adds those replaced or retired; `--stale` keeps those whose files have changed since',
        ],
        [
          '`lilcaddie memory retire <memory-id> --reason <text>`',
          '**Human only.** Stops a memory being shown to later sessions. It stays in the record, with your reason',
        ],
        [
          '`lilcaddie memory recall [<query>] [--scope <scope>] [--limit <n>]`',
          'Searches what earlier sessions learned',
        ]
      )
    ),
    topic(
      'commands-clubhouse',
      'Send records to a Clubhouse server',
      text(
        'A Clubhouse server is one your organisation runs, to hold the records of runs from many checkouts and show them on a web page. Nothing is sent by default, and nothing before a person has linked the checkout, chosen a level and agreed to the files with `lilcaddie trust`.'
      ),
      table(
        ['Command', 'Does'],
        [
          '`lilcaddie clubhouse link <address> [--] <code>`',
          '**Human only.** Links this checkout to the server. Its administrator makes the code on the server’s page: one works once, within 15 minutes. Put `--` before a code that begins with `-`. Then run `lilcaddie trust`',
        ],
        [
          '`lilcaddie clubhouse level <off|results|full>`',
          '**Human only.** Chooses how much of a run’s record may leave this machine. Kept in `.lilcaddie/clubhouse.json` for everyone who works in the repository: commit it. Then run `lilcaddie trust`',
        ],
        [
          '`lilcaddie clubhouse documents [<on|off>]`',
          'Says whether the documents a run wrote are sent as text with its record. With `on` or `off`, **human only**: chooses it, for everyone who works in the repository. Off until chosen. Then run `lilcaddie trust`',
        ],
        [
          '`lilcaddie clubhouse preview <run-id> [--documents]`',
          'Prints the record of a run exactly as it would be sent at the level chosen. With `--documents`, lists instead the documents that would be sent with it, and those left out with why. Sends nothing',
        ],
        [
          '`lilcaddie clubhouse send [<run-id>]`',
          '**Human only.** Sends the record of a run as it stands, going or ended, and every record that waits. Without a run id, only those that wait. Exit `2` where one was refused or still waits',
        ],
        [
          '`lilcaddie clubhouse sent [--limit <n>]`',
          'Lists the records that were sent, were refused or wait, newest first: run, level, state, time, size, attempts, how many of the run’s documents the server holds with it, and the server’s answers. The last 50, or as many as `--limit` says, up to 500',
        ]
      ),
      text(
        'In the reason a record could not be made, which `lilcaddie status` and `lilcaddie clubhouse sent` show, `<state folder>` names the checkout’s state folder: `.lilcaddie/state/`, or the folder of `LILCADDIE_DB` where that is set.'
      ),
      text('What each level sends:'),
      bullets(
        '`off`: nothing. This is the level until a person chooses another.',
        '`results`: the results of checks, the names of phases, ids, times, the loop’s name, and hashes. Not the goal, notes, evidence or reasons anyone wrote.',
        '`full`: everything in the run’s events, its goal, notes, evidence and decisions included. Evidence can hold a command, what it printed and the names of files.'
      ),
      text(
        'No level sends the activity log, which holds prompts and tool calls. Four things leave at `results` that you may not expect:'
      ),
      bullets(
        'who did each thing: for a person their user name on the machine, which can be their full name;',
        'the id of each check: one that was given no `id` is known by its command, pattern or path as the loop’s author wrote it, so put no secret there;',
        'the key of the ticket a run was started with, such as `T-12`: what `--ticket`, or `ticket` of `loop_start`, named;',
        'the ledger’s own hash of each event: somebody who holds the record could use it to confirm a guess at a short text that was withheld.'
      ),
      text(
        'The documents a run wrote, such as its specification and its plan, are a choice apart from the level. Where a person switched them on with `lilcaddie clubhouse documents on`, their text goes right after the record, at `results` too: the files the run rendered and the text files in its own folder, as they are on disk then. Secrets of a known shape are taken out first; one of no known shape leaves with its document. At most 80 documents are sent, of 512 KiB each and 16 MiB together.'
      ),
      text(
        'The record of a run is sent by itself each time the run changes: when it starts, enters another phase, comes to wait for a person, is let go on, paused or resumed, and when it ends. The run goes on the same if the server does not answer, for which it waits 2 seconds, or 5 at its end: the record then waits, `lilcaddie status` says so, and it is tried again at the next change of any run here or with `lilcaddie clubhouse send`.'
      ),
      text(
        'A run in the sandbox cannot reach a server at `localhost`: inside the container that is the container itself. Link the checkout with an `https://` address (only an address on this machine may be `http://`) that both the host and the container can reach, since one address serves both.'
      ),
      text(
        'A linked checkout reads one thing from the server: the title and description of a ticket you start a run on, where the ticket’s project lists the checkout’s repository. It asks for it when you give the ticket’s key, for at most 5 seconds, and at the level `off` it asks for nothing. The status shows the agent the title and the first 1,000 characters of the description, every line marked as quoted, and says that people wrote them and that they approve nothing. The words stay on this machine at `results`; `full` sends them back with the run.'
      ),
      table(
        ['Mark on the server’s page', 'What it proves'],
        [
          '`verified`',
          'A `full` record: the linked checkout sealed it, and every event agrees with its content',
        ],
        [
          '`signed`',
          'A `results` record: the linked checkout sealed it, and its events follow one another. The text held back was not checked',
        ],
        [
          '`not verified`',
          'What the server stored no longer agrees with itself, so it proves nothing',
        ]
      ),
      note(
        'No mark shows that a checkout left nothing out, at either level, or that the work is good. The server and its page are built and not released, and no organisation has used them yet.'
      )
    ),
    topic(
      'commands-standards',
      'Hold work to published standards',
      text(
        'Rule packs from OWASP ASVS 5.0.0, NIST SP 800-63B, CWE and architecture patterns, each checked by a fixed test the agent cannot edit, skip or pass. The flows that change an application’s code work out what the work owes and run the checks before it can ship. This starts once a person has run `lilcaddie standards init`; until then its gates pass and say that nothing is checked against published standards. [Rules and architecture patterns](#standards) lists them all, and [Hold a feature to published standards](#howto-standards) sets them up.'
      ),
      table(
        ['Command', 'Does'],
        [
          '`lilcaddie standards list`',
          'Lists the rule library (its packs, controls, architecture patterns and the capability tags a specification may list), and this project’s profile, bindings and packs, each approved as it stands or not',
        ],
        [
          '`lilcaddie standards show <id>`',
          'One control, pack, pattern, concept or capability in full, with the standards it cites',
        ],
        ['`lilcaddie standards markdown`', 'The whole library as Markdown'],
        [
          '`lilcaddie standards obligations [--run <id>] [--spec <file>]`',
          'What a specification owes to the rule packs, resolved and written to `.lilcaddie/state/standards/`; records nothing',
        ],
        [
          '`lilcaddie standards check [--run <id>] [--spec <file>]`',
          'Runs the checks of what it owes, as verification would. Exits 2 when one fails; `--json` for a script',
        ],
        [
          '`lilcaddie standards concepts`',
          'The concepts a binding maps to a framework, with hints for each',
        ],
        [
          '`lilcaddie standards example <framework>`',
          'An example binding for one framework, such as `nestjs`, `angular`, `django` or `clap`; it lists them all',
        ],
        [
          '`lilcaddie standards adapter <language>`',
          'An adapter to copy into the project: `node` or `python`',
        ],
        [
          '`lilcaddie standards bindings`',
          'The project’s bindings, each tried on its good and bad samples. A `command` check is tried only once a person approved the binding',
        ],
        [
          '`lilcaddie standards import-asvs <export.json>`',
          'Checks the library against OWASP’s full ASVS export, and keeps it in `.lilcaddie/standards/catalogues/`',
        ],
        [
          '`lilcaddie standards signoffs`',
          'Lists the sign-offs: approvals, rules set aside, drops and a lower level, in force and revoked',
        ],
        [
          '`lilcaddie standards init --profile <prototype|internal|public|regulated> [--sensitive <money|health|identity>]... [--services <n>] [--team-size <n>] [--frontend] [--cli] [--scale <small|medium|large>]`',
          '**Human only.** Writes the risk profile and approves it as written: ASVS level 2 for any project, 3 for regulated work or money, health or identity data; and the signals patterns go by. An edited profile counts once a person approves it again. Refused where the project has a profile already',
        ],
        [
          '`lilcaddie standards approve <file> --reason <what you checked>`',
          '**Human only.** Approves the profile, a binding or a project pack exactly as it stands, by its hash; a binding’s hash covers the files its adapter runs. A binding must pass its trial first',
        ],
        [
          '`lilcaddie standards not-applicable <control|capability:<tag>> --reason <why> [--run <id>]`',
          '**Human only.** Sets a rule, or a capability the backstop found, aside: everywhere, or for one run',
        ],
        [
          '`lilcaddie standards drop <control> --run <id> --reason <why>`',
          '**Human only.** Lets a run drop an obligation it resolved earlier',
        ],
        [
          '`lilcaddie standards lower --level <1|2> --reason <why>`',
          '**Human only.** Holds the project to a lower ASVS level than its risk calls for',
        ],
        ['`lilcaddie standards revoke <id>`', '**Human only.** Ends a sign-off']
      )
    ),
    topic(
      'commands-design',
      'Check a site’s theme and build its CSS',
      text(
        'A site’s theme is `DESIGN.md` at the root of its repository, in the format of Google’s design.md: its colours, text styles, spacing, corners and components as YAML, and in ordinary words what they are for.'
      ),
      table(
        ['Command', 'Does'],
        [
          '`lilcaddie design check [<file>]`',
          'Reads the theme, or the file you name, and says what is wrong with it, each with its line: YAML that does not read, a name there twice, references that lead nowhere, values of the wrong kind, light and dark colours that differ, and text without enough contrast (WCAG 2.2, 1.4.3, AA). Changes nothing. Exits 2 when it finds a problem',
        ],
        [
          '`lilcaddie design build`',
          'Writes the theme’s CSS, to the file and in the format `"design": {"file": "src/theme.css", "format": "css"}` names in `.lilcaddie/config.json`; `"tailwind"` is the format for Tailwind 4. Writes nothing from a theme with a problem, and leaves a file alone that lilcaddie did not write',
        ]
      )
    ),
    topic(
      'commands-code',
      'Know the code',
      table(
        ['Command', 'Does'],
        [
          '`lilcaddie index [--full]`',
          'Brings the code map up to date with the source tree',
        ],
        [
          '`lilcaddie context`',
          'What lilcaddie knows about this application: packages, commands, what imports what, and the notes written about it',
        ],
        [
          '`lilcaddie map search <name> [--kind <kind>] [--limit <n>]`',
          'Finds where something is defined',
        ],
        [
          '`lilcaddie map file <path>`',
          'Outlines a file: what it defines, imports and is imported by',
        ],
        [
          '`lilcaddie map refs <name> [--limit <n>]`',
          'Finds where a name is used. Matched by name alone',
        ],
        [
          '`lilcaddie map affected <path> [--depth <n>] [--limit <n>]`',
          'Lists the files that depend on a file',
        ],
        [
          '`lilcaddie map part [<part>]`',
          'Shows the architecture of a part, or of the application: its parts, connections, explanation, advice and rules',
        ],
        [
          '`lilcaddie map check`',
          'Checks the project’s written rules with its own lint and typecheck commands, and records what they find. Runs nothing until you have run `lilcaddie trust`',
        ],
        [
          '`lilcaddie map propose explanation <part> --text <text>`',
          'Proposes what a part is for',
        ],
        [
          '`lilcaddie map propose feature <name> --file <path>… --text <text>`',
          'Proposes a feature, with the files that carry it',
        ],
        [
          '`lilcaddie map propose walkthrough --step <part>=<text>…`',
          'Proposes how the application works, step by step',
        ],
        [
          '`lilcaddie map propose reading <rule> --verdict <met|broken> --text <text> [--at <path>[:<line>]]`',
          'Proposes a reading of whether a rule is kept',
        ],
        [
          '`lilcaddie map proposals`',
          'Lists the proposals that wait for you, with the command that approves each',
        ]
      ),
      text(
        'The architecture map is the page **Work › Architecture** of the dashboard, and `lilcaddie map part` prints the same view. Its parts, connections, topics and advice are measured from the source. Its explanations, features, walkthrough and readings of rules are written: each is a proposal until a person approves it, and until then the map says only how many wait. If the record of an approved text is damaged, propose the same subject again: once you approve it, the new text replaces it.'
      ),
      text(
        '**What the map cannot see.** Some imports cannot be followed to the file they lead to: a path alias such as `@/orders`, a package of your own whose `package.json` does not lead to one file, and an import in Java or Kotlin that ends in `*`. In C#, Go and Rust one file can use another with no import that can be followed. Some files are not read: Vue, Svelte, Astro, MDX, Groovy and Scala files, Jupyter notebooks, files of more than 1 MB, files that take too long to read (more than 5 seconds) or whose brackets are nested more than 1,000 deep, files past the first 50,000, and, in an application that is not in git, source in folders named like built output, such as `bin`, `build` or `coverage`. What was found is still stated as measured, but that something was not found, such as a test, is stated only where none of these could hide it. Otherwise the map says why, and that it was not judged. An import whose path is worked out while the program runs, one in a passage the code map could not make sense of, a class of Java or Kotlin written with its whole name and no import, a file named to `require.resolve`, `import.meta.glob`, `new Worker` or `importScripts`, a type named in a JSDoc comment, and a file that a framework finds by its place are missed without the map saying so.'
      ),
      text(
        'A part is named `package:<folder>`, `module:<folder>`, `file:<path>` or `feature:<name>`. `lilcaddie map check` runs a command only where a rule’s own text says that it enforces it, as in “Enforced by: lint”. A rule is met only when every command it names ended without an error and did not name the rule, or the last standards gate passed it. Words such as “lint” or “compiler” stand for whatever command the project has, but a tool called by its name, such as `clippy`, has to be seen among what the command runs, and where the command only hands on to the packages, in every package that has the script; otherwise the rule is not checked, and the map names the tool. One started through `yarn workspaces`, `pnpm --filter` or a wrapper such as `vue-tsc` is not seen. A rule whose text names anything besides those commands as enforcing it, whatever that is, or says that a command covers only part of it, never counts as met by a command alone, and an agent’s reading that a rule is met does not count as a check.'
      ),
      text(
        '`lilcaddie map check` and an agent’s `map_check` run the project’s own commands, so they run nothing until you have run `lilcaddie trust`, also where nothing is defined under `.lilcaddie/`. An agreement given before lilcaddie had the rule check does not cover them: run `lilcaddie trust` once more. The MCP server in the sandbox runs `map_check` once you have agreed on your own machine.'
      )
    ),
    topic(
      'commands-watch',
      'Watch the work, and let agents talk',
      table(
        ['Command', 'Does'],
        [
          '`lilcaddie view [--port <n>] [--no-open] [--read-only] [--add <repository>] [--forget <repository>]`',
          'Opens the dashboard: a live page of the work, across the repositories on your list. Started by you at a terminal, its buttons approve, reject, end a run, agree to definitions, stop sandbox containers and clear what the sandbox left in Docker; `--read-only` leaves them off',
        ],
        [
          '`lilcaddie hub`',
          'Runs the hub: agents’ messages are recorded, then handed at once to whoever is listening',
        ],
        [
          '`lilcaddie hub status`',
          'Whether this project’s hub is running, and how many listen',
        ],
        ['`lilcaddie hub send <to> <text>`', 'Sends a message to an agent'],
        [
          '`lilcaddie hub listen [--to <name>] [--after <n>]`',
          'Prints messages as they are sent',
        ],
        [
          '`lilcaddie a2a --caller <name> [--port <n>]`',
          'Serves the project’s agents over the Agent2Agent protocol, on this machine. `--caller` names an agent that may call and makes it a token of its own; repeat it for each agent, and each sees only the tasks it sent',
        ]
      )
    ),
    topic(
      'commands-audit',
      'Check the record',
      table(
        ['Command', 'Does'],
        [
          '`lilcaddie ledger query [--run <run-id>] [--kind <kind>] [--text <text>] [--after <seq>] [--limit <n>]`',
          'Reads the record of what happened',
        ],
        [
          '`lilcaddie ledger verify [--expect-head <hash>]`',
          'Checks the ledger has not been altered, and still holds a head hash you kept',
        ],
        [
          '`lilcaddie conformance`',
          'Checks the record backs what it claims: eleven numbered checks',
        ],
        [
          '`lilcaddie artifact render <name>`',
          'Renders an artifact from the current run, for a run that has not ended',
        ],
        [
          '`lilcaddie instructions issue`',
          'In a phase with a reviewer, writes the reviewer’s instructions from the specification and the change alone',
        ],
        [
          '`lilcaddie instructions show [--run <id>]`',
          'Prints the reviewer’s instructions last issued in a run, exactly as written',
        ],
        [
          '`lilcaddie artifact verify`',
          'Checks every artifact is unedited and reproducible',
        ],
        [
          '`lilcaddie activity [--errors] [--tool <name>] [--source mcp|cli|harness] [--run <run-id>]`',
          'Every tool call and command, newest first',
        ],
        [
          '`lilcaddie activity summary [--run <run-id>]`',
          'Calls and errors per tool and command',
        ],
        [
          '`lilcaddie tune report`',
          'How phases came out, beside the instructions and memories an agent was shown. Also lists the lessons lilcaddie drafted from checks that failed repeatedly and then passed, for you to keep with `lilcaddie approve <decision-id>` or turn down with `lilcaddie reject <decision-id>`, and the memories and lessons the counts put forward for a skill or a gate',
        ],
        [
          '`lilcaddie tune replay <case-file|run-id> [--candidate <folder>] [--include <path>]... [--rounds <n>] [--timeout-ms <n>] (--command-file <file> | -- <command>)`',
          'Does the work of a frozen case again on a throwaway copy of the repository: from the commit the case began at, under the definitions as they are now, with a candidate’s one reworded file over them if `--candidate` names its folder. The copy has that one commit and none of the history; `--include` copies in what git ignores, such as installed dependencies; a person’s approval is left out of its loops. Starts your command in the copy round after round and judges the gates itself (`--command-file` names a file holding it on one line, which keeps its quoting); says the score, each check’s failures and the tokens recorded. Changes nothing here. The `tune` flow’s gates run it',
        ],
        [
          '`lilcaddie tune apply <slug>`',
          '**Human only.** Puts the candidate of a tuning that won into `.lilcaddie/`: the one file under `docs/tune/<slug>/candidate/`, exactly as it was measured. Refuses unless the record shows a completed run of the tune flow with that slug in which the candidate won; refuses a candidate edited since, and definitions that changed since. Then `lilcaddie trust`',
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
          '`lilcaddie sync [--check] [--force] [--harness <name>]`',
          'Writes `.lilcaddie/skills` and `.lilcaddie/commands` out for each harness. `--check` only reports, and exits 2 on drift',
        ],
        [
          '`lilcaddie mcp config <harness> [--sandbox]`',
          'Prints the MCP server entry to add to a harness’s configuration',
        ],
        [
          '`lilcaddie hooks config <harness>`',
          'Prints the hook settings without writing them',
        ],
        [
          '`lilcaddie hooks install <harness> [--all]`',
          '**Human only.** Merges lilcaddie’s hooks into a harness’s settings. `--all` adds the two that record every tool call',
        ],
        [
          '`lilcaddie hooks uninstall <harness>`',
          '**Human only.** Removes exactly what `hooks install` added',
        ],
        [
          '`lilcaddie harness try <harness> [--keep] [-- <command>]`',
          '**Human only.** Starts one real session of a harness in a throwaway repository and reports, check by check, which of lilcaddie’s hooks and tools it honoured. It uses your own subscription or key, and no trial has been run with a real harness yet',
        ],
        [
          '`lilcaddie statusline install`',
          '**Human only.** Makes `lilcaddie statusline` Claude Code’s status line, in your own settings (`--project`: this repository’s). It is the only thing Claude Code tells how much of a subscription’s 5-hour and weekly limits is used; Claude Code then runs it with its status on stdin, and it keeps the limits in `~/.lilcaddie/limits.jsonl` for the dashboard to draw. A status line of your own is left alone',
        ]
      )
    ),
    topic(
      'commands-sandbox',
      'The sandbox',
      table(
        ['Command', 'Does'],
        [
          '`lilcaddie sandbox build [--harness <name>] [--acp] [--print]`',
          'Builds the sandbox image. `--print` shows the Dockerfile and builds nothing',
        ],
        [
          '`lilcaddie sandbox on [--fresh]`',
          'Keeps this repository’s record in the sandbox. The record so far is taken along, unless `--fresh`',
        ],
        ['`lilcaddie sandbox off`', 'Keeps the record in the repository again'],
        [
          '`lilcaddie sandbox stop`',
          'Stops this repository’s helper container; the next command starts it again',
        ],
        [
          '`lilcaddie sandbox usage`',
          'Shows what the sandbox takes on this machine’s disk, largest first. Changes nothing',
        ],
        [
          '`lilcaddie sandbox clear [--older-than <hours>] [--copies] [--build-cache] [--kept] [--state-of <repository>] [--remove]`',
          '**Human only.** Lists what old runs left behind and what removing it frees; removes it only with `--remove`. Never the login, an image, or a record that is not named; the record a run waits on for you only with `--kept`',
        ],
        [
          '`lilcaddie sandbox run [--branch <name>] [--committed-only] [--include <path>] [--own-record] [--network allow [--allow-host <host>]] [--idle <minutes>] -- <command>`',
          'Runs a command in the sandbox: a container that holds a copy of this repository and nothing else of yours. What the run commits comes back as a new branch. `--network allow` lets it reach only the hosts its harness calls. `--own-record` gives the run a new, empty record of its own, so that another run of this repository can go beside it',
        ],
        [
          '`lilcaddie run [--harness <name>[:<role>]]... [--via <cli|acp>] [--loop <name> [--goal <text>]] [--rounds <n>] [--round-timeout-ms <n>] [--waits <n> [--wait-minutes <n>]] [--retries <n>] [--stall-minutes <n>] [-- <command>]`',
          '**Human only.** Drives a run with nobody there. In the sandbox, on a copy of this repository, a harness (Claude Code unless told) is started round after round in its own ask-nothing mode, and lilcaddie judges the run’s gates after each round. It ends when the run completes, stops for you, the rounds are spent (10 unless told, 50 at most), or a round ends with an error. `--retries <n>` starts the same harness again after a round that ended with an error, ran out of time or went quiet, waiting 10 seconds and then twice as long each time, 300 at most; `--stall-minutes <n>` stops a round once nothing has been recorded for that long; a tool call is recorded when it ends, so give it more minutes than the longest single command takes, your test suite included. Both are off unless given. It approves nothing. The work comes back as a branch. Takes the options of `sandbox run` for the copy, the network and the limits. Log the harness in once first: `lilcaddie sandbox run -- claude`. It has driven Claude Code, on Windows; no other harness yet',
        ],
        [
          '`lilcaddie drive [--harness <name>[:<role>]]... [--via <cli|acp>] [--loop <name> [--goal <text>]] [--rounds <n>] [--round-timeout-ms <n>] [--waits <n> [--wait-minutes <n>]] [--retries <n>] [--stall-minutes <n>] [-- <command>]`',
          'What `lilcaddie run` starts in the sandbox: the rounds themselves. It refuses to run anywhere else, so you do not type it. Several harnesses are tried in the order given: a round goes to the first that may do the phase, and one whose round fails hands on to the next. `--via acp` starts them over the Agent Client Protocol',
        ],
        [
          '`lilcaddie sandbox run --in-place [--state volume] -- <command>`',
          'The same, with the repository itself mounted in place of a copy',
        ],
        [
          '`lilcaddie sandbox scan [--image <name>] [--scanner <program>]`',
          'Looks in the sandbox image for packages with known vulnerabilities, with Trivy, which you install yourself',
        ]
      ),
      note(
        'Five more are run by a harness or by lilcaddie itself, not by you: `lilcaddie hook`, `lilcaddie sandbox mcp`, `lilcaddie sandbox serve`, `lilcaddie sandbox proxy` and `lilcaddie sandbox adopt`.'
      )
    ),
    topic(
      'commands-harness',
      'Commands in your harness',
      text(
        'After `lilcaddie setup` (or `lilcaddie sync`), these are available in the harness itself. Each asks lilcaddie what the application is before it acts.'
      ),
      table(
        ['Command', 'Does'],
        ['`/lilcaddie-feature <idea>`', 'Starts the `feature` flow'],
        [
          '`/lilcaddie-feature-clarify`',
          'Asks more questions about a feature’s specification once it is written, and adds them to its record of what was asked',
        ],
        ['`/lilcaddie-bug <what is wrong>`', 'Starts the `bug` flow'],
        [
          '`/lilcaddie-incident <what is broken>`',
          'Starts the `incident` flow for an outage or an unexplained failure',
        ],
        ['`/lilcaddie-migrate`', 'Starts the `migration` flow'],
        ['`/lilcaddie-tech-debt`', 'Starts the `tech-debt` flow'],
        [
          '`/lilcaddie-bind <the framework>`',
          'Starts the `bind` flow, which binds the rule packs to your framework',
        ],
        ['`/lilcaddie-product-idea`', 'Starts the `product-idea` flow'],
        ['`/lilcaddie-security`', 'Starts the `security` flow'],
        [
          '`/lilcaddie-onboard`',
          'Surveys the application and records what it is',
        ],
        [
          '`/lilcaddie-teach <file>`',
          'Starts the `teach` flow for an instruction file',
        ],
        [
          '`/lilcaddie-tune <the text>`',
          'Starts the `tune` flow for a phase’s instructions or a skill',
        ],
        [
          '`/lilcaddie-perf <the function>`',
          'Starts the `perf` flow for one function to make faster',
        ],
        [
          '`/lilcaddie-spike <the work>`',
          'Starts the `spike` flow for work to investigate before building it',
        ],
        [
          '`/lilcaddie-testing <the tests>`',
          'Starts the `testing` flow for a test suite to improve',
        ],
        [
          '`/lilcaddie-pr-sync [<number>]`',
          'Starts the `pr-sync` flow for the pull request of the branch checked out',
        ],
        [
          '`/lilcaddie-agent-instructions <the project>`',
          'Starts the `agent-instructions` flow for a project whose agent instructions are to be written or refined',
        ],
        [
          '`/lilcaddie-quick <the change>`',
          'Starts the `quick` flow for a small change of at most ten files',
        ],
        [
          '`/lilcaddie-task <the change>`',
          'Starts the `task` flow for a change of at most 25 files',
        ],
        [
          '`/lilcaddie-next`',
          'Continues the current run: do the phase and advance',
        ],
        [
          '`/lilcaddie-status`',
          'Shows where the current run stands, changing nothing',
        ],
        [
          '`/lilcaddie-audit`',
          'Audits the current run for gaps and contradictions, changing nothing',
        ],
        [
          '`/lilcaddie-create`',
          'Designs a loop of your own with you, and writes it once you agree',
        ],
        [
          '`/lilcaddie-visual <screen>`',
          'Takes screenshots of a user interface, holds each to the rules of good interface design, and reports what breaks them. In a run, the pictures and findings show on the run’s page',
        ],
        [
          '`/lilcaddie-view`',
          'Opens the dashboard in your browser, read-only, for as long as the session lasts. For its buttons, type `lilcaddie view` in a terminal of your own',
        ],
        [
          '`/lilcaddie-brief`',
          'Catches you up: what needs you, what is working, what ended since the last brief',
        ],
        [
          '`/lilcaddie-report [<hours>]`',
          'Says what happened over the last day, or the hours named, as one page',
        ],
        [
          '`/lilcaddie-doctor`',
          'Checks the repository is set up to work, and says what to do about anything that is not',
        ],
        [
          '`/lilcaddie-help <question>`',
          'Answers a question about using lilcaddie',
        ]
      ),
      note(
        'A flow’s command exists once that flow is installed. Codex has no project command format lilcaddie knows of, so it gets skills only.'
      )
    ),
    topic(
      'commands-tools',
      'The agent’s tools',
      text('Over MCP, an agent in any harness has thirty-eight tools:'),
      table(
        ['Tool', 'Does'],
        [
          '`loop_status`',
          'Where the work stands and what to do now. Called first, every session; with `ticket`, the whole ticket the run was started on, as it was read then',
        ],
        [
          '`loop_start`',
          'Starts a named loop; with `ticket`, the run names the ticket it is work on, such as `T-12`; the ticket is read first in a linked checkout, as by `lilcaddie start`; with `worktree`, in a new checkout beside the repository, which the session’s tools then answer from until that run ends',
        ],
        [
          '`loop_advance`',
          'Declares the phase finished; lilcaddie judges and decides',
        ],
        [
          '`loop_route`',
          'Lets the orchestrator choose the next loop (`dry_run` to preview)',
        ],
        ['`gate_check`', 'Evaluates the gates of a live run without moving it'],
        [
          '`evidence_add`',
          'Records something observed; for a review, how it was made',
        ],
        [
          '`evidence_observe`',
          'Has lilcaddie run a command and record the result it saw itself',
        ],
        ['`output_set`', 'Sets a declared output'],
        [
          '`decision_record`',
          'Records a choice, with reversibility and confidence',
        ],
        [
          '`waiver_record`',
          'Records that one finding, or one file, of a gate of the current phase may stand, with the reason. It counts in this run at once, and the run is held when the phase’s gates pass until a person confirms or refuses it',
        ],
        [
          '`waiver_list`',
          'The waivers recorded here, newest first: what each covers, its state, who recorded it and why',
        ],
        [
          '`standards_obligations`',
          'What the current run owes to published standards and the architecture patterns: each rule its specification’s Capabilities section pulls in, where it comes from, and the fixed check run at verification',
        ],
        [
          '`standards_explain`',
          'One rule-pack control, pack, pattern, concept or capability tag: what it asks, which standard it comes from, how it is checked',
        ],
        [
          '`standards_check_binding`',
          'Tries each binding on its own samples: every concept’s check must pass its good samples and fail its bad ones',
        ],
        ['`memory_write`', 'Keeps a lesson for future sessions'],
        [
          '`memory_recall`',
          'Searches what earlier sessions learned, and what is attached to a file',
        ],
        [
          '`memory_retire_request`',
          'Asks for a memory to be retired; a person approves or turns it down',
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
        [
          '`map_part`',
          'Shows how one part of the application, or the whole of it, fits in: what it holds, its connections, explanation, advice and rules',
        ],
        [
          '`map_propose`',
          'Proposes text for the architecture map. It waits for a person to approve it',
        ],
        [
          '`map_check`',
          'Checks the project’s written rules with its own lint and typecheck commands, and records which are met and which are broken. Refused until a person has run `lilcaddie trust`',
        ],
        ['`artifact_render`', 'Renders an artifact'],
        [
          '`instructions_issue`',
          'Writes a reviewer’s instructions from the specification and the change alone; answers with their path and fingerprint',
        ],
        ['`ledger_query`', 'Reads the history'],
        [
          '`insights_report`',
          'What happened over the last day, as one page to give the person whole: what is worth a look, the runs, the checks that failed, who worked, what was refused',
        ],
        [
          '`work_list`',
          'The queue: what is ready to take, what waits, who holds what',
        ],
        [
          '`work_propose`',
          'Proposes a piece of work. It waits for a person to accept it',
        ],
        [
          '`work_claim`, `work_release`',
          'Takes a piece of ready work for a time; gives it back',
        ],
        [
          '`work_done`',
          'Marks work done, on a run of this record that completed: under a claim the agent holds, on a run started after it claimed the work',
        ],
        [
          '`files_reserve`, `files_release`',
          'Reserves the files the agent is about to change, so that another agent’s write to them is refused; ends its own reservations',
        ],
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
          '`LILCADDIE_ROOT`',
          'Use this directory as the project, instead of searching upward',
        ],
        ['`LILCADDIE_DB`', 'Use this file as the store'],
        [
          '`LILCADDIE_JOURNAL`',
          '`wal` to opt in to WAL journaling; the default is `delete`',
        ],
        [
          '`LILCADDIE_KEYS`',
          'Keep your signing key in this directory instead of `~/.lilcaddie/keys`',
        ],
        [
          '`LILCADDIE_APPLICATIONS`',
          'Keep your list of applications in this file instead of `~/.lilcaddie/applications.json`',
        ],
        [
          '`LILCADDIE_AGENT`',
          'The agent name a session sends and listens as, such as `claude:reviewer`',
        ],
        [
          '`NO_COLOR` / `FORCE_COLOR`',
          'Turn the colour of the command line off, or on where it would be off. `TERM=dumb` and `--no-color` on any command also turn it off',
        ],
        [
          '`LILCADDIE_SANDBOX`',
          'Set to `1` inside the sandbox image. Setting it yourself makes nothing a sandbox: lilcaddie also looks for a file only the image has',
        ]
      ),
      code('sh', 'LILCADDIE_ROOT=/path/to/repository lilcaddie status')
    ),
  ],
};
