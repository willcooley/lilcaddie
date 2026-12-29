# @lilcaddie/testing

Mechanical helpers shared by the test suites. Private; never shipped.

| Helper                | Does                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| `writeFixture`        | Writes a file under a root, creating directories; JSON or text                                        |
| `fileLinksCanBeMade`  | Whether this machine lets a test make a symbolic link to a file (Windows: admin or developer mode)    |
| `thrownBy`            | Returns what a function throws, for asserting on the cause                                            |
| `clearLilCaddieEnv`   | Clears every variable lilcaddie reads, for the current test                                           |
| `exitWith`, …         | Shell commands that behave the same under cmd.exe and sh                                              |
| `allowLongTests`      | Raises the time limit for a test file that runs commands, git or whole lilcaddie commands             |
| `standInForClubhouse` | Starts a small server on this machine that answers as a test tells it, in place of a Clubhouse server |
| `classesInPixels`, …  | Finds where components or style sheets set the size of text in pixels                                 |

**What belongs here:** helpers with no opinion about what is being tested.
**What does not:** a test's own fixtures and assertions. Those stay in the
test, where a reader can see them (`docs/ENGINEERING.md` R5).

`records/` is not code: it holds the examples lilcaddie and the Clubhouse
server are both held to, each with the answer both must give.

| File             | Holds                                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| `canonical.json` | JSON texts and the canonical form each must come to                               |
| `records.json`   | Records of runs (some with stretches left out) and what checking each must answer |
| `messages.json`  | Signed messages, each with its key and signature, and whether the signature holds |

Do not edit them by hand. `pnpm --filter @lilcaddie/core records:examples`
(after building core) writes them with `packages/core/scripts/record_examples.mjs`,
which refuses to write where lilcaddie's own code gives another answer. Each run
makes new keys, so the seals and signatures change and the rest does not. They
are read by `packages/core/src/forward/examples.test.ts` and by
`SharedExamplesTest.kt` in `apps/clubhouse-api/src/test`.

Tests take shell commands from here and **never launch `node`** as a stand-in
command; `src/shell.ts` explains why.

`@lilcaddie/shared` cannot use this package, because this package depends on
it. Its tests keep their own copy of `thrownBy`.
