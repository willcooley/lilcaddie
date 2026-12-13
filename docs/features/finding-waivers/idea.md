# Finding waivers

## Problem

A gate that reports findings passes only when there are none. Where a finding is a false positive, or a problem that was there before the work began, the only ways past it today are to change a line the work has no reason to touch, to add a suppression comment in the scanner's own syntax, or for a person to override the whole gate. Each hides the decision: nothing records which finding was set aside, why, or who decided, and nothing notices when the finding goes away and the suppression stays. This was seen on 2026-12-12, when a security phase could not pass because of eight false positives in lines the change never touched, and the owner had to be asked to allow suppression comments in three files.

## Who it is for

The owner of a repository, who wants a gate to stop work on new problems without being stopped by ones already judged, and wants every such judgement on the record. And the agent doing the work, which needs a way to set one finding aside that is honest, narrow, and seen by the owner.

## Success looks like

- A finding a gate reports can be set aside by a waiver that is a record: what it covers, the reason, and who decided.
- A waiver covers as little as fits: one finding in one place before a whole file, a whole file before a rule everywhere.
- An agent can record only the narrowest kinds of waiver; a wider one takes a person's own command.
- A gate does not fail on a finding a waiver covers, and says how many it set aside.
- The owner can see every waiver in force, and which of them no longer match any finding.

## Out of scope

- Changing what any scanner looks for, or its own suppression comments: those keep working as they do.
- Waiving a gate as a whole, or a gate that reports no findings (a failing test run, a missing document, a missing approval).
- Waivers that end by themselves on a date.
- Showing or managing waivers in the dashboard.
