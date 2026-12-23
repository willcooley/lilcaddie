# Clubhouse

"Clubhouse" is a working name. The owner has not chosen one.

## The idea

A self-hosted application, with its own database, sign-in through OAuth,
roles and workflows, built around lilcaddie. It takes an approach similar to
an established tracker's, but for agentic development: people are assigned to teams, projects
and repositories, and the platform tracks work, ideas and tickets while the
agent harnesses post what they are doing. A ticket shows lilcaddie's record of
the work (its ledger, its progress, its artifacts and data) as verification
that the work was done.

It works beside an established tracker or as a standalone application, depending on the
organisation.

## Who has the problem

An enterprise whose software is built by coding agents across several teams
and repositories. Within it, the product owner: the person who writes the
specifications and ideas and has to know whether the work an agent reports is
really done.

## What they do today

They use an established tracker, with its usual flows. A ticket's progress
and status are what someone enters, so the tracker says nothing a product
owner can check about what an agent did. What a harness learned, produced and
proved stays in the harness and on one developer's machine.

## Why now

The issue in the industry today is trust in agents. Agents now do the
development work, and nobody outside the session can see proof of it.
lilcaddie already keeps that proof, outside the harness, for one repository:
loop state, gates, evidence and an append-only ledger. What is missing is a
shared place where an organisation can see it on the ticket.
