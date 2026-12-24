# Clubhouse page redesign

## Problem

A UX review of the Clubhouse page, done on the running app after company sign-in shipped, found it hard to find your way around. There is no lasting way to move between projects, repositories and runs, or to tell which one you are on. Who is signed in and how to sign out sit loose on the page. The projects list shows only names, so you have to open each project to see what is in it or whether anything needs you. A project page runs everything on together, with forms always open and a Remove button beside every row. Checkouts appear apart from the repositories they belong to. A run's page opens with its details before saying how it ended. Long definitions of terms are written into the running text, where they get in the way of the content.

## Who it is for

The people on a team that uses Clubhouse: those who keep its projects (adding repositories and people) and those who come to see how the work on their repositories is going and what needs them. Both want to find a project, see its state at a glance, and get to a run's outcome quickly.

## Success looks like

- From any page, a person can reach Projects, Repositories or Runs in one click and can see which of them they are on.
- Who is signed in, and Sign out, are in one account menu that is always in the same place.
- The home page lists each project with its repositories, its people, its latest runs and anything that needs attention, without opening it.
- On a project page, each part (repositories, people, runs) is its own section with an Add button, and removing something is reached from a menu on its row.
- A run's page says how the run ended before anything else, and explanations of terms appear where a list is empty or in help, not in the running text.

## Out of scope

- Any change to the server's API, its stored data or how sign-in works.
- A limit on how often sign-in may be tried.
- The open accessibility finding that a refused field is not marked as invalid; it needs a run of its own.
- New kinds of record or new actions the page cannot already take.
