# A gate that judges the pull request — research

## Question

How should a gate that runs in a person's repository learn the state of a
pull request: through the code host's own command-line tool, through a
client library, or by calling the host's interface itself?

## Options

- **OPT-1** Run the code host's command-line tool, GitHub's `gh`, with commands named in the loop file, and read the JSON it prints. No new dependency in lilcaddie; the tool is the person's to install and sign in to, as the scanners are.
- **OPT-2** Use the `@octokit/rest` package from the gate.
- **OPT-3** Call GitHub's REST interface with Node's own `fetch` and a token from the environment. No new dependency.

## Comparison

| Option                  | Weekly downloads                  | Stars                 | Last release                | Licence | Fits our code?                                                                                                                                                                      | Cost of leaving later                                  |
| ----------------------- | --------------------------------- | --------------------- | --------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| OPT-1 (`gh`)            | n/a: a program, not a package     | 47,468 (cli/cli)      | v2.106.1, 2026-12-04        | MIT     | yes: it is how `security-scan` already works, a command in the loop file run by `context.exec`; sign-in stays in the tool; another host's tool can stand in by changing the command | low: two commands in a loop file                       |
| OPT-2 (`@octokit/rest`) | 25.9 million (week to 2026-12-02) | 668 (octokit/rest.js) | 22.0.1, modified 2026-07-24 | MIT     | no: a shipped gate is copied into the person's repository and may import nothing but Node; it would need a dependency in their project, and a token handled by lilcaddie            | high: a dependency in every project that uses the gate |
| OPT-3 (`fetch`)         | n/a                               | n/a                   | n/a                         | n/a     | partly: no dependency, but the gate would have to find the repository and branch, page through check runs, and be handed a token, which lilcaddie has so far never held             | medium                                                 |

What the tools that do this say:

- Agent Orchestrator's README describes the loop this gate serves: failed checks, review comments and merge conflicts "go back to the worker that owns the branch until the PR is approved".
- Archon's README describes a merge gate that "checks the review verdict and CI at the head commit and that the base branch is not red", and sends a pull request that conflicts back to be rebuilt.
- `gh pr checks --help` (version 2.106.0): with `--json` each check has a `bucket`, one of `pass`, `fail`, `pending`, `skipping`, `cancel`; exit code 8 means checks are pending; `--watch` waits until they finish. `gh pr view --help` lists `reviewDecision`, `mergeable`, `isDraft`, `state` and `headRefOid` among its JSON fields.

## Recommendation

OPT-1. It keeps credentials out of lilcaddie, matches how the shipped gates
already run a person's tools, and leaves the choice of host to two lines of
a loop file. The gate should decide from the JSON the tool prints and not
from its exit code, which the help defines only for pending.

What would change this recommendation: a need to judge pull requests where
no command-line tool can be installed, such as inside a locked-down job
that has only a token; then OPT-3.

Not found out: the exact words and exit code of `gh pr view` for a branch
with no pull request; how `gh` behaves when rate-limited; whether GitLab's
`glab` can print the same fields. None was tried.

## Sources

- https://github.com/cli/cli — 47,468 stars, MIT, latest release v2.106.1 of 2026-12-04 (GitHub API); `gh pr checks --help` and `gh pr view --help` of the installed version 2.106.0 were read on this machine. Read on 2026-12-03.
- https://www.npmjs.com/package/@octokit/rest — version 22.0.1, MIT, last modified 2026-07-24 (registry, `pnpm view`); 25,930,626 downloads in the week to 2026-12-02 (api.npmjs.org). Read on 2026-12-03.
- https://github.com/octokit/rest.js — 668 stars, last push 2026-12-02, MIT (GitHub API). Read on 2026-12-03.
- https://github.com/OrchestratorInc/agent-orchestrator (README) — failed checks, review comments and conflicts routed back to the worker that owns the branch. Read on 2026-12-03.
- https://github.com/coleam00/Archon (README) — the merge gate: review verdict and CI at the head commit, base branch not red. Read on 2026-12-03.
