# Parallel runs, seen in one place — research

## Question

How should the dashboard learn, within ten seconds, that a run started,
ended or moved in any of many checkouts, when today it watches the record
of one?

## Options

- **OPT-1** Widen what the server already does, with no new dependency:
  each second it reads the newest entry of one checkout's record; read it
  for every checkout that has a record, and tell the page when any moves.
- **OPT-2** Watch each checkout's record file for writes with the
  `chokidar` package, and tell the page when one is written.
- **OPT-3** Watch each record file with Node's own `fs.watch`, with no new
  dependency.
- **OPT-4** Have the page ask again on a timer, every few seconds, whether
  or not anything changed. No new dependency.

## Comparison

| Option | Weekly downloads | Stars  | Last release | Licence | Fits our code?                                                                                                     | Cost of leaving later |
| ------ | ---------------- | ------ | ------------ | ------- | ------------------------------------------------------------------------------------------------------------------ | --------------------- |
| OPT-1  | n/a              | n/a    | n/a          | n/a     | yes: the watcher in `server.ts` already reads one record's head each second; this reads several                    | none                  |
| OPT-2  | 280,214,499      | 12,281 | 2026-10-19   | MIT     | partly: it watches files well, but a record is a SQLite file, and a write to it is not always a change to its runs | low: one module       |
| OPT-3  | n/a              | n/a    | n/a          | n/a     | poorly: Node's own page says it is not consistent across platforms and is unavailable in some situations           | none                  |
| OPT-4  | n/a              | n/a    | n/a          | n/a     | yes, but it asks for every checkout's whole view each time, changed or not                                         | none                  |

## Recommendation

OPT-1, because it is the mechanism the viewer already has and trusts, it
reads the one thing that says a run changed (the record's newest entry),
and it adds nothing to install. OPT-2 is widely used and maintained
(version 6.0.0, published 2026-10-19; its repository was pushed to on
2026-11-30 and is not archived), but it would be a new dependency to
answer a question the record answers itself, and a file being written is
a weaker signal than the record moving. OPT-3 is ruled out by Node's own
caveat. OPT-4 would meet the ten seconds and costs the most for the least.

SQLite has a cheaper signal than reading an entry: `PRAGMA data_version`
changes when another connection commits. It needs a connection kept open
to each record, which the viewer does not keep today; it is a refinement
of OPT-1, not another option.

What would change this recommendation: a measurement showing that reading
the head of twenty records each second costs enough to notice. Then the
interval for checkouts other than the one being looked at could be longer
(the criterion allows ten seconds), or `data_version` on kept connections.

What could not be found out: how others' dashboards for coding agents
watch several repositories at once. The searches returned package pages
and nothing on that.

## Sources

- https://api.npmjs.org/downloads/point/last-week/chokidar — downloads for
  2026-11-26 to 2026-12-02. Read on 2026-12-03.
- https://registry.npmjs.org/chokidar — latest version 6.0.0, its date,
  licence MIT, its one dependency (`readdirp`), and that it names the
  repository `github.com/paulmillr/chokidar`. Read on 2026-12-03.
- https://github.com/paulmillr/chokidar — stars, last push, not archived,
  licence. Read on 2026-12-03 through GitHub's API.
- https://nodejs.org/api/fs.html — the caveat on `fs.watch`: not fully
  consistent across platforms, unavailable in some situations, and no
  events on Windows when the watched directory is moved. Read on
  2026-12-03.
- https://www.sqlite.org/pragma.html — `PRAGMA data_version`: differs
  between two readings on one connection when another connection has
  committed. Read on 2026-12-03.
