# Clubhouse accounts

## Problem

A Clubhouse server knows who somebody is only where the organisation has a
company identity provider. Without one, everybody shares two keys: one that
reads and one that administers. The server then has no names. It cannot say who
did something, cannot show one person less than another, and cannot take one
person's access away without changing the key for all. The owner asked, on 21
December 2026, for tickets that are assigned to users, and chose that those
users are Clubhouse's own accounts. No work can be assigned to a person until
the server knows people.

## Who it is for

- An administrator of a Clubhouse server in an organisation without a company
  identity provider, who wants to let named people in and to remove them again.
- A person in that organisation, who wants to sign in as themselves and see the
  work of their own projects.

## Success looks like

- An administrator adds a person by name and email address, and hands them a
  one-time way in. The person sets a password nobody else has seen.
- That person signs in with their email address and password, and sees the work
  of the projects that name them and of no others.
- A person changes their own password and signs out. One who forgot it asks an
  administrator, who gives them a new one-time way in.
- An administrator switches an account off, and that person is out at once,
  wherever they were signed in.
- Somebody guessing passwords is slowed until guessing is of no use, and the
  attempts can be seen afterwards.

## Out of scope

- Tickets, and the documents runs write. Each is a feature of its own that
  follows this one.
- Sending email. The administrator hands over the one-time way in themselves.
- People signing themselves up.
- A second sign-in factor, such as a code from a phone or a passkey.
- Removing the two shared keys or company sign-in. Both go on working as they
  do today.
