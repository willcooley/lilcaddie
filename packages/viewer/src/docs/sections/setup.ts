/** The guide's Setup section: from a clone to a repository an agent can work in. */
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
  lead: 'From nothing to a repository an agent can work in: build looprig once, set each repository up with one command, and check it.',
  topics: [
    topic(
      'setup-requirements',
      'What you need',
      table(
        ['Thing', 'Why'],
        [
          '**Node 22.18 or newer**',
          'looprig is a Node program. No C++ toolchain is needed: the SQLite driver ships prebuilt binaries',
        ],
        ['**pnpm 10**', 'Builds looprig from its clone'],
        [
          '**git**',
          'To clone looprig. Some checks also need the repository you work in to be a git repository',
        ],
        [
          '**An agent harness**',
          'Claude Code, Codex CLI, Gemini CLI or OpenCode. The harness still runs the model; looprig plugs into it',
        ],
        [
          '**Docker** (optional)',
          'Only for the sandbox, which keeps looprig’s record where the agent has no file path to it',
        ]
      ),
      note(
        'looprig is early and not published as a package: you run it from a clone. It has been tested on Windows 11 only, and of the four harnesses only Claude Code has been tried. See [what is built and tested](#faq-platforms).'
      )
    ),
    topic(
      'setup-build',
      'Get looprig and build it',
      code(
        'sh',
        [
          'git clone https://github.com/willcooley/looprig.git',
          'cd looprig',
          'pnpm install',
          'pnpm build',
        ].join('\n')
      ),
      text('That produces two programs:'),
      table(
        ['Program', 'Path in the clone', 'For'],
        ['`looprig`', '`apps/cli/dist/looprig.js`', 'You, in a terminal'],
        [
          '`looprig-mcp`',
          '`apps/mcp/dist/bin.js`',
          'An agent harness, over MCP',
        ]
      )
    ),
    topic(
      'setup-path',
      'Run it by name',
      text(
        'Nothing is put on your `PATH` by building. There are two ways to be able to type `looprig`.'
      ),
      text(
        '**Install it for yourself.** This writes launchers named `looprig` and `looprig-mcp` to `~/.looprig/bin`, copies looprig’s own commands and skill into each harness’s folders in your home directory, and adds the MCP server and hooks to each harness’s own settings, so every repository on the machine is served. It tells you how to put `~/.looprig/bin` on your `PATH`.'
      ),
      code(
        'sh',
        [
          'node /path/to/looprig/apps/cli/dist/looprig.js install --dry-run   # says what it would do',
          'node /path/to/looprig/apps/cli/dist/looprig.js install',
        ].join('\n')
      ),
      text('**Or give it a short name in your shell**, and install nothing:'),
      code(
        'sh',
        "alias looprig='node /path/to/looprig/apps/cli/dist/looprig.js'",
        'bash / zsh'
      ),
      code(
        'powershell',
        'function looprig { node "C:\\path\\to\\looprig\\apps\\cli\\dist\\looprig.js" @args }',
        'PowerShell'
      ),
      text('Check it:'),
      code('sh', 'looprig help'),
      text('The rest of this guide writes `looprig` for that command.')
    ),
    topic(
      'setup-repository',
      'Set up a repository',
      text(
        'In the repository you want to work in, one command does everything:'
      ),
      code('sh', 'looprig setup'),
      text(
        'It takes the harnesses `agents.toml` names, if it names any. Otherwise it works out which you use from what is in the repository (`.claude/`, `GEMINI.md`, `opencode.json` and so on) and which programs are installed. Then, for each one, it:'
      ),
      steps(
        'creates `.looprig/` with an example loop and the `feature` and `onboard` flows, if there is none',
        'creates `agents.toml`, naming the harnesses',
        'adds the looprig MCP server to the harness’s settings',
        'installs the hooks that enforce checks and answer searches from the code map',
        'installs any commands `agents.toml` declares',
        'writes skills and commands out in that harness’s own layout',
        'builds the code map of your source tree and, from your manifests, the application profile: packages, entry points, and the commands that build and test it',
        'puts a short block into each harness’s context file (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`) telling the agent to ask looprig where things stand. Only what is between looprig’s two markers is ever rewritten; the rest of the file is yours'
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
          'Chooses harnesses yourself: `claude`, `codex`, `gemini`, `opencode`. Repeat it for several',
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
        '`setup` is safe to run again: it never replaces a project, a file it did not write, or a setting that is already right.'
      ),
      text(
        'Before the first run, and again whenever the loops or gates change, agree to run what the repository defines: `looprig trust`. [Agreeing to run a repository’s definitions](#security-trust) says why.'
      ),
      note(
        'Hooks are installed by a person. Run by an agent, `setup` does everything else and tells you the one command to run yourself. Until looprig is published, the settings it writes name your clone by its full path, so review them before committing.'
      )
    ),
    topic(
      'setup-check',
      'Check it works',
      code('sh', 'looprig doctor'),
      text(
        'It checks that the repository is set up to work: Node, whether `looprig` runs by name, the definitions, the record, each harness’s MCP entry and hooks, and the programs your checks run. For anything that is not right it says what to do. It changes nothing.'
      ),
      text('Then try [your first loop](#use-first-loop).')
    ),
    topic(
      'setup-onboard',
      'Tell the agent what the application is',
      text(
        'A session that starts blind spends its first minutes finding out what it is working on. looprig gives the agent that before it reads a file, from two kinds of fact that it keeps apart:'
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
        'For the judged part, run `/looprig-onboard` in your harness, or `looprig start onboard` in a terminal. The agent surveys the repository, writes five notes as memory, and shows them to you to correct or approve.'
      ),
      text(
        'Every status then opens with a few lines on the application, and `looprig context` shows all of it. When your packages or commands change after the notes were written, looprig says the notes are out of date, and `/looprig-onboard` rewrites them. It never rewrites them itself.'
      )
    ),
    topic(
      'setup-dashboard',
      'Open the dashboard',
      code(
        'sh',
        [
          'looprig view              # opens http://127.0.0.1:4747/ in your browser',
          'looprig view --port 0     # any free port',
          'looprig view --no-open    # print the address only',
        ].join('\n')
      ),
      text(
        'The dashboard is a local, read-only page of the work: what is waiting on you, what is running, and what happened. To see several repositories together, put them on your list:'
      ),
      code(
        'sh',
        [
          'looprig view --add <path to a repository>',
          'looprig view --forget <path to a repository>   # its record is untouched',
        ].join('\n')
      ),
      text('[Reading the dashboard](#use-dashboard) says what each page shows.')
    ),
    topic(
      'setup-upgrade',
      'After upgrading looprig',
      code(
        'sh',
        ['git pull', 'pnpm install', 'pnpm build', 'looprig update'].join('\n')
      ),
      text(
        'Run `looprig update` in each repository you set up. It rewrites looprig’s MCP entry and hooks (adding any that are new), adds new files of the flows you have installed, writes skills and commands out again, refreshes the code map and the application profile, and brings its block in each context file up to date.'
      ),
      bullets(
        'It never replaces a file you changed. Where a flow’s files differ from this version’s, it says so and names the command that takes the new version deliberately.',
        'It does not turn hooks on where `setup --no-hooks` left them out.',
        '`looprig schema --write` refreshes the JSON Schemas your editor checks definition files with.'
      )
    ),
    topic(
      'setup-sandbox',
      'Keep the record in the sandbox (optional)',
      text(
        'By default looprig’s record is a file in the repository, `.looprig/state/looprig.db`, which an agent with a shell could edit. The sandbox moves the MCP server and the record into a Docker container: every tool call is served there, and the loop state, evidence, ledger and memory are kept in a Docker volume the agent has no file path to. Your harness stays on your machine, logged in as it always is, and no API key is needed.'
      ),
      code(
        'sh',
        [
          'looprig sandbox build       # once: the image',
          'looprig setup --sandbox     # a new repository',
          'looprig sandbox on && looprig update   # one already set up',
        ].join('\n')
      ),
      bullets(
        'Your record so far comes along: `sandbox on` copies it into the volume before switching. `--fresh` starts a new one.',
        'Commands your checks run, and `git`, still run on your machine, in the repository, with your own tools.',
        'You approve from your own terminal, as always.',
        '`looprig sandbox off` goes back. `looprig sandbox stop` stops the helper container; the next command starts it again.',
        'Docker has to be running.'
      ),
      note(
        'It is a guardrail, not a wall: an agent on your machine that can run `docker` can reach the volume. Running the harness itself inside the container (`looprig sandbox run`) is built, but no harness has worked in it yet.'
      )
    ),
    topic(
      'setup-remove',
      'Take it out again',
      table(
        ['To remove', 'Run'],
        [
          'What `looprig install` put in your home directory: hooks, MCP entries, commands, launchers',
          '`looprig uninstall`',
        ],
        [
          'looprig’s hooks from one harness’s settings',
          '`looprig hooks uninstall <harness>` (add `--project` for a repository’s own settings)',
        ],
        [
          'A repository from the dashboard’s list',
          '`looprig view --forget <path>`',
        ],
        ['The sandbox’s copy of a record', '`looprig sandbox off`']
      ),
      text(
        '`uninstall` leaves every repository, and anything you changed, as it is. A repository’s `.looprig/` folder holds its definitions and its record; it stays until you delete it yourself.'
      )
    ),
  ],
};
