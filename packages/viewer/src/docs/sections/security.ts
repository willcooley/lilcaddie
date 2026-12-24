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

export const SECURITY: DocSection = {
  id: 'security',
  title: 'Security and sandboxes',
  lead: 'The measures lilcaddie takes around an agent’s work, what a person alone may do, how the record is kept, and what the Docker sandbox adds. They are made with best effort and none is a guarantee: each part says what it does not do.',
  topics: [
    topic(
      'security-model',
      'What lilcaddie does, and why',
      text(
        'A coding agent runs as you, with a shell. The risk lilcaddie is built around is not a stranger on the network; it is the agent itself taking the shortest way to “done”: saying the tests pass, editing the test, editing the check, or approving its own work. Each measure below is aimed at one of those.'
      ),
      table(
        ['The shortcut', 'The measure aimed at it'],
        [
          'Saying the work is finished',
          'Gates: lilcaddie runs the checks itself. The agent’s word is not counted',
        ],
        [
          'Saying a command passed',
          'Observed evidence: only a command lilcaddie ran, with nothing edited since',
        ],
        [
          'Rewriting the tests, or files outside the task',
          '`protect`, `allow`, and project invariants',
        ],
        [
          'Editing the gate, the policy or the loop mid-run',
          'Pinning: the run stops when what judges it changes',
        ],
        [
          'Approving its own work',
          'Human-only commands, and no agent tool for approval',
        ],
        [
          'Rewriting the history',
          'A hash-chained ledger, a head hash you keep, and `conformance`',
        ],
        [
          'Calling a decision small and safe, so nobody is asked',
          '`decisionsRequireApproval`: every decision is held for a person, whatever the agent says of it',
        ],
        [
          'Writing itself an easier loop between runs',
          '`lilcaddie trust`: a changed definition runs nothing until you agree again',
        ],
        [
          'Leaving a key or a password in the history',
          'Secrets are taken out before anything is written to the record',
        ],
        [
          'Editing the record file, or reading your keys',
          'The sandbox: the record in a volume, or the whole harness in a container on a copy of the repository',
        ],
        [
          'Sending your code or a key somewhere',
          'The sandbox’s list of hosts (`--network allow`), which you ask for',
        ]
      ),
      note(
        'These are guardrails around a cooperative-but-fallible agent, made with best effort. Nothing here is perfect: lilcaddie does not promise that an agent is prevented from doing anything, or that your code, keys or machine are secure. On your own machine they are not a security boundary against a process that sets out to defeat them: it runs as you. The sandbox adds separation, and its limits are listed below.'
      )
    ),
    topic(
      'security-human',
      'What only a person may do',
      table(
        ['Action', 'Command'],
        ['Agree to run what a repository defines', '`lilcaddie trust`'],
        ['Let a run or a decision go ahead', '`lilcaddie approve`'],
        ['Refuse a decision', '`lilcaddie reject`'],
        ['Allow a change to an invariant file', '`lilcaddie break-glass`'],
        ['Accept a change to what judges a run', '`lilcaddie repin`'],
        [
          'Install or remove hooks',
          '`lilcaddie hooks install`, `lilcaddie hooks uninstall`, `lilcaddie statusline install`',
        ],
        [
          'Create, protect or enroll a signing key',
          '`lilcaddie key init`, `key protect`, `key enroll`',
        ],
        [
          'Resume, end or reset a run',
          '`lilcaddie resume`, `lilcaddie abort`, `lilcaddie reset`',
        ],
        [
          'Accept, start or drop queued work',
          '`lilcaddie work accept`, `work start`, `work drop`',
        ],
        ['Retire a memory', '`lilcaddie memory retire`'],
        [
          'Enroll a checkout whose sealed bundles are known by name',
          '`lilcaddie bundle enroll`',
        ],
        [
          'Start an unattended run, or replay a case',
          '`lilcaddie run`, `lilcaddie case replay`',
        ],
        [
          'Say what the project is held to, and set a rule aside',
          '`lilcaddie standards init`, `approve`, `not-applicable`, `drop`, `lower`, `revoke`',
        ],
        [
          'Let a gate’s findings stand, or settle a waiver an agent recorded',
          '`lilcaddie waive`, `lilcaddie waiver`',
        ],
        [
          'Give up a live run for another, or replace files that are here',
          '`lilcaddie start --force`, `lilcaddie flow install --force`',
        ],
        [
          'Land branches, release a checkout, try a harness, apply a tuned change',
          '`lilcaddie land`, `checkout release`, `harness try`, `tune apply`',
        ],
        [
          'Put a run’s evidence on its pull request or in the repository’s history',
          '`lilcaddie pr evidence --post`, `claim on`, `claim off`, `bundle attach`',
        ]
      ),
      bullets(
        'Each refuses to run inside an agent process, and there is deliberately no MCP tool for any of them.',
        'What changes a run is recorded with who did it. `lilcaddie conformance` check `C04` fails if an approval, a rejection, a break-glass, a re-pin or a rule-pack sign-off was recorded by an agent.',
        'That refusal is a check of the environment, not proof of who typed. To make an approval prove a person was there, [sign it](#security-signing). `lilcaddie doctor` says so wherever a loop waits for an approval and no approver is enrolled.',
        'An agent may hand in one kind of answer: one [your phone signed](#security-phone).'
      )
    ),
    topic(
      'security-buttons',
      'Buttons on the dashboard',
      text(
        'A dashboard you started yourself, at a terminal, puts a button beside four of the commands it shows: approve, reject, end a run, and agree to run a repository’s definitions. A button asks first, then does exactly what its command does, recorded as done by you through the viewer. Its Sandbox page has two more, which stop sandbox containers and clear what the sandbox left in Docker; each lists what it would stop or remove before it asks, and neither writes to the record.'
      ),
      bullets(
        '**When there are none.** A dashboard started by an agent, through a pipe or a script, or in the sandbox has no buttons; neither has one given `--host`, `--listen`, `--keep-key` or `--read-only`. It shows commands to copy, as before.',
        '**What a request to act needs.** The viewer’s key, the address on this machine it was started at, and to come from the viewer’s own page. Another site, and another device, cannot ask.',
        '**Agreeing to definitions** covers exactly the files the page listed: if one changed since, nothing is agreed to and the page lists them again.',
        '**A signing key with a passphrase** is asked for in the dialog, used for that one signature, and not kept.',
        '**What the run rested on** is listed in the dialog before a run is approved. While that is being read, or where it cannot be, the button stays off.',
        '**What a press does not prove.** That a person pressed. Anything holding the dashboard’s address, or able to drive the browser it is open in, can press too, an agent included. If that matters, [sign approvals](#security-signing) with a key that has a passphrase, or start the dashboard with `--read-only`.'
      )
    ),
    topic(
      'security-trust',
      'Agreeing to run a repository’s definitions',
      text(
        'A loop file names shell commands, and a custom gate is code. They arrive with a clone, and an agent that can write the repository can write them. So lilcaddie runs none of it until you have said, once, that this repository’s definitions are yours to run:'
      ),
      code(
        'sh',
        'lilcaddie trust   # lists what lilcaddie would run, then records that you agree'
      ),
      text(
        'Read the list. It is the same decision as running a script someone sent you. It names each command of a loop, with the folder it runs in where that is not the project’s own, each custom gate with all its options, each command that `orchestrator.json` runs to choose a loop, and each case in `gate-tests/` with its options. No line is cut, and a character you could not see is taken out or shown as its code. Until you have agreed, `advance`, `check`, `observe`, `route`, `artifact render`, the agent’s tools and the stop hook refuse, saying so, and run nothing. What only reads (`status`, the ledger, the code map, a dry-run route) works as always.'
      ),
      text(
        '`lilcaddie map check` and an agent’s `map_check` wait for the same agreement, also where nothing is defined under `.lilcaddie/`, because they run the project’s own lint and typecheck commands. `trust` lists those with the rest. They are run as they are written at the time: a change to one of them is not asked about again. An agreement you gave before lilcaddie had this check covers the loops and gates only: they go on running, and the check is refused until you run `lilcaddie trust` once more.'
      ),
      bullets(
        'What you agreed to is a hash of the files that decide what is run or told to an agent: the folders `.lilcaddie/loops/`, `gates/`, `artifacts/`, `skills/`, `commands/` and `gate-tests/`, and the files `orchestrator.json`, `config.json`, `approvers.json`, `origins.json` (the public keys of the checkouts whose sealed bundles are known by name) and `clubhouse.json`. The last decides what is sent to a Clubhouse server, and where.',
        '`.lilcaddie/standards/` is not part of it: each file there counts only as a person approved it, by its hash, with `lilcaddie standards approve`.',
        'It is kept in your own lilcaddie directory (`~/.lilcaddie/trusted.json`), by repository, and never in the repository. While one of the files cannot be read, `trust` refuses and no agreement is kept. It also refuses while any of these files and folders is a symbolic link or holds one, because what a link leads to can change without your being asked, and while a folder inside `skills/`, `commands/` or `gate-tests/` holds a `.git` or is one lilcaddie never reads, such as `node_modules`.',
        '**lilcaddie runs what it read, not what is there later.** Each of these files is read once, and the loops and gates are made from what was read. They are used only where you agreed to exactly that and the files are still the same, so a definition that is changed and put back is caught. The same text is what `lilcaddie sync` writes out for each harness and what `lilcaddie gate test` takes its cases from.',
        '**A change to any of those files is asked about again.** After you edit a loop, install a flow, or pull someone else’s change to one, run `lilcaddie trust` once more. That is also the measure against an agent writing itself an easier loop between runs.',
        '`trust` is human-only, like `approve`: it needs a terminal, or the button of a dashboard you started at one. For a repository that keeps its record in the sandbox, it is asked on your machine, because your machine is where a gate’s command runs.'
      ),
      text(
        '**For the sandbox, your machine also looks just before it runs each command.** It runs nothing where nobody has agreed yet, where a definition was changed, added or deleted since, or where the definitions lilcaddie loaded in the sandbox are not the ones you agreed to. An older sandbox image does not say what it loaded and is refused: run `lilcaddie sandbox build` again. A loop that was started and then deleted runs none of its commands. A refused command is an error that ends the judging: no result is recorded and the run stays where it was. The phase’s documents are written before its gates run, so those may be there already.'
      ),
      text(
        '**What an agreement does not hold back.** What the agreed code runs or reads for itself is not part of it: the scripts a command starts, a file or a worker thread a gate opens by its path, and the `tree` beside a case of `lilcaddie gate test`, are used as they are at the time. An ordinary import of a file you did not agree to is refused, but a gate that sets out to load one can, for example with `createRequire` and a path outside `gates/`. Agreeing to a gate is trusting all that it does. Nor does your machine compare the command it is asked to run with the definitions. A program in the sandbox that holds the address lilcaddie sends commands to could send another command. lilcaddie gives the address only to its own programs, never to a harness started with `sandbox run`, but a custom gate is code that runs inside one of those programs. The containers of the hooks, the MCP server and the dashboard can write only the folders artifacts are written to, unless `sandbox mcp` was started with `--writable-repository`; a command you send to the sandbox yourself can write the repository.'
      )
    ),
    topic(
      'security-files',
      'Rules about which files may change',
      table(
        ['Rule', 'Set in', 'Holds'],
        [
          '`protect`',
          'A phase',
          'Those paths are unchanged when the phase ends',
        ],
        [
          '`allow`',
          'A phase',
          'Nothing but those paths changed during the phase',
        ],
        [
          '`invariants.protect`',
          '`.lilcaddie/config.json`',
          'In every phase of every loop, compared with how the files stood when the run started',
        ]
      ),
      text(
        'With hooks installed, an edit to a protected or invariant file is refused before it is made; without them, it fails the gate afterwards. An invariant can be overridden only by a person, for one run and a limited time, with a reason that is recorded:'
      ),
      code(
        'sh',
        'lilcaddie break-glass --reason "This run rotates the staging secret." --path .env --minutes 30'
      ),
      text(
        'Good candidates for invariants: secrets (`.env`), lockfiles, production infrastructure, CI configuration, and lilcaddie’s own definitions.'
      )
    ),
    topic(
      'security-pinning',
      'A run is held to the rules it started under',
      text(
        'When a run starts, lilcaddie records the hash of its loop and of everything else that judges it: the policy and invariants in `config.json`, every custom gate file, `.lilcaddie/approvers.json`, and each meaning file its loop names. Each gate evaluation records them again. If any of them changes while the run is in progress, the run stops, because otherwise the shortest way past a failing gate would be to edit the gate.'
      ),
      text(
        'Put the file back and the run continues. If the change is meant, a person accepts it for that run with `lilcaddie repin`, which is recorded. A changed loop file cannot be accepted: abort the run and start another.'
      )
    ),
    topic(
      'security-decisions',
      'Decisions an agent may not take alone',
      text(
        'An agent records its decisions with how reversible each is and how sure it is. Those are its own words: `minConfidence` and `oneWayRequiresApproval` hold only an agent that reports itself fairly. To hold every decision for a person, whatever the agent says of it, set this in the policy in `.lilcaddie/config.json`:'
      ),
      code('json', '{"policy": {"decisionsRequireApproval": true}}'),
      bullets(
        'A phase may set `"decisionsRequireApproval"` itself, and its value then stands in place of the policy’s for decisions recorded in that phase: `true` on a `design` phase holds what is decided there and nowhere else.',
        '`lilcaddie approve` names the decisions of a run that took effect without a person, so you see them before you let the run go on.',
        'The policy is one of the files that judge a run: changing it mid-run stops the run, and changing it between runs is asked about by `lilcaddie trust`.'
      )
    ),
    topic(
      'security-secrets',
      'Secrets and the record',
      text(
        'The ledger is not meant to be edited afterwards, so what goes into it is checked first. What you type to your agent, the arguments of every recorded tool call and command, what a gate’s command and an observed command printed, decisions, memories, goals and evidence all pass through one filter before they are written, and what looks like a secret is replaced by a marker such as `[redacted:github-token]`.'
      ),
      table(
        ['Taken out', 'Recognised by'],
        [
          'Tokens of GitHub, AWS, Slack, Google, Stripe, `sk-…`',
          'Their prefix and length',
        ],
        [
          'Private keys, JSON Web Tokens, `Bearer` and `Basic`',
          'Their armour or layout',
        ],
        ['The password in a URL', '`scheme://user:…@host`'],
        [
          'A value given to `password`, `token`, `apiKey` and kin',
          'The name, and a value with a letter and a digit',
        ],
        [
          'Your own keys',
          'The exact values of the environment variables whose names say they are secrets (`*_API_KEY`…)',
        ]
      ),
      text(
        'To keep no prompt text at all, set `{"record": {"prompts": false}}` in `.lilcaddie/config.json`: each prompt is then recorded by its length alone. That file is one `lilcaddie trust` covers, so a change that switches recording off is asked about.'
      ),
      note(
        'It goes by shape, never by how random something looks, so a secret of no recognisable shape that is not in your environment is kept. Treat this as what lowers the risk, not as proof the record holds no secret. One that does get in can only be dealt with by changing it. The log of a sandbox run (`~/.lilcaddie/logs/`) is whatever the run printed, and is not filtered.'
      )
    ),
    topic(
      'security-record',
      'A record built to show an edit',
      text(
        'Every state change is one ledger event, and each event carries the hash of the one before. An edited event breaks every hash after it.'
      ),
      code(
        'sh',
        [
          'lilcaddie ledger verify                          # the chain is intact; prints the head',
          'lilcaddie ledger verify --expect-head 9f2c…e41a  # and still holds the head you kept',
          'lilcaddie conformance                            # eleven numbered checks',
        ].join('\n')
      ),
      table(
        ['Check', 'What it checks'],
        ['`C01`', 'The ledger is intact'],
        [
          '`C02`',
          'No run advanced or completed while an enforced gate was failing',
        ],
        ['`C03`', 'Every completed run was completed by a recorded decision'],
        [
          '`C04`',
          'Approvals, rejections, break-glass, re-pins and rule-pack sign-offs were not made by an agent',
        ],
        [
          '`C05`',
          'Every record in a table has its ledger event, and the reverse',
        ],
        [
          '`C06`',
          'Every rendered artifact is unedited and reproduces from its recorded data',
        ],
        [
          '`C07`',
          'Every live run is still judged by the loop, policy and gates it started with',
        ],
        [
          '`C08`',
          'Every accepted change to an invariant file was made under a break-glass',
        ],
        [
          '`C09`',
          'Every human-only action since an approver was enrolled is validly signed',
        ],
        [
          '`C10`',
          'Every piece of work has the source its ledger event gave it',
        ],
        ['`C11`', 'Every stored row holds what its ledger events state']
      ),
      note(
        'The chain shows the events agree with each other. It cannot show they are the events you had last week: someone who can write the file can rebuild the whole chain. Keep a head hash somewhere the store’s writers cannot reach (a commit message, a ticket, a report in git) and check it with `--expect-head`.'
      )
    ),
    topic(
      'security-signing',
      'Signing what you approve',
      text(
        'By default an approval is recorded with a name and nothing behind it. To have yours signed, create a key once per machine and enroll it in each repository:'
      ),
      code(
        'sh',
        [
          'lilcaddie key init      # an Ed25519 key in ~/.lilcaddie/keys; give it a passphrase',
          'lilcaddie key enroll    # adds your public key to .lilcaddie/approvers.json; commit it',
        ].join('\n')
      ),
      text(
        'From then on `approve`, `reject`, `break-glass` and `repin` are signed. The signature covers what was done and the hash of the event before it, which is meant to keep it from being forged without the key, altered, or copied to another place in the ledger.'
      ),
      table(
        ['Your key has', 'What a signature shows'],
        [
          'A passphrase',
          'The action was made by someone who typed the passphrase. lilcaddie asks for it at the terminal each time and takes it from nowhere else: no option, variable or pipe',
        ],
        [
          'No passphrase',
          'Only that the key was used, by anything that could read the file. An agent with a shell can read it',
        ]
      ),
      text(
        'What a passphrase does not stop is an agent that watches you type it, or that replaces the program you type it into. Keeping that out means keeping the agent off your machine: [run the harness in the sandbox](#security-sandbox-harness).'
      )
    ),
    topic(
      'security-phone',
      'Answering from your phone, through the chat',
      text(
        'Away from the computer, you can approve or reject a held decision, or approve a run, with a passkey on your phone. The agent runs `lilcaddie device link` and gives you the address. You read what is asked on the project’s website, sign with the phone’s own lock, and paste the code it gives in the chat. The agent hands it in with `lilcaddie device answer`. You enroll the phone once, at the computer, with `lilcaddie device add <name> --site`.'
      ),
      bullets(
        '**What it proves.** That an enrolled phone’s passkey signed exactly that answer, to that request. lilcaddie writes the signed text again from its own record and checks the signature against it, so a made-up, changed or reused answer is refused.',
        '**What makes a link useless.** An hour, anything the run records after it, a changed file where it is for a run, or its one use.',
        '**What is trusted.** Whoever can publish the project’s website, since a false page there could show one thing and have another signed; and your phone, with whatever account its passkeys are synced to.',
        '**What it does not stop.** Most of what you read was written by the agent, and can mislead; the repository’s name is read from a folder it can move. A changed file is noticed only as far as git says so. An agent that rewrites your trust file and the record, as well as the list of approvers, can have a key of its own taken for your phone’s. The hour is kept by this machine’s clock, which an agent can set, so do not count on it to void an answer you signed. The link stays in the chat and in the phone’s history.',
        '**Where it stands.** The page is on the website only once a release has put it on `main`, and no real phone has been tried yet.'
      )
    ),
    topic(
      'security-scans',
      'Security review of the work itself',
      text(
        'Security is a phase of the `feature`, `bug`, `migration` and `tech-debt` flows. Each reviews its change against all ten OWASP Top 10:2025 categories and runs three scanners, which must come back clean. `quick` and `task` run the same scanners in their `check` phase, with no OWASP review:'
      ),
      table(
        ['Tool', 'Checks'],
        [
          '[Semgrep](https://github.com/semgrep/semgrep) CE',
          'Security bugs in the code',
        ],
        [
          '[Trivy](https://github.com/aquasecurity/trivy)',
          'Vulnerable dependencies, secrets, insecure configuration',
        ],
        [
          '[Gitleaks](https://github.com/gitleaks/gitleaks)',
          'Secrets committed to the repository',
        ]
      ),
      bullets(
        'lilcaddie does not install them. A scanner that is missing fails its gate; it is never taken as “no findings”.',
        'The `security` flow assesses a whole codebase: scope and ASVS level, threat model, scans, a manual OWASP Top 10 review, findings, a remediation plan, regression tests, the fixes, a re-scan, and a person’s sign-off.',
        'The `product-idea` flow lists the data, the privacy duties and the abuse cases before a brief is written.',
        'The written review, the findings and the audit verdict are the agent’s word, and their gates say so: they check form, not truth. The scanners and the tests are what lilcaddie saw itself, and a clean scan shows only that these tools found nothing.'
      ),
      text(
        '[Set up, change or do without the scanners](#howto-scanners) has the commands.'
      )
    ),
    topic(
      'security-dashboard',
      'What the dashboard answers, and to whom',
      bullets(
        'It listens on `127.0.0.1` unless started with `--listen`.',
        'Started by you at a terminal, it also takes approvals, rejections, the end of a run and your agreement to definitions, and stops sandbox containers and clears what the sandbox left in Docker, by `POST` from its own page and as you. Started with `--read-only`, `--keep-key`, `--host` or `--listen`, in the sandbox, or with no terminal (by an agent, through a pipe or a script), it takes no action and only shows the record.',
        'It shows the record only to a page opened from the address `lilcaddie view` prints. That address carries a key made anew each time the viewer starts; the page keeps it as a cookie no script can read, and without it nothing of the record is answered. That is meant to keep another program on your machine that finds the port from reading the record.',
        'It refuses a request whose `Host` header is not `127.0.0.1` or `localhost` at its port, a measure against a web page elsewhere reading it by pointing a name of its own at your machine.',
        'Whatever path is asked for, it serves only its own page, scripts, stylesheet and typefaces.',
        'Of your repository’s files it sends only what a run’s record names: the screenshots a run recorded, and the text of a run’s documents, which are the reports lilcaddie rendered and the text files in that run’s own folder. Each is checked to be inside the repository and under a size limit before it is read.',
        'It reads only the repository it was started in, that repository’s checkouts, and the repositories you put on your list. It never searches the disk for projects.'
      )
    ),
    topic(
      'security-a2a',
      'Agents that call from outside',
      text(
        '`lilcaddie a2a` lets an agent that is not lilcaddie’s send a message to one of the project’s agents over the Agent2Agent protocol. It is a narrow door:'
      ),
      bullets(
        '**Every token is one named caller’s.** `lilcaddie a2a --caller reviewer` makes a token for `reviewer`. There is no token that is everyone’s, and the server does not start without a caller. Tokens are kept in `.lilcaddie/state/a2a.json`, which is not committed, and are never printed.',
        '**A caller sees only its own tasks.** A task is kept for the caller whose token sent it: no other caller can read, list or cancel it, and the ledger says which caller passed a message on (`a2a:caller:<name>`).',
        '**A caller can ask, and nothing more.** It can have text passed to an agent and read what comes back. It cannot approve, advance or change a run, and nothing from outside is passed to the names `human` or `a2a`.',
        '**It stays on this machine.** It listens on `127.0.0.1` only, refuses a request whose `Host` is not that address, and refuses any request with an `Origin`: no web page is a caller.',
        '**There is an end to what it holds:** 64 tasks waiting at once, and 2,000 in one run of the server.'
      ),
      note(
        'Two agents handed the same caller’s token cannot be told apart: give each its own. The tokens are in a file of the repository’s own (`.lilcaddie/state/a2a.json`), so an agent working in that repository on this machine can read them and call as any caller: a token tells outside callers apart, not the agents already here. What comes back from an agent is that agent’s claim, not proof that anything was done.'
      )
    ),
    topic(
      'security-server',
      'A server that is the lilcaddie you built',
      bullets(
        '**A running MCP server refuses once lilcaddie is rebuilt or upgraded under it** (`E_STALE_SERVER`), saying how to get a current one. A server keeps the code it started with, so without this an old server would go on judging gates by rules you have since fixed.',
        '**A store that is not lilcaddie’s own is refused when it is opened:** one that lacks the triggers that keep the ledger from being edited, or holds a trigger or a view lilcaddie did not make. A database file can arrive inside a clone.',
        '**Programs are found on the `PATH`, never in the repository.** lilcaddie starts `git`, `docker` and the like by absolute path, so a `git.exe` an agent leaves in the working directory is not what runs.',
        '**lilcaddie’s own calls to git run nothing the repository names:** its `core.fsmonitor`, hooks, filter drivers and `textconv` are ignored.',
        '**Saying “this is the sandbox” takes more than a variable.** Inside the sandbox lilcaddie leaves the question of `lilcaddie trust` to your machine, and sends a gate’s command there to be run. Both would be shortcuts on your own machine, so lilcaddie takes itself to be in the sandbox only where `LILCADDIE_SANDBOX` is set and the image’s own marker file is there, which only root can make. Setting the variable in a shell changes nothing, and `LILCADDIE_RUNNER` is ignored outside the image.'
      )
    ),
    topic(
      'security-sandbox',
      'The sandbox, and its two uses',
      text(
        'The sandbox is a Docker container that holds lilcaddie and one repository, and nothing else of yours. It has two uses, and neither needs an API key.'
      ),
      table(
        [
          'Use',
          'What runs in the container',
          'What it is meant to keep from the agent',
        ],
        [
          '[The record in the sandbox](#security-sandbox-record)',
          'lilcaddie’s MCP server and its database. Your harness stays on your machine',
          'A file path to the record, so the database is not edited in passing',
        ],
        [
          '[The harness in the sandbox](#security-sandbox-harness)',
          'The harness itself, and lilcaddie',
          'Your home directory: signing keys, harness logins, SSH keys, your terminal',
        ]
      ),
      code(
        'sh',
        'lilcaddie sandbox build      # once: the image (Node, git, lilcaddie, Claude Code)'
      ),
      note(
        'Tested on Docker Desktop for Windows only. The first use has served real Claude Code sessions. **One harness has worked inside the container, once:** Claude Code, logged in there, wrote a file that came back as a branch and called lilcaddie’s server. The other harnesses have not.'
      )
    ),
    topic(
      'security-sandbox-record',
      'Keep lilcaddie’s record in the sandbox',
      code(
        'sh',
        [
          'lilcaddie setup --sandbox                 # a new repository',
          'lilcaddie sandbox on && lilcaddie update    # one already set up',
          'lilcaddie sandbox off                     # go back',
        ].join('\n')
      ),
      text(
        'Either writes `.lilcaddie/sandbox.json`, which says the record is kept in the sandbox, and an MCP entry that makes the harness start the server there. Every tool call the agent makes is served in the container, and the loop state, evidence, ledger and memory are kept in a Docker volume, `lilcaddie-state-<id>`, one per repository. From then on `lilcaddie status` in your terminal, the hooks and the agent’s tools all read that one record.'
      ),
      bullets(
        '**Commands, and `git`, run on your machine.** A gate’s command, and what `lilcaddie observe` runs, is run in the repository with your own tools. lilcaddie in the sandbox asks the lilcaddie that started it to run the command, and records the result.',
        '**A custom gate runs in the sandbox**, because it is code lilcaddie loads: one that starts programs itself finds Linux and the image’s tools, not yours.',
        '**You approve from your own terminal.** `approve`, `reject`, `break-glass` and `repin` run in a container of their own that ends with the command, is given your key directory to read and nothing to write, and has no network.',
        '**Your record so far comes along.** `sandbox on` copies `.lilcaddie/state/` into the volume before switching, and refuses to switch if it cannot. `--fresh` starts a new record.',
        '**The repository does not choose the image.** `.lilcaddie/sandbox.json` says only that the record is kept in the sandbox; one that names an image is refused. The image is the one `lilcaddie sandbox build` made, unless you name another with `sandbox on --image`, which is kept in your own lilcaddie directory. Docker is never asked to fetch one.',
        '**lilcaddie’s own containers are given your repository read-only,** but for the folders its reports are written to, and they are given none of your harness’s keys.',
        '**Hooks cost a little more:** about 0.3 s against 0.2 s, answered by a helper container that is left running. `lilcaddie sandbox stop` stops it.',
        '**The dashboard shows the sandbox’s record**, from a container of its own with its port published on this machine only.'
      ),
      note(
        'It is a guardrail, not a wall. An agent on your machine that can run `docker` can reach the volume. What this stops is an agent editing the database file in passing.'
      )
    ),
    topic(
      'security-sandbox-harness',
      'Run the harness in the sandbox too',
      text(
        'An agent on your machine runs as you: it can read your signing key, watch your terminal and change any program you run. Running the harness itself in the container is meant to keep it away from that. It lowers the risk and does not remove it: read [What the sandbox does not do](#security-sandbox-limits) before you give a harness permissive flags there.'
      ),
      code(
        'sh',
        [
          'lilcaddie sandbox build --harness claude --harness codex',
          'lilcaddie sandbox scan                     # known vulnerabilities in the image, with Trivy',
          'lilcaddie sandbox run -- claude            # log in once, with /login',
          'lilcaddie sandbox run -- claude --mcp-config /opt/lilcaddie/mcp.json --strict-mcp-config',
          'lilcaddie sandbox run --network allow -- claude   # reach the model’s hosts and nothing else',
        ].join('\n')
      ),
      table(
        ['The container gets', 'Detail'],
        [
          'A copy of the repository',
          'At `/workspace`: what is committed, and the work you have not committed yet as one commit on top. Your repository and its `.git` are never mounted, and what the run commits comes back as a new branch (`--branch <name>`). The copy has your git name and email, so its commits are made as you, and no other setting of yours. `--committed-only` leaves uncommitted work behind; `--include .env` copies in a file git ignores; `--in-place` mounts the repository itself. Nothing else of the host: not your home directory',
        ],
        [
          'A home of its own',
          'The Docker volume `lilcaddie-sandbox-home`. A harness you log in there stays logged in. `--home none` gives an empty one each time',
        ],
        [
          'Keys only if you set them',
          '`ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `OPENROUTER_API_KEY`, and anything named with `--env NAME`',
        ],
        [
          'Limits',
          'No Linux capabilities, no gaining privileges, not root, 4 GB of memory, 512 processes and 2 processors (`--memory`, `--pids`, `--cpus`). A run that does nothing for 60 minutes is stopped (`--idle <minutes>`; `0` never)',
        ],
        [
          'A log',
          'What the run printed is kept in your own lilcaddie directory, `~/.lilcaddie/logs/`, when the container is removed: the newest twenty runs to a repository. Not for a session you sat at a terminal for, which is a screen with what you typed on it',
        ],
        [
          'The image',
          'Its own files are read-only; the container writes to the repository, its volumes and a temporary directory in memory. `--writable-root` leaves the image writable',
        ],
        [
          'Network',
          'A Docker network of lilcaddie’s own, set up so that one container does not reach another. On it the container still reaches the internet, this machine’s services and your local network. `--network allow` lets it reach only the hosts its harness calls, and those you add with `--allow-host`, through a proxy that is its one way out. `--network none` cuts it off',
        ],
        [
          'lilcaddie',
          '`lilcaddie` and `lilcaddie-mcp` on the `PATH`, and an MCP entry at `/opt/lilcaddie/mcp.json`',
        ]
      ),
      text(
        'On a copy, your own repository is not mounted: you read the branch it comes back as, and lilcaddie names the files on it that your machine would run once merged. With `--in-place`, what is mounted read-only, and what is only reported:'
      ),
      bullets(
        '**The files your machine runs afterwards** are mounted read-only: lilcaddie’s loop definitions, custom gates, artifact templates, policy, routes and approvers; the file that holds the public keys of the checkouts whose sealed bundles are known by name (`origins.json`) and the file that says which Clubhouse records go to (`clubhouse.json`); the file that says the record is kept in the sandbox (`sandbox.json`); the skills and commands it installs and their lock file; each harness’s hook and MCP settings; and git’s configuration and hooks. `--writable-definitions` leaves them writable, for a run whose work is to edit a loop.',
        '**What was created is named.** A file of that kind that did not exist cannot be mounted, so the agent can create one. When the run ends, `sandbox run` lists every such file that was created or changed, and says to read it before you run anything.',
        '**A `.git` that must stay writable can be got round,** by renaming the folder and making another. That is found out when the run ends, not stopped, which is why a copy is what a run gets unless you ask for `--in-place`.',
        '**A git repository inside this one is named,** where the run made it or changed its configuration, hooks or attributes: git runs what those name when it is asked how yours stands. A `.git` that is a file, as in a linked worktree, is mounted read-only.'
      ),
      text('About the image:'),
      bullets(
        '**What goes into it is chosen:** each harness at a version lilcaddie names, on a base image named by its digest. Debian’s packages, those already in the base image included, come from Debian’s dated archive as it stood on a day lilcaddie names, and npm itself is replaced by a version lilcaddie names.',
        '**Install scripts do not run as root.** npm installs as the image’s unprivileged user, and what it installed is made root’s afterwards.',
        '**The image that runs is the one that was built.** `sandbox build` records the image’s own identity, every sandbox is started from it, and a name found to lead to another image is refused.',
        '**It can be scanned:** `lilcaddie sandbox scan` runs Trivy, which you install yourself, over the image.'
      ),
      text(
        'A run on a copy keeps its record in the sandbox’s own volume, where `lilcaddie status` on your machine does not look: when the run ends, lilcaddie tells you if a run there waits on you and how to answer it (`lilcaddie sandbox on`, then `lilcaddie status` and `lilcaddie approve`). With `--in-place` and its default `--state bind` the sandbox uses the repository’s own store, and every lilcaddie command on the host is refused until it exits; `--state volume` keeps the record in the sandbox’s volume instead.'
      )
    ),
    topic(
      'security-sandbox-driver',
      'Driving a run with nobody there',
      text(
        '`lilcaddie run` starts a harness round after round, in its own ask-nothing mode, and has lilcaddie judge the run’s gates after each round. It is the one place lilcaddie itself gives a harness its “skip permissions” switch, so it is held to the sandbox:'
      ),
      code(
        'sh',
        'lilcaddie run --loop change --goal "Fix the flaky retry test" --network allow'
      ),
      bullets(
        '**Only in the sandbox, on a copy.** There is no way to drive a harness on your machine itself, and `lilcaddie drive`, which does the rounds, refuses to run anywhere but the container.',
        '**Only a person starts it.** It is refused inside an agent process, like `approve`.',
        '**A driven round approves nothing.** A run that escalates, or reaches an approval, waits for you.',
        '**It ends.** After 10 rounds unless `--rounds` says (50 at most), or an hour to a round. A round that ends with an error ends the drive and is not judged, so a harness that is not logged in does not spend the run’s attempts.',
        '**The work comes back as a branch,** to read before you take it.'
      ),
      note(
        'Its rounds, the judging and the branch were run in a real container with Claude Code, through two small loops. **No other harness has been driven by it.** On the default network a driven agent can send what is in the copy anywhere, and `lilcaddie run` says so each time it starts on it; `--network allow` is the list of hosts its harness needs.'
      )
    ),
    topic(
      'security-sandbox-limits',
      'What the sandbox does not do',
      bullets(
        '**It does not make the agent’s own work safe to run.** A gate’s command such as `npm test` runs the tests and scripts the agent wrote, and for a repository that keeps its record in the sandbox lilcaddie runs that command on your machine. Read the work (`git diff`) as you would anyone’s.',
        '**The network is open unless you ask for the list.** On the default network, what is in the copy, and any key you pass in, can be sent anywhere. `--network allow` is the list; it is not the default because only Claude Code has been run through its proxy. `--network none` cuts it off.',
        '**lilcaddie’s own containers mount the repository itself, read-only.** The helper that answers hooks, the MCP server and the viewer serve a harness working in your repository, so they see it and not a copy. It is read-only to them, but for the folders lilcaddie’s reports are written to. A command you type yourself, such as `lilcaddie setup`, runs in a container of its own that can.',
        '**The list of hosts is not a list of what may be sent.** `--network allow` decides which hosts are reached, and the proxy never sees inside a connection. An agent can still send what is in the copy to a host on the list: to the model’s own service under another account’s key, say. Keep out of the copy what must not leave (`--include .env` puts it in), and pass in no key the run does not need.',
        '**git runs more than lilcaddie switches off.** lilcaddie’s own calls ignore a repository’s `core.fsmonitor` and hooks, but a filter named in `.gitattributes` still runs when you run git yourself.',
        '**A clone of lilcaddie itself** gives the agent the program too.',
        '**An agent that can run `docker` on your machine** can reach the volumes.'
      )
    ),
    topic(
      'security-checklist',
      'A checklist of the measures',
      steps(
        'Install the hooks (`lilcaddie setup` does), so rules are checked as the agent works, not only at the gate. `lilcaddie doctor` confirms it.',
        'Put secrets, lockfiles and production configuration under `invariants.protect`.',
        'Use `"observed": true` with `commands` wherever a gate rests on a command having passed.',
        'End every loop that ships something with an `approval` gate.',
        'Create a signing key **with a passphrase** and enroll it.',
        'Run `lilcaddie trust` only after reading what it lists, and again whenever it asks.',
        'Set `"decisionsRequireApproval": true` where an agent’s decisions should wait for you.',
        'Keep the record in the sandbox: `lilcaddie sandbox on`.',
        'Run an agent you give permissive flags to in the sandbox, on a copy (`lilcaddie sandbox run`), with `--network allow` once your harness works through it. Scan the image first: `lilcaddie sandbox scan`.',
        'Give each outside agent a token of its own: `lilcaddie a2a --caller <name>`.',
        'Keep a ledger head hash outside the repository’s reach, and run `lilcaddie conformance` before you trust a run’s result.',
        'Install the scanners, and read the diff before you run what the agent wrote.'
      )
    ),
  ],
};
