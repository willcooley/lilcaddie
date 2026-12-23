# Clubhouse — brief

## Summary

A product owner whose software is built by coding agents cannot tell whether
work reported as done was really done, because the proof stays on one
developer's machine. Clubhouse would be a self-hosted place that shows
lilcaddie's checkable record of each piece of work on its ticket, beside
the tracker an organisation already has first. The recommendation is more-research: the belief the idea rests on has
one person's view behind it, and ten conversations would test it before
months are spent.

## Problem and users

A product owner cannot tell whether an agent's work was really done, so they
check by hand or risk shipping unchecked work. Users: the product owner of an
agent-built product, the developer driving agents, the approver of a release,
the team lead across several repositories, the security or audit reviewer,
the platform administrator and the owner of a repository. The only evidence
of the problem is the owner's own observation, which he confirmed on
2026-12-14; twelve assumptions (A-1 to A-12) are unproven.

## What exists

Among the products checked there is a gap, narrower than the idea assumed;
Devin, Factory, Kiro and other agent platforms were not looked up. Trackers (agents in an established tracker,
Linear's agents, GitHub Agent HQ) show an agent's activity on the ticket; in
the pages read, none describes gates the work must pass, a record a third
party can verify, or a way to host it yourself, though GitHub's agents can
run on self-hosted runners. Proof products (RootBlocks, Cordum, VeriCommand)
keep signed or hash-chained records; none was found to hold tickets. No
product found does both. Against the idea: the tracker itself is taken; the proof
idea is not unique, and RootBlocks lists a free tier and $99 per organisation
a month plus usage; that tracker's vendor or GitHub could close most of the gap for cloud
customers.

## Solution

For a product owner whose software is built by coding agents, Clubhouse shows
on each ticket what the agent did and what checked it, in a record anyone can
verify, with the status taken only from lilcaddie's record of the run. Two
limits: someone who controls a checkout can rebuild its whole record, and a
checkout has no key of its own yet, so tying a record to its checkout is
still to be built. It will not judge the work, say the code is good, or
approve anything by itself.

## First version

- F-1 A developer links a checkout; its record reaches the server and
  verifies.
- F-2 A repository's owner chooses how much may leave the machine.
- F-3 A person signs in with their company account and sees only their
  projects.
- F-4 A product owner sees a piece of work's stage, checks and a verified
  mark with the records behind it.
- F-5 A product owner sees each acceptance criterion with its test and the
  review's answer.
- F-6 A product owner in an established tracker sees the stage and a proof summary on the
  issue.

The six carry the security work `security.md` requires, which is no feature
anyone sees. The approver and the team lead get nothing of their own. Out:
writing tickets in Clubhouse (the standalone mode); approving from the
browser; the inbox; shared catalogues, waivers and reports; other trackers
and chat notices; sending work down to a checkout, since the first version
only reads.

Success measures, counted from a go, proposed and the owner's to change:
within 2 months, records from 2 harnesses on 2 machines verify in 3 runs of
3; within 4 months, 2 teams other than the owner's have linked a repository,
or the idea stops; within 6 months, proof pages opened in 4 of 6 weeks, 20
verified pieces of work from others' repositories, and 10 issues in that tracker showing
the summary, which depends on an open question below.

## Risks

The riskiest assumption is A-1, that these people distrust agents' reports.
Test: interview ten of them, not mentioning the product first; finding the
ten needs introductions only the owner can make. It stops the
idea if fewer than 6 of 10 name unverifiable agent work, unprompted, among
their three worst problems. A-6 and A-7 (the record crossing machines; other
harnesses) can be tested by the owner in days.

Feasibility: no record has crossed machines, and no harness but Claude Code
has been driven by lilcaddie. Cost of the first version: not known; months,
not weeks.

Abuse cases: agent-written content attacking the reader's browser (AB-1) or
imitating a passed check (AB-2), the most serious together; a developer
forging a record (AB-3); managers ranking individuals (AB-4); reading another
project (AB-5); a server break-in exposing everything (AB-6) or altering
tickets (AB-7); a stolen checkout credential (AB-8); a forwarded secret
(AB-9); a compromised package (AB-10); misuse of the tracker's credential (AB-11).
Privacy duties: GDPR and UK GDPR apply wherever EU or UK employees are among
the users; rules on monitoring employees, CCPA, sector rules and retention
duties may apply; a lawyer must confirm each. The most sensitive data is the
prompts given to agents.

## Open questions

- Whether anyone but the owner has the problem (A-1), and would pay (A-11).
- Users' complaints about agents in the established tracker and its price: the pages could not
  be read. Whether it is generally available: the sources disagree.
- How many organisations use the proof products; whether the large vendors
  plan verifiable evidence; agent platforms not looked up.
- Whether a proof summary can be shown on that tracker's issues without a marketplace
  app. Whether organisations without that tracker would take this as their tracker:
  not tested, since standalone use is out of the first version.
- Time and money to build and to support; what a day's record weighs.
- The legal duties above, the licence and pilot terms.

## Recommendation

more-research. No product checked fills the gap, but it is narrow, the demand
rests on one view, and
the first feature rests on things lilcaddie has never done; the interviews
for A-1 and the desk tests for A-6 and A-7 cost weeks and days against months
of building.
