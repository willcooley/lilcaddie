# A piece of work names where it came from — tests

Every test uses a real store in a temporary folder. Nothing reaches the
network and nothing starts a program.

## Unit

In `packages/core/src/work/work_source.test.ts`:

- AC-1 — "records a piece a person files as local, naming no issue"
- AC-2 — "records a piece an agent proposes as local, naming no issue"
- AC-3 — "opens, and shows every piece in it as local": a database built
  from migrations 0000 to 0012 with one piece in it, then opened by the
  store as it is now. This is the impact analysis's first risk.
- AC-4 — "reads the record of a piece being added, written before this
  change, as local"
- AC-5 — "keeps the issue name and the seen hash with a linked piece, as
  proposed"
- AC-6 — "writes the source, the issue name and the seen hash in the
  record of a linked piece being added"
- AC-7 — "refuses a second piece for an issue another piece names, naming
  that piece, with nothing written"
- AC-8 — "keeps one piece for an issue when a second row is written past
  the check"; "lets any number of local pieces name no issue"
- AC-9 — "refuses a source that is neither local nor github, with nothing
  written"; "refuses to read a record of a piece being added whose source
  is not one it knows"
- AC-10 — "refuses the source github with no issue name, with nothing
  written"
- AC-11 — "refuses the source github with no seen hash, with nothing
  written"
- AC-12 — "refuses the source local with an issue name and a seen hash,
  with nothing written"
- AC-13 — "refuses an issue name with …, with nothing written", eight
  forms, one of them a line break; "accepts an issue name of exactly 200
  characters"; "refuses an issue name of 201 characters, with nothing
  written"
- AC-14 — "refuses a seen hash of …, with nothing written": 63 digits, 65
  digits, upper case, a letter that is not a digit
- AC-20 — "passes for local and linked pieces as they were added";
  "reports a piece whose … differs from the record of its being added",
  for the issue name, the seen hash and the source
- AC-21 — "passes conformance, with nothing reported about a piece's
  source", on a piece and an event in the shape from before
- AC-22 — "is a kind of event the record knows"; "carries the piece's id
  and that it was found …", for each of the three findings
- AC-23 — "is refused when it carries …": another finding, no finding, no
  piece, an id that is not a piece's, something more

Existing tests corrected when the run came back to this phase, because
conformance now has ten checks and not nine:

- AC-20 `packages/core/src/engine/engine_assurance.test.ts` — "passes
  every check for a run that went by the rules" now lists `C10`.
- AC-20 `apps/cli/src/cli_assurance.test.ts` — "lists every check and
  passes for a run that went by the rules" and "exits "not yet" and names
  the check when the record does not hold" now count ten.
- AC-8 `packages/core/src/work/work_source.test.ts` — "keeps one piece
  for an issue when a second row is written past the check" now reads
  SQLite's refusal from the error's cause, where the store puts it.

Changed on the return from the code review:

- AC-15, AC-17 (R-2) `packages/core/src/work/work_source.test.ts` — "names
  the issue a linked piece names, after a dot"; "says nothing for a local
  piece": the one place the words are made.
- AC-15, AC-19 (R-1) `apps/cli/src/cli_work_source.test.ts` — the two
  tests of a linked piece's line now expect "proposed; waits for a person
  to accept it", without "by an agent".
- R-3 needs no test: it removes a type nothing uses.

Added on the second return from the code review:

- AC-7, AC-5 (R-6) `packages/core/src/work/work_source.test.ts` — "is the
  same issue, so a second piece for it is refused with nothing written";
  "is kept in lower case, in the piece and in the record of its being
  added"
- AC-12 (R-16) — "refuses an issue name and no seen hash …"; "refuses a
  seen hash and no issue name …"
- AC-10 (R-12, R-10) — "is proposed even when the one adding it says it is
  not"; "refuses a claim while it is proposed, without saying an agent
  filed it"
- AC-20 (R-7, R-8, R-15) — "reports a piece pointed at the record of
  another piece being added"; "says of one piece that it agrees"; "passes
  when it compared every one of 10,000 pieces"; "does not pass when there
  is one piece more than it compares"
- AC-18, AC-19 (R-11) `packages/viewer/src/web/plain.test.ts` —
  `queueWords` and `issueWords`: the label and the badge's words
- AC-24 (R-12) `apps/mcp/src/server.test.ts` — "gives an agent proposing a
  piece no way to name an issue for it" now expects exactly two local
  pieces. It passes as the code stands: the tool drops what it does not
  know and files a local proposal.
- R-9, R-13, R-14 change words and need no test.

Changed on the third return from the code review:

- AC-20 (R-17) `packages/core/src/work/work_source.test.ts` — "passes for
  one piece more than 10,000, having compared them all" takes the place
  of "does not pass when there is one piece more than it compares", which
  held the check to a ceiling the review found wrong; "reports the newest
  of 10,001 pieces when its source differs"
- AC-20 (R-20) — "reports a piece whose record of being added is not
  there"
- AC-7 (R-18) — "keeps the issue name in lower case when the one adding
  it has not"
- AC-12 (R-16) — the two cases of a link that is not whole now name the
  source `local`; two tests of a linked piece being proposed are labelled
  AC-5.
- R-19 and R-21 need no test here.

## Integration

- AC-15, AC-16, AC-19, AC-24 `apps/cli/src/cli_work_source.test.ts` —
  "shows, for a linked piece, the issue it names"; "gives each piece's
  source and issue name as a document, the issue name null for a local
  piece"; "shows a local piece as it was shown before, with nothing
  added"; "gives a person filing a piece no way to name an issue for it"
- AC-17, AC-19, AC-24 `apps/mcp/src/server.test.ts` — "says, for a linked
  piece, the issue it names"; "shows a local piece as it was shown
  before, beside a linked one"; "gives an agent proposing a piece no way
  to name an issue for it"
- AC-18, AC-19 `packages/viewer/src/work.test.ts` — "gives, for a linked
  piece, the issue it names, and null for a local piece": what the
  dashboard's server hands the Work page, parsed by the page's own schema

## End to end

None: the repository has no test that draws a page of the dashboard, so
the badge on the Work page (AC-18) is checked by eye, with a screenshot,
in the verification phase. The integration test above proves the page is
given the issue name.

Not covered by a test, and said so: an older build opening a store the
new build has migrated, and a store written by the released 0.1.5 (the
AC-3 test builds its store from the migrations, not from that release).
