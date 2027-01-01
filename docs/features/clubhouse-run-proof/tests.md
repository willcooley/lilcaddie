# Fuller proof on the page of a run — tests

`A/` is `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/` and `W/` is `apps/clubhouse-web/src/app/`.

## Unit

The page against a stand-in for the server's answer. All fail now because the page has no such part, or knows no advisory check.

- AC-1, AC-2, AC-3 `W/run_acts.test.ts` — "shows an approval with its phase, when it was given and by whom"
- AC-4, AC-5, AC-9 `W/run_acts.test.ts` — "shows a waiver with its check, its phase and how it stands", for each of the four standings
- AC-6 `W/run_acts.test.ts` — "shows who settled a waiver and when, each time"
- AC-7, AC-9 `W/run_acts.test.ts` — "shows a break-glass with the time until which it held"
- AC-8 `W/run_acts.test.ts` — "shows that a change to protected files was let through, with the files"
- AC-10 `W/run_acts.test.ts` — "lists the acts in the order the server gives them, as a list with its number"
- AC-11 `W/run_acts.test.ts` — "shows the note or reason as text its writer wrote, never as markup"
- AC-12 `W/run_acts.test.ts` — "says that the words people wrote were not sent, at the level results"; "does not say so at the level full, nor where there is no act"
- AC-13, AC-14 `W/run_acts.test.ts` — "says that the record holds none, and that standing waivers are not in it"; AC-14 with acts too, in the test before it
- AC-15 `W/run_acts.test.ts` — "says that it is not known, and not that there was nothing", for a record that cannot be read and for an older server
- AC-16 `W/run_acts.test.ts` — "shows what is left of an act of which the record tells nothing but its kind"
- AC-17, AC-18 `W/run_acts.test.ts` — "says how many acts the record holds where only the latest are shown"
- AC-19 `W/run_acts.test.ts` — "says of a text that was cut that only its beginning is shown"
- AC-20 `W/run_acts.test.ts` — "says how many paths there are beyond those shown"
- All of the part, by axe, `W/run_acts.test.ts` — "can be read by a screen reader: no rule of axe is broken"
- AC-21, AC-22 `W/run_page.test.ts` — "says of an advisory check that it only advises, passed or not"
- AC-23, AC-24, AC-26, AC-27 `W/run_page.test.ts` — "shows a phase as …, and counts its checks", four cases
- AC-25 `W/run_parts.test.tsx` — "says in words that a phase …", two cases more. The one of a required check that failed beside advice that passed passes already: it holds AC-24 while AC-23 is built.
- Where the part stands: `W/run_page.test.ts` — "states the outcome, then the goal, then what people let through, then the phases, then the details", which had no such part before

## Integration

The server with its database: a sealed record goes in by the route a checkout uses, and the answer for one run is read. They are here and not under Unit because a Kotlin test that names a function which does not exist stops every other test of the server from compiling.

- AC-1, AC-2, AC-3, AC-11 `A/record/RunActsTest.kt` — "gives an approval with its phase, when, who by the name the record gives, and its note"
- AC-3, AC-12 `A/record/RunActsTest.kt` — "names whoever the event names where the record holds no other name, and gives no text at the level results"
- AC-4, AC-5, AC-9, AC-11 `A/record/RunActsTest.kt` — "gives a waiver nobody settled as waiting, with its check, its phase and what was written of it"
- AC-5, AC-6 `A/record/RunActsTest.kt` — "gives a waiver a person settled with how it stands, who settled it and when"; "gives a waiver confirmed and then revoked as revoked, with both"; "settles only the waiver that is named, and no other for one it does not hold"; "gives one settling of each kind where a record repeats it, the later one"
- AC-7, AC-9, AC-11 `A/record/RunActsTest.kt` — "gives a break-glass with the time until which it held, its phase, its reason and its paths"
- AC-8, AC-9 `A/record/RunActsTest.kt` — "gives a protected change let through, with its phase and the files the record names"
- AC-9 `A/record/RunActsTest.kt` — "names the phase the run was in at each act, and none before the first"
- AC-10 `A/record/RunActsTest.kt` — "gives acts in the order the record holds them"
- AC-13 `A/record/RunActsTest.kt` — "gives an empty list where the record holds no act"
- AC-15 `A/record/RunActsTest.kt` — "gives no list at all where the record can no longer be read"
- AC-16 `A/record/RunActsTest.kt` — "leaves out what an act lacks or holds in another kind, and gives the rest of the run"; "counts only what is a path among the paths of a break-glass"
- AC-17, AC-18 `A/record/RunActsTest.kt` — "gives the latest 200 acts and says how many there are", at 200 and at 201
- AC-19 `A/record/RunActsTest.kt` — "cuts a text of an act at 2,000 characters and says so", at 2,000 and at 2,001; "never splits a character in two where it cuts"
- AC-20 `A/record/RunActsTest.kt` — "gives the first 20 paths of a break-glass and how many it names", at 20 and at 21
- The size of an answer: `A/record/RunActsTest.kt` — "shortens a name or a path of more than 300 characters, ending it in an ellipsis"
- AC-21, AC-22, AC-27 `A/record/RunActsTest.kt` — "says of each check whether it is required, which it is unless the record says that it is not"
- AC-28, AC-29 `A/checkout/SeeingTest.kt` — "gives what people did in a run to a member of its project, and to another member the words for a run that does not exist"

Tests that were there and changed: `A/record/LookingTest.kt` expects `required` beside each check. `A/record/RunViewTest.kt` compares names and results as before, no longer by making the view's own classes, which gain a field.

## End to end

None: the page and the server are each proved against the same answer, and the verification phase shows them together in a browser.

## Corrected on a second visit

"gives what people did in a run to a member of its project …" in `A/checkout/SeeingTest.kt` called a completed run active, so the server refused its record and the test could not pass whatever the code did. It now names the state its events give. What it asserts is unchanged.

## After the code review

- R-1, AC-13 `W/run_acts.test.ts` — "says that the record holds none, and that standing waivers are not in it" expects "no approval of a phase", since a record may hold a person's approval of a decision
- R-2, AC-12 `W/run_acts.test.ts` — "says that the words people wrote were not sent, at the level results" expects the files to be named too
- R-3, AC-19 `W/run_acts.test.ts` — "says so of a text of the finding too"
- R-3 `W/run_acts.test.ts` — "shows no list of files for an act that names none"
