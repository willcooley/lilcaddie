# commands

One file per group of commands. Each file exports a record of `Command`
values; `../cli.ts` spreads them into one table, and `help`, dispatch,
option parsing and the activity record all work from that table.

| File              | Commands                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `project.ts`      | `init`, `validate`, `schema`, `status`, `loops`                                                                                                                                                                                                                                                                                                                                                                                     |
| `run.ts`          | `start`, `route`, `check`, `advance`, `pause`, `resume`, `abort`, `reset`                                                                                                                                                                                                                                                                                                                                                           |
| `approval.ts`     | `trust`, `approve` (with `--option <n>` or `--choose <text>` for one decision; for a run it prints the run's residue, then records the approval, or, where the residue cannot be read, says why and records nothing), `residue` (prints what a run rested on and approves nothing; where it cannot be read, says why and fails), `reject`, `break-glass`, `repin`, `key init`, `key protect`, `key enroll` (human only), `key show` |
| `record.ts`       | `evidence add` (with `--method`, how a review was made), `observe`, `output set`, `decide`, `memory add`, `memory recall`, `memory list`, `memory retire` (human only), `instructions issue`, `instructions show`                                                                                                                                                                                                                   |
| `map.ts`          | `index`, `context`, `map search`, `map file`, `map refs`, `map affected`                                                                                                                                                                                                                                                                                                                                                            |
| `artifact.ts`     | `artifact render`, `artifact verify`                                                                                                                                                                                                                                                                                                                                                                                                |
| `ledger.ts`       | `ledger query`, `ledger verify`, `conformance`, `activity`, `activity summary`, `usage`                                                                                                                                                                                                                                                                                                                                             |
| `work.ts`         | `work add`, `work list`, `work accept`, `work start`, `work claim`, `work release`, `work done`, `work drop`: the queue                                                                                                                                                                                                                                                                                                             |
| `land.ts`         | `land` (human only): finished branches combined on a base in a scratch worktree and judged by a loop's gates, leaving a landing branch of those that pass together                                                                                                                                                                                                                                                                  |
| `checkout.ts`     | `checkout`, `checkout release`: which session holds the checkout's files                                                                                                                                                                                                                                                                                                                                                            |
| `files.ts`        | `files`, `files reserve`, `files release`: files an agent has reserved, so that another agent's write to them is refused                                                                                                                                                                                                                                                                                                            |
| `guard.ts`        | `guard`: whether the guard on an agent's actions refuses or only records (`guard.mode`), and what it would have refused in monitor mode                                                                                                                                                                                                                                                                                             |
| `waiver.ts`       | `waive`, `waiver confirm`, `waiver refuse`, `waiver revoke`, `waivers`: findings of a gate that may stand, each on the record                                                                                                                                                                                                                                                                                                       |
| `demo.ts`         | `demo`: one loop run start to finish in a temporary folder                                                                                                                                                                                                                                                                                                                                                                          |
| `away.ts`         | `away`: check, start the viewer for a phone and keep watch; `notify test`. What `doctor --away` looks at is in `readiness.ts`                                                                                                                                                                                                                                                                                                       |
| `readiness.ts`    | What `doctor --away` looks at: notices, the viewer, a heartbeat, a way to approve                                                                                                                                                                                                                                                                                                                                                   |
| `device.ts`       | `device add`, `device confirm`, `device approve`, `device listen` (human only): approving a run from an enrolled device, by its passkey; `device link`, `device answer` (an agent may run them): an answer the owner's phone signs, through the chat                                                                                                                                                                                |
| `note_drift.ts`   | What `doctor` says of notes that name a file or a symbol that is gone: the words for a drift report from `@lilcaddie/core`                                                                                                                                                                                                                                                                                                          |
| `brief.ts`        | `brief`: what needs a person, what is running and what ended since the last brief, in a few lines                                                                                                                                                                                                                                                                                                                                   |
| `report.ts`       | `report`: what happened here over the last hours, as one page made to be read in a chat                                                                                                                                                                                                                                                                                                                                             |
| `doctor.ts`       | `doctor`: whether this repository is set up to work, and what to do about anything that is not                                                                                                                                                                                                                                                                                                                                      |
| `ask.ts`          | `ask`: answer a question about using lilcaddie from its guide                                                                                                                                                                                                                                                                                                                                                                       |
| `gate.ts`         | `gate test`: try a custom gate on its cases, without a run; `rehearse`: judge a phase's gates in a record that is thrown away                                                                                                                                                                                                                                                                                                       |
| `drive.ts`        | `drive`: the driver's rounds, inside the sandbox; what it and `run` both take, `--retries` and `--stall-minutes` among them. `run` itself, which starts the sandbox, is in `sandbox.ts`                                                                                                                                                                                                                                             |
| `bundle.ts`       | `bundle export`, `bundle verify`, `bundle import`, `bundle attach`, `bundle check`, `case freeze`, `case replay`                                                                                                                                                                                                                                                                                                                    |
| `claim.ts`        | `claim on`, `claim off`: git's own step that names the live run in each commit's message. `claim add`, which that step runs                                                                                                                                                                                                                                                                                                         |
| `ci.ts`           | `ci`: judge a checkout in a CI job, by the base branch's definitions; with `--status`, set the commit status `lilcaddie/gates` on the checkout's commit                                                                                                                                                                                                                                                                             |
| `pr.ts`           | `pr evidence`: a run's gate evidence as Markdown, printed, or with `--post` made lilcaddie's one comment on the branch's open pull request and recorded (`pr.commented`)                                                                                                                                                                                                                                                            |
| `github.ts`       | What `pr evidence` and `ci` share: the `gh` program run without a shell, its answers checked, the pull request of a branch, lilcaddie's own comment found by its marker and its author, a commit's status. An agent's process is refused                                                                                                                                                                                            |
| `tune.ts`         | `tune report`: how phases came out, beside what the agent was shown; `tune replay`: a frozen case done again on a throwaway copy; `tune apply`: a candidate that won, put in place by a person                                                                                                                                                                                                                                      |
| `setup.ts`        | `setup`, `commands install`                                                                                                                                                                                                                                                                                                                                                                                                         |
| `install.ts`      | `install`, `uninstall`: lilcaddie in a person's own harness settings, for every repository                                                                                                                                                                                                                                                                                                                                          |
| `wiring.ts`       | What `install`, `setup`, `update` and `hooks` share: `--user`/`--project`, and connecting a harness in either place                                                                                                                                                                                                                                                                                                                 |
| `flow.ts`         | `flow list`, `flow install`, `flow new`                                                                                                                                                                                                                                                                                                                                                                                             |
| `update.ts`       | `update`: refresh what lilcaddie wrote, after an upgrade                                                                                                                                                                                                                                                                                                                                                                            |
| `view.ts`         | `view`: serve the live viewer until stopped                                                                                                                                                                                                                                                                                                                                                                                         |
| `hub.ts`          | `hub`: run the hub until stopped; `hub status`, `hub send`, `hub listen`                                                                                                                                                                                                                                                                                                                                                            |
| `a2a.ts`          | `a2a`: serve the project's agents over the Agent2Agent protocol until stopped                                                                                                                                                                                                                                                                                                                                                       |
| `sync.ts`         | `sync`                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `hooks.ts`        | `hook`, `statusline`, `statusline install`, `hooks config`, `hooks install`, `hooks uninstall`, `mcp config`                                                                                                                                                                                                                                                                                                                        |
| `trial.ts`        | `harness try`: one real session of a harness in a throwaway repository, and what it honoured. Human only; the trial itself is `runTrial` in `@lilcaddie/harness`                                                                                                                                                                                                                                                                    |
| `sandbox.ts`      | `sandbox adopt`, `sandbox on`, `sandbox off`, `sandbox serve`, `sandbox stop`, `sandbox build`, `sandbox mcp`, `sandbox proxy`, `sandbox scan`, `sandbox run`, `run`: the only commands that start `docker`, with those in `sandbox_disk.ts`                                                                                                                                                                                        |
| `sandbox_disk.ts` | `sandbox usage`, `sandbox kept`, `sandbox clear` (human only): what the sandbox takes up on this machine, the runs kept on records of their own, and removing what old runs left behind                                                                                                                                                                                                                                             |
| `sandbox_desk.ts` | What the viewer's Sandbox page asks of the sandbox: what `sandbox usage` measures, the memory each running container uses, and the plans `sandbox clear` makes                                                                                                                                                                                                                                                                      |

## How a command line runs

```
lilcaddie advance
  │  bin.ts          process.argv, stdout, stderr → runCli(argv, io)
  ▼
runCli (../cli.ts)
  │  resolve         "memory add" (two words) is tried before "memory"
  │  parseArgs       against the command's `options`; unknown flags are usage errors
  │  open what the command `needs`:
  │      'project' → openProject   (definitions + store + engine)
  │      'record'  → openRecord    (store only; works while a loop file is broken)
  │      'nothing' → nothing       (init, hook)
  │  command.run({io, args, engine | record})  →  exit code
  │  close, on every path
  ▼
logActivity         the command, its arguments, duration, and any error
                    (not for a command marked `unrecorded`, such as `hook`,
                    nor for `--help`)
  ▼
exit code           0 ok · 1 error · 2 not yet (gates failing, checks failing)
```

`runCli` never throws. A `LilCaddieError` is printed as its message and its
hint; a `UsageError` is printed with the command's usage line.

## Adding a command

Add an entry to the group it belongs to:

```ts
pause: {
  usage: 'lilcaddie pause',
  summary: 'Pause the active run.',
  needs: 'project',
  run: ({io, engine}) => {
    io.out(`Paused run ${engine.pause().id}.`);
    return EXIT_OK;
  },
},
```

That is all: it is listed in `help` and dispatched by name. A new group is a
new file here plus one line in `COMMANDS` in `../cli.ts`.

Things to get right:

- **Pick the weakest `needs` that works.** A command that only reads history
  should be `'record'`, so it still works when a definition is broken.
- **Print with `io.out` and `io.err`,** never `console`. Commands are tested
  in-process by passing an `io` that collects lines (`../testing/run.ts`).
- **Parse options with the helpers** in `../command.ts`: `required`, `text`,
  `nonEmpty`, `whole`. A bad value is a `UsageError`, never a silent default.
- **Return `EXIT_NOT_YET` (2)** when the command worked but the answer is
  "not done": gates failing, verification failing. Scripts branch on it.
- **A command that only reports can answer as JSON.** Mark it `json: true`,
  and when `wantsJson(args)` print one document with `printJson` (`../json.ts`)
  and return the same exit code. Text a session wrote goes through
  `agentText`, never in as a bare string. A new kind of document is a new
  entry in `JSON_KINDS`.
- **Keep logic in the engine.** A command parses arguments, calls one engine
  method and prints. If it needs more, the engine is missing an operation.
- **Human-only commands** rely on the engine's `assertHuman`; do not check
  environment variables here.
