/**
 * The guide's Security and sandboxes section: what looprig holds an agent
 * to, what the sandbox adds, and what neither of them does.
 */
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
  lead: 'What looprig holds an agent to, what a person alone may do, how the record is protected, and what the Docker sandbox adds. Each part says what it does not do.',
  topics: [
    topic(
      'security-model',
      'What looprig protects, and from what',
      text(
        'A coding agent runs as you, with a shell. The risk looprig is built around is not a stranger on the network; it is the agent itself taking the shortest way to “done”: saying the tests pass, editing the test, editing the check, or approving its own work. Each layer below closes one of those.'
      ),
      table(
        ['The shortcut', 'What stops it'],
        [
          'Saying the work is finished',
          'Gates: looprig runs the checks itself. The agent’s word is not counted',
        ],
        [
          'Saying a command passed',
          'Observed evidence: only a command looprig ran, with nothing edited since',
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
        ['Editing the record file, or reading your keys', 'The sandbox']
      ),
      note(
        'These are guardrails around a cooperative-but-fallible agent. On your own machine they are not a security boundary against a process that sets out to defeat them: it runs as you. The sandbox is what adds a boundary, and its limits are listed below.'
      )
    ),
    topic(
      'security-human',
      'What only a person may do',
      table(
        ['Action', 'Command'],
        ['Let a run or a decision go ahead', '`looprig approve`'],
        ['Refuse a decision', '`looprig reject`'],
        ['Allow a change to an invariant file', '`looprig break-glass`'],
        ['Accept a change to what judges a run', '`looprig repin`'],
        [
          'Install or remove hooks',
          '`looprig hooks install`, `looprig hooks uninstall`',
        ],
        [
          'Create, protect or enroll a signing key',
          '`looprig key init`, `key protect`, `key enroll`',
        ]
      ),
      bullets(
        'Each refuses to run inside an agent process, and there is deliberately no MCP tool for any of them.',
        'Every one is recorded with who did it. `looprig conformance` check `C04` fails if any was recorded by an agent.',
        'That refusal is a check of the environment, not proof of who typed. To make an approval prove a person was there, [sign it](#security-signing).'
      )
    ),
    topic(
      'security-trust',
      'Agreeing to run a repository’s definitions',
      text(
        'A loop file names shell commands, and a custom gate is code. They arrive with a clone, and an agent that can write the repository can write them. So looprig runs none of it until you have said, once, that this repository’s definitions are yours to run:'
      ),
      code(
        'sh',
        'looprig trust   # lists what its loops and gates would run, then records that you agree'
      ),
      text(
        'Read the list. It is the same decision as running a script someone sent you. Until you have agreed, `advance`, `check`, `observe`, `route`, `artifact render`, the agent’s tools and the stop hook refuse, saying so, and run nothing. What only reads (`status`, the ledger, the code map, a dry-run route) works as always.'
      ),
      bullets(
        'What you agreed to is a hash of the files that decide what is run: `.looprig/loops/`, `gates/`, `artifacts/`, `orchestrator.json`, `config.json` and `approvers.json`.',
        'It is kept in your own looprig directory (`~/.looprig/trusted.json`), by repository, and never in the repository.',
        '**A change to any of those files is asked about again.** After you edit a loop, install a flow, or pull someone else’s change to one, run `looprig trust` once more. That is also what stops an agent from writing itself an easier loop between runs.',
        '`trust` is human-only, like `approve`: it needs a terminal. For a repository that keeps its record in the sandbox, it is asked on your machine, because your machine is where a gate’s command runs.'
      )
    ),
    topic(
      'security-files',
      'Keeping an agent’s hands off files',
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
          '`.looprig/config.json`',
          'In every phase of every loop, compared with how the files stood when the run started',
        ]
      ),
      text(
        'With hooks installed, an edit to a protected or invariant file is refused before it is made; without them, it fails the gate afterwards. An invariant can be overridden only by a person, for one run and a limited time, with a reason that is recorded:'
      ),
      code(
        'sh',
        'looprig break-glass --reason "This run rotates the staging secret." --path .env --minutes 30'
      ),
      text(
        'Good candidates for invariants: secrets (`.env`), lockfiles, production infrastructure, CI configuration, and looprig’s own definitions.'
      )
    ),
    topic(
      'security-pinning',
      'A run is held to the rules it started under',
      text(
        'When a run starts, looprig records the hash of its loop and of everything else that judges it: the policy and invariants in `config.json`, every custom gate file, and `.looprig/approvers.json`. Each gate evaluation records them again. If any of them changes while the run is in progress, the run stops, because otherwise the shortest way past a failing gate would be to edit the gate.'
      ),
      text(
        'Put the file back and the run continues. If the change is meant, a person accepts it for that run with `looprig repin`, which is recorded. A changed loop file cannot be accepted: abort the run and start another.'
      )
    ),
    topic(
      'security-record',
      'A record that shows tampering',
      text(
        'Every state change is one ledger event, and each event carries the hash of the one before. An edited event breaks every hash after it.'
      ),
      code(
        'sh',
        [
          'looprig ledger verify                          # the chain is intact; prints the head',
          'looprig ledger verify --expect-head 9f2c…e41a  # and still holds the head you kept',
          'looprig conformance                            # nine numbered checks',
        ].join('\n')
      ),
      table(
        ['Check', 'Claim'],
        ['`C01`', 'The ledger is intact'],
        [
          '`C02`',
          'No run advanced or completed while an enforced gate was failing',
        ],
        ['`C03`', 'Every completed run was completed by a recorded decision'],
        [
          '`C04`',
          'Approvals, rejections, break-glass and re-pins were not made by an agent',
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
        ]
      ),
      note(
        'The chain proves the events agree with each other. It cannot prove they are the events you had last week: someone who can write the file can rebuild the whole chain. Keep a head hash somewhere the store’s writers cannot reach (a commit message, a ticket, a report in git) and check it with `--expect-head`.'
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
          'looprig key init      # an Ed25519 key in ~/.looprig/keys; give it a passphrase',
          'looprig key enroll    # adds your public key to .looprig/approvers.json; commit it',
        ].join('\n')
      ),
      text(
        'From then on `approve`, `reject`, `break-glass` and `repin` are signed. The signature covers what was done and the hash of the event before it, so it cannot be forged without the key, altered, or copied to another place in the ledger.'
      ),
      table(
        ['Your key has', 'A signature proves'],
        [
          'A passphrase',
          'The action was made by someone who typed the passphrase. looprig asks for it at the terminal each time and takes it from nowhere else: no option, variable or pipe',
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
      'security-scans',
      'Security review of the work itself',
      text(
        'Security is a phase of every code flow, not an afterthought. Each reviews its change against all ten OWASP Top 10:2025 categories and runs three scanners, which must come back clean:'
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
        'looprig does not install them. A scanner that is missing fails its gate; it is never taken as “no findings”.',
        'The `security` flow assesses a whole codebase: scope and ASVS level, threat model, scans, a manual OWASP Top 10 review, findings, a remediation plan, regression tests, the fixes, a re-scan, and a person’s sign-off.',
        'The `product-idea` flow lists the data, the privacy duties and the abuse cases before a brief is written.',
        'The written review, the findings and the audit verdict are the agent’s word, and their gates say so: they check form, not truth. The scanners and the tests are what looprig saw itself.'
      ),
      text(
        '[Set up, change or do without the scanners](#howto-scanners) has the commands.'
      )
    ),
    topic(
      'security-dashboard',
      'Why the dashboard is safe to leave running',
      bullets(
        'It listens on `127.0.0.1` only.',
        'It answers `GET` and nothing else. Nothing can be approved, started or changed through it.',
        'It refuses a request whose `Host` header is not `127.0.0.1` or `localhost` at its port, which stops a web page elsewhere from reading it by pointing a name of its own at your machine.',
        'Whatever path is asked for, it serves only its own page, script, stylesheet and typefaces.',
        'It reads only the repository it was started in, that repository’s checkouts, and the repositories you put on your list. It never searches the disk for projects.'
      )
    ),
    topic(
      'security-sandbox',
      'The sandbox, and its two uses',
      text(
        'The sandbox is a Docker container that holds looprig and one repository, and nothing else of yours. It has two uses, and neither needs an API key.'
      ),
      table(
        ['Use', 'What runs in the container', 'What it keeps from the agent'],
        [
          '[The record in the sandbox](#security-sandbox-record)',
          'looprig’s MCP server and its database. Your harness stays on your machine',
          'A file path to the record: it cannot edit the database in passing',
        ],
        [
          '[The harness in the sandbox](#security-sandbox-harness)',
          'The harness itself, and looprig',
          'Your home directory: signing keys, harness logins, SSH keys, your terminal',
        ]
      ),
      code(
        'sh',
        'looprig sandbox build      # once: the image (Node, git, looprig, Claude Code)'
      ),
      note(
        'Tested on Docker Desktop for Windows only. The first use has served real Claude Code sessions; **no harness has yet worked inside the container**.'
      )
    ),
    topic(
      'security-sandbox-record',
      'Keep looprig’s record in the sandbox',
      code(
        'sh',
        [
          'looprig setup --sandbox                 # a new repository',
          'looprig sandbox on && looprig update    # one already set up',
          'looprig sandbox off                     # go back',
        ].join('\n')
      ),
      text(
        'Either writes `.looprig/sandbox.json`, which says the record is kept in the sandbox, and an MCP entry that makes the harness start the server there. Every tool call the agent makes is served in the container, and the loop state, evidence, ledger and memory are kept in a Docker volume, `looprig-state-<id>`, one per repository. From then on `looprig status` in your terminal, the hooks and the agent’s tools all read that one record.'
      ),
      bullets(
        '**Commands, and `git`, run on your machine.** A gate’s command, and what `looprig observe` runs, is run in the repository with your own tools. looprig in the sandbox asks the looprig that started it to run the command, and records the result.',
        '**A custom gate runs in the sandbox**, because it is code looprig loads: one that starts programs itself finds Linux and the image’s tools, not yours.',
        '**You approve from your own terminal.** `approve`, `reject`, `break-glass` and `repin` run in a container of their own that ends with the command, is given your key directory to read and nothing to write, and has no network.',
        '**Your record so far comes along.** `sandbox on` copies `.looprig/state/` into the volume before switching, and refuses to switch if it cannot. `--fresh` starts a new record.',
        '**Hooks cost a little more:** about 0.3 s against 0.2 s, answered by a helper container that is left running. `looprig sandbox stop` stops it.',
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
        'An agent on your machine runs as you: it can read your signing key, watch your terminal and change any program you run. Running the harness itself in the container keeps it away from all of that, so it can be given permissive flags there.'
      ),
      code(
        'sh',
        [
          'looprig sandbox build --harness claude --harness codex',
          'looprig sandbox run -- claude            # log in once, with /login',
          'looprig sandbox run -- claude --mcp-config /opt/looprig/mcp.json --strict-mcp-config',
          'looprig sandbox run --print -- claude    # show the docker command; start nothing',
        ].join('\n')
      ),
      table(
        ['The container gets', 'Detail'],
        [
          'The repository',
          'Mounted read-write at `/workspace`. Nothing else of the host: not your home directory',
        ],
        [
          'A home of its own',
          'The Docker volume `looprig-sandbox-home`. A harness you log in there stays logged in. `--home none` gives an empty one each time',
        ],
        [
          'Keys only if you set them',
          '`ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `OPENROUTER_API_KEY`, and anything named with `--env NAME`',
        ],
        [
          'Limits',
          'No Linux capabilities, no gaining privileges, not root, 4 GB of memory and 512 processes (`--memory`, `--pids`)',
        ],
        [
          'looprig',
          '`looprig` and `looprig-mcp` on the `PATH`, and an MCP entry at `/opt/looprig/mcp.json`',
        ]
      ),
      text('What the agent in it cannot change:'),
      bullets(
        '**The files your machine runs afterwards** are mounted read-only: looprig’s loop definitions, custom gates, artifact templates, policy, routes and approvers; each harness’s hook and MCP settings; and git’s configuration and hooks. `--writable-definitions` leaves them writable, for a run whose work is to edit a loop.',
        '**What was created is named.** A file of that kind that did not exist cannot be mounted, so the agent can create one. When the run ends, `sandbox run` lists every such file that was created or changed, and says to read it before you run anything.',
        '**What goes into the image is chosen:** each harness at a version looprig names, on a base image named by its digest.'
      ),
      text(
        'With the default `--state bind` the sandbox uses the repository’s own store, and every looprig command on the host is refused until it exits. `--state volume` keeps the record in the sandbox’s volume instead.'
      )
    ),
    topic(
      'security-sandbox-limits',
      'What the sandbox does not do',
      bullets(
        '**It does not make the agent’s own work safe to run.** A gate’s command such as `npm test` runs the tests and scripts the agent wrote, and for a repository that keeps its record in the sandbox looprig runs that command on your machine. Read the work (`git diff`) as you would anyone’s.',
        '**The network is open by default**, because a harness has to reach its model. What is in the repository, and any key you pass in, can be sent anywhere. `--network none` cuts it off.',
        '**The read-only mounts are for `sandbox run`.** The container that runs looprig’s own commands for a sandboxed repository has them writable, because those commands write them for you.',
        '**git runs more than looprig switches off.** looprig’s own calls ignore a repository’s `core.fsmonitor` and hooks, but a filter named in `.gitattributes` still runs when you run git yourself.',
        '**A clone of looprig itself** gives the agent the program too.',
        '**An agent that can run `docker` on your machine** can reach the volumes.'
      )
    ),
    topic(
      'security-checklist',
      'A hardening checklist',
      steps(
        'Install the hooks (`looprig setup` does), so rules hold without the agent’s cooperation. `looprig doctor` confirms it.',
        'Put secrets, lockfiles and production configuration under `invariants.protect`.',
        'Use `"observed": true` with `commands` wherever a gate rests on a command having passed.',
        'End every loop that ships something with an `approval` gate.',
        'Create a signing key **with a passphrase** and enroll it.',
        'Keep the record in the sandbox: `looprig sandbox on`.',
        'Keep a ledger head hash outside the repository’s reach, and run `looprig conformance` before you trust a run’s result.',
        'Install the scanners, and read the diff before you run what the agent wrote.'
      )
    ),
  ],
};
