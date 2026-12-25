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

export const HOWTO: DocSection = {
  id: 'howto',
  title: 'How-to guides',
  lead: 'One task per guide, each with the lines to type. Most of what you will want to change is data in `.lilcaddie/`, and needs no code.',
  topics: [
    topic(
      'howto-start',
      'Start a piece of work',
      text('In your harness, with a flow’s command:'),
      code(
        'text',
        '/lilcaddie-feature Export the orders table as CSV',
        'In the harness'
      ),
      text('Or in a terminal, naming any loop the project defines:'),
      code(
        'sh',
        [
          'lilcaddie loops                                   # what can be started',
          'lilcaddie start feature --goal "Export the orders table as CSV"',
          'lilcaddie status                                  # the first phase, and what it asks',
        ].join('\n')
      ),
      text(
        'A checkout has one live run at a time. `lilcaddie start <loop> --force` aborts the live run first. To work on two things at once, use a git worktree for each: every checkout has its own record, and the dashboard’s **Work › This repository** page shows them side by side.'
      )
    ),
    topic(
      'howto-continue',
      'Continue in another session, or another harness',
      text(
        'Nothing has to be handed over. The run is in lilcaddie’s record, not in the session.'
      ),
      steps(
        'Open any harness you set up, in the same repository.',
        'Type `/lilcaddie-next`, or just ask the agent to continue. Its first call, `loop_status`, tells it the phase, what to do now, the checks, and what earlier sessions learned.',
        'To look without changing anything, use `/lilcaddie-status` in the harness or `lilcaddie status` in a terminal.'
      )
    ),
    topic(
      'howto-phone',
      'Watch from your phone',
      text(
        'The dashboard listens on the machine’s own address only. To open it from a phone of yours, give it the name your private network gives the machine, and a key that stays the same:'
      ),
      code(
        'sh',
        'lilcaddie view --host box.tailnet.ts.net --keep-key --no-open',
        'On the machine'
      ),
      steps(
        'Have your own network carry requests for that name to port 4747 of the machine: a private network’s own proxy, or a port forwarded by the SSH app on the phone (which needs no `--host`).',
        'Open the address lilcaddie printed after “From another device of yours”, once. The browser keeps the key for thirty days.',
        'Open **Who is working**: every session heard from in the last day, across your applications.',
        'To be sent a link when something waits, add `"viewer": "https://box.tailnet.ts.net/"` to `notify.json` in your own lilcaddie directory. A notice about a run then opens that run’s page.',
        'To keep the page on the phone’s home screen, use the browser’s own “Add to Home Screen”. It then opens at **Waiting on you**, without the browser’s bars.'
      ),
      note(
        'The dashboard is for looking. It approves nothing. You approve at a terminal on the machine, which an SSH app on the phone gives you, or from the chat, with a phone you enrolled before you left (`lilcaddie device add phone --site`). Not yet tried from a phone.'
      )
    ),
    topic(
      'howto-away',
      'Leave the machine and still be told',
      text(
        'A notice is sent when a run stops for you, completes or fails. The times you most need telling are the ones when nothing happens at all: the session ended, the harness reached its usage limit, the machine went to sleep. From a phone, each looks like work still going on. Before you leave, run one command in a terminal on the machine and leave it running:'
      ),
      code('sh', 'lilcaddie away --host box.tailnet.ts.net', 'On the machine'),
      steps(
        'Read what it prints first: what is set up, what is missing, and what to do about each. `lilcaddie doctor --away` prints the same and ends.',
        'Run `lilcaddie notify test` once, and look for the notice on the phone. An address that takes a notice has not yet shown it to you.',
        'Leave `lilcaddie away` running. Once a minute it looks at this repository’s run and at your usage limits. It tells you of an active run nothing has been recorded in for 20 minutes (`stalled`) and of a usage limit 80% used (`limit`), once each.',
        'Add `"heartbeat"` to `notify.json`: an address from a service that tells you when it stops being asked for. `lilcaddie away` asks for it every five minutes. It is the only way to hear that the machine went to sleep.',
        'Add `"quiet": {"from": "22:00", "to": "07:00"}` to be left alone at night. What happened meanwhile is counted, and the count is sent in the morning.'
      ),
      code(
        'json',
        [
          '{',
          '  "url": "https://ntfy.sh/a-topic-only-you-know",',
          '  "viewer": "https://box.tailnet.ts.net/",',
          '  "heartbeat": "https://hc-ping.com/an-id-only-you-know",',
          '  "quiet": {"from": "22:00", "to": "07:00"}',
          '}',
        ].join('\n'),
        'notify.json, in your own lilcaddie directory'
      ),
      note(
        '`lilcaddie away` decides nothing and changes nothing in the repository, and it does not keep the machine awake: set that in the system’s own power settings. A usage limit is read for Claude Code only, once `lilcaddie statusline install` has been run. Not yet left running for a day, or tried against a real push service.'
      )
    ),
    topic(
      'howto-two-agents',
      'Have one agent build and another review',
      text(
        'Say whose a phase is in the loop file. `by` names the agent it is for; `apartFrom` names phases whose agent may not do this one:'
      ),
      code(
        'json',
        [
          '{',
          '  "id": "review",',
          '  "by": "reviewer",',
          '  "apartFrom": ["build"],',
          '  "gates": [{"type": "evidence", "kind": "review"}]',
          '}',
        ].join('\n'),
        'One phase of .lilcaddie/loops/<loop>.json'
      ),
      steps(
        'Start each session under a name: `LILCADDIE_AGENT=claude:builder` for one, `LILCADDIE_AGENT=codex:reviewer` for the other. Without one a session goes by its harness.',
        'The builder works until the run reaches `review`. Its status then says the phase is not its own, and it is let go.',
        'The reviewer continues with `/lilcaddie-next`. An agent the phase is not for is refused its advance, its evidence and its outputs there.',
        'Where both work in one checkout at once, each reserves the files it is about to change with `files_reserve`, and the other’s write to them is refused.'
      ),
      note(
        'This keeps cooperating agents to their parts. A session is who it was started as: it is not proof of who did the work.'
      )
    ),
    topic(
      'howto-approve',
      'Approve, reject or end a waiting run',
      code(
        'sh',
        [
          'lilcaddie status                                # why it waits',
          'lilcaddie approve                               # the current run continues',
          'lilcaddie approve <run-id> --note "Reviewed the diff"',
          'lilcaddie approve <decision-id>                 # one pending decision',
          'lilcaddie reject <decision-id> --note "Keep the old schema"',
          'lilcaddie abort --reason "Superseded"           # end it instead',
        ].join('\n')
      ),
      text(
        'Before it records the approval of a run, `approve` prints what the run rested on: its waivers, its accepted changes, and each gate that passed on something lilcaddie did not see for itself. `lilcaddie residue` prints the same and approves nothing. Approving a run that was handed to you lets it continue from the phase it stopped in. These commands are yours alone: run from inside an agent, they are refused. The dashboard shows the exact line for each thing that waits, with a Copy button.'
      )
    ),
    topic(
      'howto-protect',
      'Fail a phase when its tests were rewritten',
      text(
        'Name the paths a phase must leave unchanged with `protect`. lilcaddie hashes them when the phase begins and fails the phase if they differ when it ends. With hooks installed, the edit is refused before it is made.'
      ),
      code(
        'json',
        [
          '{',
          '  "id": "fix",',
          '  "instructions": "Fix the bug without changing the test.",',
          '  "protect": ["test/**"],',
          '  "gates": [{"type": "command", "run": "npm test"}]',
          '}',
        ].join('\n'),
        'A phase in .lilcaddie/loops/<name>.json'
      )
    ),
    topic(
      'howto-allow',
      'Keep a phase to the files it is about',
      text(
        '`allow` is the inverse of `protect`: the only paths that may change during the phase. Anything else that changed fails the phase. It needs a git repository.'
      ),
      code(
        'json',
        [
          '{',
          '  "id": "write-docs",',
          '  "instructions": "Document the new endpoint.",',
          '  "allow": ["docs/**", "README.md"],',
          '  "gates": [{"type": "file", "path": "docs/api/*.md"}]',
          '}',
        ].join('\n'),
        'A phase in .lilcaddie/loops/<name>.json'
      )
    ),
    topic(
      'howto-observed',
      'Require proof that a command really passed',
      text(
        'Evidence recorded with `evidence add` is the agent’s word: “the tests pass” is a sentence it wrote. A gate with `"observed": true` counts only a command lilcaddie ran itself:'
      ),
      code(
        'json',
        '{"type": "evidence", "kind": "test-run", "observed": true, "commands": ["npm test"]}',
        'A gate'
      ),
      code('sh', 'lilcaddie observe --kind test-run -- npm test'),
      bullets(
        'lilcaddie records the exit code it saw and a fingerprint of the working tree. The run counts only while **nothing has been edited since**, which needs a git repository; `"fresh": false` drops that.',
        'Nothing is recorded where a file changed **while the command ran**. Where the command itself writes files git does not ignore, such as a report, name them in the gate: `"writes": ["reports/**"]`.',
        '`commands` names the run the gate asks for. Without it, any observed command of that kind counts, and `lilcaddie observe --kind test-run -- true` exits 0.',
        'A run that proves little is flagged: no tests ran, or the command selects part of a suite. `"rejectWeak": true` refuses it.',
        'An agent does the same with the `evidence_observe` tool. With hooks installed, an agent that starts the command in its own shell is refused once and told the line to run instead.'
      ),
      text(
        'A `command` gate is the alternative where lilcaddie should run the command at the gate, every time. Observed evidence is for a run that is expensive, or that has to have happened at a particular point.'
      )
    ),
    topic(
      'howto-review-method',
      'Say how a review was made, and require it',
      text(
        'A review is evidence an agent reports, and the weakest kind is a review by the session that wrote the work. A record can say which kind it is:'
      ),
      code(
        'sh',
        'lilcaddie evidence add review "Read the diff against the spec; approve" --method separate'
      ),
      bullets(
        '**`separate`**: a session that did not write the work made it.',
        '**`author`**: the session that wrote the work made it. The record carries a caveat, which the gate that counts it states, the answer to recording it states, and the run’s report states.',
        'The method is what the recorder says. lilcaddie does not observe which session wrote a review: it keeps the word in the ledger with the record, where it cannot be changed afterwards, and it marks `author`. An agent does the same with the `method` field of the `evidence_add` tool. Evidence of any kind may state a method.'
      ),
      code(
        'json',
        '{"type": "evidence", "kind": "review", "needsMethod": true}',
        'A gate'
      ),
      bullets(
        '`"needsMethod": true` counts only the records that state a method. A record that does not is left out, and the gate says how many were.',
        '`"rejectWeak": true` leaves out every record that carries a caveat, so with both set only a `separate` review passes the phase.',
        'Without either, the gate counts records as it always has, and states the caveat of any it counted.',
        'The code review phase of the shipped `feature`, `task`, `bug`, `migration`, `security` and `tech-debt` flows sets `needsMethod`. It accepts an `author` review and its report says, under the verdicts, that the review was the weaker kind. A loop installed before this keeps the gate it has until its flow is installed again.'
      ),
      text(
        'A review that states its method is answered with **what the checks of the run let through**: each waiver that set a finding aside, with its gate, scope and reason, and each caveat on the run’s evidence. At most 50 are listed, with the total. The list comes in the answer, so the verdict is on the record before the reviewer is shown what the checks did not confirm. If the list changes a finding, the review is corrected and recorded again; a second review recorded in the same visit to the phase is marked as made after the list was shown, and the report says which each was.'
      )
    ),
    topic(
      'howto-review-findings',
      'Hold a later review to the findings of an earlier one',
      text(
        'When a code review sends the work back, its document is rewritten by the next review, and a finding can vanish in the rewrite without anyone deciding it was fixed. So lilcaddie keeps the findings: at every judging of a review phase the gate `findings-answered` reads the table under "Findings" and puts each row’s id, severity and the first 300 characters of its problem, with the verdict, into the ledger.'
      ),
      text(
        'On the next visit the status lists the earlier findings, and so do the instructions the reviewer of a `feature` or `task` run is given. The review answers each one under a heading of its own:'
      ),
      code(
        'markdown',
        '## Earlier findings\n\n- R-1 closed — every field is quoted now (src/orders/export.ts:40).\n- R-2 open — the name is unchanged; it stays Minor.',
        'review.md'
      ),
      bullets(
        'A line is an answer when it starts with the id, says `closed` or `open` as its next word, and goes on to say why.',
        'The gate does not pass while a finding has no answer, and it names the ones that have none.',
        'It does not pass an approving verdict while a finding first kept as Critical or Important is answered `open`. A finding keeps the severity it was first given.',
        'A third review answers the findings of the first two again, since the work has changed again. A new finding takes an id no earlier finding had.',
        'It also refuses two findings with one id, a severity that is not Critical, Important or Minor, more than 200 findings, and a review that sends the work back with no finding written as a row of the table. A review refused for one of these is still kept by the rows that could be read.',
        'The run’s report lists each finding of a review that sent the work back with how it ended: `closed`, `open`, or not answered.'
      ),
      text(
        '**What this does not do.** `closed` is the reviewer’s word: lilcaddie makes sure every finding is answered and that the answer is on the record, and does not check that the problem is gone. The review phase of the shipped `feature`, `task`, `bug`, `migration`, `security` and `tech-debt` flows has the gate; a loop installed before this keeps the gates it has until its flow is installed again.'
      )
    ),
    topic(
      'howto-invariants',
      'Keep every run away from a file',
      text(
        '`protect` belongs to a phase, and a loop file can leave it out. An invariant belongs to the project and holds in every phase of every loop:'
      ),
      code(
        'json',
        '{"invariants": {"protect": [".env", "pnpm-lock.yaml", "infra/prod/**"]}}',
        '.lilcaddie/config.json'
      ),
      text(
        'The files are compared with how they stood when the run started, so moving to another phase does not hide a change. When a run really must change one, a person says so, from their own terminal:'
      ),
      code(
        'sh',
        'lilcaddie break-glass --reason "This run rotates the staging secret." --path .env --minutes 30'
      ),
      text(
        'That overrides the invariant for one run, for the paths named, until it expires: an hour unless you say, a day at most. Each accepted change is recorded with the reason.'
      )
    ),
    topic(
      'howto-policy',
      'Change how forgiving a step is',
      text(
        'By default a phase may fail its gates 3 times and be retried; the fourth failure escalates the run to a person. A run also stops after 30 gate evaluations, counted from its start or from the last time a person approved it, so approving a run that ran out gives it 30 more. An advance refused because the files changed while the gates ran is counted as an evaluation as well, though none of its results is recorded, so a gate whose command keeps writing a file git does not ignore ends with a person and not in a loop. Change the defaults for the project:'
      ),
      code(
        'json',
        [
          '{',
          '  "policy": {',
          '    "retry": 3,',
          '    "then": "escalate",',
          '    "maxIterations": 30,',
          '    "stallAfter": 0,',
          '    "maxTokens": 0',
          '  }',
          '}',
        ].join('\n'),
        '.lilcaddie/config.json'
      ),
      table(
        ['To', 'Set'],
        [
          'Give one phase more or fewer retries',
          '`"onFail": {"retry": 5, "then": "escalate"}` on the phase',
        ],
        [
          'Send a failing phase back to an earlier one',
          '`"onFail": {"retry": 2, "then": {"goto": "plan"}}`',
        ],
        ['End the run instead of asking a person', '`"then": "abort"`'],
        [
          'Give one loop a bigger total',
          '`"budget": {"maxIterations": 50}` on the loop',
        ],
        [
          'Stop retrying when nothing changes',
          '`"stallAfter": 3`: three identical failures running escalate at once',
        ],
        [
          'Stop a run that is spending without getting anywhere',
          '`"maxTokens": 2000000`: a phase that fails after the run has used that many tokens escalates. Counted from what the hooks record (Claude Code only), which is a guide and no proof; your approval starts the count afresh',
        ],
        [
          'Let more or fewer pieces of queued work be claimed at once',
          '`"work": {"maxClaimed": 4}` beside `"policy"`: 8 unless you say, 64 at most',
        ],
        [
          'Keep two sessions from overwriting each other in one checkout',
          '`"checkout": {"oneWriter": true}` beside `"policy"`: the first session to write holds the checkout and a second is refused its file writes, until the first has done nothing for 30 minutes or you run `lilcaddie checkout release`. Needs the hooks; a file written by a shell command is not refused, but a git command that throws the first session’s changes away is',
        ],
        [
          'See what lilcaddie would stop before it stops anything',
          '`"guard": {"mode": "monitor"}` beside `"policy"`: a call the pre-tool hook would have refused goes through, the agent is told why it would have been refused, and it is kept. `lilcaddie guard` lists what was kept; `lilcaddie doctor` and `lilcaddie brief` say the guard refuses nothing while it is on. Gates are judged as ever. Take the setting out to refuse again',
        ],
        [
          'Show a run’s decisions to more or fewer later runs',
          '`"memory": {"decisionRuns": 5}` beside `"policy"`: a decision recorded in a run is shown to that run and to this many later runs of its loop, 3 unless you say, 50 at most; 0 shows it to its own run only, and `"always"` never leaves one out. A decision left out is still found by `lilcaddie memory recall` and listed by `lilcaddie memory list`, and a status says how many were left out',
        ]
      )
    ),
    topic(
      'howto-pull-request',
      'Keep a run open until its pull request is ready',
      text(
        'Add a phase whose gate is `pr-ready`. It asks GitHub’s `gh` about the pull request of the branch being worked on and passes only when every check has passed, no reviewer asks for changes and nothing conflicts:'
      ),
      code(
        'json',
        '{"id": "pull-request", "gates": [{"type": "custom", "name": "pr-ready", "options": {"waitMinutes": 10}}]}',
        'A phase'
      ),
      text(
        'When a check fails the agent is told which, with its address, and goes back to work; while checks are still running the gate waits as long as `waitMinutes` says, 30 at most. It only reads: it opens, merges and comments on nothing.'
      ),
      note(
        'Where `gh` is missing or not signed in, the gate says it could not judge and the run comes to you. It has been run against GitHub only.'
      )
    ),
    topic(
      'howto-try-gate',
      'Try a gate before it can block',
      text(
        'A new gate that blocks correct work costs more than it saves. Put it in observe mode first:'
      ),
      code(
        'json',
        '{"type": "custom", "name": "license-check", "mode": "observe"}',
        'A gate'
      ),
      text(
        'It is evaluated and recorded exactly as it would be, and never blocks. Read what it has been saying, and remove `mode` when it is right:'
      ),
      code('sh', 'lilcaddie ledger query --kind gates.*'),
      note(
        'Decide beforehand when that will be. A gate left in observe mode for good checks nothing.'
      )
    ),
    topic(
      'howto-custom-gate',
      'Check something no built-in gate does',
      text(
        'A custom gate is a file, `.lilcaddie/gates/<name>.mjs`, whose default export decides pass or fail. A loop refers to it by the file’s name.'
      ),
      code(
        'js',
        [
          'export default async (context, gate) => {',
          "  const result = await context.exec('npm run coverage --silent');",
          '  const percent = Number(/(\\d+(\\.\\d+)?)%/.exec(result.output)?.[1]);',
          '  const wanted = Number(gate.options.percent ?? 80);',
          '  return {',
          '    pass: percent >= wanted,',
          "    message: 'Coverage is ' + percent + '%; ' + wanted + '% is required. Add tests for the uncovered lines.',",
          '  };',
          '};',
        ].join('\n'),
        '.lilcaddie/gates/coverage-above.mjs'
      ),
      code(
        'json',
        '{"type": "custom", "name": "coverage-above", "options": {"percent": 85}}',
        'A gate'
      ),
      table(
        ['`context.`', 'Gives'],
        ['`root`', 'Absolute path of the repository'],
        ['`phase`', 'The current phase’s definition'],
        [
          '`exec(command, options)`',
          'Runs a shell command; resolves to `{code, timedOut, output}`, with `cut: true` where only the end of a long output was kept and `ran: false` where the command could not be run. Rejects where the command is refused',
        ],
        [
          '`evidence(kind, scope)`',
          'Evidence records of that kind, in this `phase` or `run`',
        ],
        ['`outputs()`', 'Outputs recorded so far in this run'],
        ['`approvals()`', 'Human approvals granted in this phase'],
        [
          '`artifact(name)`',
          'The latest render of an artifact: `{path, sha256}` or null',
        ],
        [
          '`fingerprint()`',
          'The working tree’s fingerprint now, or null outside git',
        ],
        [
          '`changes()`',
          'Files changed since the phase began, or null if unknowable',
        ],
        [
          '`runChanges()`',
          'Files changed since the run began, in every phase, or null if unknowable',
        ],
        [
          '`memories(prefix)`',
          'Active repository memories whose key starts with `prefix`',
        ],
        [
          '`wrote(file)`',
          'Says the gate itself wrote or deleted this file or folder',
        ]
      ),
      bullets(
        '**The message is a prompt.** The agent reads it, so say what is wrong and what to do.',
        '**Its imports may name only what you agreed to**: `.mjs`, `.js` and `.json` files under `.lilcaddie/gates/`, and what Node itself has built in. With an installed package or a file elsewhere the gate is not judged, and says what it asked for. Copy the file there, or run it as a command with `context.exec`. This does not stop a gate that sets out to load other code, for example with `createRequire` and a path outside `gates/`, so read a gate before you agree to it.',
        '**It fails closed.** A gate that throws, has a syntax error or returns anything but `{pass, message}` is a failed gate.',
        '**Wait for each command.** The gate’s answer is taken once every command it started has ended. One it asks for after that, for example from a timer it did not wait for, is not started, and its promise never settles. A command refused for want of your agreement ends the judging, even where the gate catches the refusal.',
        '**When it cannot judge at all**, because a tool is missing, return `{pass: false, evaluated: false, message}`: the run goes to a person instead of spending retries.',
        '**A pass stands for the files it judged.** If files change while the gates run, the pass is not recorded; a gate that writes a file of its own says so with `context.wrote(file)`.',
        '**An edit stops the runs it was judging**, until the file is put back or a person runs `lilcaddie repin`.'
      )
    ),
    topic(
      'howto-detector-gate',
      'Hold a phase to an outside detector’s report',
      text(
        'One custom gate ships with every flow for a check that is an outside program reporting what it found: `detector`. It runs the command you name, then reads the report that command wrote in SARIF 2.1.0, the format scanners and linters share. lilcaddie ships no detector and installs none.'
      ),
      code(
        'json',
        [
          '{',
          '  "type": "custom",',
          '  "name": "detector",',
          '  "id": "ui-detector",',
          '  "options": {',
          '    "command": "your-detector --sarif > reports/ui.sarif",',
          '    "report": "reports/ui.sarif",',
          '    "level": "warning",',
          '    "failedExit": [1],',
          '    "onlyIf": {"key": "has_ui", "equals": true}',
          '  }',
          '}',
        ].join('\n'),
        'A gate that runs a user-interface detector'
      ),
      table(
        ['Option', 'Means'],
        [
          '`command`',
          'The detector, run through the shell in the repository’s root. Required',
        ],
        [
          '`report`',
          'The file inside the repository the command writes its SARIF report to. Required',
        ],
        [
          '`level`',
          'The lowest level that counts: `error`, `warning` or `note`. `warning` unless set',
        ],
        [
          '`failedExit`',
          'Exit codes that mean the detector could not scan, as a list. None unless set',
        ],
        ['`timeoutMs`', 'How long the detector may run. 20 minutes unless set'],
        [
          '`onlyIf`',
          'An output and the value it must have for the gate to apply',
        ]
      ),
      text(
        'The command is run as you wrote it. A command such as `npx <name>` downloads and runs whichever version is newest that day: have the detector installed as one of the project’s own dependencies, or name its version in the command (`npx <name>@<version>`), so that what runs is what you agreed to.'
      ),
      bullets(
        '**Findings come from the report, never from the exit code.** Detectors do not agree on exit codes. A result counts when it is at or above `level`, is not suppressed in the report, and is a problem found (its `kind` is `fail` or unset).',
        '**It fails on any counted finding**, naming the first 50 as `file:line: [rule] message` and saying how many there are.',
        '**“Could not scan” is not judged.** The command cannot start, writes no report, writes one that is not SARIF 2.1.0, lists no run or is over 20 MB, exits with a code in `failedExit`, exits non-zero with nothing counted, or the report says a run did not succeed: the run goes to a person instead of spending retries.',
        '**The report is read from the file, not from what the command prints.** A detector that only prints its report is run with the shell’s redirection, as above, and the folder it redirects into must already exist. An earlier report is deleted before the command starts; a file at that path that is not a report is never deleted.',
        '**Its findings can be waived, by a person**, with `lilcaddie waive ui-detector --scope finding …`, up to 2,000 findings. An agent’s `waiver_record` is refused for this gate.'
      ),
      note(
        'Tried against a stand-in detector in the tests, and by hand on Windows with Semgrep 1.187 as the detector, in a throwaway project whose one phase the engine judged: findings failed the phase, a project with none moved on, and a missing program, a missing rules file and a time limit were each “not judged” or a failure. On Windows, Semgrep stops with an encoding error while writing its report unless `PYTHONUTF8=1` is set, and leaves an empty file; the gate said nothing was judged. Not tried: a user-interface detector, a run a harness drove, a redirected report on every shell lilcaddie supports.'
      )
    ),
    topic(
      'howto-signoff',
      'Require a person’s sign-off',
      text(
        'Add an `approval` gate to the phase that must not pass without you:'
      ),
      code(
        'json',
        [
          '{',
          '  "id": "ship",',
          '  "instructions": "Summarise what changed and wait for approval.",',
          '  "gates": [{"type": "approval"}]',
          '}',
        ].join('\n'),
        'A phase'
      ),
      text(
        'When the run reaches it, the agent is told to stop and the run shows under “Waiting on you”. `lilcaddie approve` lets it through.'
      )
    ),
    topic(
      'howto-route',
      'Chain loops together',
      text(
        'Without an orchestrator, you start each loop by name. With `.lilcaddie/orchestrator.json`, lilcaddie chooses the next loop from what has been recorded. Routes are tried in order and the first whose `when` holds wins. A route goes to a loop, to `$done` or to `$halt`.'
      ),
      table(
        ['Condition', 'True when'],
        [
          '`{"output": "triage.kind", "equals": "bug"}`',
          'That loop recorded that output',
        ],
        ['`{"run": "bugfix", "status": "completed"}`', 'Such a run happened'],
        [
          '`{"last": "bugfix", "status": "failed"}`',
          'The most recent run is that',
        ],
        ['`{"artifact": "report"}`', 'It is rendered and unedited'],
        ['`{"file": "docs/adr/*.md"}`', 'A file matches'],
        [
          '`{"gate": {"type": "command", "run": "npm test"}}`',
          'That gate passes',
        ],
        ['`{"all": [...]}`, `{"any": [...]}`, `{"not": ...}`', 'Combinators']
      ),
      code(
        'sh',
        [
          'lilcaddie route --dry-run   # which route would match, and why; changes nothing',
          'lilcaddie route             # take it',
          'lilcaddie reset             # after $done or a halt: begin a new piece of work',
        ].join('\n')
      ),
      text(
        'Routing happens only between runs. If the same route would be taken twice with nothing changed in between, the orchestrator halts instead of looping. [A triage loop that routes](#examples-routing) is a complete example.'
      )
    ),
    topic(
      'howto-report',
      'Produce a report from the record',
      text(
        'An artifact is a file rendered from the record of a run. Two files define one: where it goes, and its template.'
      ),
      code(
        'json',
        '{"output": "docs/runs/{{run.id}}.md", "template": "report.md"}',
        '.lilcaddie/artifacts/report.json'
      ),
      code(
        'markdown',
        [
          '# {{loop.name}} — {{run.id}}',
          '',
          '**Goal:** {{run.goal}}',
          '',
          '{{#each phases}}- [{{state}}] {{title}}',
          '{{/each}}',
          '## Evidence',
          '',
          '{{#each evidence}}- {{kind}}: {{summary}}',
          '{{else}}None recorded.',
          '{{/each}}',
        ].join('\n'),
        '.lilcaddie/artifacts/report.md'
      ),
      text(
        'Name it in a phase to have it rendered, and gate on it to require it:'
      ),
      code(
        'json',
        [
          '{',
          '  "id": "report",',
          '  "artifacts": ["report"],',
          '  "gates": [{"type": "artifact", "name": "report"}]',
          '}',
        ].join('\n'),
        'A phase'
      ),
      text(
        'A template can read `run`, `loop`, `phases`, `decisions`, `evidence`, `outputs`, `review`, `findings`, `exceptions` and `ledger`; each gate in `phases` says in `basis` what it rested on. It has values, a few filters (`json`, `len`, `upper`, `lower`, `trim`, `mark`, `passfail`) and `each`, `if` and `unless` blocks. It has no clock and no I/O, which is what makes a render reproducible.'
      ),
      note(
        'Never edit a rendered artifact: an edited report fails its gate. Record what is missing and render again. `lilcaddie artifact verify` checks every one.'
      )
    ),
    topic(
      'howto-sync',
      'Give every harness the same skill or command',
      text(
        'Each harness reads skills and commands from its own folders, in its own format. Keep one copy in `.lilcaddie/` and let `sync` write the rest.'
      ),
      code(
        'markdown',
        [
          '---',
          'description: Fix a numbered issue',
          '---',
          'Fix issue $ARGUMENTS. Start with loop_status.',
        ].join('\n'),
        '.lilcaddie/commands/fix-issue.md'
      ),
      code(
        'sh',
        [
          'lilcaddie sync            # write the harness files',
          'lilcaddie sync --check    # exit 2 if any of them has drifted; for CI',
        ].join('\n')
      ),
      bullets(
        'A skill is a folder, `.lilcaddie/skills/<name>/SKILL.md`, plus any files beside it. A phase names the skill an agent should use with `"skill": "<name>"`.',
        '`sync` records what it wrote in `.lilcaddie/sync.lock.json`. It will not overwrite a file it did not write, or one edited after it wrote it; `--force` replaces them.',
        'Commit the lockfile and the generated files, so a clone works without running anything.',
        'To pull commands from another repository, declare them in `agents.toml` and run `lilcaddie commands install`.'
      )
    ),
    topic(
      'howto-memory',
      'Keep a lesson for later sessions',
      code(
        'sh',
        [
          'lilcaddie memory add "Integration tests need the local database started first." --kind learning',
          'lilcaddie memory add "Never edit generated files under api/gen." --kind warning --scope "path:api/gen/**"',
          'lilcaddie memory recall "database"',
        ].join('\n')
      ),
      table(
        ['Scope', 'Shown'],
        ['`repo` (the default)', 'In every session in this repository'],
        ['`loop:<name>`', 'To runs of that loop'],
        [
          '`path:<glob>`',
          'When an agent is about to work on a file that matches',
        ]
      ),
      text(
        'An agent does the same with `memory_write` and `memory_recall`. Kinds are `fact`, `correction`, `decision`, `learning`, `preference` and `warning`. Writing under a `--key` that exists replaces that memory.'
      ),
      text(
        'A note outlives the code it was written about. `lilcaddie doctor` reads every note a session would be shown and lists the ones that name something that is gone: a path from the repository’s root that is not on disk, a file name such as `engine.ts` that no file in the code map has, or a name written as code between backticks (`writeMemory`, `refresh()`, the last part of `Engine.advance` when the map holds other members of `Engine`) that the code map does not define. Correct a note by writing it again under its key; retire one that no longer holds with `lilcaddie memory retire <id> --reason <text>`, which a person runs. The check changes nothing and is never a failure.'
      ),
      text(
        'It asks only whether the place exists, never whether what the note says of it is still true, and it does not see a function named without backticks. A plain word between backticks, a name in capitals, a path with a wildcard, an ignored path, a web address and a product written like a file (`Node.js`) are left alone. A name the code map defines nowhere is reported even if it was never this repository’s, which is why the line says “the code map does not define it”. Doctor says when there is no code map, or when files have changed since it was built: `lilcaddie index` brings it up to date.'
      )
    ),
    topic(
      'howto-verify',
      'Check the record is what happened',
      code(
        'sh',
        [
          'lilcaddie ledger verify                        # no event was edited; prints the head hash',
          'lilcaddie ledger verify --expect-head 9f2c…e41a  # and it is still the history you kept',
          'lilcaddie conformance                          # eleven numbered checks; exits 2 if any fails',
        ].join('\n')
      ),
      text(
        'Each event carries the hash of the one before, so an edited event breaks every hash after it. That shows the events agree with each other. It cannot show they are the events you had last week: someone who can write the file can rebuild the whole chain. What settles that is a head hash kept **somewhere the store’s writers cannot reach**: a commit message, a ticket, a report in git. `approve`, `break-glass` and `repin` print the head when a person acts.'
      ),
      text('To have what you approve signed:'),
      code(
        'sh',
        [
          'lilcaddie key init      # an Ed25519 key in ~/.lilcaddie/keys; give it a passphrase',
          'lilcaddie key enroll    # adds your public key to .lilcaddie/approvers.json; commit it',
        ].join('\n')
      ),
      note(
        'With a passphrase, lilcaddie asks for it at the terminal each time and takes it from nowhere else, so the key file alone is not enough to sign. Without one, a signature shows only that the key was used.'
      )
    ),
    topic(
      'howto-drift',
      'Continue a run that stopped because its rules changed',
      text(
        'A run records the hash of its loop, the policy and invariants in `config.json`, every custom gate it uses, and each meaning file its loop names. If any of them changes while the run is in progress, the run stops: otherwise the shortest way past a failing gate would be to edit the gate.'
      ),
      table(
        ['What changed', 'Do'],
        ['By accident', 'Put the file back. The run continues'],
        [
          'The policy, an invariant, a custom gate, the approvers, or a meaning file, on purpose',
          '`lilcaddie repin`: a person accepts the change for that run, and it is recorded',
        ],
        [
          'The loop file itself',
          '`lilcaddie abort`, then start another run. A changed loop cannot be accepted',
        ]
      )
    ),
    topic(
      'howto-test-proof',
      'Make the flows’ test gates prove more',
      text(
        'A gate that only sees an exit code cannot tell a crash from a failing test. Tell a flow where your commands write their reports, and its gates read them: JUnit XML, CTRF, Jest or Vitest JSON and Playwright JSON are understood, with no package to install.'
      ),
      code(
        'sh',
        [
          'lilcaddie flow install feature --force \\',
          '  --set test_command="node --test --test-reporter=junit --test-reporter-destination=reports/tests.xml" \\',
          '  --set test_report="reports/tests.xml"',
        ].join('\n')
      ),
      text(
        'With a report, the run carries proof from phase to phase: where tests are written they must fail, and their names are recorded; where they must pass, each recorded test must be in the report as passed, under the same name. One that was deleted, skipped or renamed fails the gate.'
      )
    ),
    topic(
      'howto-scanners',
      'Set up, change or do without the security scanners',
      text(
        'The security phase of the `feature`, `bug`, `migration` and `tech-debt` flows, and the `check` phase of `quick` and `task`, run Semgrep, Trivy and Gitleaks by default. lilcaddie does not install them: `setup` and `flow install` name the ones that are missing. In a new project, `init` and `setup` leave out a scanner that is not on your machine, and print the command that adds it.'
      ),
      code(
        'sh',
        [
          'lilcaddie flow install feature --force --set sast_command="semgrep scan --config p/python --error --metrics=off ."',
          'lilcaddie flow install feature --force --set secrets_command=""   # do without Gitleaks',
          'lilcaddie flow install feature --force --no-scanners              # do without all of them',
        ].join('\n')
      ),
      text(
        'A scanner that is not installed fails its gate with a message saying so. It is never taken as “no findings”. Without scanners the security phase rests on the written review alone, and its gate says so each time.'
      )
    ),
    topic(
      'howto-many',
      'Watch several repositories and worktrees',
      code(
        'sh',
        [
          'lilcaddie view --add ~/code/shop-api',
          'lilcaddie view --add ~/code/shop-web',
          'lilcaddie view',
        ].join('\n')
      ),
      text(
        '**Work › All applications** then shows each repository with one sentence on how its work stands. **Work › This repository** shows a repository checkout by checkout: the branch each is on, the run going on there, and how many files are changed and not committed. Opening a checkout shows every page for that checkout, with a strip across the top saying so.'
      )
    ),
    topic(
      'howto-standards',
      'Hold a feature to published standards',
      text(
        'Rule packs turn OWASP ASVS 5.0.0, NIST SP 800-63B, CWE and architecture patterns into checks lilcaddie runs itself. Nothing is checked until you say what the project is:'
      ),
      steps(
        'Set the risk profile, at your own terminal: `lilcaddie standards init --profile internal`. Commit the file it writes.',
        'In the specification of a `feature` or `task` run, the agent lists what the work does under `## Capabilities`, one tag to a bullet: `handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`, `parses-user-input`, or `none`.',
        'The specification phase resolves what those tags owe and records it. In `feature`, the architecture phase adds the patterns the design uses. The verification phase runs the checks. A rule that fails names its control and the standards it answers to; one that cannot be judged fails too, and says what it needs.',
        'Where a rule has to know your framework, bind it: `lilcaddie flow install bind`, then `/lilcaddie-bind <framework>`. You approve the binding with `lilcaddie standards approve <file> --reason "…"`.'
      ),
      code(
        'sh',
        [
          'lilcaddie standards obligations   # what the work owes, without recording anything',
          'lilcaddie standards check         # runs the checks, as verification would',
          'lilcaddie standards signoffs      # what a person approved or set aside',
        ].join('\n')
      ),
      text(
        'A file under `.lilcaddie/standards/` counts only as a person approved it: once it is edited it needs approving again, and once an approved pack is deleted the gate fails until you run `lilcaddie standards revoke <id>`. [Rules and architecture patterns](#standards) lists every rule and pattern and the file formats, and [Hold work to published standards](#commands-standards) every command.'
      ),
      note(
        'Built and tested, and not yet run by a model. Adapters ship for Node and Python only, and an `http` check needs your service already running.'
      )
    ),
    topic(
      'howto-pr-evidence',
      'Show a run’s gates on its pull request',
      text(
        'Two commands reach GitHub, both through your own `gh` and only when you ask. The first puts what the gates found on the pull request, as one comment that later posts replace:'
      ),
      code(
        'sh',
        [
          'lilcaddie pr evidence          # print it and send nothing',
          'lilcaddie pr evidence --post   # put it on the branch’s open pull request',
        ].join('\n')
      ),
      text(
        'The second runs in a CI job, judges the checkout again by a loop’s gates, and sets a commit status, `lilcaddie/gates`, that a branch rule can require:'
      ),
      code(
        'sh',
        'lilcaddie ci --loop feature --base origin/main --trust-base --status'
      ),
      note(
        'Tested against recorded answers of `gh`; never run against a real pull request. [The command reference](#commands-record) says what the job needs.'
      )
    ),
    topic(
      'howto-claims',
      'Check a pull request’s commits against their runs',
      text(
        'Three steps, each a person’s to turn on. First, have commits name the run they were made in:'
      ),
      code('sh', 'lilcaddie claim on', 'Once, in the repository'),
      text(
        'When a run is completed, keep its record in the repository’s history and send it with the branch:'
      ),
      code(
        'sh',
        [
          'lilcaddie bundle attach r_mf3k9x2a1b',
          "git push origin 'refs/lilcaddie/runs/*:refs/lilcaddie/runs/*'",
        ].join('\n')
      ),
      text(
        'Then anyone with the history, a CI job included, can check a range:'
      ),
      code(
        'sh',
        [
          "git fetch origin 'refs/lilcaddie/runs/*:refs/lilcaddie/runs/*'",
          'lilcaddie bundle check origin/main..HEAD',
        ].join('\n')
      ),
      text(
        'A commit whose run’s record is there, holds, is completed and signed, and names the commit is `verified`. `missing` and `invalid` fail the check. A commit that was rebased or squashed after its run is `unnamed`, which fails only with `--strict`. A commit that claims no run is counted and never fails. No push to a remote has been tried with these commands yet.'
      )
    ),
    topic(
      'howto-help',
      'Find out how to do something else',
      code(
        'sh',
        [
          'lilcaddie ask "how do I write a custom gate?"',
          'lilcaddie ask "how do I write a custom gate?" --more   # the whole section',
          'lilcaddie <command> --help',
          'lilcaddie doctor',
        ].join('\n')
      ),
      text(
        '`ask` is a search of lilcaddie’s own guide, not a model: the same question gets the same answer, with no network. In a harness, `/lilcaddie-help <question>` has the agent run it and answer from what it prints.'
      )
    ),
  ],
};
