# Worktree setup — verification

Observed on 2026-12-16, on Windows 11, with this branch's build. The live
checks ran in a throwaway repository under the session's scratch folder,
with its own home folder (`LILCADDIE_USER_HOME`), so nothing touched this
repository's record or the person's real trust file. The person-only commands
(`trust`, `work start`, `start --worktree`, `land`) were not run by hand: an
agent may not run them. What they do was observed through the tests that
drive them in-process, named below, and `work start` was run once as an
agent to see it refused. **A person's own try of `work start` and
`start --worktree` in a real repository is not done.**

The script is `demo.mjs` (scratch folder, not in the repository). It builds
a repository whose `.lilcaddie/config.json` states three commands (the first
writes `ready.txt`, the second prints 26 lines, the last holding a terminal
colour sequence, and exits 3, the third would write `never.txt`) and three
files to copy (`.env.local`, ignored; `missing.txt`, absent; `README.md`,
tracked). It makes a git worktree, copies the definitions, and calls the
built `prepareCheckout`. Then the built CLI was run in that checkout.

## Functional checks

| Criterion | What I did                                                                                                                                           | What happened                                                                                                                                                                                                                                       | Result |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1      | Called the built `whatWouldRun` on the statement                                                                                                     | One line per command, ``.lilcaddie/config.json: runs `…` in each new checkout lilcaddie makes``, and one per file to copy                                                                                                                           | pass   |
| AC-2      | Prepared before trusting, then again after changing the statement once trusted                                                                       | Both refused `E_UNTRUSTED`: "Nothing was run to prepare the checkout. … has changed since a person agreed to run it", hint naming `lilcaddie trust`                                                                                                 | pass   |
| AC-3      | Same, checking files                                                                                                                                 | `ready.txt` and `never.txt` absent after each refusal. That no checkout or branch is left by `work start` and `start --worktree`: tests "is refused, claiming nothing and making no checkout…" (work_checkout) and the beside refusal test, passing | pass   |
| AC-4      | `lilcaddie status` with `"setup": "pnpm install"` and with an unknown `teardown` key                                                                 | "Invalid input: expected array, received string → at worktree.setup"; "Unrecognized key: \"teardown\" → at worktree". The first also prints a second, misleading line "There are at most 10 commands."                                              | pass   |
| AC-5      | `status` with 11 commands, and with 10                                                                                                               | 11: "There are at most 10 commands." 10: accepted                                                                                                                                                                                                   | pass   |
| AC-6      | `status` with a 1,001-character command                                                                                                              | "A command is at most 1000 characters."                                                                                                                                                                                                             | pass   |
| AC-7      | `status` with 21 files, and with 20                                                                                                                  | 21: "There are at most 20 files to copy." 20: accepted                                                                                                                                                                                              | pass   |
| AC-8      | `status` with `../outside.txt` and `C:/Windows/win.ini`                                                                                              | `"../outside.txt" is not a path inside the repository.`; the same for the absolute path. A file under a linked folder is not copied: prepare.test "does not copy a file under a linked folder", passing                                             | pass   |
| AC-9      | `status` with minutes 0, 61, and 60                                                                                                                  | 0 and 61: "Expected a whole number from 1 to 60 minutes." 60: accepted                                                                                                                                                                              | pass   |
| AC-10     | Tests "makes the checkout as before where the repository says nothing" (work_checkout) and the beside equivalent                                     | Passing                                                                                                                                                                                                                                             | pass   |
| AC-11     | prepare.test "does nothing and records nothing"                                                                                                      | Passing                                                                                                                                                                                                                                             | pass   |
| AC-12     | work_checkout.test "runs the preparation commands in the work's checkout"; cli_worktree_setup `work start`                                           | Passing; the CLI test sees the failed command and exit code printed                                                                                                                                                                                 | pass   |
| AC-13     | beside.test preparation block; MCP test of `loop_start` with a worktree                                                                              | Passing                                                                                                                                                                                                                                             | pass   |
| AC-14     | Live: three commands                                                                                                                                 | The first ran (`ready.txt` there), then the second; the record lists them in that order                                                                                                                                                             | pass   |
| AC-15     | Live, and prepare.test "copies a named ignored file … before any command runs"                                                                       | `.env.local` is in the new checkout; the test passes                                                                                                                                                                                                | pass   |
| AC-16     | Live: what the person is told                                                                                                                        | ``Ran `…` (1s)`` and ``Failed `…` (1s)``                                                                                                                                                                                                            | pass   |
| AC-17     | prepare.test "records the checkout as ready, with each command, its exit code and its seconds"                                                       | Passing                                                                                                                                                                                                                                             | pass   |
| AC-18     | Live: read the `checkout.prepared` event                                                                                                             | Each command with `code` and `seconds` (0 and 3; 1 s each)                                                                                                                                                                                          | pass   |
| AC-19     | Live: same event                                                                                                                                     | `"copied": [".env.local"]`                                                                                                                                                                                                                          | pass   |
| AC-20     | Live                                                                                                                                                 | "Did not copy missing.txt: it is not there."                                                                                                                                                                                                        | pass   |
| AC-21     | Live                                                                                                                                                 | After `missing.txt`, `.env.local` was copied and the commands ran                                                                                                                                                                                   | pass   |
| AC-22     | prepare.test "does not copy a folder…" and "does not copy a link…"                                                                                   | Passing                                                                                                                                                                                                                                             | pass   |
| AC-23     | Live                                                                                                                                                 | "Did not copy README.md: git does not ignore it."                                                                                                                                                                                                   | pass   |
| AC-24     | prepare.test "copies a file of exactly 1 MiB" and "does not copy a file one byte larger…"                                                            | Passing                                                                                                                                                                                                                                             | pass   |
| AC-25     | Live                                                                                                                                                 | `never.txt` absent after the second command exited 3                                                                                                                                                                                                | pass   |
| AC-26     | Live                                                                                                                                                 | The checkout folder and the branch `run/check` are still there                                                                                                                                                                                      | pass   |
| AC-27     | Live: the event                                                                                                                                      | `"ready": false`, `"failed": {"command": …, "code": 3}`                                                                                                                                                                                             | pass   |
| AC-28     | Live: what the person is told                                                                                                                        | "Its last lines:" then exactly 20 lines (`out 7` … `out 25`, then the colour line with its escape character removed: no ESC byte anywhere in the output). The agent's version has no output lines                                                   | pass   |
| AC-29     | prepare.test "stops a command that runs past the limit…" and "gives all the commands one limit together…" (real clock, 40 s + 30 s against 1 minute) | Passing                                                                                                                                                                                                                                             | pass   |
| AC-30     | prepare.test, same two tests; "does not call a command that exits 124 by itself timed out"                                                           | Passing                                                                                                                                                                                                                                             | pass   |
| AC-31     | Live: `lilcaddie status` in the not-ready checkout; `status --json`                                                                                  | "# lilcaddie — this checkout is not ready … `…` failed with exit code 3."; JSON `notReady` gives the command, code 3, `timedOut: false`                                                                                                             | pass   |
| AC-32     | Live: same                                                                                                                                           | "Stop and tell the person: preparing this checkout failed, and it needs them before any work starts here."                                                                                                                                          | pass   |
| AC-33     | Live: searched every event in the checkout's record                                                                                                  | The output text `out 25` is not in it                                                                                                                                                                                                               | pass   |
| AC-34     | Live: same                                                                                                                                           | The copied file's contents (`demo-value`) are not in it                                                                                                                                                                                             | pass   |
| AC-35     | landing.test "runs the stated preparation commands in the place it works in when no preparing command is named"                                      | Passing                                                                                                                                                                                                                                             | pass   |
| AC-36     | landing.test "runs only the preparing command named…" and "runs the preparing command named in place of the stated ones"                             | Passing                                                                                                                                                                                                                                             | pass   |
| AC-37     | landing.test "stops with nothing landed when a stated preparation command fails"                                                                     | Passing                                                                                                                                                                                                                                             | pass   |
| AC-38     | prepare.test "is refused from inside the sandbox, running no command"                                                                                | Passing                                                                                                                                                                                                                                             | pass   |
| AC-39     | Live: changed the statement after trusting it                                                                                                        | Refused `E_UNTRUSTED`; `never.txt`, the new statement's command's file, absent                                                                                                                                                                      | pass   |

Also observed: `lilcaddie work start` run by an agent is refused ("is for a
person, and nobody is at a terminal here", exit 1) and makes no checkout.

Seen but not a failure: for `"setup": "pnpm install"` (a string where a list
belongs) the error also prints "There are at most 10 commands.", which is
misleading. The field is named and the statement refused, as AC-4 asks. It
is noted for the audit.

## Visual checks

No user interface. The change adds a configuration section, command-line
output and MCP tool text; `has_ui` is false. The command-line text is quoted
above as it was printed.

## Integration tests

`pnpm run test`, the command this phase's gate runs, **passed when the gate
ran it** (its `tests-run` check is ticked).

My own run of it in this session's shell (after `pnpm run build`) **exited
1**:

- `lilcaddie` (the CLI) 727 passed; `@lilcaddie/mcp` 107 passed;
  `@lilcaddie/shared` 101 passed.
- `@lilcaddie/viewer` 315 passed, 1 failed: "reads a run in a repository on
  the list, and in no other" took 12.3 s. Run alone, its file passes, 7 of 7.
- `@lilcaddie/harness`: "sends the commands a stop hook runs to the caller's
  runner" timed out at 5.2 s, the time-out already known under full-suite
  load.
- `@lilcaddie/core` run alone: 1757 passed, 1 skipped, 3 failed, and the 3
  fail every time in this shell: two in `profile/profile.test.ts`, one in
  `codemap/codemap.test.ts`, each refused with "already holds memory …, and
  this write does not say it replaces it". The memory code requires a
  replacement to be named only when the caller is an agent, judged in part
  from harness markers in the environment (`engine/roles.ts`, `callerAgent`),
  and this shell has `AI_AGENT` and `CLAUDECODE` set. A run with `AI_AGENT`
  cleared was refused by this repository's hook, so the cause is inferred, not
  confirmed. None of these files, nor `packages/core/src/memory`, is changed
  on this branch (`git diff origin/develop` is empty for them). This is a
  test that depends on the shell it runs in, and does not come from this
  change.

The tests this change added or changed all pass: `prepare` (29 of 29, run
alone, since the full run's log does not list that file), and in the full run
`work_checkout`, `would_run`, `beside`, `beside_cleanup`, `landing`,
`project`, `describe` (core), `cli_worktree_setup` (CLI) and
`loop_start_worktree` (MCP).
