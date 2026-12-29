# Fuller proof on the page of a run — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-28 and AC-29 are met by the route as it is, which judges the caller before it reads anything; a test holds the acts to it. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. No conflicts.
- research.md against investigation.md: OPT-1 fits, as the phases of the same page are such a list. No conflicts.
- Unknowns carried forward: how an approval looks in records of older versions. Each field is read by itself, so none blocks a criterion.
- Names: act, waiver, standing waiver, break-glass, required and advisory are used as spec.md uses them. The page heads the part "Approvals and exceptions", since a waiver is recorded by an agent and only settled by a person.
- Findings of the review: R-1 and R-2 have a task below, T-24 and T-25. R-3 is answered by two tests, "says so of a text of the finding too" and "shows no list of files for an act that names none".

## Approach

The server first, as it reads the record; then the page, which shows what the server read. The page can be built at the same time against a stand-in answer, as its tests do, because the answer is fixed in architecture.md.

## Work units

### U-1 What the server reads of a record

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunView.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`, `apps/clubhouse-api/README.md`
Depends on: none

- [x] T-1 [AC-1] [AC-2] [AC-3] [AC-10] Read each approval of a record as an act, with its phase, time and writer, in the record's order (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt`)
- [x] T-2 [AC-4] [AC-5] [AC-6] Read each waiver as an act, with its check, who settled it and how it stands (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt`)
- [x] T-3 [AC-7] [AC-8] Read each break-glass and each protected change let through as an act (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt`)
- [x] T-4 [AC-9] Give a waiver, a break-glass or a change let through the phase the run was in (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt`)
- [x] T-5 [AC-11] [AC-19] Give an act its written texts, each cut at 2,000 characters and marked where it was cut (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt`)
- [x] T-6 [AC-20] Give an act its first 20 paths with the number of all (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt`)
- [x] T-7 [AC-16] Leave out a field that is missing or of another kind (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt`)
- [x] T-8 [AC-17] [AC-18] Give the latest 200 acts with the number of all (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunActs.kt`)
- [x] T-9 [AC-21] [AC-22] [AC-27] Give each check whether it is required, which it is where the record does not say otherwise (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunView.kt`)
- [x] T-10 [AC-13] [AC-15] Hand on the acts of a run, and none at all where its record can no longer be read (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`)
- [x] T-11 [AC-28] [AC-29] Put the acts in the answer for one run, behind the check of the caller that is there (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-12 [AC-1] [AC-15] [AC-28] Say in the server's README what the answer for one run holds (`apps/clubhouse-api/README.md`)

### U-2 What the page shows of it

Files: `apps/clubhouse-web/src/app/clubhouse_api.ts`, `apps/clubhouse-web/src/app/run_parts.tsx`, `apps/clubhouse-web/src/app/run_acts.tsx`, `apps/clubhouse-web/src/app/run_page.tsx`, `apps/clubhouse-web/README.md`
Depends on: U-1

- [x] T-13 [AC-15] [AC-27] Parse the acts and whether a check is required, taking an answer without them as not known and as required (`apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-14 [AC-23] [AC-24] [AC-25] Let `standingOf` go by the required checks alone, for its callers `RunPhases` and `PhaseStop` (`apps/clubhouse-web/src/app/run_parts.tsx`)
- [x] T-15 [AC-1] [AC-2] [AC-3] [AC-7] [AC-8] [AC-9] [AC-10] Show the acts as an ordered list, each with what it was, when, by whom and in which phase (`apps/clubhouse-web/src/app/run_acts.tsx`)
- [x] T-16 [AC-4] [AC-5] [AC-6] Show how each waiver stands with who settled it and when (`apps/clubhouse-web/src/app/run_acts.tsx`)
- [x] T-17 [AC-11] [AC-12] [AC-19] Show the written texts by `WrittenText`, or say that they were not sent (`apps/clubhouse-web/src/app/run_acts.tsx`)
- [x] T-18 [AC-17] [AC-18] [AC-20] Say how many acts or paths there are where not all are shown (`apps/clubhouse-web/src/app/run_acts.tsx`)
- [x] T-19 [AC-13] [AC-14] [AC-15] Say that the record holds none or that it is not known, and that standing waivers are not in a record (`apps/clubhouse-web/src/app/run_acts.tsx`)
- [x] T-20 [AC-1] Put that part on the page of a run, above its phases (`apps/clubhouse-web/src/app/run_page.tsx`)
- [x] T-21 [AC-21] [AC-22] Mark an advisory check in words (`apps/clubhouse-web/src/app/run_page.tsx`)
- [x] T-22 [AC-26] Count the required checks of a phase apart from the advisory ones (`apps/clubhouse-web/src/app/run_page.tsx`)
- [x] T-23 [AC-14] [AC-23] Say in the page's README what the page of a run shows of these (`apps/clubhouse-web/README.md`)
- [x] T-24 [AC-13] Say "no approval of a phase" where there is no act, for R-1 (`apps/clubhouse-web/src/app/run_acts.tsx`)
- [x] T-25 [AC-12] Name the files among what was not sent, for R-2 (`apps/clubhouse-web/src/app/run_acts.tsx`)
