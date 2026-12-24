# Company sign-in: what its audit asked for — specification

## Summary

The projects pages explain a refusal in words about the field, refuse a person already in a project, ask before removing, and tell a screen reader's user what happened. The rule on recording a refused sign-in is stated as it was built. Nothing changes for a member or for a person signing in.

## Acceptance criteria

- **AC-1** IF an administrator gives a project a name that is empty, only spaces, or longer than 100 characters THEN THE SYSTEM SHALL show beside the Name field the line "A name has 1 to 100 characters.", keeping what was typed.
- **AC-2** IF an administrator gives a repository's name that is empty, only spaces, or longer than 200 characters THEN THE SYSTEM SHALL show beside the Repository field the line "A repository's name has 1 to 200 characters.", keeping what was typed.
- **AC-3** IF an administrator gives an email address that is not of the form of an address or is longer than 254 characters THEN THE SYSTEM SHALL show beside the Email address field the line "An email address is text, one @, text, with no space, and at most 254 characters.", keeping what was typed.
- **AC-4** IF an administrator adds to a project a person whose email address the project already names, in any letter case, THEN THE SYSTEM SHALL refuse with status 409 and the reason "This project names this person already. Nothing was changed.", changing nothing.
- **AC-5** WHEN an administrator is refused for a person the project already names THE SYSTEM SHALL show that reason beside the Email address field, keeping what was typed.
- **AC-6** WHEN an administrator presses Remove for a repository or a person THE SYSTEM SHALL ask, in a dialog that names what would be removed, whether to remove it, changing nothing yet.
- **AC-7** WHEN an administrator confirms in that dialog THE SYSTEM SHALL remove what was named.
- **AC-8** WHEN an administrator declines in that dialog, by its Cancel button or the Escape key, THE SYSTEM SHALL close the dialog with nothing removed and keyboard focus on the Remove button that was pressed.
- **AC-9** WHEN the dialog opens THE SYSTEM SHALL put keyboard focus inside it and keep it there until the dialog closes.
- **AC-10** WHEN an administrator makes a project THE SYSTEM SHALL show the line "<name> was made." in a status region of the projects page.
- **AC-11** WHEN "Try again" succeeds on the sign-in page or the projects page THE SYSTEM SHALL put keyboard focus on that page's main heading.
- **AC-12** WHEN a signed-in person makes a request after the server's session limit has passed without one THE SYSTEM SHALL refuse it with status 401.
- **AC-13** WHEN the first answer to a sign-in this server began is refused THE SYSTEM SHALL record when and why, without the answer the identity provider sent.
- **AC-14** IF a return from the identity provider names no sign-in this server holds THEN THE SYSTEM SHALL sign nobody in and record nothing.
- **AC-15** IF a caller who is not an administrator asks to add a person to a project THEN THE SYSTEM SHALL refuse with status 403, changing nothing.

## Non-goals

- A limit on how often anybody may begin or return a sign-in.
- The findings graded Minor or Low in the earlier review, security review, accessibility check and visual review.
- Putting back what was removed.
- Changing what the server answers for a malformed name, repository or address: only what the page shows.

## Assumptions

- AC-13 and AC-14 replace AC-35 of `docs/features/clubhouse-company-sign-in/spec.md` and describe the code as it is; the owner chose this in chat on 2026-12-19.
- The dialog of AC-6 is the page's own component library's dialog, which the page already has.
- AC-12 is about the limit on a session left unused, which a running server can be started with a short value of; the limit of 8 hours on a sign-in's whole age stays shown by tests that move a clock.
- A removal already asked for by request, without the page, is not asked about: the question is the page's.

## Open questions

None.
