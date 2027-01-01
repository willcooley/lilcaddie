# docs

| Document                                                                                           | Read it when                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`../README.md`](../README.md)                                                                     | You want to install lilcaddie and run a first loop                                                                                                                                               |
| [`GUIDE.md`](GUIDE.md)                                                                             | You want the full manual: every feature, the command reference, the status table. `lilcaddie ask` searches it                                                                                    |
| [`ARCHITECTURE.md`](ARCHITECTURE.md)                                                               | You want the design, the reasons behind it, and what is built                                                                                                                                    |
| [`THREAT_MODEL.md`](THREAT_MODEL.md)                                                               | You want to know what a passed run guarantees, what lilcaddie trusts, and the holes known today                                                                                                  |
| [`ENGINEERING.md`](ENGINEERING.md)                                                                 | You are about to change code here. It is binding                                                                                                                                                 |
| [`ROADMAP.md`](ROADMAP.md)                                                                         | You want to know what is agreed but not built, and in what order                                                                                                                                 |
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md)                                                         | You want setup, where things go, and what to ask first                                                                                                                                           |
| [`../SECURITY.md`](../SECURITY.md)                                                                 | You want to report a vulnerability, or to know what lilcaddie does and does not protect                                                                                                          |
| [`../AGENTS.md`](../AGENTS.md)                                                                     | You are an agent working here; `CLAUDE.md` imports it                                                                                                                                            |
| [`agent-instructions/lilcaddie/conventions.md`](agent-instructions/lilcaddie/conventions.md)       | You want every rule an agent works to, with where it comes from                                                                                                                                  |
| [`agent-instructions/lilcaddie/decision-trees.md`](agent-instructions/lilcaddie/decision-trees.md) | You want what to ask before writing code, a helper, or working in a worktree                                                                                                                     |
| [`design/device-approval.md`](design/device-approval.md)                                           | You want to know how a run is approved from a phone, and why it is built as it is. Agreed and built                                                                                              |
| [`design/away-queue.md`](design/away-queue.md)                                                     | You want to know how accepted work is driven from the queue while you are away, and what was left out. Agreed and built                                                                          |
| [`design/standing-approval.md`](design/standing-approval.md)                                       | You want to know how an approval page stays open while you are away, and what that does not prove. Agreed and built                                                                              |
| [`design/parallel-runs.md`](design/parallel-runs.md)                                               | You want to know why two driven runs of one repository cannot go at once, and how they now can. Agreed and built                                                                                 |
| [`design/answering-a-kept-record.md`](design/answering-a-kept-record.md)                           | You want to know how a run that stopped on a record of its own is read, answered and driven on. Agreed and built                                                                                 |
| [`design/team-board.md`](design/team-board.md)                                                     | You want to know how a team shares one list of work through the repository's GitHub issues. Agreed; step 1 of 6 is built                                                                         |
| [`design/team-board-plan.md`](design/team-board-plan.md)                                           | You are an agent asked to build one step of the team board                                                                                                                                       |
| [`design/rule-packs.md`](design/rule-packs.md)                                                     | You want to know how work is held to published standards (ASVS, NIST, CWE, patterns) through fixed checks the agent cannot pass for itself. Agreed and built; not run by a model                 |
| [`standards/library.md`](standards/library.md)                                                     | You want to read every rule pack, architecture pattern and concept the standards gate holds work to. Generated from the library's JSON; never edit it by hand                                    |
| [`design/site-design.md`](design/site-design.md)                                                   | You want to know how lilcaddie reads a site's theme from `DESIGN.md`, and would hold pages to it and design both through two flows. Only the reader is built                                     |
| [`design/plugin-install.md`](design/plugin-install.md)                                             | You want to know how lilcaddie could be installed into Claude Code in one step as a plugin, and what a trial of it showed. Built, and in the npm package from 0.1.9; there is no marketplace yet |
| `design/reference-js/`                                                                             | Never, for code: leftover notes from the first draft                                                                                                                                             |
| `features/`, `bugs/`                                                                               | You want the documents of the run that built a feature or fixed a bug: its specification, design and reviews                                                                                     |

## Where the code is explained

Every package and every folder of the engine has a README beside the code,
saying what it holds, how data moves through it and how to add to it.

| To understand                                              | Read                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| How the packages fit together                              | [`GUIDE.md`](GUIDE.md#how-it-works)                                        |
| The engine's folders and their dependencies                | `packages/core/README.md`                                                  |
| The ledger and the tables                                  | `packages/core/src/store/README.md`                                        |
| Loops, gates and the policy                                | `packages/core/src/loop/README.md`                                         |
| How a run moves, and `advance` step by step                | `packages/core/src/engine/README.md`                                       |
| Routing between loops                                      | `packages/core/src/orchestrator/README.md`                                 |
| Memory                                                     | `packages/core/src/memory/README.md`                                       |
| The work queue                                             | `packages/core/src/work/README.md`                                         |
| What the guard keeps when it does not refuse               | `packages/core/src/guard/README.md`                                        |
| The device pages: a passkey enrolled, or an answer signed  | `packages/core/src/device/README.md`                                       |
| The code map: indexing, languages, links                   | `packages/core/src/codemap/README.md`                                      |
| The architecture map: parts, topics, advice, rules         | `packages/core/src/architecture/README.md`                                 |
| What a session is told about the application               | `packages/core/src/profile/README.md`                                      |
| Artifacts and the template language                        | `packages/core/src/artifact/README.md`                                     |
| The activity record                                        | `packages/core/src/activity/README.md`                                     |
| Messages between agents                                    | `packages/core/src/agent/README.md`                                        |
| The hub: publishing messages to subscribers                | `packages/core/src/hub/README.md`                                          |
| The A2A server: the agents, over the Agent2Agent protocol  | `packages/core/src/a2a/README.md`                                          |
| Rule packs: the `standards` gate, its checks and sign-offs | `packages/core/src/standards/README.md`                                    |
| A site's theme, `DESIGN.md`: the reader and its rules      | `packages/core/src/design/README.md`                                       |
| The rule library, as data, and its sources                 | `packages/standards/README.md`                                             |
| What of a run is sent to a Clubhouse server, and how       | `packages/core/src/forward/README.md`                                      |
| The Clubhouse server: settings, installing it with Docker  | `apps/clubhouse-api/README.md`                                             |
| The Clubhouse page                                         | `apps/clubhouse-web/README.md`                                             |
| How project files become an engine                         | `packages/core/src/project/README.md`                                      |
| How an MCP tool call flows                                 | `apps/mcp/README.md`                                                       |
| How a command line runs; adding a command                  | `apps/cli/README.md`, `apps/cli/src/commands/README.md`                    |
| The built-in flows and their gates                         | `packages/harness/README.md`, `packages/harness/flows/`                    |
| How a harness hook flows                                   | `packages/harness/README.md`                                               |
| The components both web pages are built from               | `packages/ui/README.md`                                                    |
| The live viewer, and the shared theme                      | `packages/viewer/README.md`                                                |
| Errors, hashing, ids, env, text, the theme                 | `packages/shared/README.md`                                                |
| Helpers the test suites share                              | `packages/testing/README.md`                                               |
| The one tsconfig and the one Oxlint config                 | `packages/typescript-config/README.md`, `packages/oxlint-config/README.md` |
| The Kotlin grammar built here                              | `packages/core/vendor/README.md`                                           |
| Cases a gate once refused wrongly                          | `packages/harness/fixtures/false-blocks/README.md`                         |
