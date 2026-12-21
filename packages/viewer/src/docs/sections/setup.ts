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

export const SETUP: DocSection = {
  id: 'setup',
  title: 'Setup',
  lead: 'From nothing to a repository an agent can work in: install lilcaddie once, set each repository up with one command, and check it.',
  topics: [
    topic(
      'setup-requirements',
      'What you need',
      table(
        ['Thing', 'Why'],
        [
          '**Node 22.18 or newer**',
          'lilcaddie is a Node program, and its launchers, hooks and MCP server start `node` from your `PATH` in whichever repository you are working in. No C++ toolchain is needed: the SQLite driver ships prebuilt binaries',
        ],
        [
          '**npm**',
          'Comes with Node. Installs lilcaddie from the npm registry',
        ],
        [
          '**git**',
          'Some checks need the repository you work in to be a git repository',
        ],
        [
          '**An agent harness**',
          'Claude Code, Codex CLI, Gemini CLI, OpenCode or Copilot CLI. The harness still runs the model; lilcaddie plugs into it',
        ],
        [
          '**Docker** (optional)',
          'Only for the sandbox, which keeps lilcaddie’s record where the agent has no file path to it',
        ]
      ),
      note(
        'lilcaddie is early. It is published on npm as `lilcaddie`, and has been tested on Windows 11 only; of the harnesses only Claude Code has been tried. See [what is built and tested](#faq-platforms).'
      )
    ),
    topic(
      'setup-install',
      'Install lilcaddie',
      code('sh', 'npm install -g lilcaddie'),
      text(
        'That puts two commands on your `PATH`: `lilcaddie`, for you, and `lilcaddie-mcp`, the MCP server a harness starts. Then [install it for yourself](#setup-path), once, so every harness on the machine is served.'
      )
    ),
    topic(
      'setup-build',
      'Or build it from a clone',
      text(
        'To work on lilcaddie, or to run a version that is not published, build a clone instead. With [mise](https://mise.jdx.dev) installed, one command builds it: it installs pnpm, and a Node for the build, for that folder only, then installs the dependencies, builds, and runs `lilcaddie demo` to check the result. It runs what `mise.toml` says without asking first.'
      ),
      code(
        'sh',
        [
          'git clone https://github.com/willcooley/lilcaddie.git',
          'cd lilcaddie',
          'mise run setup',
        ].join('\n')
      ),
      text('Without mise, with Node and pnpm already installed:'),
      code('sh', ['pnpm install', 'pnpm build'].join('\n')),
      text('That produces two programs:'),
      table(
        ['Program', 'Path in the clone', 'For'],
        ['`lilcaddie`', '`apps/cli/dist/lilcaddie.js`', 'You, in a terminal'],
        [
          '`lilcaddie-mcp`',
          '`apps/mcp/dist/bin.js`',
          'An agent harness, over MCP',
        ]
      )
    ),
    topic(
      'setup-path',
      'Install it for yourself',
      text('Once, for every repository on the machine:'),
      code(
        'sh',
        [
          'lilcaddie install --dry-run   # says what it would do',
          'lilcaddie install',
        ].join('\n')
      ),
      text(
        'From a clone, building puts nothing on your `PATH`, so run the clone’s build instead, and add `--add-to-path` to be able to type `lilcaddie`. This writes launchers named `lilcaddie` and `lilcaddie-mcp` to `~/.lilcaddie/bin`, copies lilcaddie’s own commands and skill into each harness’s folders in your home directory, and adds the MCP server and hooks to each harness’s own settings, so every repository on the machine is served. With `--add-to-path` it also puts `~/.lilcaddie/bin` on your own `PATH` (the registry on Windows, your shell’s profile elsewhere), for terminals opened from then on; `lilcaddie uninstall` takes that out again.'
      ),
      code(
        'sh',
        [
          'node /path/to/lilcaddie/apps/cli/dist/lilcaddie.js install --dry-run   # says what it would do',
          'node /path/to/lilcaddie/apps/cli/dist/lilcaddie.js install --add-to-path',
        ].join('\n')
      ),
      text(
        '**Or, from a clone, give it a short name in your shell**, and install nothing:'
      ),
      code(
        'sh',
        "alias lilcaddie='node /path/to/lilcaddie/apps/cli/dist/lilcaddie.js'",
        'bash / zsh'
      ),
      code(
        'powershell',
        'function lilcaddie { node "C:\\path\\to\\lilcaddie\\apps\\cli\\dist\\lilcaddie.js" @args }',
        'PowerShell'
      ),
      text('Check it:'),
      code('sh', 'lilcaddie help'),
      text('The rest of this guide writes `lilcaddie` for that command.')
    ),
    topic(
      'setup-repository',
      'Set up a repository',
      text(
        'In the repository you want to work in, one command does everything:'
      ),
      code('sh', 'lilcaddie setup'),
      text(
        'It takes the harnesses `agents.toml` names, if it names any. Otherwise it works out which you use from what is in the repository (`.claude/`, `GEMINI.md`, `opencode.json` and so on) and which programs are installed. Then, for each one, it:'
      ),
      steps(
        'creates `.lilcaddie/` with an example loop and the `quick`, `feature` and `onboard` flows, if there is none',
        'creates `agents.toml`, naming the harnesses',
        'adds the lilcaddie MCP server to the harness’s settings',
        'installs the hooks that enforce checks and answer searches from the code map',
        'installs any commands `agents.toml` declares',
        'writes skills and commands out in that harness’s own layout',
        'builds the code map of your source tree and, from your manifests, the application profile: packages, entry points, and the commands that build and test it',
        'puts a short block into each harness’s context file (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`) telling the agent to ask lilcaddie where things stand. Only what is between lilcaddie’s two markers is ever rewritten; the rest of the file is yours'
      ),
      table(
        ['Option', 'Does'],
        ['`--dry-run`', 'Says what it would do and changes nothing'],
        [
          '`--project`',
          'Writes the MCP entry and hooks into this repository’s files, and nothing outside it. Without it they go into your own harness settings, for every repository',
        ],
        [
          '`--harness <name>`',
          'Chooses harnesses yourself: `claude`, `codex`, `gemini`, `opencode`, `copilot`. Repeat it for several',
        ],
        [
          '`--no-hooks`',
          'Leaves hooks out. Checks are then enforced only when an agent asks',
        ],
        [
          '`--no-context-files`',
          'Leaves `CLAUDE.md`, `AGENTS.md` and `GEMINI.md` alone',
        ],
        [
          '`--sandbox`',
          'Keeps the record in the sandbox. See [Keep the record in the sandbox](#setup-sandbox)',
        ]
      ),
      text(
        'In a new project, a security scanner that is not on your machine (Semgrep, Trivy or Gitleaks) is left out of the flows `setup` installs. `setup` says which, and prints the command that adds it once it is installed. Run as printed, that command changes only that scanner. The flows run without it until then.'
      ),
      text(
        '`setup` is safe to run again: it never replaces a project, a file it did not write, or a setting that is already right.'
      ),
      text(
        'Before the first run, and again whenever the loops or gates change, agree to run what the repository defines: `lilcaddie trust`. Until you have, `setup` leaves the flows’ skills and commands out of your harness; `trust` writes them out. [Agreeing to run a repository’s definitions](#security-trust) says why.'
      ),
      note(
        'Hooks are installed by a person. Run by an agent, `setup` does everything else and tells you the one command to run yourself. The settings name lilcaddie by its full path on this machine, so review those that `setup --project` writes into the repository before committing.'
      )
    ),
    topic(
      'setup-check',
      'Check it works',
      code('sh', 'lilcaddie doctor'),
      text(
        'It checks that the repository is set up to work: Node, whether `lilcaddie` runs by name, the definitions, the record, each harness’s MCP entry and hooks, and the programs your checks run. For anything that is not right it says what to do. It changes nothing.'
      ),
      text('Then start [your first run](#use-first-run).')
    ),
    topic(
      'setup-onboard',
      'Tell the agent what the application is',
      text(
        'A session that starts blind spends its first minutes finding out what it is working on. lilcaddie gives the agent that before it reads a file, from two kinds of fact that it keeps apart:'
      ),
      table(
        ['Kind', 'What', 'Comes from'],
        [
          'Derived',
          'Packages, entry points, commands, what imports what, central files',
          'Your manifests and the code map. Never a model. `setup` builds it',
        ],
        [
          'Judged',
          'Purpose, architecture, conventions, workflow, pitfalls',
          'An agent, in the `onboard` flow. You approve it',
        ]
      ),
      text(
        'For the judged part, run `/lilcaddie-onboard` in your harness, or `lilcaddie start onboard` in a terminal. The agent surveys the repository, writes five notes as memory, and shows them to you to correct or approve.'
      ),
      text(
        'Every status then opens with a few lines on the application, and `lilcaddie context` shows all of it. When your packages or commands change after the notes were written, lilcaddie says the notes are out of date, and `/lilcaddie-onboard` rewrites them. It never rewrites them itself.'
      )
    ),
    topic(
      'setup-dashboard',
      'Open the dashboard',
      code(
        'sh',
        [
          'lilcaddie view              # opens http://127.0.0.1:4747/ in your browser',
          'lilcaddie view --port 0     # any free port',
          'lilcaddie view --no-open    # print the address only',
        ].join('\n')
      ),
      text(
        'The dashboard is a local page of the work: what is waiting on you, what is running, and what happened. Started by you at a terminal, it has buttons to approve, reject, end a run and agree to definitions; `--read-only` leaves them off. The Sandbox page has two more: stop sandbox containers, and clear what the sandbox left in Docker. To see several repositories together, put them on your list:'
      ),
      code(
        'sh',
        [
          'lilcaddie view --add <path to a repository>',
          'lilcaddie view --forget <path to a repository>   # its record is untouched',
        ].join('\n')
      ),
      text('[Reading the dashboard](#use-dashboard) says what each page shows.')
    ),
    topic(
      'setup-upgrade',
      'After upgrading lilcaddie',
      text(
        'Close your harness sessions and the viewer first: they run the installed package, and on Windows a running copy holds its files. Then take the newest version:'
      ),
      code('sh', 'npm install -g lilcaddie@latest'),
      text(
        'From a clone, one command in the clone pulls, installs what changed and builds again; the launchers `lilcaddie install` wrote run that build, so `lilcaddie` is the new version as soon as it has built:'
      ),
      code(
        'sh',
        'mise run update   # without mise: git pull, pnpm install, pnpm build'
      ),
      text('Then, in each repository you set up:'),
      code('sh', 'lilcaddie update'),
      text(
        'It rewrites lilcaddie’s MCP entry and hooks (adding any that are new), adds new files of the flows you have installed, writes skills and commands out again, refreshes the code map and the application profile, and brings its block in each context file up to date.'
      ),
      bullets(
        'It never replaces a file you changed. Where a flow’s files differ from this version’s, it says so and names the command that takes the new version deliberately.',
        'It does not turn hooks on where `setup --no-hooks` left them out.',
        '`lilcaddie schema --write` refreshes the JSON Schemas your editor checks definition files with.'
      )
    ),
    topic(
      'setup-sandbox',
      'Keep the record in the sandbox (optional)',
      text(
        'By default lilcaddie’s record is a file in the repository, `.lilcaddie/state/lilcaddie.db`, which an agent with a shell could edit. The sandbox moves the MCP server and the record into a Docker container: every tool call is served there, and the loop state, evidence, ledger and memory are kept in a Docker volume the agent has no file path to. Your harness stays on your machine, logged in as it always is, and no API key is needed.'
      ),
      code(
        'sh',
        [
          'lilcaddie sandbox build       # once: the image',
          'lilcaddie setup --sandbox     # a new repository',
          'lilcaddie sandbox on && lilcaddie update   # one already set up',
        ].join('\n')
      ),
      bullets(
        'Your record so far comes along: `sandbox on` copies it into the volume before switching. `--fresh` starts a new one.',
        'Commands your checks run, and `git`, still run on your machine, in the repository, with your own tools.',
        'You approve from your own terminal, as always.',
        '`lilcaddie sandbox off` goes back. `lilcaddie sandbox stop` stops the helper container; the next command starts it again.',
        'Docker has to be running.'
      ),
      note(
        'It is a guardrail, not a wall: an agent on your machine that can run `docker` can reach the volume. Running the harness itself inside the container (`lilcaddie sandbox run`) is built, and only Claude Code has worked in it.'
      )
    ),
    topic(
      'setup-remove',
      'Take it out again',
      table(
        ['To remove', 'Run'],
        [
          'What `lilcaddie install` put in your home directory: hooks, MCP entries, commands, launchers',
          '`lilcaddie uninstall`',
        ],
        [
          'lilcaddie’s hooks from one harness’s settings',
          '`lilcaddie hooks uninstall <harness>` (add `--project` for a repository’s own settings)',
        ],
        [
          'A repository from the dashboard’s list',
          '`lilcaddie view --forget <path>`',
        ],
        ['The sandbox’s copy of a record', '`lilcaddie sandbox off`']
      ),
      text(
        '`uninstall` leaves every repository, and anything you changed, as it is. A repository’s `.lilcaddie/` folder holds its definitions and its record; it stays until you delete it yourself.'
      )
    ),
  ],
};
