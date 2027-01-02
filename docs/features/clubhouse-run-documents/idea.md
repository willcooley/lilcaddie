# Clubhouse run documents

## Problem

A run writes documents as it goes: what was wanted, what was specified, the
plan, the reviews, the report a person approves from. They stay in the checkout
where the run was done. A Clubhouse server shows that a run passed its checks,
and somebody who wants to know what was checked, or why a choice was made, has
to ask whoever has that checkout. The owner asked, on 21 December 2026, that
people can read on the server the documents runs generated, and chose that a
repository sends them only where somebody switched that on for it, apart from
how much of its records it sends, and off unless somebody does.

## Who it is for

- A person a project names, who did not do a run and wants to read what it set
  out to do and what its reviews found, without the checkout.
- The owner of a repository, who decides whether what its runs wrote may leave
  the machine, and wants that to be a choice of its own that nothing else makes
  for them.

## Success looks like

- A person with the right to choose switches documents on for a repository,
  and from then on a run's documents arrive on the server with its record, while
  the run is under way as well as when it ends, so that a person asked to approve
  it can read them.
  Until then none leaves the machine, whatever level its records are sent at.
- A run's page on the server lists the documents that arrived, and a person who
  may see the run opens one and reads it as text.
- Switching documents off again stops them from being sent, from the next
  sending on.
- Before anything is sent, a person can see which documents of a run would go.
- A document that is too large, or is not text, is left where it is, and the
  run's page says that something was left out.

## Out of scope

- Showing a document with its headings, lists and tables drawn. It is shown as
  the text it is.
- Changing, commenting on or approving a document on the server.
- Sending files a run changed that are not its documents: source code, tests,
  screenshots.
- Searching documents by their words.
- Removing from the server, by a command, documents that were already sent.
- Showing documents on a ticket's page. A ticket shows its runs, and a run's page
  is where its documents are read.
