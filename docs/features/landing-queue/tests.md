# Land the branches finished work came back on — tests

The new tests were linted and typechecked against throwaway type-only
stand-ins for the two modules, which were deleted again before the tests
were run; with them gone the tests fail because the feature is missing.

Second visit: the build phase sent the work back because Prettier had
re-wrapped lines of `landing_plan.test.ts` after it was protected. The file
is kept as Prettier writes it; no test was added, removed, renamed or
changed in what it asserts.

Third visit, sent back by the code review (R-7): eleven tests were added
for behaviour that had none. Ten pass already, since the code exists; one
fails until the build changes two words the command prints.

Fourth visit, sent back by the second review (R-15): three tests were
added. The delete of the scratch folder failing cannot be made to happen
the same way on every system, so the landing's own `leftover` is not
reached by a test; the line the command prints for it, and what the
removal answers when the folder is gone, are.

## Unit

- AC-10 `apps/cli/src/cli_land.test.ts` — "says where the place it worked in is when it could not be removed"; "says nothing of that place when it was removed"

- AC-4 `packages/core/src/project/landing_plan.test.ts` — "judges once when the whole combination passes"; "judges nothing when there is no candidate"; "finds the one candidate the failure follows by judging halves"; "gives the first half of an odd number the extra candidate"; "leaves out a single candidate that fails, in one judgement"
- AC-5 `packages/core/src/project/landing_plan.test.ts` — "leaves out the later of two candidates that fail only together"; "holds only combinations it judged and saw pass, whichever candidates fail" (every one of the 128 sets of failing candidates among seven)
- AC-16 `packages/core/src/project/landing_plan.test.ts` — "judges 23 combinations when all of 12 candidates fail"; "allows twice the candidates plus two judgements"; and the count is held under the limit in "holds only combinations it judged and saw pass, whichever candidates fail"
- AC-11 `packages/core/src/project/landing_plan.test.ts` — "allows 12 candidates"

## Integration

These run real git on a repository made for each test.

- AC-1, AC-2, AC-17 `packages/core/src/project/landing.test.ts` — "leaves a landing branch holding every candidate when the gates pass on the combination"
- AC-1, AC-9 `packages/core/src/project/landing.test.ts` — "leaves the base, every candidate and the folder the person works in where they were"
- AC-10 `packages/core/src/project/landing.test.ts` — "removes the place it worked in when the landing is over"; and the count of worktrees is asserted after every other ending
- AC-3, AC-6 `packages/core/src/project/landing.test.ts` — "leaves out a candidate that conflicts, saying so, and goes on with the rest"
- AC-4, AC-5, AC-6, AC-17, AC-20 `packages/core/src/project/landing.test.ts` — "finds the candidate the gates fail on and lands the others" (the gate that fails is the one the base defines)
- AC-8 `packages/core/src/project/landing.test.ts` — "leaves no landing branch when no candidate can be landed"
- AC-7 `packages/core/src/project/landing.test.ts` — "stops before combining anything when the gates fail on the base alone"
- AC-21 `packages/core/src/project/landing.test.ts` — "runs the preparing command in the place it works in, before the base is judged"; "stops with nothing landed when the preparing command fails"
- AC-11 `packages/core/src/project/landing.test.ts` — "lands 12 candidates"; "refuses 13 candidates, naming the limit, with nothing made"; "refuses a candidate named twice"
- AC-12 `packages/core/src/project/landing.test.ts` — "refuses a candidate that is not a branch of this repository, naming it, with nothing made"; "refuses a base that is not a branch of this repository, naming it"; "refuses a candidate whose name git would read as an option"
- AC-13 `packages/core/src/project/landing.test.ts` — "refuses when a branch of the landing branch’s name already exists, naming it, with nothing made"
- AC-14 `packages/core/src/project/landing.test.ts` — "refuses an agent, with nothing made"
- AC-20 `packages/core/src/project/landing.test.ts` — "refuses to land where a candidate changes the definitions of the gates, naming it"; "refuses where the definitions are not trusted, with nothing run"; "refuses a loop the repository does not have"
- AC-15 `packages/core/src/project/landing.test.ts` — "takes the branches of work marked done whose branch exists, in the order given"; "takes at most 12"
- AC-2, AC-17, AC-19 `apps/cli/src/cli_land.test.ts` — "says the name of the landing branch and exits 0 when every candidate is landed"
- AC-6, AC-19 `apps/cli/src/cli_land.test.ts` — "names a candidate left out with the gate that failed, and exits 1"
- AC-8 `apps/cli/src/cli_land.test.ts` — "says there is no landing branch when nothing can be landed"
- AC-18 `apps/cli/src/cli_land.test.ts` — "prints one versioned document for a script"
- AC-14 `apps/cli/src/cli_land.test.ts` — "refuses where nobody is at a terminal, with nothing made"
- AC-15 `apps/cli/src/cli_land.test.ts` — "says so when the queue has no finished work with a branch"
- AC-14 `packages/core/src/project/landing.test.ts` — "refuses behind the sandbox’s runner, with nothing made"
- AC-20 `packages/core/src/project/landing.test.ts` — "refuses when this checkout’s definitions are not the ones the base has, naming the file"
- AC-9, AC-10 `packages/core/src/project/landing.test.ts` — "leaves no branch and no place it worked in when a merge fails for a reason other than a conflict"
- AC-6 `apps/cli/src/cli_land.test.ts` — "says which candidate conflicts"
- AC-7 `apps/cli/src/cli_land.test.ts` — "says the base itself does not pass, and names --prepare"
- AC-17 `apps/cli/src/cli_land.test.ts` — "says each combination as it is judged, apart from the result"
- AC-18 `apps/cli/src/cli_land.test.ts` — "prints only the document with --json"
- AC-15 `apps/cli/src/cli_land.test.ts` — "lands the finished work in the queue that has a branch"; "refuses branches named together with --from-queue, with its usage"; "refuses when neither a branch nor --from-queue is given"
- AC-1 `apps/cli/src/cli_land.test.ts` — "refuses without --onto, with its usage"
- AC-10 `packages/core/src/project/landing.test.ts` — "answers that the folder is gone, without throwing, when it was never there"

## End to end

None: the command-line tests run the whole command on a real repository, which is the only path a person takes. A landing on this repository itself, with its real gates, is tried by hand in the verification phase.
