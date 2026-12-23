# Clubhouse page redesign — specification

## Summary

The Clubhouse page gains a navigation bar (Projects, Repositories, Runs) that marks where you are, and an account menu with who is signed in and Sign out. Projects becomes the home page for administrators and members, each project shown with its repositories, its people, its latest runs and whether it needs attention; a project page is split into sections with Add buttons and row menus; checkouts sit under their repository; a Runs page lists runs across checkouts; and a run's page leads with how it ended. To feed this, the server gains read-only answers: richer project summaries, projects a member belongs to, and one list of runs across checkouts.

## Acceptance criteria

### Navigation and account

- **AC-1** WHEN a signed-in person views any page other than the sign-in page THE SYSTEM SHALL show a navigation bar with the links Projects, Repositories and Runs.
- **AC-2** IF the signed-in person holds the reader key THEN THE SYSTEM SHALL leave the Projects link out of the navigation bar.
- **AC-3** WHEN a page belonging to Projects, Repositories or Runs is shown THE SYSTEM SHALL mark that link as the current page, both visibly and to assistive technology.
- **AC-4** WHEN a signed-in person opens the account menu THE SYSTEM SHALL show the name the server gives for who is signed in, or the role where it gives no name.
- **AC-5** WHEN Sign out is chosen from the account menu THE SYSTEM SHALL end the Clubhouse session.
- **AC-6** WHEN the page is 320 CSS pixels wide THE SYSTEM SHALL show the navigation without sideways scrolling.

### Home

- **AC-7** WHEN an administrator or a member opens the home address THE SYSTEM SHALL show the Projects page.
- **AC-8** WHEN a person holding the reader key opens the home address THE SYSTEM SHALL show the Repositories page.

### What the server gives

- **AC-9** WHEN an administrator asks for the list of projects THE SYSTEM SHALL give every project with its repository names, the addresses of its people, and its five most recently received runs, newest first.
- **AC-10** WHEN a member asks for the list of projects THE SYSTEM SHALL give only the projects that name that member among their people.
- **AC-11** WHEN a member asks for a project that names them THE SYSTEM SHALL give it as an administrator would see it.
- **AC-12** IF a member asks for a project that does not name them THEN THE SYSTEM SHALL refuse with 404 and the same sentence as for a project that does not exist.
- **AC-13** IF a member asks to make a project, or to add or remove a repository or a person THEN THE SYSTEM SHALL refuse with 403 and leave every project unchanged.
- **AC-14** IF a person holding the reader key asks for the list of projects or for one project THEN THE SYSTEM SHALL refuse with 403.
- **AC-15** WHEN the latest run of any checkout of a project's repositories has the status escalated or failed THE SYSTEM SHALL give that project as needing attention, with the reason "a run is waiting for a person" or "a run failed".
- **AC-16** WHEN the latest run of any checkout of a project's repositories is marked not verified THE SYSTEM SHALL give that project as needing attention, with the reason "a run could not be verified".
- **AC-17** WHEN a signed-in person asks for the list of runs THE SYSTEM SHALL give the runs of every checkout that person may see, most recently received first, at most 100 to a page, with a mark for the next page where there are more.
- **AC-18** IF a member asks for the list of runs THEN THE SYSTEM SHALL leave out every run of a checkout whose repository is in none of that member's projects.
- **AC-19** IF the list of runs is asked for after a mark not in the form a page gives THEN THE SYSTEM SHALL refuse with 400.
- **AC-20** IF someone with no session asks for the list of projects or the list of runs THEN THE SYSTEM SHALL refuse with 401.

### Projects page

- **AC-21** WHEN the Projects page is shown THE SYSTEM SHALL show each project with the names of its repositories, its number of people, and its latest runs, each run linking to that run's page.
- **AC-22** WHEN a project needs attention THE SYSTEM SHALL show on its entry the reason in words, not by colour alone.
- **AC-23** WHEN an administrator views the Projects page THE SYSTEM SHALL offer a Make a project button that opens the form for a name.
- **AC-24** IF a member views the Projects page THEN THE SYSTEM SHALL offer no way to make a project.

### Project page

- **AC-25** WHEN a project page is shown THE SYSTEM SHALL show its repositories, its people and its latest runs each under a heading of its own.
- **AC-26** WHEN an administrator presses Add in the repositories or the people section THE SYSTEM SHALL show that section's form with the focus in its field.
- **AC-27** WHEN an administrator opens the menu on a repository's or a person's row THE SYSTEM SHALL offer Remove, which asks first in the confirmation dialog as it does today.
- **AC-28** IF a member views a project page THEN THE SYSTEM SHALL show no Add button and no row menu.

### Repositories page

- **AC-29** WHEN the Repositories page is shown THE SYSTEM SHALL list each repository with its checkouts beneath it, each checkout linking to its page.
- **AC-30** WHEN an administrator presses Link a checkout THE SYSTEM SHALL ask for the repository and then show the link code as it does today.
- **AC-31** IF a person who is not an administrator views the Repositories page THEN THE SYSTEM SHALL show no Link a checkout button.

### Runs page

- **AC-32** WHEN the Runs page is shown THE SYSTEM SHALL list the runs the server gives, each with its repository, loop, outcome, mark and time received, and each linking to its run page.
- **AC-33** WHEN the server says there are more runs THE SYSTEM SHALL offer Show more, which adds the next page below.

### Run page

- **AC-34** WHEN a run's page is shown THE SYSTEM SHALL state its outcome and its mark in one sentence directly under the page's heading, before its goal and its phases.

### Explanations

- **AC-35** WHEN a list on any page has nothing in it THE SYSTEM SHALL say what belongs there and what to do first.
- **AC-36** WHEN a list that has entries is shown THE SYSTEM SHALL show no paragraph defining terms above or within it.
- **AC-37** WHEN the help button beside a page's heading is pressed THE SYSTEM SHALL show that page's explanation of its terms.

### Kept as they are

- **AC-38** WHEN an address the page had before this change is opened (a checkout, a run, a project) THE SYSTEM SHALL show the same record it showed before.
- **AC-39** IF a session ends while the page is open THEN THE SYSTEM SHALL show the sign-in page at the next request, as today.

## Non-goals

- No change to how anyone signs in, to the reader's and administrator's keys, or to what may be changed and by whom.
- No change to stored data or to the migrations: everything new is read from what is stored already.
- No limit on how often sign-in may be tried.
- No fix to the open accessibility finding that a refused field is not marked invalid.
- No new actions: everything the page can do, it can do today; only where it sits changes.

## Assumptions

- The owner chose in chat on 2026-12-19, answering whether the redesign may add read-only server endpoints, "Yes". The goal's line "any change to the server's API" is read as "any change to what the server stores or allows to be changed"; new answers that only read are in scope.
- A member is named by a project when one of its people's addresses equals, ignoring letter case, the address the member signed in with, as the server already decides which checkouts a member sees.
- A person holding the reader key keeps exactly what they may read today: checkouts and runs, not projects.
- "Latest runs" on a project page means the five most recently received, as on the Projects page.
- Outcome is the run's status in words (active, paused, waiting for a person, completed, failed, aborted); its mark is verified, signed or not verified, as today.
- Lists keep the sizes the server already holds them to: at most 200 projects, 200 repositories and 500 people in a project, and 100 to a page of checkouts or runs.
- The navigation at 320 pixels wide may fold into a menu button.

## Open questions

None.
