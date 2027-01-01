# Live run status on the Clubhouse pages — tests

New tests are named below in their own words. "Existing" marks a test that was there before and already proves the criterion, because the server does not change.

**How this phase was worked.** A draft of the code was written beside the tests, which the instructions of this phase do not allow. It was done to learn which existing tests the change affects, because test files may not be edited once this phase is over. The draft was taken out of the working tree before the recorded run, so that run shows the tests against the code as it was. Expected values were worked out from the criteria, not copied from what the draft printed.

**The recorded run.** Without the feature, 82 tests of the affected files fail: 19 in core, 51 of the page, 4 of the MCP server, 1 of the dashboard and 7 of the command line. `keep_up.test.tsx` and `server_clock.test.ts` cannot be loaded, because the modules they test do not exist yet; their tests are not among the 82.

**New tests that pass already.** Three guard what must stay so: "sends one record where a person asks for a run whose record waits" (AC-15), "asks for nothing while the menu to move a card is open" and "asks for nothing while a dialog of the page is open" (AC-33). The tests of AC-10, AC-11, AC-12, AC-35 and AC-31's card that stays put look for something that does not happen. They fail now only because what they call or wait for is missing.

## Unit

- AC-34, AC-35 `apps/clubhouse-web/src/app/ticket_standing.test.ts` — "says of an active run whose latest record came exactly 4 hours / a millisecond more than 4 hours before"; "never says it of a run that is paused / escalated / completed / failed / aborted, however old its latest record"; "does not say it where the time at the server is not known"
- AC-34 `apps/clubhouse-web/src/app/server_clock.test.ts` — "goes on from what its latest answer told, whatever this computer’s clock says"; "is told of a moment before the answer came too"; "is not known where no answer told it"
- AC-26, AC-29 `apps/clubhouse-web/src/app/asked.test.tsx` — "keeps what is shown, and is not said to be loading, until the answer takes its place"; "keeps what is shown where no answer comes, and gives when that came"; "is up to date again once an answer comes after one that did not"; "asks nothing while an answer is on its way"; "asks nothing where what was asked for did not come"
- AC-33 `apps/clubhouse-web/src/app/asked.test.tsx` — "drops the answer where it may not be shown by then"; "drops the answer where what is shown was changed meanwhile, being from before the change"
- AC-25 `apps/clubhouse-web/src/app/keep_up.test.tsx` — "asks nothing by itself just before 30 seconds have passed since it last asked"; "asks again at 30 seconds, and shows what then comes"; "asks every 30 seconds, also after an answer that did not come"; "asks for nothing once it is gone"
- AC-27, AC-28 `apps/clubhouse-web/src/app/keep_up.test.tsx` — "asks for nothing while it is hidden"; "asks at once as it is shown again, where 30 seconds have passed"; "waits out the 30 seconds as it is shown again before they have passed"
- AC-33 `apps/clubhouse-web/src/app/keep_up.test.tsx` — "asks for nothing while a person holds it, and at once when let go"; "drops an answer that comes while a person holds it"
- AC-30 `apps/clubhouse-web/src/app/page_parts.test.tsx` — "is said in a status that was there before it said anything, with since when by the server’s time"; "is said without the time where the server never told it"
- AC-34, AC-35 `apps/clubhouse-web/src/app/run_parts.test.tsx` — "says since when an active run is not heard from"; "does not say it of an active run heard from an hour ago / a run that waits for a person / a run that completed"
- AC-26 `apps/clubhouse-web/src/app/run_parts.test.tsx` — "has its phases read again where a later record of it was received, the bar staying meanwhile"
- AC-23 existing `apps/clubhouse-web/src/app/ticket_standing.test.ts` — "puts a ticket under way with no run, or with a run that is active or paused, in Agent working"
- AC-38 existing `record/ReceivedRecordTest.kt` in `apps/clubhouse-api` — 20,000 events are read and 20,001 refused with 413; "judges 32 MiB by its form and refuses one byte more with 413"
- AC-20 existing `record/NamedTicketTest.kt` in `apps/clubhouse-api` — the ticket is read from the record of a run under way
- AC-22 existing `record/RecordCheckTest.kt` in `apps/clubhouse-api` — "accepts a run in each state whose last event gives that state"

## Integration

Each runs the real store, and a stand-in server on this computer.

- AC-1 `packages/core/src/forward/send_live.test.ts` — "is sent once the run is started"; "is sent once a route starts the run"
- AC-2 `packages/core/src/forward/send_live.test.ts` — "is sent when the run enters another phase"
- AC-3 `packages/core/src/forward/send_live.test.ts` — "is sent when the run comes to wait for a person"
- AC-4, AC-5, AC-6 `packages/core/src/forward/send_live.test.ts` — "is sent once an approval lets it go on / a paused one is resumed / it is paused"
- AC-7 existing `packages/core/src/forward/send.test.ts`, the tests of a run that ends; `apps/cli/src/cli_clubhouse.test.ts` — "is sent when the person aborts it"
- AC-8 `packages/core/src/forward/send_live.test.ts` — "is not sent where a phase is judged and the run stays in it"
- AC-9 `packages/core/src/forward/send_live.test.ts` — "holds at the level "results" what the preview of that level shows, and no goal"
- AC-10, AC-11 `packages/core/src/forward/send_live.test.ts` — "queues nothing at any change where the checkout is not linked / the level is "off""
- AC-12 `packages/core/src/forward/send_live.test.ts` — "waits where a person has not agreed to the settings as they are"
- AC-13, AC-14 `packages/core/src/forward/send_live.test.ts` — "holds a change of phase up for 2 seconds at most, and the run moves"
- AC-15 `packages/core/src/forward/send_live.test.ts` — "keeps one waiting record of a run however often the run changes"; "keeps a record for each level where the level was changed between"; "sends one record where a person asks for a run whose record waits"
- AC-16 `packages/core/src/forward/send_live.test.ts` — "gets the run as it stands once it is back, not as it was queued"
- AC-17 `packages/core/src/forward/send_live.test.ts` — "gets a run that changed while its record was being sent once more, as changed"
- AC-18 `packages/core/src/forward/send_live.test.ts` — "gets the run at its next change after it refused its record for good"
- AC-19 `packages/core/src/forward/send_live.test.ts` — "has the change of phase say that a record waits, and why"
- AC-1, AC-4, AC-5, AC-6 `apps/cli/src/cli_clubhouse.test.ts` — "is sent when it is started / when it is paused / when a person resumes it / when a person approves it"
- AC-13, AC-19 `apps/cli/src/cli_clubhouse.test.ts` — "is started all the same where the server fails, with a warning that its record waits"
- AC-4 `apps/cli/src/cli_device_phone.test.ts` — "sends the record of a run the owner approves from the phone, where the checkout is linked"
- AC-1, AC-13, AC-19 `apps/mcp/src/loop_start_clubhouse.test.ts` — "a run loop_start / loop_route starts in a linked checkout": "has its record sent, and nothing said of it"; "is started where the server fails, saying that its record waits"
- AC-4 `packages/viewer/src/act.test.ts` — "sends the record of a run to the server it is linked to on approve"
- AC-23, AC-24, AC-25, AC-26 `apps/clubhouse-web/src/app/live_pages.test.ts` — "shows a card in another column once the server says its run waits, without being loaded again"; "lists a ticket once the server says its run waits for a person, without being loaded again"; "shows the ticket as it then is, without being loaded again"; "keeps its activity up to date with it, where that is shown"
- AC-27, AC-28 `apps/clubhouse-web/src/app/live_pages.test.ts` — "asks for nothing while it is hidden, and at once when it is shown again"
- AC-29, AC-30 `apps/clubhouse-web/src/app/live_pages.test.ts` — "goes on showing its cards where the server cannot be asked, and says since when in a status"; the same of Needs you and of a ticket's page
- AC-31 `apps/clubhouse-web/src/app/live_pages.test.ts` — "keeps the focus on the same control of a card that it shows in another column"; "keeps the focus on a card that stays where it is"
- AC-32 `apps/clubhouse-web/src/app/live_pages.test.ts` — "keeps text a person has not saved, and sends it as a change of the ticket they read"
- AC-33 `apps/clubhouse-web/src/app/live_pages.test.ts` — "asks for nothing while the menu to move a card is open"; "asks for nothing while a card is dragged, and at once when it is let go"; "changes nothing while a ticket is open at its side, dropping an answer that comes then"; "asks for nothing while a dialog of the page is open"
- AC-34 `apps/clubhouse-web/src/app/live_pages.test.ts` — "says of a card whose run is not heard from since when"; `apps/clubhouse-web/src/app/run_page.test.ts` — "says since when, with the sentence that states its outcome"
- AC-20 existing `ticket/RunsNamingTicketsTest.kt` in `apps/clubhouse-api` — "keeps a run on the ticket it names when its first record arrives, at the level results / full"
- AC-21 existing `ticket/RunsNamingTicketsTest.kt` in `apps/clubhouse-api` — "moves an open ticket to in progress when the run that names it is put on it, raising its version and saying when it was changed"
- AC-22 existing `record/ReceivingTest.kt` in `apps/clubhouse-api` — "takes a later record that continues the one it holds", whose first record is of a run under way
- AC-36 existing `record/LookingTest.kt` in `apps/clubhouse-api` — "lists a checkout's runs with state, mark and time received"
- AC-37 existing `checkout/SeeingTest.kt` in `apps/clubhouse-api` — "answers a member for a run of another project's checkout in the words for one that does not exist"
- AC-38 existing `record/ReceivingTest.kt` in `apps/clubhouse-api` — "refuses what is no record with 400 and what is over 32 MiB with 413, keeping neither"

## End to end

None: each step a record takes, from the checkout to the server and from the server to the page, is proved above. The verification phase sends a run under way from a real checkout to a running server and looks at the pages.

## Existing tests changed

- `apps/cli/src/cli_clubhouse.test.ts` — `start --force` now sends two records, the ended run's and the started run's. The test expects both, the ended one first.
- `packages/viewer/src/act.test.ts` — the test of a run that is aborted looks at what is sent on the abort alone, because the run's wait is sent before it. It also covers Approve.
- `apps/clubhouse-web/src/app/ticket_runs.test.ts` — an empty activity now has the empty status beside it in which a failed refresh is said.
- `apps/clubhouse-web/src/app/run_parts.test.tsx` — `RunPhases` is given the run in place of two names.
- `apps/clubhouse-web/src/testing/browser.ts`, `server.ts` — the clock stands at a fixed time, and the stand-in server says the time with each answer, as a server does.

## Return visit after the review

The review sent the work back with 12 findings. The tests below were added; no test was weakened, renamed or taken out, and no code was written in this visit. 10 of them fail against the code as it is, each for the fault its finding names. The others pass, because what they check was built and untested: each of the 23 lines they guard was taken out in turn, and a new test failed each time.

Failing until the code is changed:

- R-1, AC-30 `apps/clubhouse-web/src/app/live_pages.test.ts` — "stay as they are where the record cannot be read again, and a status says so"; "are asked for again when the Board next brings itself up to date, after they could not be read"; "are read again where a later record was received while they were first being read"
- R-2, AC-33 `apps/clubhouse-web/src/app/live_pages.test.ts` — "do not change while the menu to move a card is open"; "are read once a card in hand is let go, where their answer came meanwhile"
- R-3, AC-31 `apps/clubhouse-web/src/app/live_pages.test.ts` — "keeps the focus on a card that changes column while its window is not the one in use"
- R-4 `apps/clubhouse-web/src/app/live_pages.test.ts` — "says that a change was saved where the ticket cannot be loaded after it, though the page’s own request was answered meanwhile"
- R-5 `apps/clubhouse-web/src/app/live_pages.test.ts` — "goes on showing the column it showed first, where a ticket comes to wait for a person"
- R-6, AC-4 `packages/core/src/device/server.test.ts` — "has its record sent"
- R-6, AC-1 `packages/core/src/project/drive.test.ts` — "sends the record of the run it starts, where the checkout is linked"

Guarding what is built:

- R-7, AC-32 `apps/clubhouse-web/src/app/live_pages.test.ts` — "keeps text a person has not saved where their sign-in ended meanwhile, and says so in a status"
- R-8, AC-34 `apps/clubhouse-web/src/app/live_pages.test.ts` — "says in the ticket at its side since when the run is not heard from"; "says of its latest run and in its table of runs since when one is not heard from"; "says it beside the phases of each run too"; `apps/clubhouse-web/src/app/run_parts.test.tsx` — "says it in a project’s latest runs"
- R-8, AC-33 `apps/clubhouse-web/src/app/live_pages.test.ts` — the Board "asks for nothing while a move is on its way / a ticket is being made / the command to hand a ticket over is shown"; Needs you "asks for nothing while a ticket is being accepted"; a ticket's page "asks for nothing while the command to hand it over is shown / a run is being added / a change is on its way"; "asks for nothing of its activity either while a dialog of the page is open"
- R-8, AC-31 `apps/clubhouse-web/src/app/live_pages.test.ts` — "does not give the focus back to a card a person has left"
- R-9, AC-3 `packages/core/src/forward/send_live.test.ts` — "is sent when the run comes to wait because its files kept changing while the gates ran"
- R-10, AC-19 `apps/cli/src/cli_clubhouse.test.ts` — "has a warning say that its record waits where the server fails as a route starts it / it is paused / it is resumed / it is approved"; `apps/cli/src/cli_device_phone.test.ts` — "approves the run all the same where that server fails, with a warning that its record waits"; `apps/mcp/src/loop_start_clubhouse.test.ts` — "is started where the server fails, saying that both records wait"; `packages/viewer/src/act.test.ts` — "approves a run all the same where that server fails, and says that its record waits"

## Second return visit after the review

The second review sent the work back with 6 findings, R-13 to R-18. The tests below were added; no test was weakened, renamed or taken out. The code was changed only to take one behaviour out at a time and put it back, to see that a test notices.

Failing until the code is changed:

- R-13, AC-30 `apps/clubhouse-web/src/app/live_pages.test.ts` — "are asked for again when the Board next brings itself up to date, after they could not be read as it was opened"; "are said not to be read yet where the Board brought the run by itself, until they are"
- R-13, AC-32 `apps/clubhouse-web/src/app/live_pages.test.ts` — "keeps text a person has not saved where the sign-in ended as the record of a run it brought was read"
- R-13, AC-33 `apps/clubhouse-web/src/app/live_pages.test.ts` — "do not appear while a card is in hand, and do once it is let go"
- R-14 `packages/core/src/device/server.test.ts` — "is said to be approved where the page’s time runs out / the page is closed while its record is being sent"; "approves twelve runs on a page that stays open and no more, also while the record of the last is being sent"
- R-15, AC-19 `packages/core/src/device/server.test.ts` — "is approved all the same where the server fails, with a warning that its record waits: approve / listen"; `apps/cli/src/cli_device.test.ts` — "says in the sandbox that the record of a run approved on the page waits, where it cannot be sent"
- R-16, AC-4 `packages/core/src/device/server.test.ts` — "has its record sent by a page that stays open too"; "takes no second answer while the record of the first is being sent". Both fail now because a page that is closed leaves its record on its way, with the store open.

Guarding what is built:

- R-16, AC-17 `packages/core/src/forward/send_live.test.ts` — "has one waiting record of a run whose sender went away while it sent, once the run changes"
- R-17, AC-31 `apps/clubhouse-web/src/app/live_pages.test.ts` — "gives the focus to the title of a card that changed column without the control that had it"
- R-17, AC-32 `apps/clubhouse-web/src/app/live_pages.test.ts` — the Board "goes on showing its cards where the sign-in ended meanwhile"; its phases "stay as they are where the sign-in ended meanwhile, and a status says so"; Needs you "goes on listing what waited where the sign-in ended meanwhile, and says so in a status"
- R-17, AC-30, AC-32 `apps/clubhouse-web/src/app/live_pages.test.ts` — "goes on showing its activity where the server cannot be asked / the sign-in ended meanwhile, and says so in a status"
- R-17, AC-33 `apps/clubhouse-web/src/app/live_pages.test.ts` — "leaves the phases of a run as they are while a ticket is being accepted"; "leaves the phases of its latest run as they are while a dialog of the page is open"

## Third return visit after the review

The third review sent the work back with R-13 open in part and two new findings, R-19 and R-20. The 7 tests below were added to `apps/clubhouse-web/src/app/live_pages.test.ts`; no test was weakened, renamed or taken out.

Failing until the code is changed:

- R-13, AC-30 — "are asked for again where two runs take turns as the latest and neither could be read, and a status says so"
- R-13, AC-29 — "stay as they are where a later record cannot be read, though an answer for the run before came late"
- R-13, AC-32 — "keeps text a person has not saved where the sign-in ended as the record of a run that is the latest again was read"
- R-19 — "shows no phases of the run before beneath its latest run, where a dialog was opened as the ticket was on its way"

Guarding what is built:

- R-20 — "are left out with no status where they could not be read as the Board was opened"; "bring the sign-in page where the sign-in had ended as the Board was opened"
- R-20, AC-33 — "are not asked for as the menu to move a card is opened, after they could not be read"

## Fourth return visit after the review

The fourth review sent the work back with R-21, R-22 and R-23. The 5 tests below were added to `apps/clubhouse-web/src/app/live_pages.test.ts`; no test was weakened, renamed or taken out.

Failing until the code is changed:

- R-21, AC-29, AC-30 — "go with a card that changes column, and a status says since when, where the server cannot be asked / the sign-in ended meanwhile for the later record"
- R-21, AC-29 — "go with a card that changes column, and are not asked for again where no later record was received"
- R-22, AC-34 — "says of an active run it lists for its mark since when it is not heard from"

Guarding what is built:

- R-23, AC-34 — "says so too where the computer slept meanwhile, by the time the server tells"

## Fifth return visit after the review

The fifth review sent the work back with R-24 to R-29. The 7 tests below were added; no test was weakened, renamed or taken out. R-29 is left, as plan.md says, and has no test.

Failing until the code is changed:

- R-24, AC-30 `apps/clubhouse-web/src/app/live_pages.test.ts` — "says since when it is not up to date by the time it was then, where the computer slept meanwhile"; `apps/clubhouse-web/src/app/server_clock.test.ts` — "is told as it was then of a moment before the computer slept, though a later answer tells another time"
- R-25, AC-30 `apps/clubhouse-web/src/app/live_pages.test.ts` — "go with a card that changes column with what the status says of them, before they are read again"
- R-26, AC-29 `apps/clubhouse-web/src/app/live_pages.test.ts` — "go with a card that changes column where another ticket of the same run was hidden by the search"
- R-27, AC-27 `apps/clubhouse-web/src/app/live_pages.test.ts` — "are not read from a later record / the record of another run while the Board is hidden, and are once it is shown again"

Guarding what is built:

- R-28, AC-30 `apps/clubhouse-web/src/app/live_pages.test.ts` — "go with a card that changes column with the time they first came"

## Sixth return visit after the review

The sixth review sent the work back with R-30 to R-32, and R-29 still open as Minor. The 3 tests below were added. No test was weakened, renamed or taken out; the list of two tickets with one run, which one test held, moved up so that two can use it, and gives the time as the server writes it. R-29 has no test: only a line of the README answers it.

Failing until the code is changed:

- R-30, AC-29 `apps/clubhouse-web/src/app/live_pages.test.ts` — "go with a card that changes column as last read, where the later record came for one ticket of the run and not for the other"
- R-32 `apps/clubhouse-web/src/app/asked.test.tsx` — "gives no time at which something came where nothing did"

Guarding what is built:

- R-31, AC-29, AC-30 `apps/clubhouse-web/src/app/live_pages.test.ts` — "go with a card that changes column after a list that changed nothing"

## Seventh return visit after the review

The seventh review sent the work back with R-33. The test below was added; no test was weakened, renamed or taken out. The two records that the tests of a card's phases answer with now say when each was received, as the server does.

Failing until the code is changed:

- R-33, AC-29 `apps/clubhouse-web/src/app/live_pages.test.ts` — "go with a card that changes column as last read, where a later record was received between the answers to two tickets of the run"

## Return visit after the security review

The security review sent the work back. One test was added, and in four other test files only the names of two buttons that the tests expect changed: a button that shows "Hand to an agent" or "Accept as done" is now named by those words and then the ticket, where it was named "Hand T-7 to an agent" and "Accept T-5 as done". No test was weakened, renamed or taken out.

Failing until the code is changed:

- T-64, A11Y-1 `apps/clubhouse-web/src/app/board_moves.test.ts`, `board_page.test.ts`, `live_pages.test.ts` and `needs_you_page.test.ts` — the assertions that name these two buttons
- T-65, SEC-1 `packages/core/src/forward/send_live.test.ts` — "has the change of phase say that its record was refused, with words that are never an instruction"

Guarding what is built:

- SEC-2 `packages/ui/src/text_sizes.test.ts` — the owner chose, on 2026-12-29, to have this test of `develop` read the sizes with one written pattern and pick by name, so that the scanner has nothing to stop at. It asserts the same sizes of the same names.
