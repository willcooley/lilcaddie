# Clubhouse record link — tests

## Unit

85 tests; many run once for each value in a table. Kotlin files are under
`apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/`, written
here from that folder; the page's are under `apps/clubhouse-web/src/app/`.

What a record is, at the checkout:

- AC-13 `packages/core/src/forward/record.test.ts`: "holds no text a person or an agent wrote at results"; "says for every kind of event what may leave at results"; "keeps no free text a check carries below its result"
- AC-14 `packages/core/src/forward/record.test.ts`: "holds every event of the run except the activity log at full"
- AC-36 `packages/core/src/forward/record.test.ts`: "keeps the result of each check at results"
- AC-22 `packages/core/src/forward/record.test.ts`: "is the same bytes when it is built again after other work"
- AC-26 `packages/core/src/forward/record.test.ts`: "names the stretches of the ledger it leaves out"; "names an event whose kept content was changed at %s"; "refuses a %s record with any one inner event removed"; "names the first event that is out of order"; "refuses a state its events do not give"
- AC-24, AC-25 `packages/core/src/forward/record.test.ts`: "marks a %s record %s"
- AC-27 `packages/core/src/forward/record.test.ts`: "is sealed as a record and as nothing else"; "refuses a record another checkout sealed"; "refuses a record without a seal"
- AC-29 `packages/core/src/forward/record.test.ts`: "refuses %s as no record"; "refuses a field the format does not name"
- AC-28 `packages/core/src/forward/record.test.ts`: "refuses a text one byte over 32 MiB and not one that is exactly that"; "refuses 20,001 events as too many and reads 20,000"
- AC-28 `packages/core/src/engine/bundle_proof.test.ts`: "is exported at 20,000 events and refused at 20,001"
- AC-33 `packages/core/src/forward/examples.test.ts`: "have the canonical form lilcaddie gives them"; "are records lilcaddie answers as the file says"
- AC-3, AC-27 `packages/core/src/forward/messages.test.ts`: "writes %s as %s"; "refuses %s"; "names linking, the server, the code and the key"; "names sending, the server, the checkout, the body and the time"

The level of a repository:

- AC-9 `packages/core/src/forward/setting.test.ts`: "is off where no level was chosen"; "is off where only the server is named"
- AC-10 `packages/core/src/forward/setting.test.ts`: 'keeps "%s" in the file shared with the repository'
- AC-12 `packages/core/src/forward/setting.test.ts`: "names the three levels where the file holds another"
- AC-11 `packages/core/src/forward/setting.test.ts`: "is left as it was when an agent tries to set it"
- AC-11 `packages/core/src/project/trust.test.ts`: "counts the files that decide what is run, and no others", which now holds `clubhouse.json` too
- AC-11 `packages/harness/src/sandbox_protect.test.ts`: "covers the file that says what may be sent to Clubhouse"

Checking on the server:

- AC-33 `record/CanonicalJsonTest.kt`: "writes a value as lilcaddie does"
- AC-33 `record/SharedExamplesTest.kt`: "gives each value the canonical form lilcaddie gives it"; "answers each record as lilcaddie does"; "accepts each message lilcaddie signed"
- AC-29 `record/ReceivedRecordTest.kt`: "reads a record as it was made"; "refuses what is not a record with 400"; "refuses a field the format does not name, a wrong type and a repeated key with 400"; "reads a kind of event and a payload field it does not know"; "reads 64 levels and refuses 65"
- AC-28 `record/ReceivedRecordTest.kt`: "reads 20,000 events and refuses 20,001 with 413"; "judges 32 MiB by its form and refuses one byte more with 413"
- AC-24, AC-25 `record/RecordCheckTest.kt`: "marks a record that agrees by its level"; "accepts a start 60 seconds before the first event"
- AC-26 `record/RecordCheckTest.kt`: "names the event that was changed"; "names the event after one that was removed"; "names the first event out of order"; "refuses a break that is not named, one named wider than it is and one where there is none"; "refuses a run its events do not give"; "refuses an event of another run"
- AC-27 `record/RecordCheckTest.kt`: "refuses a seal that is missing, another checkout's or made over something else"
- AC-3, AC-27 `access/SignedMessageTest.kt`: "holds for the key that signed it"; "does not hold for another key, another message or a signature that is none"
- AC-31 `record/SendLimitTest.kt`: "allows 60 in a minute and refuses the 61st"; "allows a sender again after a minute"; "counts each sender apart"; "still counts the latest of more than 10,000 senders"
- AC-36 `record/RunViewTest.kt`: "gives each phase the result of each check"; "shows the latest result of a check judged twice"; "shows a phase that was not judged without checks"
- AC-47 `access/AccessKeysTest.kt`: "refuses a missing key, naming its setting"; "refuses a key of 31 characters without showing it"
- AC-2, AC-8, AC-42 `access/AccessKeysTest.kt`: "tells the administrator, the reader and anyone else apart"

The page, with the server's answers stood in for:

- AC-34 `pages.test.ts`: "lists each repository with its checkouts, their level and last record"
- AC-43 `pages.test.ts`: "says how to link a checkout where none is linked"
- AC-1 `pages.test.ts`: "shows an administrator the code they asked for"; "offers a reader no link code"
- AC-42 `pages.test.ts`: "asks for a key where nobody signed in"
- AC-35 `pages.test.ts`: "lists its runs with state, mark and time received"
- AC-40 `pages.test.ts`: "shows a refusal with its reason"
- AC-7 `pages.test.ts`: "revokes only once an administrator confirmed"
- AC-36 `pages.test.ts`: "shows its phases and the result of each check"
- AC-41 `pages.test.ts`: "shows the goal as text somebody wrote"
- AC-38, AC-39 `pages.test.ts`: "shows the new answer in place of the mark when it is checked again"
- AC-45 `pages.test.ts`: "can be used by keyboard: %s". This shows that every control takes the keyboard's focus in turn and that axe finds no fault. These tests lay nothing out, so the width of 375 pixels is looked at in a real browser in the accessibility and verification phases.
- AC-34, AC-38, AC-42 `clubhouse_api.test.ts`: "gives the repositories the server lists"; "refuses an answer of another shape"; "refuses a mark it does not know"; "never puts a key in an address"
- AC-42 `sign_in_page.test.ts`: "says a key was refused, without showing it"; "says signing in needs HTTPS where the page was opened without it"
- AC-37 `trust_mark.test.ts`: 'says beside "%s" what it proves and does not'
- AC-41 `written_text.test.ts`: "shows %s as plain text set apart"

### Added for the code review's findings

- R-7 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/time/WrittenTimeTest.kt` — "writes a time as lilcaddie writes one"; "reads back each time it writes"; "refuses a time not written as lilcaddie writes one"
- R-8 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/PackageImportsTest.kt` — "access imports nothing of record or checkout"; "json, http and time hold files, and import nothing of record, checkout or access"
- R-8 `json/JsonFieldsTest.kt`, `http/PagingTest.kt`, `http/NamesTest.kt`, `http/RefusalTest.kt`, `access/Sha256Test.kt` (under the same test folder) — the helpers at their new homes, as they behave today
- R-6 `record/RecordMemoryTest.kt` — "takes the largest record that is nearly all text at a heap of 512 MiB"; "takes the largest record that is nearly all text at the smallest heap it starts with"; "refuses to start with a heap one byte smaller, saying the server has too little memory"
- R-20 `access/AccessKeysTest.kt` — "refuses the same key for both, naming both settings and saying they must differ, without showing it"
- R-11 `packages/shared/src/address.test.ts` — "takes %s"; "refuses %s"
- R-11 `packages/core/src/forward/imports.test.ts` — "imports nothing from project, which stands above the engine"
- R-33 `packages/core/src/forward/record.test.ts` — "keeps no free text a check carries below its result", now with the text a gate's review carries
- R-41 `packages/core/src/forward/examples.test.ts` — "are signed messages lilcaddie takes or refuses as the file says"
- R-14 `apps/clubhouse-web/src/app/app.test.ts` — "takes a session the server had already lost as signed out, with no problem shown"
- R-15 `app.test.ts` — "moves the focus to the heading of the page it shows next"; "offers to sign out once signed in"; "ends the session, then loads the start page anew"; "says the person is still signed in, and why, where signing out fails"
- R-15 `pages.test.ts` — "shows the checkout as revoked, with the focus on saying so, once revoking is confirmed"; "returns to the page that was asked for once signed in"
- R-23 `sign_in_page.test.ts` — "says a key was refused, without showing it", its text corrected to the one the finding asks for
- R-25 `pages.test.ts` — "says until when a link code works from the time the server gives, not as 15 minutes"
- R-27 `app.test.ts` — "shows the product's name as no heading"; "has exactly one main heading, the page's own: %s"; "has exactly one main heading on the sign-in page"; "names the product", now on the header

### Added for the second code review's findings

- R-57 `packages/core/src/project/notify.test.ts` — "is https anywhere, or http on this machine only", now through `examineNotifySetting` with the same six addresses
- R-58 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/RecordMemoryTest.kt` — "takes the largest record of the most events at the smallest heap it starts with"
- R-49, R-58 `record/CheckingHeapTest.kt` (forks a JVM whose heap is the smallest the server starts with) — "checks the largest record that is nearly all text in the smallest heap, the rest of the server's part taken"; "checks the largest record of the most events in the smallest heap, the rest of the server's part taken"
- R-61 `record/UploadTimeoutTest.kt` — "refuses to start with an idle limit shorter than 5 seconds, naming the setting"; "starts with an idle limit of 5 seconds"
- R-59 `PackageImportsTest.kt` — "time holds the server's clock and the time a row is stored with, and nothing takes them from checkout"
- R-53, R-76, R-83 `apps/clubhouse-web/src/app/pages.test.ts` — "shows until when a link code works in the page's own date format, as every other time"; "says why a link code was not made, and shows no code"; "asks for the next checkouts after the last one shown, and adds them below"; "shows a repository whose checkouts fall on two pages as one, in the order they came"; "says why no more checkouts were shown, and still offers them"; "says why, and offers to try again: %s"; "asks again on "Try again", and shows what the server then gives: %s"; "asks for the next runs after the last one shown, and adds them below"; "says why no more runs were shown, and still offers them"; "says why a checkout was not revoked, and still offers to revoke it"; "says the checkout was revoked where only loading it again failed"; "says the goal is not shown for a record sent at results"
- R-80 `apps/clubhouse-web/src/app/app.test.ts` — "still offers to sign out where the first page after signing in fails: %s"

### Added for the third code review's findings

- R-93, R-95 `packages/core/src/project/trust.test.ts` — "is written, for the repository agreed to, in a folder of its own in the person's lilcaddie directory"; "is kept apart for each repository, and taken away from the one whose agreement is withdrawn"; "is written again with what is agreed to now when a person agrees again"; "is refused agreement, naming the file, and nothing is agreed to" (runs only where file links can be made)
- R-85 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/RepeatCheckHeapTest.kt` (forks a JVM whose heap is the smallest the server starts with) — "checks again the largest record that is nearly all text in the smallest heap, the rest of the server's part taken"; "checks again the largest record of the most events in the smallest heap, the rest of the server's part taken"
- R-91, R-109, R-114 `apps/clubhouse-web/src/app/pages.test.ts` — "says why in the words for what the server did: %s"; "asks for a key where loading the checkout again after revoking it finds no session"; "says the checkout was revoked where loading it again gives an answer the page does not understand"; "shows only the runs of the checkout now shown where more runs of the one before arrive late"; "shows no goal and says nothing of one for a record sent at full without one"; "keeps the mark of the run now shown where checking the one before answers late"
- R-93 `packages/core/src/project/trust.test.ts` — "keeps every other repository when one more is agreed to" corrected on the fourth visit: the lilcaddie home holds `agreements` beside `trusted.json`

### Added for the fourth code review's findings

- R-131 `packages/core/src/project/trust.test.ts` — "a definition folder that is a link to a folder elsewhere" › "is refused agreement, naming the folder, and nothing is agreed to"
- R-146, R-152 `apps/clubhouse-web/src/app/pages.test.ts` — "does not show the checkout now shown as revoked where the revocation of the one before is answered late"; "shows no failure to load more runs of the checkout before on the checkout now shown"; "offers more runs of the checkout now shown while more runs of the one before are still loading"; "shows no failure to revoke the checkout before on the checkout now shown"; "offers to revoke the checkout now shown while revoking the one before is still waiting"; "shows no failure to check the run before on the run now shown"; "offers to check the run now shown while checking the one before is still waiting". "shows only the runs of the checkout now shown where more runs of the one before arrive late" now waits for the late answer to arrive before it looks, so that it fails without its guard. The date format is imported from the page's code, not written again (R-151).
- R-151 `apps/clubhouse-web/src/app/app.test.ts` — "give every date the one format, as day, month, year, then time with its zone"; "make a date pipe write a time in that format"
- R-144 `packages/testing/src/files.ts` — `fileLinksCanBeMade` is written once and used by `send.test.ts` and `trust.test.ts`

### Added for the fifth code review's findings

- R-166, R-167 `apps/clubhouse-web/src/app/pages.test.ts` — "keeps the mark of the run now shown where checking the one before answers late" now waits for the late answer and gives the two runs different marks; "shows no failure to load more runs of the checkout before where it arrives after the page moved on"; "keeps the checkout now shown loading more runs where loading more of the one before ends late"; "shows no failure to revoke the checkout before where it arrives after the page moved on"; "keeps the checkout now shown waiting to be revoked where revoking the one before ends late"; "offers no more runs of the checkout now shown where all runs of the one before were shown"; "shows only the first runs once the checkout is revoked, saying nothing of all runs being shown"; "shows no failure to check the run before where it arrives after the page moved on"; "keeps the run now shown being checked where checking the one before ends late"; "says when the run now shown was last checked, though the one before was just checked again"
- R-187 `apps/clubhouse-web/src/app/pages.test.ts` — "shows the checkout as it loads anew where more runs asked for on an earlier visit arrive after coming back"; "adds only the runs asked for on this visit, where more runs asked for on an earlier visit arrive late"
- R-188, R-190 `apps/clubhouse-web/src/app/app.test.ts` — "hand an error nothing caught to the app’s error handler, and keep the browser from reporting it again"; "hand a rejection nothing handled to the app’s error handler, and keep the browser from reporting it again"; "take the reader back to where the page was scrolled on going back, and a new page to its top"; and R-151's two tests, moved here unchanged from `app_providers.test.ts`
- R-165 `packages/core/src/forward/record.test.ts` — every record is read through the store and `record.ts`, not `Engine.buildRecord`; every assertion unchanged
- R-168 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/RecordMemoryTest.kt`, `record/CheckInHeap.kt` — memory taken in the order the routes take it, through `RecordMemory.taking`, each test holding what it held

### Added for the sixth code review's findings

- R-215, R-218 `apps/clubhouse-web/src/app/show_more.test.ts` — "loadMore asks once where it is called again while loading"; "loadMore drops the failure once a later call succeeds"; "loadMore changes nothing where the visit it began in is over"; "ShowMore marks the button as turning clicks away once all runs are shown"; "ShowMore asks for the next page where a click is made with one to ask for"; every call of `loadMore` names its `stillHere`
- R-224, R-216 `apps/clubhouse-web/src/app/pages.test.ts` — "a button that is busy": "sends one request to revoke a checkout where Yes is clicked twice"; "sends one request to check a run again where Check again is clicked twice"; "sends one request for a link code where Make a link code is clicked twice"; "shows the checkout as revoked on coming back to it by history while its revocation is answered"
- R-222 `apps/clubhouse-web/src/app/pages.test.ts` — two tests drain with `drained()`
- R-205 `packages/core/src/forward/send.test.ts` — "is kept once its record is refused for good by the server, so that a person can send it again"; "is kept while another record of its run waits, after one is refused for good" now keeps both bundles; the settled-run refusals cover a sent record only, saying it was sent and needs no sending; "a run kept on a record of its own whose record the server refused for good": sending it again with the server busy queues it, with the server accepting posts it once, the next send posts it, the preview shows it; the kept bundle is removed where no record can be made of it
- R-208 `packages/core/src/forward/send.test.ts` — the posts of a run's two records arrive in the order they were queued, unsorted
- R-209 `packages/core/src/forward/send.test.ts` — "a run kept on a record of its own whose older record waits after its newer one was sent": sending sends the older, the preview shows it
- R-207 `packages/core/src/forward/send.test.ts` — a take-in that fails after an earlier bundle was moved aside puts it back as it was, and its record still sends; where the putting back fails too, the refusal is E_STORE with the take-in's error as its cause (not run on Windows, where a folder moved onto a file replaces it)
- R-211, R-212 `packages/core/src/project/trust.test.ts` — a container whose definitions no agreement matches gives the host's own reason; twenty checkouts of a repository with different definitions all agreed may each run, and of twenty-one the oldest is held
- R-206 `packages/viewer/src/work_kept.test.ts` — takes `pathKey` from the shared package
- R-227 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/RecordMemoryTest.kt` — "lets in first the request that came first to wait, though those that came after it would fit beside what is held"
- R-228, R-230 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/settings/SettingsTest.kt` — a setting given empty is not given; a setting naming the reader's key by placeholder is refused without the key; a placeholder naming nothing is refused naming the setting; `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/PackageImportsTest.kt` — "settings holds the reader of settings, and imports nothing of record, checkout, access or install"; "record and checkout import nothing of install, whose page and migration step are a product's"
- R-233: the comments of `RecordMemoryTest` and `TwoAtOnceTest` say what is held while a request reads and waits

### Added for the seventh code review's findings

- R-234, R-235 `packages/core/src/forward/send.test.ts` — a stand-in server that holds a run's records in order, refusing with 409 one that does not continue the one held; "a run kept on a record of its own whose older record waits ahead of its newer one": its newer record is not sent in the send in which the older waits again, nor by a later send while the older still waits; the older is sent and then the newer, neither refused, and no bundle is kept; a person's send sends the older first and then the newer; the preview shows the bundle taken in last; "a run kept on a record of its own both of whose records the server refused for good": a person's send sends from the bundle taken in last, and the older bundle kept aside is removed
- R-236, R-238 `packages/core/src/forward/send.test.ts` — sending and previewing a run settled because no record could be made from its bundle are refused, saying so and naming where the sandbox keeps the bundle that still holds the run; a preview of a run whose kept bundle is not a bundle names that folder
- R-237 `packages/core/src/project/trust.test.ts` — a container whose definitions no agreement matches is told no agreement on the machine is to what it defines now; "a checkout whose own agreement is out of date, in its sandbox containers": the container is told the same, and the host that what it defines changed since a person agreed, and when
- R-239 `apps/cli/src/cli_clubhouse.test.ts` — "lilcaddie clubhouse sent" lists the last 50 records and says there may be older ones where no `--limit` is given; with `--limit 600` and 700 records it lists 500 and says there may be older ones
- R-241, R-242, R-243, R-248 `apps/clubhouse-web/src/app/show_more.test.ts` — the buttons are read as HTML elements; a second call while loading is started, answered and awaited with the first, so it fails by its assertion; the busy and "All runs are shown" buttons are not `disabled` and are `aria-disabled` "true"
- R-244, R-245, R-246 `apps/clubhouse-web/src/app/pages.test.ts` — "shows no failure to load more runs once the checkout is revoked"; the return to a checkout by its address waits with `expectOne`; "keeps a second revocation on a return visit waiting where the first one, made before leaving, ends late"; "shows the failure of a revocation made before leaving the checkout on coming back to it"
- R-249 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/RecordMemoryTest.kt` — "lets go of what a request holds while it waits for more to check its body, so that another that waits for more can take it"; "lets in a request that waits for more to check its body before one that came after it, though that one would fit beside what is held"
- R-253 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/LimitsTest.kt` — the 503 comes after the server's wait and before lilcaddie's
- R-259 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/PackageImportsTest.kt` — the folders ruled on hold files; "json, http, time and settings hold files, and import nothing of install"

### Added for the eighth code review's findings

- R-260, R-261, R-262, R-265 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/RecordMemoryTest.kt` — "gives back exactly what a request held where it is put off while it waits for more to check its body"; "puts off a request whose check must wait for more within the server's wait of its first wait, its read's time included"; "lets in at once a request that waits behind one that is put off, where it fits beside what is held"
- R-265 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/LimitsTest.kt` — the server's wait and lilcaddie's are the main code's own
- R-266 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/SizedRecords.kt` — `mostEventsEndingFor(reason, changed)` with `FEW_FILES_CHANGED` and `MANY_FILES_CHANGED`; its callers in `ReadingBackTest.kt` and `RepeatCheckHeapTest.kt` follow; no assertion changed
- R-267 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/PackageImportsTest.kt` — "settings holds the reader of settings, and imports nothing of record, checkout or access"
- R-271, R-272 `apps/cli/src/cli_clubhouse.test.ts` — "lists 500 records, and says there may be older ones, where --limit asks for 600 and 700 are kept" now expects "There may be older ones: no more than 500 are listed."; "says in its usage that it lists no more than 500, whatever --limit asks for"; "lists every record, and does not say there may be older ones, where fewer are kept than it lists"
- R-274, R-275 `packages/core/src/forward/send.test.ts` — the hint where no record can be made says the bundle may still be among the newest kept in lilcaddie's home, wherever LILCADDIE_HOME puts it; comments naming findings removed here and in `packages/core/src/project/trust.test.ts`
- R-277, R-278, R-279 `apps/clubhouse-web/src/app/pages.test.ts` — "shows no failure of the attempt before while revoking the checkout again waits"; "keeps a second revocation on a return visit waiting where the first one, made before leaving, ends late" also holds that no alert shows while the second waits; three tests of revocation and "Show more" moved under the page of one checkout

### Added for the ninth code review's findings

- R-280, R-283 `apps/cli/src/cli_clubhouse.test.ts` — "lists the last 50 records, and says there may be older ones, where more are kept and no --limit is given" now holds the whole line "There may be older ones: --limit <n> lists more."; the lines at the cap are built from `MOST_LISTED`
- R-282 `packages/core/src/forward/send.test.ts` — "lists its record as refused for good, with the whole of what a person can do after why no record could be made, where the kept bundle is not a bundle"
- R-287 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/settings/SettingsTest.kt` — "does not take a setting whose default is the reader's key, given, as its own default"; "does not take a setting whose default is the setting of the reader's key, given, as its own default"
- R-289, R-290, R-291 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/Naming.kt` (`namingOf`), `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/SizedRecords.kt` — one pattern for a variable named outside a placeholder, used in SettingsTest and EmptySettingsTest; `mostEventsEndingFor` takes the few files changed by default, and the lists of files are private; no assertion changed

### Added for the tenth code review's findings

- R-296, R-297 `packages/core/src/forward/send.test.ts` — "waits, saying no record could be made and what a person can do, without the path of the checkout or of its state folder, where the key file %s"; "keeps the words of the cause, which the message does not repeat, before what a person can do, where the key file %s", each where the key file holds no key and where it is a folder
- R-294 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/settings/SettingsTest.kt` — "refuses a setting given as the reader's key, where the key holds an escaped placeholder, as written and showing nothing of the key"; "reads a setting holding an escaped placeholder as Spring reads it, the placeholder as text"
- R-295, R-304, R-305 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/WaitingForRoom.kt`, `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/` — one longest wait and one set of waiting states shared by RecordMemoryTest and TwoAtOnceTest; `::eventsEndingFor` at four places; no id of this run in KeptRefusalsTest's comment; no assertion changed
- R-293 `apps/clubhouse-web/src/app/pages.test.ts` — "shows the runs as revoking loaded them anew where more runs asked for before revoking arrive after it"

### Added for the eleventh code review's findings

- R-308, R-310 `packages/core/src/forward/send.test.ts` — "names the state folder "<state folder>" and keeps the words of the cause and the whole of what a person can do, in the answer and the ledger alike, where the key file holds text that is no key"; "names the state folder "<state folder>", never as a place inside the checkout, where the state folder is beside the checkout and named as it is, then "%s""; "writes a path inside the checkout relative to it, where what was said writes the path %s"; "writes a path in a state folder outside the checkout from "<state folder>", where what was said writes the path %s"; "writes the checkout itself as ".", where what was said names it alone, in quotes, before a space and at the end"; "writes a path inside the checkout relative to it, and on one line, in what a person can do, where that names it"; "writes a path inside the checkout relative to it, where what was said is not lilcaddie's and says nothing a person can do"
- R-306 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/access/AccessKeysTest.kt` — "takes a reader's key holding a placeholder that names nothing given as it is written"; "takes an administrator's key holding a placeholder that names nothing given as it is written"; "takes a reader's key holding a placeholder that names a setting given, or an escaped one, as it is written"; "takes an administrator's key holding a placeholder that names a setting given, or an escaped one, as it is written"; "refuses a reader's key that is too short and holds a placeholder that names nothing given, naming its setting and showing none of the key"; "refuses an administrator's key that is too short and holds a placeholder that names nothing given, naming its setting and showing none of the key"
- R-307, R-309 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/settings/SettingsTest.kt` — "reads a setting holding the start of a placeholder that has no end as Spring reads it, as text"; "reads a setting holding the escaped start of a placeholder that has no end as Spring reads it, the escape kept"; "reads a setting holding a placeholder whose name opens a brace that its only end closes as Spring reads it, as text"; "refuses a setting given as the reader's key, where the key holds a placeholder that names nothing given, as written and that it cannot be read, showing nothing of the key"; "refuses a setting given as the reader's key, where the key refers to itself, naming the key's setting and not the setting as referring to itself"
- R-313 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/ManyAtOnceTest.kt`, `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — `::largestRecord` and `::denseRecord`; the tests saying nothing of the key check its other letters too
- R-316 `apps/clubhouse-web/src/app/show_more.test.ts` — "adds nothing once its rows are no longer the ones shown, and leaves adding set and the problem cleared"

### Added for the twelfth code review's findings

- R-320, R-321, R-325, R-326 `packages/core/src/forward/send.test.ts` — "waits, saying no record could be made and what a person can do, without the path of the checkout or of its state folder, where the key file %s" (now the whole answer and the ledger's reason); "leaves a path in a folder beside the checkout as written, where that folder is not its state folder and is named as the checkout is, then "%s""; "writes a path inside the checkout relative to it, where the checkout is in a folder whose name holds brackets, a plus and a dollar, and what was said writes the path %s"; "writes a path in a state folder outside the checkout from "<state folder>", where the state folder is in a folder whose name holds brackets, a plus and a dollar, and what was said writes the path %s"; "writes the checkout itself as "." and its state folder as "<state folder>", in what was said and in what a person can do, where either is followed by "%s", then a space or the end"; "writes a path inside the checkout relative to it, where the checkout is given with a separator at its end"; "writes a path in a state folder outside the checkout from "<state folder>", where the state folder is given with a separator at its end"
- R-322, R-324 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/access/AccessKeysTest.kt` — "takes a reader's key given as a system property shaped as its variable's placeholder with a default as it is written, not as the default"; "takes an administrator's key given as an argument shaped as its variable's placeholder with a default as it is written, not as the default"; "takes a reader's key given as a system property shaped as its variable's placeholder with a default, then another placeholder, as it is written"; "refuses a reader's key given as an argument as its variable's placeholder without a default as too short, though the variable is given"; "takes the reader's key from its variable where the setting is given as a system property exactly as the settings file's own placeholder"; "takes a reader's key that the settings file gives as its variable's placeholder with a default as it is written, not as the default"; "takes the reader's key given as the setting, as an argument or a system property, over the one given as its variable"
- R-323 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/settings/SettingsTest.kt` — "refuses a setting that refers to itself by its own setting name as referring to itself, as it refuses one that does so by its variable"

### Added for the thirteenth code review's findings

- R-333, R-338, R-339, R-340, R-341 `packages/core/src/forward/send.test.ts` — "writes the checkout itself as ".", where what was said names it in quotes, followed only by a separator"; "writes the checkout itself as "." and its state folder as "<state folder>", in what was said and in what a person can do, where either is written %s, then a space or the end"; "leaves as written a path that only ends with the path of the checkout or of its state folder, where it is %s"; "writes the state folder "<state folder>" and leaves as written a word before a colon, where the state folder is at the root of drive %s and the word ends in its letter"; "leaves as written a word before a colon, where the checkout is at the root of drive C and the word ends in its letter"; "writes a path inside the checkout relative to it, where the checkout is given with a run of separators at its end"; "writes a path in a state folder outside the checkout from "<state folder>", where the state folder is given with a run of separators at its end"; "writes the checkout itself as ".", where what was said names it followed by a full stop and then %s"; "writes a path inside the checkout relative to it, where the checkout is in a folder whose name holds a dot and braces"; "leaves a path as written in a folder named as the checkout's folder is but for a letter in place of its dot, where that name holds a dot and braces"
- R-334 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/settings/SettingsTest.kt` — "refuses a setting given as an argument as a placeholder of its own setting name as referring to itself"
- R-335, R-336, R-337 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/access/AccessKeysTest.kt` — "refuses a key that only the settings file's own placeholder gives, its variable not given, as not set"; "takes the reader's key from its variable where the setting is given empty as an argument"; "takes keys with a space at their end with the space, refusing them without it"; `ANOTHER_READER` defined once in `testing/ServerTest.kt`; `keysGiven` built with `givenInPlaces`

### Added for the fourteenth code review's findings

- R-345 `packages/core/src/forward/send.test.ts` — "writes the checkout itself as ".", where the checkout is given with a run of separators at its end and what was said names it alone, %s"; "writes a state folder outside the checkout as "<state folder>", where the state folder is given with a run of separators at its end and what was said names it alone, %s"; "writes the checkout itself as ".", where what was said names it in quotes, followed only by a run of separators"; "writes a path inside the checkout relative to it, where what was said writes the path straight after "%s""; "writes a path inside the checkout relative to it, and the checkout itself as ".", where what was said writes them in curly quotes"; "leaves as written the letter of a drive before a colon, standing alone, where the state folder is at the root of that drive"
- R-346 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/Messages.kt` — `messagesOf`, used by `AccessKeysTest`, `SettingsTest`, `EmptySettingsTest`, `SchemaTest` and `UploadTimeoutTest` in place of their six copies
- R-348, R-350 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/access/AccessKeysTest.kt` — "takes keys with a space at their end given as the settings themselves with the space, refusing them without it"; `keysGiven` without the default argument
- R-349 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/ServerTest.kt` — the test keys built from `MADE_FOR_A_TEST`

### Added for the fifteenth code review's findings

- R-353 `packages/core/src/forward/send.test.ts` — "writes a path in the state folder from "<state folder>", where the checkout is given as the root of drive C with a separator more at its end and the state folder is a folder at that root"
- R-354 `packages/core/src/forward/send.test.ts` — the rows "in double quotes", "in curly double quotes" and "in backticks" of "writes the checkout itself as ".", where the checkout is given with a run of separators at its end and what was said names it alone, %s" and "writes a state folder outside the checkout as "<state folder>", where the state folder is given with a run of separators at its end and what was said names it alone, %s"
- R-355, R-358 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/settings/SettingsTest.kt`, `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/ServerTest.kt` — the leak check matches on `MADE_FOR_A_TEST`, whose comment names the keys declared beside it

## Integration

68 tests. Those of the server run the whole application over a real PostgreSQL
in a container, so they need Docker. Those of the checkout use a real store and
a stand-in for the server on this machine.

Linking and sending, at the checkout:

- AC-3, AC-6 `packages/core/src/forward/send.test.ts`: "sends the public key, signed for this server and this code"; "never sends the private key"; "is refused for another server than the repository names"
- AC-4 `packages/core/src/forward/send.test.ts`: "signs nothing for %s"
- AC-5 `packages/core/src/forward/send.test.ts`: "is refused to an agent, and nothing is sent"
- AC-17 `packages/core/src/forward/send.test.ts`: "happens when a run ends, without being asked"; "happens when a person aborts a run and sends what waits"
- AC-17 `packages/viewer/src/act.test.ts`: "sends the record of a run it ended to the server it is linked to"
- AC-27 `packages/core/src/forward/send.test.ts`: "proves in its headers which checkout sends which body"
- AC-11 `packages/core/src/forward/send.test.ts`: "waits while no person agreed to the file that names the server"
- AC-9 `packages/core/src/forward/send.test.ts`: "never happens where no level was chosen"
- AC-12 `packages/core/src/forward/send.test.ts`: "never happens where the level is none of the three"
- AC-18 `packages/core/src/forward/send.test.ts`: "sends a run that is still going as it stands, when asked"
- AC-15 `packages/core/src/forward/send.test.ts`: "sends exactly what the preview shows, and the preview sends nothing"
- AC-16 `packages/core/src/forward/send.test.ts`: "is listed with its run, level, time, size and answer"
- AC-19, AC-20 `packages/core/src/forward/send.test.ts`: "leaves it waiting and the run completed: %s"
- AC-19, AC-23 `packages/core/src/forward/send.test.ts`: "is given up on after 5 seconds"
- AC-20 `packages/core/src/forward/send.test.ts`: "gets a waiting record at the next attempt"; "does not get a record it refused for good again"; "is asked first for the record tried least often"
- AC-22 `packages/core/src/forward/send.test.ts`: "gets one copy when two processes send at once"

The commands, `apps/cli/src/cli_clubhouse.test.ts`:

- AC-10: "keeps the level, and says to run trust next"
- AC-12: "names the three levels for a word that is none of them"
- AC-11: "is refused where no person is at the terminal"
- AC-5: "says a person must do it where none is at the terminal"
- AC-13, AC-15: "prints the content that would leave at the level chosen"
- AC-21: "are counted on the status"; "say on the status that the repository names another server"
- AC-16: 'are listed by "clubhouse sent" with their run, level and attempts'

The server:

- AC-1, AC-3 `checkout/LinkingTest.kt`: "lists a checkout linked with a valid code under its repository"; "accepts a code 15 minutes old"; "gives a key it knows the same checkout for a fresh code"
- AC-4 `checkout/LinkingTest.kt`: "refuses a code used before, linking nothing"; "refuses an unknown code, linking nothing"; "refuses a code older than 15 minutes, linking nothing"; "refuses a link signed for another server, leaving the code unused"
- AC-2 `checkout/LinkingTest.kt`: "refuses a link code to a caller who is not the administrator"
- AC-7 `checkout/LinkingTest.kt`: "refuses the records of a revoked checkout, keeping none"
- AC-8 `checkout/LinkingTest.kt`: "refuses to revoke for a caller who is not the administrator, leaving the checkout linked"
- AC-24, AC-25 `record/ReceivingTest.kt`: "marks a record by its level"
- AC-22 `record/ReceivingTest.kt`: "holds a record received 10 times once"
- AC-26, AC-32, AC-40 `record/ReceivingTest.kt`: "refuses a changed event by its number and keeps the time and reason without the content"
- AC-26 `record/ReceivingTest.kt`: "names the event changed on the way, though the body is not the one signed"
- AC-27 `record/ReceivingTest.kt`: "refuses a body that is not the one signed where every event agrees"; "refuses a sender that is not linked, a signature that is not its own and no signature"; "refuses a record sealed by another checkout than its sender"; "refuses a message for another server with a code of its own"; "takes a message whose time is at most 5 minutes off"
- AC-22, AC-24 `record/ReceivingTest.kt`: "shows the level sent last, also where that record was received before"
- AC-32 `record/ReceivingTest.kt`: "keeps the latest 100 refusals of a checkout"
- AC-28, AC-29 `record/ReceivingTest.kt`: "refuses what is no record with 400 and what is over 32 MiB with 413, keeping neither"
- AC-31 `record/ReceivingTest.kt`: "refuses the 61st record in a minute, from that checkout only"
- AC-30 `record/ReceivingTest.kt`: "takes a later record that continues the one it holds"; "refuses a later record that does not continue the one it holds, and keeps that one"; "refuses a shorter record than the one it holds, and keeps that one"; "keeps the later record where an older one is received again"; "keeps the runs of two checkouts apart though their ids are the same"
- AC-34 `record/LookingTest.kt`: "lists a checkout with the level it last sent and when"
- AC-35 `record/LookingTest.kt`: "lists a checkout's runs with state, mark and time received"; "lists 100 runs to a page and the 101st on the next"
- AC-36 `record/LookingTest.kt`: "shows a run's phases with the result of each check"
- AC-38 `record/LookingTest.kt`: "checks a held record again from what is stored"
- AC-39 `record/LookingTest.kt`: "says not verified of a held record that no longer agrees, in place of its mark"
- AC-44 `record/LookingTest.kt`: "lists 100 checkouts with 1,000 runs within 2 seconds"
- AC-42 `access/AccessTest.kt`: "refuses every list and record to a caller who did not sign in, showing nothing held"; "refuses a key that is neither, and writes no key to the log"; "refuses a change asked for without the page's own token"
- AC-41 `access/AccessTest.kt`: "lets no page run script that is not the server's own"
- AC-42 `access/SessionCookieTest.kt`: "keeps the session in a cookie script cannot read and no other site can send"
- AC-46 `install/SchemaTest.kt`: "refuses to serve where the storage was not prepared, changing nothing"; "prepares the storage where it is started to migrate, and serves after it"

Where the criterion and the architecture differ: AC-4 refuses a code "older than
15 minutes", and `architecture.md` accepts one "younger than 15 minutes". The
test follows the criterion, so a code of exactly 15 minutes is accepted.

### Added for the code review's findings

- R-1, R-9 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/KeptRefusalsTest.kt` — "keeps a refusal for a wrong time among the checkout's refusals, with the reason it answered"; "keeps a refusal for another server's address among the checkout's refusals, with the reason it answered"; "refuses a message signed more than 5 minutes from the server's time with the code wrong-time"
- R-2, R-3, R-9 `record/LimitsTest.kt` — "keeps no refusal for the records put off by the limit of 60 a minute"; "answers 429 to an address over its limit before looking up who sends, a linked checkout included"; "answers 429, not the refusal of a sender that is not linked, once its address sent 60 in a minute"; "puts a record off with 503 while the memory for records is spent, keeping no refusal"
- R-4, R-9 `record/UploadIdleTest.kt` — "ends an upload that stopped for longer than the idle limit, answering no success and keeping nothing"
- R-4, R-9 `record/UploadsTest.kt` — "takes at most two records of one checkout at once, while it still takes another checkout's"; "puts off with 503 an upload that takes longer than the longest upload, keeping nothing"; "refuses a body sent in chunks that is longer than its sender signed, keeping the refusal"; "refuses a record whose checkout is revoked while it arrives, keeping nothing"
- R-5 `record/StoredBodiesTest.kt` — "holds one body of a run sent three times, each continuing the last, and it is the latest"
- R-9 `record/LookingTest.kt` — "lists 100 checkouts to a page and the 101st on the next"
- R-9, R-19 `access/AccessTest.kt` — "ends the session on signing out, after which a list is refused to it"; "refuses a sign-in it cannot read with a reason, in the shape every other route refuses with"
- R-9 `checkout/LinkingTest.kt` — "creates no code for a caller who is not the administrator"
- R-10 `packages/core/src/forward/send.test.ts` — "writes one deferral for a record it was not reached for three times"; "writes a second deferral once the record waits for another reason"
- R-11 `send.test.ts` — "is asked of the engine, which holds sending for as long as it names a problem"
- R-12 `send.test.ts` — "goes at the level it was queued at, where a higher one was chosen after"
- R-36 `send.test.ts` — "warns, naming the file and the three levels, when a run ends under a level that is none of them"
- R-37 `send.test.ts` — "leaves it refused, saying it had no valid mark: %s", which now holds the case "answers nonsense", moved from "leaves it waiting and the run completed: %s" with its input unchanged
- R-15 `apps/clubhouse-web/src/app/app.test.ts` — "can be used by keyboard, the sign out button with the page"; `pages.test.ts` — "can be used by keyboard: the sign-in page"; "can be used by keyboard: the revoke confirmation"

### Added for the second code review's findings

- R-45 `packages/harness/src/sandbox_agreement.test.ts` — "sends the record of a run that ends in %s, the agreement mounted read-only"; "holds the record of a run that ends in %s"; "holds the record of a run that ends in %s, whatever an agent there writes or sets"; each for a person's command and an agent's session
- R-46, R-54, R-56 `packages/core/src/forward/send.test.ts` — "goes at the level chosen now, without the goal, where a lower one was chosen after it was queued"; "goes at full with the goal, where full was chosen when it was queued and still is"; "writes one deferral for a record tried 10 times while a proxy answers 502 and 503 by turns"; "writes one deferral for a record tried 10 times while the server is not reached and does not answer by turns"; "writes a second deferral where the server was not reached and then answered 503"; "refuses for good, saying it is too large, a run larger than a record may be, and sends nothing"
- R-55 `apps/cli/src/cli_clubhouse.test.ts` — "is sent when the person aborts it"; "is sent when start --force ends it to start another"; "says no record waits, and exits 0, where none waits"; "exits 2, saying so, where a record still waits after it"; "is refused, and nothing is sent, where nobody is at the terminal"; "is refused, and nothing is sent, to an agent at a terminal"
- R-47 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/TrustedProxyTest.kt` — "counts each client a trusted proxy forwards for by itself, so that one over its limit leaves another its own"; "counts a request from an address it does not trust by that address, whatever client it names"
- R-47, R-48 `record/LimitsTest.kt` — "counts requests by the address they come from, not by the client a header names, where no proxy is trusted"; "takes a checkout's record after 60 replays of its header signed 6 minutes ago, keeping one refusal of them"
- R-50 `record/QuotaTest.kt` — "refuses with over-quota a record that would take its checkout past the quota, keeping why and nothing of it"; "takes a run sent again and again under the quota, counting each record for what it adds to the one it replaces"; "counts the bytes of each checkout apart, so that one near its quota leaves another's records taken"
- R-58 `record/NeverFitsTest.kt` — "refuses for good with too-large-for-memory a record that needs more memory than the server can ever give it"
- R-61 `record/UploadIdleTest.kt` — its idle limit corrected from 2 to 5 seconds, the shortest the server now starts with; what it asserts is unchanged

### Added for the third code review's findings

- R-92, R-93, R-97, R-116, R-117 `packages/harness/src/sandbox_agreement.test.ts` — "gives %s an empty folder, mounted read-only, where the host's agreement is read from"; "sends the record of a run that ends in %s, started before the person agreed"; "holds the record of a run that ends in %s, where the person withdrew their agreement after it started"; "holds the record of a run that ends in %s, where what the repository defines changed since the person agreed"; "is given, read-only, the folder any other container of the repository is given"; "leaves no agreement file of its own once the helpers are stopped, and the person's agreement stands"; "is given no agreement file of its own: while %s runs, the host keeps only the repository's"; "starts %s where nobody agreed, giving it an empty folder, read-only, from outside that home"; "refuses %s where the person agreed, naming the folder, and starts nothing". The last visit's six tests read the agreement from the folder now; no case was dropped, and "whatever an agent there writes or sets" also writes into the folder where it is not mounted read-only.
- R-94, R-95, R-96, R-98 `packages/core/src/forward/send.test.ts` — "writes one deferral for each kind of outcome for a record tried 10 times within an hour while the connection is refused and Clubhouse answers 503 by turns"; "writes a deferral again for a record that still waits more than an hour after its last one"; "refuses for good, saying it is too large, a run of 20,001 events, and sends nothing"; "is queued to be sent when its bundle is taken into a checkout that is linked"; "is sent, with all its events, by the next send after its bundle is taken in"; "is not queued where the checkout taking its bundle in is not linked"; "holds sending, naming the file, once the file it leads to raises the level" (runs only where file links can be made)
- R-85 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/ReadingBackTest.kt` — "opens the run of the largest record that is nearly all text at the smallest heap, with its mark"; "checks again the largest record that is nearly all text at the smallest heap, with its mark"; "opens the run of the largest record of the most events at the smallest heap, with its mark"; "checks again the largest record of the most events at the smallest heap, with its mark"
- R-87 `record/TrustedProxyTest.kt` — "counts a client behind two trusted proxies by its own address, not by a first hop it wrote itself"; "reads the hops of two X-Forwarded-For headers as one list, the client counted by its own address"; "passes over a first hop the client wrote that is no address, counting it behind trusted proxies by its own"; "refuses with 400 a request whose trusted proxy names no address as the one it came from"
- R-88 `record/KeptRefusalsTest.kt` — "keeps a wrong-address refusal that comes 30 seconds after a wrong-time one of the same checkout, each with its reason"; "keeps only the first of two wrong-time refusals of one checkout 30 seconds apart"
- R-89 `install/StoredBytesTest.kt` — "counts for each checkout the bytes of the body its runs hold, multi-byte text by its bytes, once migrated to V3"
- R-93 `packages/harness/src/trial.test.ts` — "writes no harness settings into the person's own home" corrected on the fourth visit: the sandbox agreement, like `trusted.json`, is the person's agreement and not a harness setting

### Added for the fourth code review's findings

- R-125, R-128, R-129, R-130, R-131, R-138 `packages/core/src/forward/send.test.ts` — "a run kept on a record of its own" › "is queued when the record of its driving is taken in as proof of the work it was driven for"; "is not queued again when its bundle is taken in again after its record was sent"; "is queued again when a bundle of it that moved on is taken in after its record was sent"; "is sent when a person asks for it by its run, while its record waits". "a run taken in from another checkout" › "is not queued when its bundle is taken in, where this checkout is linked"; "is not sent by the next send after its bundle is taken in"; "is not queued when a person marks work done on its bundle". "the bundle kept to make the record of a run on a record of its own" › "is removed once its record is sent"; "is removed once its record is refused for good"; "is kept while another record of its run waits, after one is refused for good"; "is not left behind where it could not be kept, and nothing is taken in"; "is not left behind where taking it in fails after it would have been kept"; "refuses its record for good, naming no path, where the kept bundle is not there"; "refuses its record for good where the kept bundle is larger than a bundle may be"; "refuses its record for good where the kept bundle is not a bundle"; "leaves its record waiting, and what is in its place, where it cannot be read for a reason other than not being there"; "makes its record at the next send once it can be read again". "a definition folder that became a link to a folder elsewhere after a person agreed" › "holds sending, naming the folder". The third visit's three tests of a run kept on a record of its own now take it in as one, with every check kept.
- R-126, R-127, R-133 `packages/harness/src/sandbox_agreement.test.ts` — "starts %s where the person agreed to a repository with no Clubhouse setting, giving it an empty folder, read-only"; "gives %s, started once the record was %s after the person agreed, no agreement, and holds its run's record"; "sends the record of a run that ends in %s, once the person agrees in the main checkout". One check reads whether the person agreed through `trustProblem` instead of `currentAgreement` (R-132).
- R-125 `apps/cli/src/cli_bundle.test.ts` — "lilcaddie bundle import" › "takes in a run done in another checkout without queueing its record, where the project is linked"
- R-125 `apps/cli/src/sandbox_own_record.test.ts` — "has its record queued to be sent, where the repository is linked"; "has its record queued, where its work is marked done on it"; "has its record queued, where its work could not be marked done on it"
- R-134 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/TwoAtOnceTest.kt` — "opens two runs of the largest records of the most events at once at the smallest heap, each with its mark"; "checks again two runs of the largest records of the most events at once at the smallest heap, each with its mark"
- R-137 `record/SmallestHeapJvm.kt` — one helper forks the JVM at the smallest heap and takes up the rest of the server's part, read from the server's own share; `CheckInHeap.kt`, `RepeatCheckInHeap.kt`, `CheckingHeapTest.kt` and `RepeatCheckHeapTest.kt` use it, with their checks unchanged
- R-136 `install/EmptySettingsTest.kt` — "prepares the storage where the optional settings are given empty"; "serves with the defaults where the optional settings are given empty"; "refuses to start with a quota that is no size, naming the setting, what was given and what it expects"
- R-135 `install/OutsideNetworkTest.kt` — "gives the outside network the subnet and gateway set for it"; "gives the outside network the subnet and gateway it has always had where neither is set". `install/InstallTest.kt` gives its project a subnet of its own and checks its network has it.
- R-157 `record/UntrustedForwardingTest.kt` — "counts a caller it does not trust by its own address over the port, whatever client it names"; "takes a request over plain HTTP as plain, though a caller it does not trust says it was forwarded from HTTPS"

### Added for the fifth code review's findings

- R-161 `packages/harness/src/sandbox_agreement.test.ts` — "two checkouts of one repository that define different things, each agreed to on the host" › "sends the record of a run that ends in %s of each, where the person agreed to the %s first"; "…, only one agreed to on the host" › "holds the record of a run that ends in %s only in the checkout not agreed to, where the person agreed to the %s"
- R-163 `apps/cli/src/sandbox_own_record.test.ts` — "says, of a run noted %s, that its record waits to be sent at the next send, or with `lilcaddie clubhouse send`, where the repository is linked"; "says nothing of sending a run noted %s, where the repository is not linked"
- R-163, R-164, R-176, R-179, R-180, R-181 `packages/core/src/forward/send.test.ts` — "is refused a preview with the hint that it is kept only as the bundle it was taken in from"; "has its record refused for good, saying it is kept only as the bundle it was taken in from, and sends nothing"; "refuses %s, where its record was %s, saying so and that its bundle is to be taken in again"; "is queued again when its bundle is taken in again after its record was refused for good"; "is sent by the next send once its bundle is taken in again after its record was refused for good"; "is not queued again when the same bundle is taken in again"; "is sent once by the next send after the same bundle was taken in again"; "is sent as the bundle it was queued with, where a bundle of it that moved on is taken in after"; "is refused, with a hint, for a run this checkout neither holds nor keeps a bundle of"
- R-185 `packages/core/src/project/trust.test.ts` — "a Clubhouse setting that cannot be examined for a reason other than not being there" › "is refused as a store failure, naming the file, with a hint, where the host gives its sandbox containers the agreement" (off Windows only: a file that cannot be examined could not be made here)
- R-160 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/ManyAtOnceTest.kt` — four and eight of the largest records opened at once, and four and eight uploaded at once, at the smallest heap in a server of its own: every answer 200 with its mark or 503, never 500, and the server answers after
- R-168, R-169 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/LimitsTest.kt` — "puts a record off with 503 while the memory for records is spent, keeping no refusal" now waits for a share another thread holds, answered 503 after the two-second wait; `record/TwoAtOnceTest.kt` holds its sliver as a read
- R-170 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/ImageTagTest.kt` — the compose file gives the server's images the tag set for them, and `clubhouse-api:local` where none is set; `install/InstallTest.kt` builds and runs its own tag and leaves `clubhouse-api:local` as it was
- R-171 `packages/harness/src/clubhouse_image.test.ts` — the image's list of files and the server's test inputs in `turbo.json` name the same files
- R-172, R-195, R-196, R-197 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — a quota and a longest upload that refer to themselves are refused naming the setting, with no StackOverflowError; an empty `CLUBHOUSE_ADDRESS` gives the default address; an empty `CLUBHOUSE_PAGE` serves the page from the default folder; a refused setting names the variable a person sets and the value as given (`lots`, `-1MB`, `1s`); empty settings given in a started server's environment take their defaults
- R-200, R-202: the server's test comments name no review id; the smallest-heap test settings have a file of their own, `record/SmallestHeap.kt`
- R-203: that a proxy behind the supplied compose file arrives from the outside network's gateway, the address the README says to trust, is checked by hand, not by a test: the fifth code review did so on 16 December 2026, with a project of its own on 172.30.55.0/24, and a request from the host arrived from 172.30.55.1

### Added for the sixth code review's findings

- R-204 `packages/harness/src/sandbox_agreement.test.ts` — the stand-in server keeps a connection two minutes, so the second container's send does not meet one it closed; thirty copies at once all passed
- R-207 `packages/harness/src/sandbox_agreement.test.ts` — a container of one worktree of a bare repository sends once a person agrees in the other
- R-225 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/ManyAtOnceTest.kt` — at the image's heap of 1 GiB: two opens of the largest record at once, each with its mark; four and eight at once, and four opens with four uploads, at least three marked and the rest put off; an open, and two, while the largest record is sent slowly, each with its mark and the upload kept
- R-226 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/LimitsTest.kt` — "puts a record off with 503 …" waits four seconds before putting off; `TwoAtOnceTest` keeps both of two at once served
- R-229 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/SizedRecords.kt` (`largestRecord`), `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/StoredRuns.kt` (`migrate`, `migrated`, `linkedIn`, `holdingRun`), `ServerJvm.refused` — written once, used by every class that needed them; no assertion changed
- R-230 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — a server given a quota as the reader's key refuses to start, its whole log naming the variable and not holding the key; one given a placeholder naming nothing names the setting
- R-231 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — an empty database address goes to the default address; an empty database user prepares the storage as the default user

### Added for the seventh code review's findings

- R-249 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/ManyAtOnceTest.kt` — "takes two records as dense as lilcaddie's own read at once at the image's heap of 1 GiB while the room is nearly full, each with its mark, within the server's wait and two checks"
- R-250 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/ManyAtOnceTest.kt` — the four tests at 1 GiB named "at once" also hold that the first answers served came within 1.5 times the first one's time
- R-251 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/ServerJvm.kt` — the server starts on port 0 and is reached on the port it reports, its process checked alive while it is waited for
- R-254 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — "refuses to start with trusted proxies given as the reader's key, naming the setting and saying nothing of the key"; "serves without its page where CLUBHOUSE_PAGE is given as the reader's key, saying nothing of the key"
- R-255, R-256 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — "prepares the storage as the user given in CLUBHOUSE_DATABASE_USER, where it is not the one it has by default"; the empty-address test reads the address the server resolves, needing no port free
- R-258 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/SendHeaders.kt` (`sendHeaders`), `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/SizedRecords.kt` (`denseEventsEndingFor`, `denseRecord`) — the signed message of a send is built once; no assertion changed

### Added for the eighth code review's findings

- R-263, R-264 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — "warns that there is no built page in the folder it has where CLUBHOUSE_PAGE is not given, naming that folder"; "warns that there is no built page in CLUBHOUSE_PAGE as written, where it is given as the reader's key"; "refuses to start with CLUBHOUSE_PAGE given as a reader's key that is no path, naming the setting and saying nothing of the key"
- R-265 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/ManyAtOnceTest.kt` — the server's wait is the main code's own

### Added for the ninth code review's findings

- R-287 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — "warns that there is no built page in the page's setting as written, where its default is the reader's key, saying nothing of the key"; "warns that there is no built page in the page's setting as written, where its default is the setting of the reader's key, saying nothing of the key"

### Added for the tenth code review's findings

- R-294 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — "refuses to start with a quota given as a reader's key holding an escaped placeholder, naming the setting as written and saying nothing of the key"; "serves the page from the folder CLUBHOUSE_PAGE names, where it holds an escaped placeholder, as Spring reads it"

### Added for the eleventh code review's findings

- R-306 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — "signs the reader in with a key holding a placeholder that names nothing given, as the key is written, saying nothing of the key"; "signs the reader in with a key holding a placeholder that names a setting given, as the key is written"; "signs the reader in with a key holding an escaped placeholder, as the key is written"

### Added for the twelfth code review's findings

- R-322, R-324 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/install/EmptySettingsTest.kt` — "signs the reader in with a key given as an argument shaped as its variable's placeholder with a default, as the key is written, not as the default"; "signs the reader in with the key given as its setting, not the one given as its variable, where both are given"

### Added for the thirteenth code review's findings

None added: the findings of this visit are held at the unit level.

### Added for the fourteenth code review's findings

None added: the findings of this visit are held at the unit level.

### Added for the fifteenth code review's findings

None added: the findings of this visit are held at the unit level.

## End to end

- AC-46 `install/InstallTest.kt`: "serves the page, its storage prepared, once the supplied containers are started". It builds the image and starts the containers as an administrator would, then checks that each request for the page gets a nonce of its own.
