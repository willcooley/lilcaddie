# Edit-time checks — research

## Question

What should run a phase's quick checks on the files an agent has just changed: lilcaddie's own gate code inside the post-tool hook, or an outside changed-files runner the hook starts?

## Options

- **OPT-1** Run the check in the post-tool hook itself, with the gate code the repository already has, on the list of files the tool call changed. No new dependency.
- **OPT-2** Have the hook start `lint-staged`, which runs configured commands on a list of files.
- **OPT-3** Have the hook start `lefthook`, which runs configured commands on files matching globs.

How others do it: Impeccable's design hook runs its own engine after each edit on the edited file, returns findings as added context that never blocks the write, and keeps the wider rules for one pass when the session stops. Claude Code's hook reference says a post-tool hook may return added context that is put into the conversation after the tool's result, which is the channel all three options would use.

## Comparison

| Option | Weekly downloads | Stars  | Last release | Licence | Fits our code?                                                                                                                                                             | Cost of leaving later        |
| ------ | ---------------- | ------ | ------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| OPT-1  | n/a              | n/a    | n/a          | n/a     | yes: the hook already has the changed paths and the gate code already reads files and reports matches; no process is started                                               | none                         |
| OPT-2  | 45,395,148       | 14,768 | 2026-12-06   | MIT     | partly: it works from files staged in git, and an agent's edit is not staged; it starts a Node process and the configured commands on every edit, against a 5-second limit | low: one command in the hook |
| OPT-3  | 10,811,051       | 9,104  | 2026-12-07   | MIT     | partly: built around git hooks; it is a separate binary a user would have to install, and its findings are a command's output, not a gate's message                        | low: one command in the hook |

Both packages are widely used and were released this month; their npm pages point at the repositories read. Neither is designed to be called after each edit by an agent, and neither knows which checks the current phase of a run has.

Not found: any published measurement of how long a per-edit check may take before an agent's work slows noticeably; Impeccable's hook manifest gives its per-edit hook a 5-second timeout, which is the only figure found.

## Recommendation

OPT-1, because the checks that belong to a phase are already defined as gates, the hook already knows the changed files, and a check that starts no process fits inside the 5-second limit of the specification without a dependency. What would change this recommendation: a need for quick checks that are a project's own linters on changed files, which is what OPT-2 and OPT-3 exist for; that would be a later, separate kind of quick check.

## Sources

- https://github.com/pbakaus/impeccable — the hook reference and `.claude/settings.json`: per-edit checks, a deep pass at stop, findings that never block, a 5-second per-edit timeout. Read on 2026-12-12.
- https://code.claude.com/docs/en/hooks — a post-tool hook can add context after a tool's result. Found by search on 2026-12-12; the exact field placement was taken from the repository's own hook code, not from this page.
- https://api.npmjs.org/downloads/point/last-week/lint-staged — weekly downloads, 2026-12-05 to 2026-12-11. Read on 2026-12-12.
- https://registry.npmjs.org/lint-staged — latest version 17.7.0, published 2026-12-06, MIT, repository link. Read on 2026-12-12.
- https://github.com/lint-staged/lint-staged — stars, last push 2026-12-12. Read on 2026-12-12.
- https://api.npmjs.org/downloads/point/last-week/lefthook — weekly downloads, 2026-12-05 to 2026-12-11. Read on 2026-12-12.
- https://registry.npmjs.org/lefthook — latest version 2.3.2, published 2026-12-07, MIT, repository link. Read on 2026-12-12.
- https://github.com/evilmartians/lefthook — stars, last push 2026-12-11. Read on 2026-12-12.
