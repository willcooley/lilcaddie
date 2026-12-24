# Clubhouse: close the gaps the first audit found — specification

## Summary

The Clubhouse page becomes easier to read: no line of running text is longer than a reader takes in comfortably, and the sentence that says what a mark proves is as large as the text around it. Four promises of the first slice (`docs/features/clubhouse-record-link/spec.md`) that were only held by tests of parts are now shown to hold against a running server, by tests that stay in the suite. And a test of the dashboard that failed once while the machine was busy holds when it is busy.

Words used here are those of the first slice's specification: **record**, **checkout**, **mark**, **link code**, **running server** (the Clubhouse server started as a program, answering over HTTP, with its database).

## Acceptance criteria

- **AC-1** WHEN a Clubhouse page is shown at any width from 320 to 1920 pixels, at the default text size, THE SYSTEM SHALL hold every line of running text to at most 75 characters.
- **AC-2** WHEN a Clubhouse page is shown with the text enlarged to 200% THE SYSTEM SHALL keep every line of running text to at most 75 characters, with no sideways scrolling at 320 pixels.
- **AC-3** WHEN a mark is shown THE SYSTEM SHALL show the sentence beside it at the size of the page's running text, 16 pixels at the default text size.
- **AC-4** IF a caller without the administrator key asks a running server for a link code THEN THE SYSTEM SHALL refuse with status 401.
- **AC-5** IF a caller without the administrator key asks a running server for a link code THEN THE SYSTEM SHALL store no link code.
- **AC-6** WHEN a record signed by a linked checkout and holding exactly 20,000 events reaches a running server THE SYSTEM SHALL take it.
- **AC-7** IF a record signed by a linked checkout holds 20,001 events THEN THE SYSTEM SHALL refuse it at a running server with status 413.
- **AC-8** IF a record of 20,001 events is refused THEN THE SYSTEM SHALL hold no run from it.
- **AC-9** IF a later record of a run held by a running server does not continue the one it holds THEN THE SYSTEM SHALL refuse it with status 409.
- **AC-10** IF a later record of a held run is refused because it does not continue THEN THE SYSTEM SHALL keep the record it held, unchanged.
- **AC-11** WHEN lilcaddie makes and checks a record of each kind the shared examples hold (taken as `verified`, taken as `signed`, refused for a changed event, refused for a broken seal), sealed with a fresh key that is never stored, and that record is sent to a running server, THE SYSTEM SHALL reach the same answer in both: the same mark for a record taken, and a refusal for a record lilcaddie refuses.
- **AC-12** WHEN the dashboard's test "reads a run in a repository on the list, and in no other" runs 20 times in a row while every processor of the machine is kept busy THE SYSTEM SHALL pass it each time.

## Non-goals

- Signing in with a company account, or any other part of F-3 and later.
- The first slice's Medium security findings: a limit on sign-in attempts, a log of sign-ins and links, the checkout's key kept as plain text.
- The first slice's minor visual findings: the ring on a heading that takes focus on arrival, "Sign out" missing when a page's first request fails, "Try again" for an address that holds nothing.
- Any change to what a record holds, to how a mark is decided, or to the limits themselves (32 MiB, 20,000 events, 60 records a minute).

## Assumptions

- "Running text" is prose: paragraphs, the items of a list of steps, the goal shown on a run's page and the sentence beside a mark. It is not a table cell of short values, a heading, a code block, an identifier or a time.
- A character is counted as the page shows it, by line as the browser lays it out.
- "Every processor kept busy" means one busy process for each logical processor the machine reports, for the whole of the 20 runs.
- The shared example records hold public keys only, so a running server, which takes a record only from the checkout that sealed it, cannot be sent them. AC-11 therefore uses records lilcaddie makes during the test, of the same kinds, with a key made for the test and never written down. The owner chose this in chat on 2026-12-17.
- Who may act is unchanged from the first slice: only the administrator key makes link codes (AC-4, AC-5); only a linked checkout's signature makes a record that is checked at all.

## Open questions

None.
