# A new worktree is ready to work in — research

## Question

How should a repository state the commands that prepare a new worktree and
the ignored files to bring into it, so that lilcaddie runs only what a
person agreed to and the statement matches what other worktree tools
already read?

## Options

- **OPT-1** Commands and an exact list of files in lilcaddie's own trusted
  `.lilcaddie/config.json`, run with the command runner lilcaddie already
  has. No new dependency.
- **OPT-2** Commands as in OPT-1, and the files to copy read from a
  `.worktreeinclude` file at the repository root in gitignore syntax, the
  convention Claude Code, Paseo, Conductor and worktrunk share. Matching
  done by git itself (listing ignored, untracked files against that file's
  patterns), so no new dependency.
- **OPT-3** Hand the whole job to worktrunk (`wt`), whose project config
  `.config/wt.toml` has blocking `pre-start` hooks and `wt step copy-ignored`.
  A new outside program, not an npm package.
- **OPT-4** A git `post-checkout` hook, which git runs after
  `git worktree add`.

## Comparison

| Option | Weekly downloads   | Stars | Last release                     | Licence           | Fits our code?                                                                                                                                                                       | Cost of leaving later |
| ------ | ------------------ | ----- | -------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| OPT-1  | n/a                | n/a   | n/a                              | n/a               | yes: the config is already trusted and parsed by zod; `execCommandHere` already runs commands with a time limit                                                                      | none                  |
| OPT-2  | n/a                | n/a   | n/a                              | n/a               | yes: same as OPT-1 for commands; git already answers which files are ignored; but the file sits outside `.lilcaddie/`, so trust does not cover it, and patterns widen what is copied | low: one reader       |
| OPT-3  | not an npm package | 13.1k | v0.85.1, 13 Dec (year not shown) | MIT OR Apache-2.0 | no: an outside binary a person must install; its own approval store would sit beside lilcaddie's trust                                                                               | high                  |
| OPT-4  | n/a                | n/a   | n/a                              | n/a (part of git) | no: hooks live under `.git/hooks` and are not shared by default; lilcaddie makes worktrees with hooks off on purpose (a test holds it)                                               | medium                |

What the others do, for reference (no package to install):

| Tool        | Commands on create                                         | Files to copy                                                              | Asks a person before running project commands?            |
| ----------- | ---------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------- |
| Claude Code | none of its own; a `WorktreeCreate` hook replaces creation | `.worktreeinclude`, gitignore syntax, ignored files only                   | workspace trust dialog, interactive runs only             |
| Paseo       | `paseo.json` `worktree.setup`, run in order                | `.worktreeinclude`; copies before setup; a copy error removes the worktree | none found                                                |
| Conductor   | a setup script kept in the app, not the repository         | `.worktreeinclude` or app setting; default `.env*`                         | none found                                                |
| worktrunk   | `.config/wt.toml` `pre-start` (blocking) / `post-start`    | `wt step copy-ignored`, reads `.worktreeinclude`                           | yes: approval on first run and whenever a command changes |

## Recommendation

OPT-1 for the commands, because it is the only option where what runs is
already covered by `lilcaddie trust`, which worktrunk shows is the right
shape (approve once, approve again when a command changes) and which
Paseo and Conductor lack. For the files, OPT-2 is worth the architecture
phase's attention: four tools agree on `.worktreeinclude` in gitignore
syntax, limited to ignored files, so a repository that already has one
would work unchanged. Adopting it changes the specification (patterns are
a non-goal there, and the file is outside the trusted folder), so it is a
decision for the person, not this phase.

What would change this: if copying files should also need a person's
agreement, OPT-1's exact list inside the trusted config is the only option
that gives it; if no repository using lilcaddie has a `.worktreeinclude`,
the shared convention buys nothing yet.

Could not find: any tool's time limit for setup commands (Paseo documents
only a one-minute teardown limit), or what Claude Code and Conductor do
when a copy fails.

## Sources

- https://code.claude.com/docs/en/worktrees.md — `.worktreeinclude`, gitignore syntax, ignored files only, `WorktreeCreate` hook, workspace trust. Read 2026-12-16.
- https://code.claude.com/docs/en/common-workflows — links to the worktrees page. Read 2026-12-16.
- https://paseo.sh/docs/worktrees — `paseo.json` `worktree.setup`/`teardown`, sequential commands, one-minute teardown limit, read from the base branch's committed version. Read 2026-12-16.
- https://paseo.sh/docs/worktrees/worktreeinclude — copies before setup, existing files skipped, copy error or symlink removes the worktree. Read 2026-12-16.
- https://github.com/getpaseo/paseo — 28.2k stars, Apache-2.0. Read 2026-12-16.
- https://github.com/getpaseo/paseo/releases/latest — v0.21.5, 2026-12-15. Read 2026-12-16.
- https://github.com/max-sixty/worktrunk — 13.1k stars, MIT OR Apache-2.0, `.config/wt.toml`. Read 2026-12-16.
- https://github.com/max-sixty/worktrunk/releases/latest — v0.85.1, failed hook exits 4, reads `.worktreeinclude`. Read 2026-12-16.
- https://worktrunk.dev/hook/ — hook kinds, blocking `pre-*`, approval on first run and on change. Read 2026-12-16.
- https://www.conductor.build/docs/reference/scripts — setup script kept in the app, run after checkout, environment variables. Read 2026-12-16.
- https://www.conductor.build/docs/reference/files-to-copy and https://www.conductor.build/docs/reference/worktreeinclude — resolution order, default `.env*`, ignored files only. Read 2026-12-16.
- https://git-scm.com/docs/githooks — `post-checkout` runs after `git worktree add`; hooks live in `$GIT_DIR/hooks` unless `core.hooksPath` is set. Read 2026-12-16.
