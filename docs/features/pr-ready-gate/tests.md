# A gate that judges the pull request — tests

## Unit

The gate's module, imported by path and called with a context whose `exec`
answers with recorded output of the code host's tool
(`packages/harness/src/gate_pr_ready.test.ts`). The tool stands outside the
code under test; the gate itself is the real one.

- AC-1, AC-19 — "passes, naming its number and address, and asks only its two questions"
- AC-18 — "records the pull request and how its checks came out"
- AC-2 — "passes when it is merged, saying so, without asking about its checks"
- AC-21 — "is read from among the other lines the tool prints"
- AC-13 — "passes with no checks at all, and fails saying none ran where the loop requires them"
- AC-19 — "runs the two commands the loop gives it in place of its own"
- AC-3 — "fails where the branch has none"
- AC-4 — "fails where it was closed without being merged"
- AC-5 — "fails on a failed and on a cancelled check, naming each with its address"; "names ten failed checks whole, and ten of eleven with one more counted"
- AC-17 — "shows a check’s name on one line, cut to 200 characters"
- AC-6 — "fails as still running where a check is unfinished and none failed"; "counts a check whose state it does not know as unfinished, never as passed"
- AC-9 — "fails where a reviewer asks for changes, saying how to read the review"
- AC-11 — "fails where it conflicts with its base"
- AC-12 — "passes as a draft unless the loop does not allow drafts, and then fails saying it is one"
- AC-7 — "asks again until none is unfinished, where the loop sets a wait"; "gives up after sixty more looks, saying the checks are still running"; "does not wait where a check has already failed"
- AC-8 — "refuses a wait of %s minutes without asking the code host, saying a person must fix the loop" (-1, 31, 1.5, soon); "accepts a wait of 0 and of 30 minutes"
- AC-14 — "is reported so where the tool cannot be started, naming it"
- AC-15 — "is reported so where the tool is not signed in"
- AC-16 — "is reported so where the answer cannot be read, with its last 15 lines"; "is reported so where the checks cannot be read"
- AC-10 — "is reported so where the loop requires an approving review and none is given, and passes once one is"

## Integration

- AC-1, AC-19 `packages/harness/src/gate_pr_ready.test.ts` — "passes through real commands that print the recorded answers": the same gate with `exec` running real commands in a temporary folder.
- AC-20 `packages/harness/src/flows.test.ts` — the existing test that installs every flow and compares the project's gates with a written list; the list gained `pr-ready`, so it fails until the gate ships.

Risks from the impact analysis that a test catches: a misread answer, by the
tests of hints around the answer and of answers that cannot be read; a
crafted or long name; a long wait, by the bound of sixty looks; the written
list. The plan audit asked whether the input with hints before the answer
belongs in the false-block corpus (F-1): the corpus holds work that a gate
was found blocking, as files, and its cases run commands written in the
file, which cannot print a file the same way on Windows and Linux; the input
is kept as the test "is read from among the other lines the tool prints"
instead. The waiting tests set the interval through an option, as the plan
audit suggested (F-2).

## End to end

None: no test asks a real code host. The verification phase asks GitHub
about a public pull request.
