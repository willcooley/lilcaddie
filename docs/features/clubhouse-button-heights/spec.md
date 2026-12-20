# Clubhouse buttons at their old height, and a hint shown whole — specification

## Summary

At the ordinary text size the outlined buttons on the Clubhouse page go back to the height every other button has. With the text enlarged on a narrow screen, the hint under the Repository field is shown whole, with the button below it starting after the hint ends. Nothing else on the page changes.

"The widths" below are 320, 375, 768, 1024 and 1280 CSS pixels. "Text at 200%" is the browser's own text size set to twice its default, 32 px for 16 px. Every measure is taken in Chrome, of the page as built.

## Acceptance criteria

- **AC-1** WHEN a run's page is shown at the default text size, at any of the widths, THE SYSTEM SHALL show the "Check again" button 40 pixels tall.
- **AC-2** WHEN a checkout's page is shown at the default text size, at any of the widths, THE SYSTEM SHALL show the "Revoke" button 40 pixels tall.
- **AC-3** WHEN any screen is shown at the default text size, at any of the widths, THE SYSTEM SHALL show every other button 40 pixels tall.
- **AC-4** WHEN any screen is shown with the text at 200%, at any of the widths, THE SYSTEM SHALL show the whole label of every button inside that button.
- **AC-5** WHEN any screen is shown at the default text size, at any of the widths, THE SYSTEM SHALL show each button's label on one line.
- **AC-6** WHEN the list of checkouts is shown to an administrator with the text at 200%, at any of the widths, THE SYSTEM SHALL show every line of the hint under the Repository field above the top of the "Make a link code" button.
- **AC-7** WHEN the list of checkouts is shown to an administrator at the default text size, at any of the widths, THE SYSTEM SHALL keep the distance from the bottom of the Repository field to the top of the "Make a link code" button as it was before this change.
- **AC-8** IF the form is refused and its problem is shown under the Repository field, with the text at 200%, at any of the widths, THEN THE SYSTEM SHALL show every line of the hint and of the problem above the top of the "Make a link code" button.
- **AC-9** WHEN any screen is shown, at either text size, at any of the widths, THE SYSTEM SHALL show the page no wider than the window.

## Non-goals

- Room above the site's name in the header at 200% text (A11Y-4 of the last run).
- The table's box being a Tab stop where it does not scroll (A11Y-1).
- A checkout's id breaking after a hyphen in its heading (V-4).
- The two other tests that read a program's output before waiting for it (SEC-2).
- The Key field on the sign-in page, unless the same rule covers it at no cost: it has no hint.
- Any change to what the page says, stores or sends.

## Assumptions

- "As before" in AC-7 means as measured on the page before this change, in the same sitting.
- No criterion reads or changes stored data, or accepts new input, so none names who may act or a largest input.
- AC-8 was reworded during the investigation, keeping its id: the Repository field has no error of its own that replaces its hint. A refusal is shown as a separate line between the field and the button, so that is what AC-8 names.
- The buttons checked are "Sign in", "Sign out", "Make a link code", "Revoke", "Yes, revoke" where it shows, and "Check again".

## Open questions

None.
