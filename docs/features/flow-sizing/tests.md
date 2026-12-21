# The process fits the change — tests

## Unit

The size gate alone, given what the engine would tell it
(`packages/harness/src/gate_change_size.test.ts`):

- AC-17, AC-18 — "counts what changed since the run began, not what this
  phase changed"
- AC-18 — "passes a run of exactly the limit, and says the count is of the
  run" (the boundary; the test above is one past it)
- AC-17 — "leaves the run's own page out of the count"
- AC-30 — "takes 25 files where the loop allows 25, and stops at 26"
- AC-31 — "names a dependency file changed in an earlier phase of the run"
- AC-20 — "is not judged, and does not pass, when what the run changed cannot
  be told"
- AC-20, and the risk of a new gate file under an older engine — "counts the
  phase, and says so, under an engine that cannot count a run"
- The risk that the gate changes for loops that do not ask — "counts the
  phase, as it always has". This one passes today on purpose: it holds the
  present behaviour still.

The engine, with a gate that reports what it is told
(`packages/core/src/engine/engine_run_changes.test.ts`):

- AC-17 — "holds the files of every phase, where the phase's own count holds
  only its own"; "still holds a file that was committed during the run";
  "leaves out what was already changed when the run began"; "is told in a
  phase that does not limit what may change"
- AC-20 — "cannot be told outside a git working tree, and says so with null"

The `task` flow as installed, read from its loop file
(`packages/harness/src/flows_task.test.ts`):

- AC-21 — "is one of the flows lilcaddie ships"; and in
  `packages/harness/src/flows.test.ts`, "are these seventeen; the shared gates
  are not a flow"
- AC-22 — "has exactly seven phases, in this order"
- AC-23 — "brings one skill for each of its phases"; and in `flows.test.ts`,
  "task installs a project that loads, with a skill for every phase and a file
  for every gate"
- AC-24 — "brings a command that starts it from a harness"
- AC-29 — "protects the test files in every phase after they are written"
- AC-30 — "counts the size of the whole run, with a limit of 25 files"
- AC-32 — "has its review made from instructions lilcaddie issues"
- AC-37 — "asks the agent for three documents and no more: the spec, the plan
  and the review"

The documents (`packages/harness/src/flows_documents.test.ts`,
`packages/viewer/src/docs/docs.test.ts`):

- AC-38 — "the README's first run starts work with a goal and names no flow";
  "the guide's first run starts work with a goal and names no flow"; "begins a
  first run with a goal and no flow named"
- AC-39 — "the guide lists quick, task and feature before the other flows";
  "the guide says of quick and task the size of change each is for"; "lists
  quick, task and feature before the others"; "says of each of the first two
  the size of change it is for"
- AC-40 — "the guide's status table says the task flow is built and not run
  by a model"
- The count of flows in the guide and on the web page — "the guide and the web
  page count the flows that ship: seventeen"

## Integration

A whole run through an installed flow, in a git repository, with stand-in
commands for the tests and the scanners.

`packages/harness/src/flows_quick.test.ts`:

- AC-19 — "stops a change that stays small in each phase and outgrows the flow
  across them" (nine files in the build phase, three more in the check phase)
- AC-17 — "says of a change within its size that the count is of the whole
  run"
- AC-12 — proven by a test that exists and passes today, because the
  behaviour exists: `flows.test.ts`, the test asserting "Not run, by the loop
  file's choice: trivy, gitleaks". What is new is AC-8, below, which makes the
  command empty.

`packages/harness/src/flows_task.test.ts`:

- AC-25 — "wants numbered acceptance criteria in the spec"
- AC-26 — "wants every criterion of the spec named in the plan"
- AC-27 — "runs the tests itself and refuses ones that pass before the work is
  done"
- AC-28 — "runs the tests itself and refuses a build they fail on"
- AC-29 — "refuses a build that edits a test"
- AC-30 — "takes a run of exactly 25 files"; "stops a run of 26 files, with
  the count and the limit"
- AC-31 — "stops a run that changes a dependency file, and names it"
- AC-32 — "does not pass a review made without the instructions lilcaddie
  issues"
- AC-33 — "sends work the review does not approve back, through the tests
  phase, to the build phase". The run reaches `build` by way of `tests`, as
  the `feature` flow's does, so that a test the review found missing can be
  added while tests are not yet protected. The criterion says "back to its
  build phase"; the test holds it to arriving there, and names the stop on the
  way. For the audit to judge.
- AC-34 — "runs the scanners itself and refuses a finding"
- AC-35 — "runs the integration tests itself and refuses a failure"
- AC-36 — "takes a change from its spec to a person's approval"

The command line, run whole in a temporary folder
(`apps/cli/src/cli.test.ts`, `apps/cli/src/setup.test.ts`):

- AC-1, AC-2, AC-3 — "installs the quick flow", "installs the feature flow",
  "installs the onboard flow"
- AC-5 — "creates a project that works straight away" (its next step)
- AC-7 — "leaves the flows of a project that already exists as they are"
- AC-4 — "installs the same three flows as init, and names them"
- AC-6 — "ends on a next step that starts work with a goal and names no flow"
- AC-8 — "init leaves out a scanner that is not on the machine: its command is
  empty in each flow"
- AC-9, AC-10 — "init names each scanner it left out, and the command that
  adds one later"
- AC-11 — "init installs every scanner at its default where each is on the
  machine"
- AC-13 — "begins the short flow with the goal given"
- AC-14 — "refuses where the project has no quick loop, and says how to get
  one" (and that no run was started)
- AC-15 — "refuses while a run is live, as it does when a loop is named" (and
  that the first run is still the one running)
- AC-16 — proven by tests that exist and pass today, because the behaviour is
  unchanged: every `lilcaddie start <loop>` in `cli.test.ts`, for example
  "start, check, record, advance: exit codes say whether it is done".

## End to end

None: no test drives a model through a flow. The integration tests above run
each flow whole with stand-in commands, which is the highest level this
repository's suite has; a run by a model is what AC-40 says has not happened
for `task`.

## Existing tests changed

Each because the behaviour it described is the behaviour this feature changes:

- `flows.test.ts` — the list of flows gains `task`; "sixteen" becomes
  "seventeen" in two test names; the counts of skills and commands synced
  gain `task`'s.
- `cli.test.ts` — `init`'s next step is no longer `lilcaddie start example`.
- `setup.test.ts` — "init says which of the default flow's tools are missing"
  is replaced by the three tests of AC-8 to AC-11: `init` no longer installs a
  scanner that is missing and warns, it leaves it out and says so.

- `gates.test.ts`, `gates_kept_review.test.ts`, `gates_method.test.ts`,
  `gates_waivers.test.ts` in `packages/core/src/loop/`, and
  `packages/harness/src/gate_detector_engine.test.ts` — each builds the whole
  of what a gate is told, by hand; each gains the one line `runChanges: () =>
null`, so that it still matches the type once the engine tells a gate what
  the run changed. No assertion in them changes.

- `flows.test.ts` "every command asks lilcaddie what the application is before
  it acts", `flows_trace.test.ts` "is named by the review phase of the
  feature, task, bug, migration and debt loops, and by no other phase of any
  flow", and `gate_citations_resolve.test.ts` "citations-resolve judges the
  reviews, the investigations and the security findings the flows ship" —
  each lists the flows or commands that ship, and each gains the `task` flow:
  28 commands where there were 27, and `task/review` in the two lists. They
  were found stale when the suite was run on the built work, and corrected on
  a return to this phase.

## Tests added after the code review

The review of the built work (`review.md`) found behaviour no test held and
behaviour to change. These were added on the return visit; the first seven
fail until the fixes are built, the rest pass on the work as it stands.

- `apps/cli/src/setup.test.ts` — R-1: "init’s command to add a scanner keeps
  the other scanners it left out empty", "init’s command to add a scanner
  keeps the test command it read from the manifests", "init’s command to
  change the test command keeps a scanner it left out empty" [AC-10]. R-2: "in
  a project that has no quick loop, says how to install it before saying to
  start with a goal", "in a new project, where it installs the quick flow,
  does not say to install it" [AC-6].
- `apps/cli/src/cli.test.ts` — R-3: "with no goal either, is a usage error and
  starts no run" [AC-13]. R-11: the usage line asserted in "rejects an unknown
  command and an unknown option" now shows the loop as optional.
- `apps/cli/src/cli_start_worktree.test.ts` — R-8: "with no loop named, starts
  `quick` in the new checkout and says so" [AC-13].
- `apps/cli/src/cli_gate.test.ts` — R-7: three tests of what `lilcaddie gate
test` tells a gate the run changed [AC-19].
- `packages/harness/src/gate_change_size.test.ts` — R-6: "is not judged, and
  does not pass, when "since" is neither "phase" nor "run"", "answers exactly
  as it does when not told what to count" [AC-20].
- `packages/harness/src/flows_task.test.ts` — R-5: "sends work that fails the
  check phase three times back to the build phase", "tells the builder what
  to do when the run came back from the check phase" [AC-34].

After the second review: the two tests of the command `init` prints to add a
scanner now compare the whole printed line, for `quick` and for `feature`
(R-16); `cli_start_worktree.test.ts` gains "with no loop named and no `quick`
loop, refuses, says how to install it and makes no checkout" (R-8) [AC-14];
and the nine test names that ended in a review id no longer do (R-17). All of
them pass on the work as it stands.

## Tests that pass before the work

Three of the tests listed above pass today, because they hold still a
behaviour the work must not change: "counts the phase, as it always has";
"installs the feature flow" and "installs the onboard flow" (`init` installs
both already); and "leaves the flows of a project that already exists as they
are". Every other new test was seen to fail, for want of the behaviour.

## Not tested

- A run begun before this change, whose start recorded no working tree: the
  record cannot be written by hand in a test. The reading returns null for
  any start without one, which is the path the "outside a git working tree"
  test takes.
- How much longer `init` takes with three flows.
