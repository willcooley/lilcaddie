# A review's instructions written by lilcaddie, not by the builder — research

## Question

How should lilcaddie put the change in front of a reviewer that saw nothing of the building: as text it produces itself, and by what means, or as a pointer the reviewer follows?

## Options

- **OPT-1** Take the text of the change from git itself, through the one place the engine already runs git, and embed it in the instructions. No new dependency.
- **OPT-2** Use the `simple-git` package to ask git for the difference.
- **OPT-3** Use the `diff` package (jsdiff) to build a patch for each changed file from its old and new contents.
- **OPT-4** Embed no text: give the reviewer the starting commit and have it run git itself, as the Superpowers review template does. No new dependency.

## Comparison

| Option | Weekly downloads | Stars | Last release | Licence      | Fits our code?                                                                                                              | Cost of leaving later |
| ------ | ---------------- | ----- | ------------ | ------------ | --------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| OPT-1  | n/a              | n/a   | n/a          | n/a          | yes: `worktree.ts` already runs git with fixed, safe options; a difference is one more call                                 | none                  |
| OPT-2  | 14.6 million     | 3,860 | 2026-12-05   | MIT          | partly: a second way to run git beside the one the engine guards; asynchronous where the engine's git calls are synchronous | low: one module       |
| OPT-3  | 208.4 million    | 9,233 | 2026-04-13   | BSD-3-Clause | partly: needs each file's old contents read out of git first, so git is still called; renames and binary files are ours     | low: one module       |
| OPT-4  | n/a              | n/a   | n/a          | n/a          | no: the specification asks for the change in the instructions (AC-4), and uncommitted work has no commit to point at        | none                  |

What the wider practice says about the approach itself:

- A 2026 preprint tested review in a fresh session against review in the session that wrote the work, on 30 artifacts with 150 planted errors. A second review helped only when it was in a fresh session (F1 28.6% against 21.7% for a second same-session review). Averaged over three runs, the fresh session was not significantly better than a single same-session review (27.1%) or than a subagent given the session's context (23.8%). So the measured gain is real and modest, and this feature should be measured here before it is relied on.
- Superpowers sends its review to a subagent and says the reviewer never gets the session's history. Its template still has the builder fill in a description of what was built and the requirements, and gives the reviewer two commits to compare. That is the gap this feature closes: the builder words part of the request.
- Practitioner guides agree on giving the reviewer the change and the criteria and not the author's reasoning, and warn that a reviewer told only "review this" approves without scrutiny, so the instructions must say what to look for.

Not found: any measurement of a reviewer given the specification and the change against one also given the plan and design; and whether git's text of a difference is identical across operating systems for the same change.

## Recommendation

OPT-1, because the engine already has one guarded way to run git, the text git produces is what every reviewer and tool expects, and it handles renames, binary files and uncommitted work without code of ours. OPT-2 and OPT-3 are both widely used and maintained, and neither removes a call to git, so each adds a dependency for no behaviour we lack. OPT-4 is the cheapest and fails the specification.

What would change this recommendation: finding that git's output for the same change differs between Windows and Linux in a way options cannot fix (then OPT-3, which builds the text from contents); or a need to review where git is not installed.

## Sources

- https://arxiv.org/abs/2603.12123 — "Cross-Context Review": the experiment, its figures and the corrections in its second version. Read on 2026-12-05.
- https://raw.githubusercontent.com/obra/superpowers/main/skills/requesting-code-review/SKILL.md — the reviewer gets no session history; the builder fills in a description, the requirements and two commits. Read on 2026-12-05.
- https://raw.githubusercontent.com/obra/superpowers/main/skills/requesting-code-review/code-reviewer.md — the template's sections and the git commands it gives the reviewer. Read on 2026-12-05.
- https://api.github.com/repos/obra/superpowers — 333,343 stars, last pushed 2026-11-28, MIT. Read on 2026-12-05.
- https://www.augmentcode.com/guides/adversarial-code-review — give the reviewer the change and criteria, not the author's reasoning. Read as a search result summary on 2026-12-05; the page itself was not opened.
- https://dev.to/yonto/a-reviewer-that-did-not-write-the-code-bbb — a reviewer told only "review this" approves. Read as a search result summary on 2026-12-05; the page itself was not opened.
- https://registry.npmjs.org/simple-git — version 4.2.0 published 2026-12-05, MIT, repository steveukx/git-js, first published 2013. Read on 2026-12-05.
- https://api.npmjs.org/downloads/point/last-week/simple-git — 14,611,470 downloads, 2026-11-28 to 2026-12-04. Read on 2026-12-05.
- https://api.github.com/repos/steveukx/git-js — 3,860 stars, last pushed 2026-12-05, not archived, 66 open issues. Read on 2026-12-05.
- https://registry.npmjs.org/diff — version 9.0.0 published 2026-04-13, BSD-3-Clause, repository kpdecker/jsdiff, first published 2011. Read on 2026-12-05.
- https://api.npmjs.org/downloads/point/last-week/diff — 208,444,730 downloads, 2026-11-28 to 2026-12-04. Read on 2026-12-05.
- https://api.github.com/repos/kpdecker/jsdiff — 9,233 stars, last pushed 2026-12-05, not archived, 29 open issues. Read on 2026-12-05.
