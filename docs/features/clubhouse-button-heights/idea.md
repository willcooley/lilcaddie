# Clubhouse buttons at their old height, and a hint shown whole

## Problem

The last run let every button on the Clubhouse page grow with its label, so enlarged text no longer spills out of a button. Its verification found two things left wrong. At the ordinary text size the two outlined buttons, "Check again" and "Revoke", are now 42 pixels tall, where they were 40 before and where every other button still is. And with the text at 200% on a screen 320 pixels wide, the hint under the Repository field takes three lines, but only one line of room is kept for it, so the "Make a link code" button covers its last word, "under". Both were measured in a browser and are written in `docs/features/clubhouse-zoom-timeout/verification.md` (AC-10, AC-18, V-1 and V-3).

## Who it is for

A person reading the Clubhouse page: one at the ordinary text size, who should see buttons of one height as before, and one who has enlarged the text on a narrow screen, who should be able to read every word of a field's hint.

## Success looks like

- At the ordinary text size, "Check again" and "Revoke" are 40 pixels tall, like every other button on the page.
- With the text at 200%, every button still holds its whole label.
- With the text at 200% on a screen 320 pixels wide, every word of the hint under the Repository field can be read, and the button below it starts after the hint ends.
- At the ordinary text size, the hint and the button below it sit where they sat before.

## Out of scope

- The header having no room above the site's name at 200% text (A11Y-4), and the table's box being a Tab stop where it does not scroll (A11Y-1).
- A checkout's id breaking after a hyphen in its heading (V-4).
- The two other tests that still read a program's output before waiting for it (SEC-2).
- Any screen other than the Clubhouse page, and any change to what the page says or does.
