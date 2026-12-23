# Clubhouse — risks

## Riskiest assumptions

"The ten" below are ten people who are product owners, approvers or
engineering leads at organisations where coding agents write production code,
none of them the owner. The stopping numbers are proposed here, before any
test, and are the owner's to change before he decides.

| Assumption | If false                                                                                               | Cheapest test                                                                                                                                                                                                                                      | Result that stops the idea                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| A-1        | Nobody has the problem, so the proof answers a question nobody asks                                    | Interview the ten about how they know an agent's work is done; do not mention the product first                                                                                                                                                    | Fewer than 6 of 10 name unverifiable agent work, unprompted, among their three worst problems                             |
| A-2        | The proof is shown and people re-check everything anyway                                               | Show the ten a real lilcaddie run page with its checks and marks, and ask what they would still check by hand                                                                                                                                      | Fewer than 5 of 10 say they would stop a check they do today                                                              |
| A-3        | Nothing reaches the server, so there is nothing to show                                                | Ask the ten to run lilcaddie on one repository for two weeks                                                                                                                                                                                       | Fewer than 2 of 10 agree to start                                                                                         |
| A-4        | Organisations with an established tracker refuse a second application, and others refuse a new tracker | Make sure at least 5 of the ten keep an established tracker; ask those 5 whether a panel on its issue, or a second site, would be allowed. The half about organisations without one is not tested here: standalone use is out of the first version | Fewer than 3 of those 5 would allow either                                                                                |
| A-5        | No record may leave a developer's machine, so the server stays empty                                   | Show the three forwarding levels to the security lead at 5 of the ten's organisations                                                                                                                                                              | Fewer than 3 of 5 would allow even the lowest level                                                                       |
| A-6        | A copy on the server cannot be trusted, and the proof is worth no more than a typed status             | With lilcaddie's existing bundle commands, carry 3 runs' records to a second machine and verify them, one after the first machine was offline for a day                                                                                            | Any of the 3 fails to verify. Tying a record to its checkout is not part of this test: that needs a key still to be built |
| A-7        | The product works for one harness only                                                                 | Run lilcaddie's `quick` flow once each with 2 harnesses other than Claude Code, and read the record                                                                                                                                                | Both records lack gate results or the agent's activity                                                                    |
| A-8        | The proof needs an engineer beside the reader, so product owners do not use it                         | Give 5 product owners among the ten the same real run page and ask what was checked and what was not                                                                                                                                               | Fewer than 3 of 5 answer correctly without help                                                                           |
| A-9        | Approvals can never move to the browser, and the inbox stays read-only for good                        | The owner approves one real run with lilcaddie's existing passkey approval, from a real phone. This tests the mechanism only; the first version keeps approvals at a terminal                                                                      | It cannot be completed in 3 attempts                                                                                      |
| A-10       | The first version takes so long that the gap closes first                                              | From lilcaddie's own record, take the calendar time of its last 10 feature runs and multiply the average by the number of feature runs the six features and their security work would need                                                         | The estimate comes to more than 9 months                                                                                  |
| A-11       | It costs more to support than it earns                                                                 | Ask the ten what they pay for nearby tools and whether they would pay what the closest product found charges, $99 per organisation a month                                                                                                         | Fewer than 2 of 10 would pay that or more                                                                                 |
| A-12       | A product already on sale makes this redundant                                                         | Repeat the six searches listed under Sources in the research three months after this decision, and look up the agent platforms not yet checked                                                                                                     | 1 tracker is found showing independently verifiable evidence on the ticket, self-hosted                                   |

## Feasibility

- **The record has never crossed machines.** lilcaddie's guide says no bundle
  has, and that no harness but Claude Code has run its hooks or been driven
  by it. F-1 rests on both.
- **Silence looks like work.** A harness with neither hooks nor lilcaddie's
  tools records nothing, so its ticket would show "not heard from" while it
  works. The product is only as complete as the recording on each checkout.
- **The record says who by name only.** Sessions in one checkout share
  claims by name today, and lilcaddie's guide calls the sender of a message a
  guardrail, not a security boundary. Attributing work to a checkout needs a
  key it does not have yet.
- **Secrets are removed by shape.** lilcaddie's guide says a secret of no
  known shape is kept. Forwarding raises the cost of that.
- **The established tracker's side is not known.** Whether a proof summary
  can be shown on its issues without publishing a marketplace app was not established.
- **The large vendors can close the gap.** The established tracker's vendor and GitHub each
  have the ticket and the audience. Not known: whether any plans verifiable
  evidence.
- Not known: what a day's record from 50 checkouts weighs, and what it costs
  to keep.

## Costs

- **Time to build the first version:** Not known. It is six features on a
  foundation that has not been proven; months of one owner's time with
  agents, not weeks, is the most that can honestly be said. A-10's estimate
  gives the first real number.
- **Time for the tests above:** about two to four weeks for the ten
  interviews, most of it finding the ten; one to three days each for A-6,
  A-7 and A-9.
- **Money:** agent usage on the owner's existing subscriptions; one server
  and a database for a pilot. Amounts not known.
- **People:** the owner. Finding the ten needs introductions only he can
  make.
- **Keeping it running:** supporting other organisations' installs, and
  following every harness as it changes. Not known, and likely the largest
  cost.
- **Legal:** a licence for the product and terms for a pilot need a lawyer.
  Not known.

## Order of testing

A-1 first, with A-2, A-3, A-4, A-8 and A-11 in the same conversations. It is
the belief the whole idea rests on, the only evidence for it is the owner's
own view, and ten conversations cost weeks while the product costs months.

A-6 and A-7 at the same time, by the owner at his desk: they take days, need
nobody else, and decide whether the first feature can exist at all.

A-5 next, since it needs a security lead and so a second meeting. A-9 when
convenient. A-10 takes an afternoon and can be done at any time. A-12 again three months
after the decision. Only after A-1 and A-6 hold is a trial of F-1 worth
starting, and that trial is building, not a test.
