# Clubhouse tickets — research

## Question

How does a run come to be on the ticket it works on, so that nobody has to add it by hand and nobody is misled by a link that should not be there?

One smaller question hangs on it and is answered under "Recommendation": how the server refuses a change to a ticket that somebody else changed meanwhile (AC-24).

No option here is a package. Tickets are rows in the server's own storage, read and written as projects and accounts are; what other trackers do differently is how work finds its ticket, and that is what was looked up.

## Options

- **OPT-1** The person or agent starting a run gives the ticket's key as a value of its own (`--ticket T-12`). lilcaddie records it with the run's start, and the server reads that one field when the run's first record arrives. No new dependency.
- **OPT-2** The server finds a key by pattern in text the run already carries: the goal, the branch's name, a commit message. This is what other trackers, GitHub and Linear among them, do with branch names, commit messages and pull request titles. No new dependency.
- **OPT-3** No run names a ticket. A person adds each run on the ticket's page. No new dependency.

## Comparison

| Option | Weekly downloads | Stars | Last release | Licence | Fits our code?                                                                                                                                                                                                                                     | Cost of leaving later                                               |
| ------ | ---------------- | ----- | ------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| OPT-1  | n/a              | n/a   | n/a          | n/a     | yes: one more field in the payload of `run.started`, which is JSON and changes no table; one more entry in the list of fields kept at `results`                                                                                                    | low: a field nobody reads is harmless in records already sent       |
| OPT-2  | n/a              | n/a   | n/a          | n/a     | no: at `results`, the default level, the goal does not leave the machine and a record holds no branch name, so there is no text to search. It would also link by accident: a goal that mentions `T-12` in passing would put the run on that ticket | high: links made by pattern cannot be told from ones a person meant |
| OPT-3  | n/a              | n/a   | n/a          | n/a     | yes, and it is needed in any case, for a run started before its ticket was made. Alone, it leaves the proof of work on the ticket only where somebody remembered                                                                                   | none                                                                |

What the trackers do, from their own pages:

- **A widely used tracker** links a branch, a commit or a pull request whose name, message or title holds the issue's key, in the form of capital letters, a hyphen and a number. Its page says a link made this way cannot be removed.
- **GitHub** links a pull request whose description holds a keyword such as "closes" before the issue's number, and offers a link made by hand beside it. Only a link made by hand can be removed in the sidebar; one made by a keyword goes only when the description is edited.
- **Linear** links by the issue's id in the branch's name or the pull request's title, or by "magic words" in a description or commit message.

All three read the key out of free text, because the text (a branch, a commit) exists before the tracker hears of it and their users will not type a key twice. All three have the same weakness: a link nobody can take away without editing history. lilcaddie is in another position. It starts the run itself, so it can take the key as a value of its own; and at `results` it sends no free text at all.

## Recommendation

**OPT-1 and OPT-3 together.** A run names its ticket by a field of its own, and a person adds or removes runs on the ticket's page. This is what the owner chose on 21 December 2026 ("named when the run starts, and added or removed on the ticket's page"); the research finds nothing against it and one thing for it: a key given as its own value cannot be picked up by accident.

From what the trackers get wrong, two rules for the design:

- **A removed run stays removed.** The first tracker's links cannot be removed and GitHub's keyword links come back while the keyword stands. Here the server acts on what a run names once, when the run's first record arrives (AC-42, AC-44), so taking a run off a ticket is final until a person adds it again.
- **The key has one form.** The first tracker insists on its key's form so that a pattern cannot match by chance. `T-` and a number is checked where the run is started (AC-49), so a slip is caught at the keyboard and not found missing on the server later.

What would change the recommendation: people starting runs without `--ticket` so often that most tickets show no run. Then a key read from the branch's name, sent as a field of its own and never searched for on the server, would be the next step, and it would sit beside OPT-1 without replacing it.

**A change made on an older reading (AC-24).** HTTP's own way is a version of the resource in an `ETag`, sent back in `If-Match`, and status 412 where they differ. The other way found is a version carried in the body, as Microsoft's Dataverse does with a row version; sources differ on the status for it, and note that many interfaces answer 409 either way. The specification asks for 409, and this server's page already shows the server's reason for a 409 and for no 412 (`clubhouse_api.ts`, `REFUSALS`). So: a whole number in the ticket, sent back with each change, compared and raised in the one statement that writes, answered 409. Headers would add nothing here that the body does not carry, and every other change on this server names what it changes in its body.

## Sources

- The first tracker's own help page on naming issues in development work (its address is left out, since it names the product): the key in a branch's name, a commit message or a pull request's title; the key's form. Read on 21 December 2026, as the search engine gave it.
- The same tracker's help page on an issue's development information (address left out likewise): development information, once linked, cannot be removed. Read on 21 December 2026, as the search engine gave it.
- https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue — GitHub: keywords, links by hand, which of them can be removed. Read on 21 December 2026, as the search engine gave it.
- https://linear.app/docs/github-integration — Linear: the issue's id in a branch's name or a title, and magic words. Read on 21 December 2026, as the search engine gave it.
- https://sookocheff.com/post/api/optimistic-locking-in-a-rest-api/ — `ETag`, `If-Match` and 412. Read on 21 December 2026, as the search engine gave it.
- https://learn.microsoft.com/en-us/dynamics365/developer/webapi/perform-conditional-operations-using-web-api — a row version compared on a write. Read on 21 December 2026, as the search engine gave it.
- https://restheart.org/docs/v4/etag — an interface that answers 409 for a stale version in one place and 412 in another. Read on 21 December 2026, as the search engine gave it.
