# Notifications from Clubhouse — tests

`A/` is `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/`.

`StandInPlace` (`A/testing/StandInPlace.kt`) is a small HTTP server on this machine that stands in for a chat. It keeps what is posted to it and answers as a test tells it: with a status, with a redirect, late, never, or by ending the connection. `TellingServerTest` (`A/testing/WaitingRuns.kt`) is the whole server over PostgreSQL, given that address. Its clock is the tests' own, so hours pass at once; the thread that posts runs in real time.

That something is not posted is shown without a fixed wait. Messages go one after another, the one due first first, so once the message of a wait begun last has come, nothing else was due. That wait begins a thousandth of a second after the others: the tests' clock stands still, and of two messages due at the same time either may go first.

## Unit

- What a folder may import: `A/PackageImportsTest.kt` — "wait holds files, and imports nothing of record or install"

The rest is under Integration. A Kotlin test that names a function which does not exist stops every other test of the server from compiling, and nearly every criterion speaks of what the place receives or what the log says.

## Integration

What is told, in `A/wait/ToldWaitsTest.kt`:

- AC-1, AC-2 — "posts a message naming the repository, the loop and the phase when a run comes to wait"
- AC-3 — "names the keys of the first five tickets the run is on"
- AC-4 — "gives the address of the run's page on this server"
- AC-5 — "leaves out the goal, the reason, who acted and the title of the ticket, at the level full too"
- AC-6 — "posts nothing more for records kept or sent again during a wait that was told"
- AC-7 — "posts a message for a second wait that came with no record since the first"
- AC-1, AC-7 — "posts one message for a run whose first record shows that it waited before, and nothing for one that goes on"
- AC-8 — "sends the message as the one field of a JSON object, to the address it was given"
- AC-9 — "writes a question mark for each character of a name that a chat could read as more than a letter"
- AC-10 — "cuts a name of more than 100 characters to 100, and leaves one of 100 whole"
- AC-12 — "answers a checkout at once while the place keeps another message waiting"
- AC-20 — "posts several messages that are due one after another, at least a second apart"
- The risk R-8 of impact.md — "goes on posting after a time in which the storage could not be read", which also reads that the log says so once (R-3 of review.md: the table it takes away is now the one each look reads, so that a look does fail)

Where the place does not take it, in `A/wait/MessagesNotTakenTest.kt`:

- AC-13 — "counts a message as not taken where the place does not answer, and goes on to the next"; "counts a message as taken where the place answers after 8 seconds"
- AC-15, AC-22 — "counts a message as not taken where the answer cannot be read, and goes on to the next" (R-1 of review.md)
- AC-14 — "counts a redirect as not taken, and posts nothing to where it leads"
- AC-15, AC-16 — "posts a message again after 1, 5, 15, 60 and 240 minutes, not sooner, and gives it up after the sixth try", which also reads that the last line of the log says so (AC-22; R-2 of review.md)
- AC-15 — "posts a message no more once it was taken"
- AC-17 — "does not post again about a wait that is over"
- AC-18 — "does not post again about a run of a checkout that was revoked"
- AC-7, AC-15 — "begins the tries of a second wait anew, whatever became of the first"
- AC-22, AC-23 — "says in the log which run it was about, why it was not taken and when it is tried again, and nothing of the address but its host"; "takes a connection that ends without an answer for a message not taken, showing nothing of the address"

Across starts, in `A/wait/WaitsAcrossStartsTest.kt`:

- AC-19 — "posts after a new start the message of a wait that was not taken before the server was stopped"
- AC-11, AC-25 — "tells of no wait from before or during a time in which the address was given empty, once one is given again"

The setting, in `A/wait/WebhookSettingTest.kt`:

- AC-24, AC-23 — "refuses to start with an address it does not take, naming the setting and showing nothing of the address"
- AC-21, AC-23, AC-24 — "starts with an https address of 2,048 characters or an http address on this machine, saying which host it posts to"
- AC-26 — "is given the server by the compose file from the same variable, and empty where it is not set"

`A/record/RepeatCheckInHeap.kt`, a program of the tests, gives the record store its store of waits itself (R-4 of review.md). R-5 is about a document, and has no test.

The storage: `A/install/SchemaTest.kt` — "adds the waits that are to be told to a storage in use, empty, keeping the runs it holds"

## End to end

None: the tests above run the whole server with its database and a place that receives what it posts. A message to a real chat is not tried by any test.
