# Clubhouse with enlarged text, and a test that cannot hang

## Problem

The previous run checked the Clubhouse page with the browser's text set to 200%, and three things went wrong there. Its verification and its audit record them as V-1 to V-3. On a run's page, the "Check again" button keeps its height while its label wraps onto two lines, so the words spill over the button's outline (V-1, Important). At 320 pixels wide, the site's name and the page headings break in the middle of a word: "Clubho / use", "Checkout / s" (V-2, Minor). At 768 pixels wide, a checkout's table of runs is wider than the window, so the whole page scrolls sideways by 56 pixels. At 320 the same table scrolls inside its own box (V-3, Minor). The security review of the same run found a fourth gap, SEC-2 (Low). The test that sends lilcaddie's records to a running server waits for its helper program to finish writing its output before its time limit starts. A helper that hung with its output open would stall the test, and the whole build, with nothing to stop it.

## Who it is for

- People who read the Clubhouse page with larger text, because they need it or prefer it. They want every word readable and every control usable without the page sliding sideways.
- People who build and test this repository. They want a test that fails within its stated limit, not a build that waits forever.

## Success looks like

- With the text at 200%, at every width from 320 to 1280, the "Check again" label sits wholly inside its button.
- With the text at 200% and the window 320 wide, the site's name and every heading break only between words. Long identifiers may still break where they must.
- With the text at 200%, at no width from 320 to 1280 does the page itself scroll sideways. A checkout's runs table scrolls within its own area.
- When the helper program the running-server test starts stops answering with its output still open, the test fails within its stated time limit, saying it timed out, and leaves no helper running behind it.
- Everything the earlier runs made true still holds: no line of running text longer than 75 characters, and every check the page passed before.

## Out of scope

- Any new screen, control or behaviour on the Clubhouse page.
- The other Clubhouse feature still to come, company-account sign-in (F-3).
- The two other Low findings the previous run recorded (SEC-1, A11Y-1), and any change to the layout at the normal text size beyond what the three fixes need.
- Changing how long the running-server test may take, or what it checks.
