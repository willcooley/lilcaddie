# A gate that judges the pull request — architecture

## Approach

One more shipped gate, written like the scanner gate: it reads two commands
from its options, runs them through the context it is given, and decides
from the JSON they print. It asks once about the pull request and once
about its checks; where the loop sets a wait it asks about the checks again
at an interval while any is unfinished. Every doubtful case, a tool that is
missing or not signed in or an answer it cannot read, is reported as a gate
that could not be judged, so that correct work is never failed for it.
Finding the answer among other lines a tool prints goes in a small shared
file beside the helpers the gates already share.

## Components

- `packages/harness/flows/shared/gates/lib/answers.mjs` — `jsonAnswer` and `shown`. New.
- `packages/harness/flows/shared/gates/pr-ready.mjs` — the gate. New.
- `packages/harness/src/gate_pr_ready.test.ts` — its tests. New.
- `packages/harness/src/flows.test.ts` — the written list of installed gates. Changed.
- The documents. Changed.

## File placement

- `packages/harness/flows/shared/gates/lib/answers.mjs` — used by: gates in the shared folder. Kind: source. Role: a helper gates share. Copies: `packages/harness/flows/shared/gates/lib/commands.mjs`, beside it.
- `packages/harness/flows/shared/gates/pr-ready.mjs` — used by: any loop that names it. Kind: source. Role: a shipped gate. Copies: `packages/harness/flows/shared/gates/security-scan.mjs`.
- `packages/harness/src/gate_pr_ready.test.ts` — used by: the test run. Kind: test. Role: tests of one shipped gate, imported by path. Copies: `packages/harness/src/gates_still_catch.test.ts`.

## Data flow

1. A run's phase is judged. The engine calls the gate with its context and its definition from the loop file. The options are outside data in the sense that a person wrote them: the gate is the one place that checks them, `waitMinutes` as a whole number from 0 to 30 and each command as a non-empty string, before anything is run. Who may have a gate run commands is decided where it is today: the loop file is a definition a person trusts.
2. The gate runs the view command with `context.exec`. What comes back is outside data. `couldNotStart` decides a missing tool; a line saying the tool is not signed in decides that; the words "no pull requests found" decide a branch with none; otherwise `jsonAnswer` takes the last line that parses as a JSON object, and the gate checks by hand that `number` is a number and `url`, `state` are strings before using them. Anything else is "could not judge", with the last 15 lines.
3. From the object: merged passes at once; closed fails; a draft fails unless allowed.
4. The gate runs the checks command. The words "no checks reported" mean none; otherwise `jsonAnswer` must give a list, and each entry's `bucket` must be one of the five known words, an unknown one counting as unfinished so that nothing unknown passes. At most 500 entries are read, and the message names 10.
5. If any check is unfinished, none failed, and a wait is set: the gate sleeps 30 seconds and runs the checks command again, until none is unfinished or the wait is over. Each run of the command has its own time limit from `context.exec`; the loop runs at most 60 times.
6. Failed checks fail the gate, then unfinished ones, then "none ran" where the loop requires checks. Then the review decision: changes requested fails; an approval required and not given is "could not judge"; then a conflict fails.
7. Otherwise the gate passes. In every outcome that read a pull request, the evidence holds its number, address and head commit and the counts of checks.
8. The gate writes nothing and runs no other command; two judgements at once only read.

## Decisions

- **D-1** Use OPT-1: the code host's own tool, `gh`, through commands in the loop file. Why: a shipped gate may import nothing, credentials stay in the tool, and another host can stand in by changing two lines. Reversible: yes.
- **D-2** Decide from the JSON the tool prints, never from its exit code. Why: its help defines only one code, for pending; the fields are asked for by name. Reversible: yes.
- **D-3** Whatever cannot be read is "could not judge", not "failed". Why: a gate that fails correct work costs more than one that misses a fault, and an unjudged gate goes to a person without spending an attempt. Reversible: yes.
- **D-4** An unfinished check fails the gate unless the loop sets a wait, and the wait is inside the gate. Why: an agent told "not yet" tries again, which is what is wanted; waiting inside the gate saves attempts for loops that prefer it. Reversible: yes.
- **D-5** The gate ships without a phase in any flow. Why: a pull request is not part of every project's way of working, and opening one is not something the gate does; a person adds the phase. Reversible: yes; a flow can take it up later.
- **D-6** The gate only reads. Why: opening, merging and commenting are decisions with effects outside the machine, which lilcaddie leaves to a person or to their own tooling. Reversible: yes, but it would be a different feature.

## Alternatives rejected

- OPT-2, the `@octokit/rest` package: rejected because a shipped gate is copied into a person's repository and may import nothing but Node, and lilcaddie would have to hold a token.
- OPT-3, direct calls with `fetch`: rejected because lilcaddie would hold a token and re-implement what the host's tool does; it remains the answer for a job with a token and no tool.
- Deciding from `gh pr checks`' exit code: rejected under D-2.
- A new flow built around the gate: rejected under D-5 for now.
