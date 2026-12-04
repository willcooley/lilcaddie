# Parallel runs, seen in one place — tests

## Unit

- AC-9 `packages/viewer/src/web/overview.test.ts` — "says that nothing is going now when no run is live in any checkout"
- AC-5 `packages/viewer/src/web/overview.test.ts` — "says how many are going and how many of them wait on a person"
- AC-13 `packages/viewer/src/web/overview.test.ts` — "says how many live runs are not listed"; "says nothing of runs not listed when every one is"
- AC-7 `packages/viewer/src/web/overview.test.ts` — "shows, for a run that waits on a person, the folder in which to act"; "shows no folder to act in for a run that is working"
- AC-11 `packages/viewer/src/web/overview.test.ts` — "names a checkout that was not read, with why"
- AC-16 `packages/viewer/src/web/overview.test.ts` — "opens a chosen run’s page under its own checkout"
- AC-1 `packages/viewer/src/live_runs.test.ts` — "lists every live run in each checkout of this repository"
- AC-2 `packages/viewer/src/live_runs.test.ts` — "lists every live run in each checkout of each application on the person’s list"; "forgets a run that is no longer on the person’s list"
- AC-3 `packages/viewer/src/live_runs.test.ts` — "shows the application’s name, the checkout’s branch and the checkout’s folder"
- AC-4 `packages/viewer/src/live_runs.test.ts` — "shows the run’s goal, its workflow’s name and its current phase as a position"
- AC-5 `packages/viewer/src/live_runs.test.ts` — "shows whether the run is working or waiting on a person"
- AC-6 `packages/viewer/src/live_runs.test.ts` — "places a run that waits on a person before every run that does not"
- AC-7 `packages/viewer/src/live_runs.test.ts` — "shows, for a run that waits on a person, the folder in which the person has to act"
- AC-9 `packages/viewer/src/live_runs.test.ts` — "is empty, with nothing left out and nothing unread, when no run is live in any checkout"
- AC-10 `packages/viewer/src/live_runs.test.ts` — "lists the live runs of the other checkouts when one checkout’s record cannot be read"
- AC-11 `packages/viewer/src/live_runs.test.ts` — "names a checkout whose record cannot be read as not read"
- AC-12, AC-13 `packages/viewer/src/live_runs.test.ts` — "lists exactly 50 runs when 50 are live, and leaves none out"; "lists 50 runs when 51 are live, the one waiting on a person first, and says one is not listed"
- AC-17 `packages/core/src/project/beside.test.ts` — "makes a new checkout of the repository in a folder beside it, on a new branch"
- AC-18 `packages/core/src/project/beside.test.ts` — "gives the new checkout the definitions the repository has, though git does not track them"
- AC-19 `packages/core/src/project/beside.test.ts` — "starts a run of that workflow in the new checkout with the goal given"
- AC-20 `packages/core/src/project/beside.test.ts` — "says the new checkout’s folder, its branch and the run’s id"
- AC-21 `packages/core/src/project/beside.test.ts` — "is refused to an agent, making no checkout and no branch"
- AC-22 `packages/core/src/project/beside.test.ts` — "is refused where the definitions are not ones a person has agreed to run, making no checkout and no branch"
- AC-23 `packages/core/src/project/beside.test.ts` — "takes a goal of exactly 2,000 characters"; "is refused a goal of 2,001 characters, making no checkout and no branch"
- AC-24 `packages/core/src/project/beside.test.ts` — "is refused where the folder already exists, and leaves what is in it"; "is refused where the branch already exists, and leaves the branch where it was"
- AC-25 `packages/core/src/project/beside.test.ts` — "is refused where the folder is not a git repository with a commit"
- AC-17 `packages/core/src/project/beside.test.ts` — "is refused a name that could not name a folder and a branch"
- AC-24 (the risk of a half-made checkout, from impact.md) `packages/core/src/project/beside.test.ts` — "takes the checkout and the branch away again when the run cannot be started in it"

- AC-22 (review R-1) `packages/core/src/project/beside.test.ts` — "starts the run where a person has agreed to run the repository’s definitions, and is not asked again for the new checkout"
- AC-24 (review R-2) `packages/core/src/project/beside_cleanup.test.ts` — "still says why the run could not be started, not why the folder could not be removed"; "says which folder and which branch were left, and how to remove them"
- AC-5 (review R-7) `packages/viewer/src/web/overview.test.ts` — "counts the runs that wait on a person in a checkout other than this one"; "counts none before the list of every checkout has been read"; "says that it speaks of this checkout, and how many wait in the others"; "says one run waits in another checkout, beside what needs the person here"; "still says of a project with no run that runs wait in other checkouts"; "says what it said before where no run waits anywhere else"

These use a real git repository and a real store in a temporary folder, as
the tests beside them do; nothing stands in for the code under test, with
one exception: in `beside_cleanup.test.ts` the function that takes a
checkout away is replaced by one that fails, because that failure (a file
in the new folder held open) cannot be brought about on every machine.

## Integration

- AC-14, AC-15 `packages/viewer/src/live_runs.test.ts` — "is refused with status 401, and sends no run, without the dashboard’s key"
- AC-1 `packages/viewer/src/live_runs.test.ts` — "is sent to a request that carries the key"
- AC-8 `packages/viewer/src/live_runs.test.ts` — "tells a watching page within 10 seconds when a run starts in another listed checkout"
- AC-8 (review R-3) `packages/viewer/src/live_runs.test.ts` — "tells a watching page once, not twice, of one change in the checkout it is looking at"
- AC-8 (verification) `packages/viewer/src/live_runs.test.ts` — "tells a watching page within 5 seconds when a run starts in a checkout made a moment before"
- AC-8 (verification) `packages/viewer/src/work_kept.test.ts` — "does not open a checkout’s project again while its record has not changed"; "opens a checkout again, and shows its new run, once its record has changed"; "leaves the checkouts that did not change unopened when another one did"; "opens every checkout each time where nothing is kept, as before". The opening of a project is counted by standing in for `openProject` with one that counts and then does the real thing.
- AC-20 `apps/cli/src/cli_start_worktree.test.ts` — "prints the new checkout’s folder, its branch and the run’s id"
- AC-19 `apps/cli/src/cli_start_worktree.test.ts` — "starts the run in the new checkout, and none in the folder it was typed in"
- AC-21 `apps/cli/src/cli_start_worktree.test.ts` — "is refused where nobody is at a terminal, making no checkout and no branch"

The test for AC-8 waits on a real server's own clock, for at most ten
seconds, because the criterion is a time measured from outside; it reads
no date and uses no random value.

## End to end

None in the test suite: the rows on the first page are drawn from the
functions the unit tests cover, and the project has no browser test
runner. The page is looked at in a browser in the verification phase,
with screenshots (AC-3, AC-4, AC-5, AC-16 as a person sees them).

Review R-8 (a button named by what it shows) has no test in the suite,
for the same reason: it is held by running axe-core on the page again in
the accessibility phase.
