# Clubhouse run documents — research

## Question

How do the files a run wrote get from a checkout to the server, so that they stay a choice apart from the run's record, cannot be used to fill the server, and are shown without a document being able to act as part of the page?

No option here is a package. The server keeps what it holds in its own PostgreSQL, and the page shows text a checkout wrote as text already. What was looked up is how tools that keep the results of automated work carry the files that work produced, and what the page's framework does with text.

## Options

- **OPT-1** A set of a run's documents is sent in a request of its own, after the run's record was taken, signed as a record is, and kept in tables of its own. No new dependency.
- **OPT-2** The documents ride inside the run's record, as one more part of it. No new dependency.
- **OPT-3** The documents are put in a file store beside the server (S3 or one like it), and the server keeps only where each is. A new dependency on the server: a client for the store, and a store to run.
- **OPT-4** The page draws each document's Markdown as headings, lists and tables. A new dependency on the page: a Markdown parser, and a sanitizer for what it writes.

## Comparison

| Option | Weekly downloads | Stars | Last release | Licence | Fits our code?                                                                                                                                                                                                                                                    | Cost of leaving later                                                         |
| ------ | ---------------- | ----- | ------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| OPT-1  | n/a              | n/a   | n/a          | n/a     | yes: the proof of who sends covers any body by its digest and length, so a second address reuses it whole, with the limits by address and by checkout; the record, its seal and its mark stay as they are                                                         | low: an address nobody calls, and two tables                                  |
| OPT-2  | n/a              | n/a   | n/a          | n/a     | no: a record's form is checked alike by lilcaddie and by the server and takes no new part; its bytes are what the mark covers, so a document edited after the run would change the run's mark; and a record is sent at every phase, so the documents would be too | high: every record already sent would hold documents that cannot be taken out |
| OPT-3  | not looked up    | n/a   | n/a          | n/a     | no: the server is one container and a database (`compose.yaml`); a store is a second thing to run, back up and give keys to, for at most 16 MiB a run, which the quota already bounds                                                                             | medium: moving the files back                                                 |
| OPT-4  | not looked up    | n/a   | n/a          | n/a     | not now: the specification shows a document as text, and a parser with a sanitizer is a dependency the owner is asked about first. It can be added later without changing what is stored, since the text is kept as it was sent                                   | low: the stored text does not change                                          |

OPT-3 and OPT-4 name no package, so no numbers were looked up for one; they are rejected for their shape, before a package would be chosen.

What other tools do, from their own pages:

- **GitLab CI** keeps a job's artifacts apart from the job itself: which files are kept is a setting of the job (`artifacts:paths`), and `expire_in` gives them a time to live of their own. Each kind has a largest size.
- **GitHub Actions** has a workflow say which files to keep as artifacts, with a number of days of their own to keep them (`retention-days`), which cannot exceed the limit the repository or organisation sets.
- **React** writes the children of an element as text. Markup is made from a string only through `dangerouslySetInnerHTML`, which its documentation warns opens the page to cross-site scripting where the string is not trusted.

Both tools treat the files work produced as something chosen and kept apart from the record that the work ran, which is OPT-1's shape. Neither page says how the two are stored inside the product, and nothing here rests on that.

## Recommendation

**OPT-1.** It keeps the record exactly as it is: its form, its seal and its mark do not change, so nothing already sent or already checked is touched. It makes the owner's choice a real switch: with documents off, the request is never made. It lets the server refuse or lose a set without refusing the run. Its cost is a second request that can fail when the first succeeded, which the specification answers: the sending waits and is tried again (AC-21).

What would change this: organisations whose runs write more than 16 MiB, or that want to keep every version of a document. Then a file store (OPT-3) would earn its keep.

## Sources

- <https://docs.gitlab.com/ci/jobs/job_artifacts/> — GitLab: `artifacts:paths`, `expire_in`, the size limits. Read on 31 December 2026.
- <https://docs.github.com/en/actions/tutorials/store-and-share-data> — GitHub: artifacts and `retention-days`. Read on 31 December 2026.
- <https://react.dev/reference/react-dom/components/common> — React: `children` and `dangerouslySetInnerHTML`. Read on 31 December 2026.
