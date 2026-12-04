# Land the branches finished work came back on — research

## Question

How should several finished branches be tested together before they land,
and what should happen when the combination fails?

## Options

- **OPT-1** Batch and bisect, written by hand with git's own commands: merge the candidates onto the base in a scratch place, test once; on failure split the batch in halves to find what breaks it. No new dependency. This is the design Bors made well known and Gas Town's Refinery uses for agents' work.
- **OPT-2** One at a time: merge and test each candidate in turn on top of the ones already accepted. No new dependency. It is what a person does by hand today.
- **OPT-3** Leave it to the code host's merge queue: push each branch as a pull request and let GitHub's merge queue test and land them. No new dependency in lilcaddie.

## Comparison

| Option                          | Weekly downloads | Stars                                                                                 | Last release | Licence                           | Fits our code?                                                                                                                                               | Cost of leaving later         |
| ------------------------------- | ---------------- | ------------------------------------------------------------------------------------- | ------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| OPT-1 (as in Bors and Gas Town) | n/a: a design    | 1,527 (bors-ng/bors-ng, archived, last push 2024-04-04); 18,988 (gastownhall/gastown) | not found    | Apache-2.0 (Bors); MIT (Gas Town) | yes: `judgeChange` already judges a folder with the base's gates, and a worktree is something lilcaddie already makes; one test run when all is well         | low: one command and a module |
| OPT-2                           | n/a              | n/a                                                                                   | n/a          | n/a                               | yes, and simpler; but it tests N times when everything passes, where OPT-1 tests once                                                                        | low                           |
| OPT-3 (GitHub's merge queue)    | n/a              | n/a                                                                                   | n/a          | n/a                               | no for local branches: it needs a code host, pull requests and the queue enabled; the work this is for sits in local branches made while the person was away | n/a                           |

What the sources say:

- Bors's README: reviewed pull requests go into a queue and are tested against the main branch by merging into a staging branch; "bors actually tests them in batches (and bisects if a batch fails)"; when the build passes, the main branch is fast-forwarded to the staging branch, so that "the main branch contains the exact contents that were just tested, bit-for-bit". The project is archived and its README now says to use GitHub's built-in merge queue instead.
- Gas Town's README: its Refinery "batches merge requests, runs verification gates, and merges to main using a Bors-style bisecting queue. Failed MRs are isolated and either fixed inline or re-dispatched."

## Recommendation

OPT-1, with one thing kept from Bors and one left out. Kept: what is left
for the person is the exact tree that was tested, as a branch. Left out:
moving the main branch. lilcaddie leaves the landing branch and the person
fast-forwards to it, which keeps lilcaddie from changing the line people
build on.

What would change this recommendation: gates so slow that even one extra
combination is too much (then OPT-2's simplicity costs nothing), or work
that already goes through pull requests (then OPT-3, and the `pr-ready`
gate of this same set of ideas).

Not found out: how Gas Town's Refinery orders a batch or decides to fix a
failed piece inline, since only its README was read; how often independent
pieces of agent work conflict in practice.

## Sources

- https://github.com/bors-ng/bors-ng (README) — batches, a staging branch, bisection on failure, fast-forward on a pass; the deprecation notice. 1,527 stars, Apache-2.0, archived, last push 2024-04-04 (GitHub API). Read on 2026-12-03.
- https://github.com/gastownhall/gastown (README) — the Refinery: a Bors-style bisecting merge queue with verification gates. 18,988 stars, MIT (GitHub API). Read on 2026-12-03.
