# Clubhouse: signing in with a company account — specification

## Summary

A person signs in to Clubhouse through their organisation's own identity provider, as themselves, where today everyone shares one of two keys. An administrator groups repositories into projects and names each project's people. A signed-in person sees the checkouts and runs of their own projects only; anything else answers as if it were not there.

Words used here: _company sign-in is set_ means the server has been given an identity provider. A _member_ is a signed-in person who is not an administrator. A person's _own projects_ are the projects they are named in. A checkout _belongs to_ a project when its repository is listed in that project.

## Acceptance criteria

Signing in

- **AC-1** WHEN a person who is not signed in opens Clubhouse on a server where company sign-in is set THE SYSTEM SHALL show a control named "Sign in with your company account" in place of the field for a key.
- **AC-2** WHEN that person uses the control THE SYSTEM SHALL send them to the organisation's identity provider.
- **AC-3** WHEN the identity provider returns a person it has signed in THE SYSTEM SHALL show Clubhouse signed in as that person, with their name beside "Sign out".
- **AC-4** IF what comes back from the identity provider cannot be shown to be its own answer to this person's request THEN THE SYSTEM SHALL sign nobody in, showing the sign-in page with a line saying the sign-in could not be completed.
- **AC-5** IF the identity provider's answer carries no email address it has verified THEN THE SYSTEM SHALL sign nobody in, showing the sign-in page with a line saying the account has no verified email address.
- **AC-6** WHEN a signed-in person uses "Sign out" THE SYSTEM SHALL refuse every later request made with that sign-in with status 401.
- **AC-7** WHEN a sign-in is more than 8 hours old THE SYSTEM SHALL refuse requests made with it with status 401.
- **AC-8** IF a reader's key or an administrator's key is offered on a server where company sign-in is set THEN THE SYSTEM SHALL refuse it with status 401, signing nobody in.
- **AC-9** WHEN company sign-in is not set THE SYSTEM SHALL accept the reader's key and the administrator's key as it does today.
- **AC-10** WHEN a person signs in THE SYSTEM SHALL keep of them only the identifier the identity provider gives, their name, their email address and the times of their first and latest sign-in.

Who is an administrator

- **AC-11** WHEN a person signs in whose verified email address is in the server's list of administrators THE SYSTEM SHALL treat them as an administrator.
- **AC-12** WHEN any other person signs in THE SYSTEM SHALL treat them as a member.

Projects

- **AC-13** WHEN an administrator makes a project with a name of 1 to 100 characters THE SYSTEM SHALL list it on the projects page.
- **AC-14** IF the name of a new project is empty or longer than 100 characters THEN THE SYSTEM SHALL refuse it with status 400, making no project.
- **AC-15** IF the name of a new project is that of an existing project THEN THE SYSTEM SHALL refuse it with status 409, making no project.
- **AC-16** IF 200 projects exist THEN THE SYSTEM SHALL refuse a new one with status 409, making no project.
- **AC-17** WHEN an administrator adds a repository's name of 1 to 200 characters to a project THE SYSTEM SHALL show every checkout of that repository as belonging to that project.
- **AC-18** IF the repository is already listed in a project THEN THE SYSTEM SHALL refuse to add it with status 409, changing nothing.
- **AC-19** IF a repository's name is empty or longer than 200 characters, or the project already lists 200 repositories, THEN THE SYSTEM SHALL refuse to add it with status 400, changing nothing.
- **AC-20** WHEN an administrator adds a person to a project by an email address of at most 254 characters THE SYSTEM SHALL treat the person who signs in with that verified address as one of that project's people.
- **AC-21** IF the email address is not of the form of an address or is longer than 254 characters, or the project already names 500 people, THEN THE SYSTEM SHALL refuse to add it with status 400, changing nothing.
- **AC-22** WHEN an administrator removes a repository from a project THE SYSTEM SHALL stop showing its checkouts to that project's members from their next request.
- **AC-23** WHEN an administrator removes a person from a project THE SYSTEM SHALL stop showing that project's checkouts to them from their next request.
- **AC-24** IF a member asks to make a project, or to add or remove a repository or a person, THEN THE SYSTEM SHALL refuse with status 403, changing nothing.
- **AC-25** IF a member asks for the list of projects or of a project's people THEN THE SYSTEM SHALL refuse with status 403.

What a person sees

- **AC-26** WHEN a member opens the list of checkouts THE SYSTEM SHALL show the checkouts that belong to their own projects, and no others.
- **AC-27** WHEN a member who is named in no project opens Clubhouse THE SYSTEM SHALL show a line saying they are in no project yet and that an administrator can add them.
- **AC-28** IF a member opens the address of a checkout that does not belong to their own projects THEN THE SYSTEM SHALL answer with status 404, in the words it uses for a checkout that does not exist.
- **AC-29** IF a member opens the address of a run of such a checkout THEN THE SYSTEM SHALL answer with status 404, in the words it uses for a run that does not exist.
- **AC-30** IF a member asks for a run of such a checkout to be checked again THEN THE SYSTEM SHALL answer with status 404, checking nothing.
- **AC-31** WHEN an administrator opens the list of checkouts THE SYSTEM SHALL show every checkout, those of no project among them.
- **AC-32** IF a member asks to make a link code or to revoke a checkout THEN THE SYSTEM SHALL refuse with status 403, changing nothing.
- **AC-33** IF a request for checkouts, runs or projects comes from nobody signed in THEN THE SYSTEM SHALL refuse it with status 401.

What is kept about use

- **AC-34** WHEN a person signs in THE SYSTEM SHALL record who it was and when.
- **AC-35** WHEN a sign-in is refused THE SYSTEM SHALL record when and why, without the answer the identity provider sent.
- **AC-36** WHEN a project, its repositories or its people are changed THE SYSTEM SHALL record who changed what and when.
- **AC-37** WHEN a request is refused with status 403 THE SYSTEM SHALL record who asked for what and when.

## Non-goals

- The proof page for a piece of work, criteria with their tests, and anything on an issue in another tracker (F-4 to F-6).
- Approving, rejecting or changing work from the browser.
- A page showing what is recorded about use, and any ranking or report of individuals.
- Bringing teams, projects or people over from the company's directory.
- Renaming or deleting a project.
- Roles other than administrator and member, and roles that differ from project to project.
- More than one organisation, or more than one identity provider, on one server.
- How a checkout links and sends its records.

## Assumptions

- The owner chose in chat on 2026-12-18: the two keys work while company sign-in is not set, and are refused once it is (AC-8, AC-9).
- Administrators are named by email address in the server's settings, not on a page: the first administrator has to exist before anyone can be made one.
- A person is told apart by the email address the identity provider says it has verified, compared without regard to letter case. A project's people are named by that address, so a person can be added before they first sign in.
- A sign-in lasts 8 hours, as a working day; there is no "keep me signed in".
- A repository belongs to at most one project. A checkout whose repository is in no project is seen by administrators only.
- Making link codes and revoking a checkout stay with administrators, as today.
- The limits (200 projects, 200 repositories and 500 people a project) are chosen so each list can be shown whole on one page.
- The projects page is for administrators only; a member is not shown who else is in their project.

## Open questions

None.
