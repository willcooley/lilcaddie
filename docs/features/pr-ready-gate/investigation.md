# A gate that judges the pull request — investigation

## How it works today

Nothing in lilcaddie asks a code host anything. `lilcaddie ci`
(`apps/cli/src/commands/ci.ts`) judges a change inside a CI job from the
repository alone; it does not read a pull request.

A shipped gate is a JavaScript module under
`packages/harness/flows/shared/gates/`, hand-written, with no dependency: its
default export takes a context and the gate's definition and returns
`{pass, message, evidence?, evaluated?}`. `security-scan.mjs` is the one
most like what is wanted: it reads commands from `gate.options`, runs each
with `context.exec(command, {timeoutMs})`, which returns `code`, `timedOut`
and `output` (standard output and error together), and decides from the exit
code. It uses `couldNotStart` and `tail` from `lib/commands.mjs` to tell a
missing program from a failing one, and returns `evaluated: false` where a
tool is missing, so that the gate is reported as one that could not be
judged. `notApplicable` in `lib/work.mjs` lets a gate stand down on an
`onlyIf` or `unlessSet` option.

In the engine (`packages/core/src/loop/gates.ts`) a custom gate's return is
checked by `gateOutcomeSchema`; `evaluated !== false` is what makes a result
count as judged, and a gate that throws is reported as not evaluated. In
`packages/core/src/engine/advance.ts`, when every blocking result is either
unevaluated or needs a person, the run goes to a person and no attempt is
spent.

Every flow's manifest includes `../shared` (`packages/harness/flows/quick/flow.json`),
so every gate in `flows/shared/gates/` is installed with any flow.
`packages/harness/src/flows.test.ts` installs every flow and compares the
names of the project's gates with a written list of twenty.

Gates are tested in two ways. `packages/harness/src/gates_still_catch.test.ts`
imports a gate's module by path and calls it with a context whose `exec`
runs a real command in a temporary folder. `src/false_blocks.test.ts` runs
the cases in `packages/harness/fixtures/false-blocks/`, inputs a gate must
pass.

`lilcaddie doctor` (`apps/cli/src/commands/doctor.ts`, `programsOf`) lists
the programs gates run by looking in every loop for a `run` or `command`
key and taking its first word.

GitHub's tool, as it answers today (version 2.106.0, run here):
`gh pr view --json number,url,state,isDraft,mergeable,reviewDecision,headRefOid`
prints one JSON object, and before it, on the same stream as far as a
caller that joins both can tell, several lines of hint; outside a repository
it prints "failed to run git: fatal: not a git repository". `gh pr checks
--json name,bucket,link` prints a JSON list where `bucket` is one of `pass`,
`fail`, `pending`, `skipping`, `cancel`; with no checks it prints "no checks
reported on the '<branch>' branch"; its help names exit code 8 for "Checks
pending".

## Relevant code

- `packages/harness/flows/shared/gates/security-scan.mjs` — the model: commands from options, `context.exec`, missing tools, `evaluated`.
- `packages/harness/flows/shared/gates/lib/commands.mjs` — `couldNotStart`, `tail`: to be reused.
- `packages/harness/flows/shared/gates/lib/work.mjs` — `notApplicable`: to be reused.
- `packages/core/src/loop/gates.ts` — `gateOutcomeSchema`, `CustomGate`, `GateContext.exec`, the timeout a command gets.
- `packages/core/src/engine/advance.ts` — what an unjudged gate does to a run.
- `packages/harness/src/gates_still_catch.test.ts` — how a shipped gate is tested by importing its module.
- `packages/harness/src/flows.test.ts` — the written list of installed gates, which must gain the new name.
- `packages/harness/src/false_blocks.test.ts`, `packages/harness/fixtures/false-blocks/` — cases a gate must pass.
- `apps/cli/src/commands/doctor.ts` — `programsOf`: how the programs gates run are found.
- `packages/harness/README.md` — says how the shared gates are kept.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/*.ts`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md` — where shipped gates and what is open for pull requests are described.
- `packages/testing/src/shell.ts` — `printFile`, `printThenExit`, `exitWith`: stand-in commands for tests.

## Constraints

- (a) Source is grouped by the part of the product: `packages/harness/flows/shared/gates/security-scan.mjs`, `packages/harness/src/flows.ts`.
- (b) A shipped gate's test is in `packages/harness/src/`, beside the other tests of the package: `packages/harness/src/gates_still_catch.test.ts`.
- (c) Gate modules are lower case with hyphens and end `.mjs`: `tests-run.mjs`, `change-size.mjs`; tests are lower case with underscores and end `.test.ts`.
- (d) Code shared by gates lives in `packages/harness/flows/shared/gates/lib/`.
- (e) A gate module imports nothing but Node's own modules and that `lib/` folder: it is copied into a person's repository and run there.
- A gate fails closed: one that cannot be judged never passes (rule D12).
- What a tool prints is outside data: parsed, never trusted, and bounded before it is shown (rules D1, D10). A gate has no zod; it checks shapes by hand.
- A test never launches `node` as a stand-in and takes its commands from `@lilcaddie/testing` (rule T5).
- A gate that blocks correct work costs more than one that misses a fault (`packages/harness/README.md`): doubtful cases belong in "could not judge", not in "failed".
- The gate's commands are in the loop file, which a person trusts; the gate must not build a command from anything else.

## Unknowns

- Whether `gh` writes its hint to standard error or standard output: `context.exec` joins them, so the gate must find the answer among other lines either way (AC-21).
- The exit code of `gh pr view` when the branch has no pull request, and its exact words: seen only for "not a git repository". The gate should decide from the words "no pull requests found" and treat anything else it cannot read as not judged.
- Whether `gh pr checks` exits 0 or not when a check failed: its help names only code 8. The gate should decide from the JSON, not the exit code.
- How long `context.exec` lets a command run by default, and whether a gate that waits up to 30 minutes is cut off by a limit on the gate itself: `gates.ts` was read around `execCommandHere` only.
- No pull request of this repository was used; the shapes were read from a public pull request of `cli/cli`.
