# Review findings keep their ids — research

## Question

How do review tools make sure that what a review found is answered before the work may pass, and with what should lilcaddie read the findings out of a review document: its own line reader, as its other gates do, or a Markdown parser?

## Options

- **OPT-1** A gate script that reads the review document the way the shipped gates already read documents (the section under a heading, a table row or a line, the id first), and a small addition to the engine so that what the gate found is kept in the judging's event and given back to the gate on a later visit. No dependency.
- **OPT-2** The same, with the findings table read by a Markdown parser: `mdast-util-from-markdown` with `micromark-extension-gfm-table` and `mdast-util-gfm-table`, or `remark` with `remark-gfm`, which wraps them.
- **OPT-3** Do not read the document at all: have the reviewer record each finding and each answer with a tool call, as a record of its own, and judge from the records.

How others solve it. Two code review systems hold a change back until what reviewers raised is answered, and both do it per item, not per review. GitHub has a branch protection rule, "Require conversation resolution before merging", under which every comment on a pull request must be resolved before it can merge; it can be set in the repository's settings or through the API. Gerrit blocks the submission of a change while it has unresolved comments: new sites get a submit requirement for it by default, a plugin offers `block_if_unresolved_comments`, and projects show it as a label "All-Comments-Resolved". In both, the state of an item is what a person marks, not what the tool verifies, which is the same limit this feature has. Static analysis handles the same need with identity instead of threads: SARIF gives a result fingerprints so that a later run can match it to an earlier one, and a `baselineState` saying how it compares; the search found the property and the matching discussion and not the list of its values, so that list is not relied on here. The lesson taken from both families: an item needs an identity that survives the next attempt, and the gate is on each item's state. A review document already gives each finding an id; what is missing is something that remembers the ids and asks for each one.

## Comparison

| Option                                      | Weekly downloads                                                                                                                    | Stars     | Last release                       | Licence   | Fits our code?                                                                                                                                                                                                                                                    |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OPT-1                                       | n/a                                                                                                                                 | n/a       | n/a                                | n/a       | yes: `lib/work.mjs` has `readDoc`, `sectionBody` and `idsIn`, and `spec-compliance.mjs` is a gate of the same kind; the review documents written here keep one finding to a table row                                                                             |
| OPT-2 (`remark-gfm` and the parts it wraps) | `remark-gfm` about 5.3 million by npm's page; `micromark-extension-gfm-table` about 3 million by Socket's page, of an older version | not found | `remark-gfm` 4.0.1; date not found | not found | partly: it would read any table correctly, pipes in code included; but a gate script is copied into each repository and run with what the engine gives it, with no packages of its own, so the parser would have to be bundled into the script or moved into core |
| OPT-3                                       | n/a                                                                                                                                 | n/a       | n/a                                | n/a       | partly: nothing to parse and every finding in the ledger at once; but the review document, which a person reads and the plan is traced against, would then be a second copy of the findings that nothing holds to the first                                       |

Not in the lockfile today: `remark-gfm`, `mdast-util-from-markdown` and `micromark` (searched `pnpm-lock.yaml`, no match). Stars and licences were not on the pages the search returned and are left as not found.

## Recommendation

OPT-1, because every document a gate reads today is read by a script of this kind with no parser, the layout to read is one row or one line per id, and a parser would bring a dependency into scripts that have none. What the hand reader gets wrong, a pipe inside a table cell, is handled the way the existing gates handle code: the id and the severity are in the first two cells, before any free text, and the problem is whatever follows.

What would change this recommendation: review documents in the wild whose findings are not one to a row or a line (then OPT-2, in core, with the owner's agreement to the dependency), or reviewers that work through tools and never write a document (then OPT-3).

## Sources

- GitHub's rule that every conversation be resolved before merging: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches and https://github.blog/changelog/2021-06-16-new-tools-to-discover-and-resolve-pull-request-conversations-now-generally-available/
- Gerrit, blocking submission on unresolved comments: https://gerrit.googlesource.com/gerrit/+/63c2c68682def434c464c2ef6033e08fb599c808 and https://gerrit.googlesource.com/plugins/simple-submit-rules/+/28e193d7cb6f094c986a2321b3c8366445297a4f/src/main/resources/Documentation/about.md
- A project using it as the label "All-Comments-Resolved": https://mail.coreboot.org/hyperkitty/list/flashrom@flashrom.org/thread/XYBKODNTQ42Q7R7OKKOOTV5B5HMKRK63
- SARIF, fingerprints and `baselineState`: https://docs.oasis-open.org/sarif/sarif/v2.0/csprd01/sarif-v2.0-csprd01.html and https://docs.github.com/en/code-security/reference/code-scanning/sarif-files/sarif-support
- `remark-gfm`: https://www.npmjs.com/package/remark-gfm
- `micromark-extension-gfm-table`: https://www.npmjs.com/package/micromark-extension-gfm-table and https://socket.dev/npm/package/micromark-extension-gfm-table/overview/1.0.5
- `mdast-util-gfm-table`: https://npmjs.com/package/mdast-util-gfm-table
