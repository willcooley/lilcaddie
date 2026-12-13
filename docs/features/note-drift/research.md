# Notes that no longer match the code — research

## Question

How should the check find the files and symbols a note names in its free text, and decide whether a path is one the repository's ignore rules leave out: by hand with what the repository has, or with a package?

## Options

- **OPT-1** Write it by hand with what the repository already has. Paths and names are taken from the text with regular expressions, as the published work on outdated references does; a path is looked for on disk, a bare file name and a symbol in the code map's own tables; ignored paths are asked of git itself (`git check-ignore --stdin`, one call for all paths). No new dependency.
- **OPT-2** OPT-1 for the text and the lookups, with the `ignore` package to decide ignored paths from `.gitignore` files without starting git.
- **OPT-3** Treat a note as Markdown and check it with `remark-validate-links`, the established checker for links to files in a repository.

How others solve it. The closest study (Tan, Wagner and Treude, "Detecting outdated code element references in software repository documentation") takes candidate references from documentation with regular expressions, matches them against the source, and calls a reference outdated when the element it names no longer appears; it found at least one such reference in more than a quarter of the 1,000 most popular GitHub projects. Several small tools do the same for agent context files: `docrot` resolves references in prose, CLAUDE.md and AGENTS.md included, against the code; `stale-docs` reports references to files that do not exist and symbols defined nowhere; `docref` keeps a lock file of symbol references. All are deterministic matching against a symbol table. None is a library for Node that could be called from here, and none is widely used; they are named as evidence of the approach, not as options.

## Comparison

| Option                          | Weekly downloads                                                    | Stars               | Last release           | Licence | Fits our code?                                                                                                                                                                                                         | Cost of leaving later |
| ------------------------------- | ------------------------------------------------------------------- | ------------------- | ---------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| OPT-1                           | n/a                                                                 | n/a                 | n/a                    | n/a     | yes: the map's tables, `listWorktreeFiles` and the `git` helper are already there; git already decides what the map holds, so the check and the map agree on what is ignored                                           | none                  |
| OPT-2 (`ignore`)                | about 63 million by Snyk's page; other pages give 50 to 262 million | 418 to 497, by page | 7.0.x; date not found  | MIT     | partly: it matches one set of rules; nested `.gitignore` files, `.git/info/exclude` and the user's global excludes would each have to be found and applied by hand, and could then disagree with what git told the map | low: one function     |
| OPT-3 (`remark-validate-links`) | about 93,000 by npm's page                                          | 111 to 125, by page | 13.1.0; date not found | MIT     | no: it checks Markdown links and images; a note is a sentence that names a path in plain text, and almost never a link. It is ESM only and brings the unified parser with it                                           | low                   |

## Recommendation

OPT-1, because the check is two regular expressions and three lookups in tables this repository already keeps, and because git is already the one that decides which files the code map holds: asking git the same question keeps one source of truth for "ignored", where a second implementation of the rules could disagree with it. OPT-2's package is as widely used as a package can be, and would still be a dependency added to answer a question git answers in one call. OPT-3 checks a kind of reference the notes do not contain.

What would change this recommendation: a measurement showing that starting git once costs more than the 2 seconds the specification allows the whole check (then OPT-2, with the owner's agreement to the dependency); or notes turning out to be written as Markdown with links.

## Sources

- https://arxiv.org/abs/2212.01479 — Tan, Wagner, Treude: outdated code element references; regular expressions to extract, match against source; more than a quarter of the top 1,000 projects affected. Read (search summary) on 2026-12-13.
- https://github.com/dager23/docrot — a deterministic checker of references in prose and agent context files against the code. Search result read on 2026-12-13; its use and upkeep were not checked.
- https://github.com/SectionTN/stale-docs — a Claude Code plugin reporting references to missing files and symbols defined nowhere. Search result read on 2026-12-13; not checked further.
- https://docs.rs/docref — symbol references in Markdown tracked with a lock file. Search result read on 2026-12-13; not checked further.
- https://dev.snyk.io/advisor/npm-package/ignore — `ignore`: about 63.5 million weekly downloads, MIT, 489 stars. Read (search summary) on 2026-12-13.
- https://socket.dev/npm/package/ignore/overview/7.0.10 — `ignore` 7.0.10 and a weekly figure of 262 million, undated. Read (search summary) on 2026-12-13.
- https://www.github.com/kaelzhang/node-ignore/releases — the repository of `ignore`. Read (search summary) on 2026-12-13.
- https://npmjs.com/package/remark-validate-links — what it checks (links and images to local files and headings, in a git repository), ESM only, 13.1.0, MIT, 92,901 weekly downloads. Read (search summary) on 2026-12-13.
- https://snyk.io/advisor/npm-package/remark-validate-links — stars (111 to 125 across pages). Read (search summary) on 2026-12-13.

The numbers are as the search engine's summaries of these pages gave them; the pages were not opened one by one, and where pages disagreed the range is given. Tried here, not on a page: `git check-ignore --stdin` given three paths printed the two ignored ones (`apps/cli/dist/x.js`, `node_modules/a`) and exited 0.
