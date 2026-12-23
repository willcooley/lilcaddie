# Clubhouse — first version

The first version is the proof, shown to more than one person, beside the
tracker an organisation already has. The research found the tracker itself is
taken and the proof on the ticket is not, so the first version tests the part
nobody else offers.

## Features

- **F-1** A developer links a checkout, and what lilcaddie records there
  reaches the organisation's server, where anyone can check it has not been
  changed. Serves: developer driving agents. Tests: A-6, A-7.
- **F-2** A repository's owner chooses how much of its record may leave the
  machine, and sees what was sent. Serves: owner of a repository. Tests:
  A-5.
- **F-3** A person signs in with their company account and sees only the work
  of their own projects. Serves: platform administrator. Tests: A-5, in part: a repository's owner
  is more likely to let records leave if only the project's people see them.
- **F-4** A product owner opens a piece of work and sees its stage, each check
  and how it came out, and a mark on each stage saying whether it is verified,
  with the records behind the mark. Serves: product owner of an agent-built
  product. Tests: A-2, A-8.
- **F-5** A product owner sees each acceptance criterion with the test that
  proves it and the review's answer. Serves: product owner of an agent-built
  product. Tests: A-2.
- **F-6** A product owner working in an established tracker sees the recorded stage and a
  summary of the proof on that tracker's issue, with a link to the full record.
  Serves: product owner of an agent-built product. Tests: A-4.

**Changed by the owner on 2026-12-21.** F-3 stands above as it was first
decided, with company accounts only. The owner has since chosen that the product
has accounts of its own too, so that the server knows people by name where an
organisation has no identity provider. A person with such an account signs in
with an email address and a password, and sees only the work of their own
projects, as in F-3. Company sign-in stays, and where it is set the product's own
accounts are off. [`security.md`](security.md) says what this asks of the product.

The approver of a release and the team lead across several repositories get
nothing of their own in the first version. The six features also carry
security work that is not a feature anyone sees: what `security.md` requires
of the first version is part of building them.

## Out of the first version

- Writing ideas, specifications and tickets in Clubhouse, and its own boards:
  established trackers and Linear already do this, and it tests no assumption that F-4 to F-6
  do not. The standalone mode the owner asked for comes after the proof is
  shown to be wanted. **Changed by the owner on 2026-12-21:** tickets are built
  since, at the owner's request of that day. A person a project names writes a
  ticket in Clubhouse, changes it, says how far along it is and gives it to one
  of the project's people, and the ticket shows the runs that worked on it, each
  with its outcome and trust mark;
  [`apps/clubhouse-api/README.md`](../../../apps/clubhouse-api/README.md#tickets)
  says what is built. Still out: comments, attachments, labels, priorities, due
  dates and sub-tickets on a ticket, telling anybody that a ticket was given to
  them, and searching tickets by their words. Writing ideas and specifications
  in Clubhouse, and its own boards, stay out as well.
- Approving from the browser: it changes who lilcaddie takes to be a person
  and needs its own agreed design. Approvals stay at a terminal. A-9 is tested
  without it.
- One inbox across projects: useful once several teams use it, which the
  first version has to earn first.
- Shared flow catalogues, waivers across the organisation, cost and
  throughput reports: none tests whether the proof is wanted.
- A second established tracker, and chat notices: one tracker is enough to test
  A-4.
- Sending work down from the server to a checkout's queue: the first version
  only reads.

## Success measures

Each limit is counted from the day the owner says "go"; no date is fixed
until then. The numbers are proposed here and are the owner's to change
before he decides.

- Within 2 months of a go: records from 2 different harnesses on 2 different
  machines arrive and verify, in 3 runs out of 3.
- Within 4 months: 2 teams other than the owner's have each linked at least 1
  repository.
- Within 6 months: people on those 2 teams have opened a proof page in at
  least 4 of 6 consecutive weeks, counted from the server's own log.
- Within 6 months: 20 pieces of work from repositories that are not the
  owner's show a "verified" mark.
- Within 6 months: 1 project in an established tracker shows the proof summary on at least 10
  issues. This one depends on a question still open: whether a summary can be
  shown on that tracker's issue without publishing a marketplace app.

If the 4-month measure is missed, the idea stops.

## Order

F-1 first: nothing can be shown until a record crosses machines and verifies.
F-2 with it, because no repository should send anything before its owner has
chosen what. F-3 before F-4, since a second person cannot look without
signing in. F-4 before F-5, which adds to the same page. F-6 last: it shows on
the other tracker's issue what F-4 already shows.
