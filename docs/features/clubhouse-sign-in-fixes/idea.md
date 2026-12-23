# Company sign-in: what its audit asked for

## Problem

The audit of company sign-in did not pass. A person who types a name that is too long is shown a sentence written for a program, about a JSON object and bytes. An administrator who adds a person already in a project is told the person was added, when nothing changed. One press on Remove takes a repository or a person out of a project at once, and the person loses sight of the work from their next request, with no question asked. A person who cannot see the screen hears nothing when a project is made, and loses their place when "Try again" succeeds. The limit of 8 hours on a sign-in was never seen to hold on a running server. And the rule on recording a refused sign-in says more than was built on purpose: a refusal is recorded only where it answers a sign-in the server itself began, so that nobody can fill the record with one request.

## Who it is for

An administrator who keeps projects, their repositories and their people; anyone who uses the page with a screen reader or a keyboard; and whoever runs the server and reads its record of use.

## Success looks like

- A refused name, repository or address is explained in words about that field.
- Adding a person already in a project is refused, and the page says they are in it already.
- Remove asks before it removes, and "no" changes nothing.
- A project made is announced; after a "Try again" that succeeds, the keyboard is at the page's heading.
- A sign-in older than its limit is seen to be refused on a running server.
- The rule on recording a refused sign-in says what is recorded and what is not.

## Out of scope

A limit on how often anybody may begin or return a sign-in. The findings graded Minor or Low in the review, the security review, the accessibility check and the visual review. Putting back what was removed.
