# Clubhouse with enlarged text, and a test that cannot hang — specification

## Summary

A person who reads the Clubhouse page with the text at 200% can read every word and use every control: the "Check again" label stays inside its button, headings break only between words, and the page never slides sideways. The test that sends lilcaddie's records to a running server now fails within its stated limit when the program it starts stops answering, and leaves nothing running behind it.

Words used here are those of the earlier Clubhouse specifications: **checkout**, **run**, **record**, **running server**. The **screens** are the sign-in screen, the list of checkouts (with checkouts, and with none), a checkout's page with its runs table, and a run's page. The **widths** are 320, 375, 768, 1024 and 1280 CSS pixels. **Text at 200%** means the browser's default text size doubled, so the page's root text is 32 pixels. **The script** is the program the running-server test of lilcaddie's records starts, and **the time limit** is its stated limit of 60 seconds.

## Acceptance criteria

- **AC-1** WHEN a run's page is shown with the text at 200%, at any of the widths, THE SYSTEM SHALL show the whole "Check again" label inside the button's outline.
- **AC-2** WHEN a run's page is shown at the default text size, at any of the widths, THE SYSTEM SHALL show the "Check again" label on one line inside the button's outline.
- **AC-3** WHEN any screen is shown with the text at 200%, 320 pixels wide, THE SYSTEM SHALL break the site's name only between words.
- **AC-4** WHEN any screen is shown with the text at 200%, 320 pixels wide, THE SYSTEM SHALL break each heading only between words, wherever each of its words fits on a line.
- **AC-5** IF a heading holds a single word wider than its line, such as a checkout's or a run's identifier, THEN THE SYSTEM SHALL break that word so the heading stays inside the window.
- **AC-6** WHEN any screen is shown with the text at 200%, at any of the widths, THE SYSTEM SHALL keep the page as wide as the window, with no sideways scrolling of the page.
- **AC-7** WHEN a checkout's runs table is wider than the space it has THE SYSTEM SHALL let the table scroll sideways within its own area.
- **AC-8** WHEN a checkout's runs table scrolls within its own area THE SYSTEM SHALL let a keyboard user reach every column of it.
- **AC-9** WHEN any screen is shown at the default text size or with the text at 200%, at any of the widths, THE SYSTEM SHALL hold every line of running text to at most 75 characters, as before.
- **AC-10** WHEN a run's page is shown at the default text size, at any of the widths, THE SYSTEM SHALL show the "Check again" button at the height it had before this change.
- **AC-11** IF the script stays running with its output open THEN THE SYSTEM SHALL fail the test no later than 65 seconds after the script started: the time limit, plus at most 5 seconds for stopping it.
- **AC-12** IF the test fails because the script passed the time limit THEN THE SYSTEM SHALL say in the failure that the script took more than 60 seconds, followed by what it had printed by then.
- **AC-13** IF the script passes the time limit THEN THE SYSTEM SHALL leave no process of the script running once the test has ended.
- **AC-14** IF the script prints more than 1 MiB THEN THE SYSTEM SHALL keep only its first 1 MiB of what it printed.
- **AC-15** IF the script prints more than 1 MiB without ending THEN THE SYSTEM SHALL fail the test no later than 65 seconds after the script started.
- **AC-16** WHEN the script ends within the time limit THE SYSTEM SHALL judge the test on its exit code and what it printed, exactly as before: a running server reaches the same answer as lilcaddie for a record of each kind.
- **AC-17** WHEN any screen is shown with the text at 200%, at any of the widths, THE SYSTEM SHALL show the whole label of every button inside the button: "Sign in", "Sign out", "Make a link code", "Revoke", "Yes, revoke" and "Check again".
- **AC-18** WHEN any screen is shown at the default text size, at any of the widths, THE SYSTEM SHALL show every button at the height it had before this change.

## Non-goals

- Any new screen, control or behaviour on the Clubhouse page.
- Company-account sign-in (F-3), and every later feature of Clubhouse.
- The other Low findings of the previous run, SEC-1 and A11Y-1.
- A change to the layout at the default text size beyond what keeps AC-1 to AC-8 true.
- A change to the time limit, to the 1 MiB of output kept, or to what the running-server test checks.
- Text sizes above 200%, and widths below 320 pixels.

## Assumptions

- AC-17 and AC-18 were added after the accessibility check found that the filled buttons keep a fixed height at 200% text (A11Y-2 of accessibility.md). The owner chose on 2026-12-18 to take them into this run (decision d_mxt3eqekbef65b).
- The widths are those the previous run's verification checked, from 320 to 1280; 1920 is left out because nothing at 200% was found to fail there.
- "As before" in AC-9 and AC-10 means as shown by the previous run's verification of clubhouse-audit-gaps, measured again on this change.
- Five seconds is enough to stop a program and collect what it printed; the test's limit is otherwise unchanged.
- The previous run's screenshots of the screens' states (with content, empty, after an error) cover every state a heading or the "Check again" button is shown in.

## Open questions

None.
