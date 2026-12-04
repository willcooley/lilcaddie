# A gate that judges the pull request — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place: the gate module, written like `security-scan.mjs`; AC-20 holds already because every flow includes the shared folder, and needs only the test's written list brought up to date. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or a task below. No conflicts.
- research.md against investigation.md: the recommended option (OPT-1, the code host's own tool run through `context.exec`) is how the shipped gates already work. No conflicts.
- Names: "pull request", "failed", "unfinished" and "passed" as the spec defines them; the gate is `pr-ready`; its options are `view.command`, `checks.command`, `waitMinutes`, `requireApproval`, `requireChecks`, `allowDraft`.
- Unknowns carried forward: (1) the words and exit code of `gh pr view` with no pull request: the gate matches "no pull requests found" and treats any other unreadable answer as not judged; (2) whether a failing check changes `gh pr checks`' exit code: the gate reads the JSON only; (3) which stream the hints go to: the gate finds the answer among other lines (T-2).

## Approach

Reading an answer out of a tool's output (U-1) is built first because both
of the gate's questions need it. The gate (U-2) follows. The written list
in the flows test (U-3) and the documents (U-4) depend on the gate's name
only and can be done at the same time as each other.

## Work units

### U-1 Reading a tool's answer

Files: `packages/harness/flows/shared/gates/lib/answers.mjs`
Depends on: none

- [x] T-1 [AC-21] Add `jsonAnswer`, returning the last line of an output that parses as a JSON object or list, or nothing (`packages/harness/flows/shared/gates/lib/answers.mjs`)
- [x] T-2 [AC-17] Add `shown`, putting a text on one line and cutting it to a length (`packages/harness/flows/shared/gates/lib/answers.mjs`)

### U-2 The gate

Files: `packages/harness/flows/shared/gates/pr-ready.mjs`, `packages/harness/src/gate_pr_ready.test.ts`
Depends on: U-1

- [x] T-3 [AC-8] Check `waitMinutes` before anything is run, and stand down with `notApplicable` as the other gates do (`packages/harness/flows/shared/gates/pr-ready.mjs`)
- [x] T-4 [AC-19] Take the two commands from `gate.options.view.command` and `gate.options.checks.command`, with `gh pr view --json number,url,state,isDraft,mergeable,reviewDecision,headRefOid` and `gh pr checks --json name,bucket,link` as defaults, and run nothing else (`packages/harness/flows/shared/gates/pr-ready.mjs`)
- [x] T-5 [AC-14] [AC-15] [AC-16] Report "could not judge" with `evaluated: false` where a command cannot start (`couldNotStart`), says it is not signed in, or gives an answer `jsonAnswer` cannot read, with `tail` of 15 lines (`packages/harness/flows/shared/gates/pr-ready.mjs`)
- [x] T-6 [AC-2] [AC-3] [AC-4] [AC-12] Decide from the pull request: none for the branch, merged, closed, a draft not allowed (`packages/harness/flows/shared/gates/pr-ready.mjs`)
- [x] T-7 [AC-5] [AC-6] [AC-13] Decide from the checks' buckets: failed or cancelled, unfinished, none at all, naming at most 10 through `shown` (`packages/harness/flows/shared/gates/pr-ready.mjs`)
- [x] T-8 [AC-7] While checks are unfinished and a wait is set, run the checks command again every 30 seconds until none is or the wait is over (`packages/harness/flows/shared/gates/pr-ready.mjs`)
- [x] T-9 [AC-9] [AC-10] [AC-11] Decide from the review decision and the conflict state (`packages/harness/flows/shared/gates/pr-ready.mjs`)
- [x] T-10 [AC-1] [AC-18] Pass with the pull request's number and address, and return the evidence in every outcome that read a pull request (`packages/harness/flows/shared/gates/pr-ready.mjs`)
- [x] T-11 [AC-1] [AC-2] [AC-3] [AC-4] [AC-5] [AC-6] [AC-7] [AC-8] [AC-9] [AC-10] [AC-11] [AC-12] [AC-13] [AC-14] [AC-15] [AC-16] [AC-17] [AC-18] [AC-19] [AC-21] Test the gate by importing its module, with stand-in commands that print recorded answers (`packages/harness/src/gate_pr_ready.test.ts`)

### U-3 The gate installed with every flow

Files: `packages/harness/src/flows.test.ts`
Depends on: U-2

- [x] T-12 [AC-20] Add `pr-ready` to the written list of gates a project has after every flow is installed (`packages/harness/src/flows.test.ts`)

### U-4 The documents

Files: `packages/harness/README.md`, `docs/GUIDE.md`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`
Depends on: U-2

- [x] T-13 [AC-19] Describe the gate and the shared `lib/answers.mjs` in the package's README (`packages/harness/README.md`)
- [x] T-14 [AC-1] [AC-7] Describe the gate, its options and a phase that uses it in the guide, with what it does not do (`docs/GUIDE.md`)
- [x] T-15 [AC-1] Add "keep a run open until its pull request is ready" to the viewer's how-to (`packages/viewer/src/docs/sections/howto.ts`)
- [x] T-16 [AC-1] Regenerate the web guide (`site/docs.html`)
- [x] T-17 [AC-14] Record what is built and what is untried: a pull request with failing checks, a review asking for changes, a host other than GitHub (`docs/ROADMAP.md`)
- [x] T-18 [AC-19] Say in the design that a gate reads a code host through a command in the loop file and holds no credential (`docs/ARCHITECTURE.md`)
