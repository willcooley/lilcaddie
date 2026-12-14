# lilcaddie — decision trees

Questions to ask in order, each branch ending in one action or one rule of
[`conventions.md`](conventions.md).

## Before writing code

- Is there a lilcaddie run? Call `loop_status`. (R-1)
  - Yes → do what its phase says, inside the paths it allows.
  - No → go on.
- Have you called `app_context` and read `docs/ENGINEERING.md` this session?
  - No → do both first. (R-1, R-2)
- Does the change touch the `events` table, a dependency, a lint exception,
  or a workflow file?
  - Yes → ask the owner and wait. (R-31)
- Is another session or run using this checkout?
  - Yes → go to "Worktree".
- Do you know which package it belongs to?
  - No → `map_search` the nearest existing name, then read that package's
    README. (R-27, R-35)
- Is the feature you are about to build on marked built in the status table
  of `docs/GUIDE.md`?
  - No → say so; do not build on it as if it were. (R-3)
- Then: write the test with the change (R-13), and go to "Framework or
  custom" for each helper you are about to write.

## Framework or custom

- Does a Node built-in do it (`node:fs`, `node:path`, `node:crypto`, …)?
  - Yes → use it. (R-6)
- Does a library already installed do it (the table under "Framework first"
  in `conventions.md`)?
  - Yes → use that feature, from the documentation of the installed
    version. (R-7)
- Does `packages/shared`, or the package you are in, already have it?
  (`map_search`)
  - Yes → use it; if a second package needs it, move it down, do not copy
    it. (R-27)
- Is this the third copy of the same code, changing for the same reason?
  - No → write it where it is used, and leave it there.
  - Yes → extract it into the lowest package every user can import. (R-27)
- Would only a new dependency do it?
  - Yes → stop: name it, say what it replaces, and ask the owner. (R-31)

## Worktree

- Did lilcaddie or the owner put you in a worktree?
  - Yes → stay in it; never change the main checkout or another worktree.
    (R-29)
- Is another session, run or person changing files in this checkout?
  - Yes → ask the owner for a worktree: `lilcaddie start --worktree` and
    `work start` are theirs to run. (R-34)
  - No → work here, on a branch that is not `develop` or `main`. (R-28)
- Is there a `node_modules` folder?
  - No → `pnpm install --frozen-lockfile`, then `pnpm build`. (R-30)
    - It fails → report the output and stop. (R-30)
- Are you finished?
  - `pnpm verify` exits 0 → report, and ask before committing or pushing.
    (R-4, R-31)
  - It does not → go to "A check fails".

## A check fails

- Read the whole message, with its `cause` and rule id.
- Is the check wrong for this file?
  - You think so → it almost never is; restructure the code so the check
    can see what you see. (R-5)
  - Still → ask the owner for an exception in that package's
    `oxlint.config.ts`; never an inline comment. (R-31)
- Fixed? → look for the same mistake elsewhere, add a regression test if it
  was a bug, run `pnpm verify` again. (R-4)

## May I run this command

- Is it in R-34's list, or refused with `E_HUMAN_ONLY`?
  - Yes → do not run it; say what waits on the person, and end your turn.
    (R-34)
- Does it commit, push, publish, install a package or change a setting
  outside the repository?
  - Yes → ask the owner first. (R-31, R-37)
- Otherwise → run it.
