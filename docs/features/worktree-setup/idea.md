# A new worktree is ready to work in

## Problem

When lilcaddie makes a separate checkout for a piece of work or a run, the
checkout has no installed dependencies and no build, and none of the
ignored local files the project needs. Today the agent instructions carry a
rule that says to install and build first, and to stop if that fails; an
agent that forgets it starts building against a checkout where nothing
runs, and its first failures look like failures of its own change. Landing
several branches has the same gap: the person repeats the install command
by hand every time. Nothing records whether a checkout was ever made ready,
so neither the person nor the next session can tell.

## Who it is for

- The person who starts work in its own checkout: they want it usable the
  moment it exists, without typing the install steps again.
- The agent that is handed that checkout: it wants to know, before its first
  edit, whether the checkout is ready, and if not, why, and that it should
  stop and report rather than work around it.
- The person landing branches: they want the same preparation used without
  naming it each time.

## Success looks like

1. A person states once, for the repository, the commands that make a
   checkout ready and the ignored files to bring into it; a change to that
   statement must be read and trusted by a person before it runs, like any
   other command lilcaddie runs.
2. Starting work or a run in a new checkout runs those commands there, and
   the person sees that it did and how long it took.
3. When preparation fails, the checkout is kept for the person to look into,
   the record says which command failed and with what exit code, and an
   agent asking where the work stands is told the checkout is not ready and
   to stop and report.
4. Landing uses the same preparation when the person does not name one.
5. Nothing a preparation command prints, and nothing inside a copied file,
   is written into the record.

## Out of scope

- Commands run when a checkout is removed (teardown): lilcaddie does not
  remove these checkouts itself yet.
- Starting and supervising development servers in each checkout, or giving
  each one its own port.
- Copying files by pattern, copying folders, or following links: only named
  files.
- Preparing a checkout from inside the sandbox, or a checkout lilcaddie did
  not make.
- Re-running preparation on demand for an existing checkout.
