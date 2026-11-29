# @looprig/testing

Mechanical helpers shared by the test suites. Private; never shipped.

| Helper            | Does                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------- |
| `writeFixture`    | Writes a file under a root, creating directories; JSON or text                          |
| `thrownBy`        | Returns what a function throws, for asserting on the cause                              |
| `clearLooprigEnv` | Clears every variable looprig reads, for the current test                               |
| `exitWith`, …     | Shell commands that behave the same under cmd.exe and sh                                |
| `allowLongTests`  | Raises the time limit for a test file that runs commands, git or whole looprig commands |

**What belongs here:** helpers with no opinion about what is being tested.
**What does not:** a test's own fixtures and assertions. Those stay in the
test, where a reader can see them (`docs/ENGINEERING.md` R5).

Tests take shell commands from here and **never launch `node`** as a stand-in
command; `src/shell.ts` explains why.

`@looprig/shared` cannot use this package, because this package depends on
it. Its tests keep their own copy of `thrownBy`.
