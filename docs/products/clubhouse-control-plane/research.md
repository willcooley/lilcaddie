# Clubhouse — research

## Question

What does an enterprise use today to hand work to coding agents and to know
that the work an agent reports as done was really done, and where does that
fall short?

## Options

- **OPT-1** Do nothing: keep the tracker the organisation has, a status
  somebody types, and review of the pull request.
- **OPT-2** Agents in an established tracker: work items assigned to the
  vendor's own and partner agents inside its cloud edition. Its name is left
  out of this document, as the owner asked.
- **OPT-3** Linear agents and Linear's cloud coding agent: issues delegated
  to agents inside Linear.
- **OPT-4** GitHub Agent HQ and its mission control: one view of every coding
  agent's sessions, with admin policy and audit logging.
- **OPT-5** RootBlocks: a signed receipt for each merge, tying an agent-built
  change to the person who approved it.
- **OPT-6** Cordum: a self-hosted gateway that holds an agent's actions for
  approval and keeps a hash-chained record of each decision.
- **OPT-7** VeriCommand: a local, hash-chained record of an agent's tasks on a
  developer's Windows machine.
- **OPT-8** Open-source agent boards (Vibe Kanban, kandev): a kanban board
  that starts agents on issues and shows their diffs.

One more thing was found that is not a product: the Agent Audit Trail, an
individual Internet-Draft for tamper-evident agent records, at revision 06.
Its own site says it is not an adopted IETF standard.

## Comparison

| Option                                 | Who it is for                                  | What it does well                                                                                                                                                                                             | Where it falls short                                                                                                                                                                                                                                                                                                                               | Price                                                                                                                                                                  | Signs of use                                                                                                                                                                            |
| -------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OPT-1 Do nothing                       | Every organisation with a tracker              | No new tool, no new data leaving machines; pull-request review and CI already exist                                                                                                                           | The status is typed by a person; what the agent did and proved stays in the session                                                                                                                                                                                                                                                                | No added cost                                                                                                                                                          | The default everywhere                                                                                                                                                                  |
| OPT-2 Agents in an established tracker | Organisations on its cloud edition             | Work is assigned to an agent like a colleague, or triggered by a workflow status; the agent's sessions show on the work item; approved updates go into the item's history                                     | The pages read describe no test results, gates, signatures or hash chain on the item, and say output quality may vary; the agent's output is visible only to the person who assigned it until shared; nothing found for its self-hosted edition; the vendor's own pages say some third-party agents are unsupported in HIPAA and FedRAMP instances | Credits per invocation; allowances of 25, 70 and 150 credits per user per month by plan were reported by a search of the vendor's licensing page, which was not opened | Not found in the pages read                                                                                                                                                             |
| OPT-3 Linear agents                    | Teams on Linear, cloud only                    | Issues are delegated to an agent; progress, a live diff, CI results and the review show in one place; repository permissions and branch protections still apply; agents are not billable seats                | Nothing found on signatures, hash chains or independent verification: "verify" there means the agent's own screenshots and browser checks; no self-hosting found, the coding agent runs in Linear's sandboxes; an independent article says security is covered only as "operates within your existing permissions"                                 | Free $0; Basic $10 and Business $16 per user per month, billed yearly; Enterprise custom; the coding agent is usage-based on AI credits                                | "More than 50,000 companies" on its pricing page; its CEO says coding agents are installed in 75 percent of enterprise workspaces (a vendor claim, repeated by the independent article) |
| OPT-4 GitHub Agent HQ                  | Developers and enterprises on paid Copilot     | One view of agent sessions across web, editor, CLI and mobile; admins choose which agents are allowed; audit logging; an agent's pull request is reviewed by another agent before a person                    | Nothing found on signatures or hash chains; it is GitHub's cloud, though agents can run on self-hosted runners; it is not a tracker of ideas and specifications; an independent article notes a trade-off against specialised tools                                                                                                                | Free $0, Pro $10, Pro+ $39, Max $100 per user per month; Business and Enterprise prices are not on the page; usage in AI credits                                       | The announcement cites 180 million developers on GitHub; no named customers found                                                                                                       |
| OPT-5 RootBlocks                       | Engineering, platform and security leads       | A signed receipt (ed25519) per merge, linking the change and the human approval; checkable offline with a public key; the receipt format and verifier are Apache-2.0; code stays on the user's infrastructure | No tracker, tickets or specifications found; no hash chain found; it says itself it is not a code reviewer; its desktop console is macOS only today, with a web console beside it, and its control plane is with "design partners"                                                                                                                 | Observe free; Prove $99 and Buildtrace $199 per organisation per month plus usage; Enforce from $120,000 a year                                                        | None named; "a small number" of design partners                                                                                                                                         |
| OPT-6 Cordum                           | Teams governing Claude Code and MCP tool calls | Self-hosted; holds an action until a different identity approves that exact action; a SHA-256 chained record with an optional keyed HMAC; honest list of what its log does not prove                          | Verification is through its own API with a key, so no offline check by a third party was found; no tracker or specifications found; the core is BUSL-1.1, not open source                                                                                                                                                                          | Community free with 7-day retention; Team and Enterprise by contact                                                                                                    | Not found; its home page says it gives no customer totals                                                                                                                               |
| OPT-7 VeriCommand                      | A developer on Windows using coding agents     | A hash-chained local record of tasks and hand-offs; evidence packs checked offline with an MIT tool; says plainly that attribution is declared, not authenticated                                             | One machine, one developer; no tracker, teams or roles found; no signatures found apart from an optional seal                                                                                                                                                                                                                                      | Free for 3 checks a month; Pro $39 a month                                                                                                                             | Not found                                                                                                                                                                               |
| OPT-8 Open-source agent boards         | Individual developers and small teams          | A board whose cards start agents, each with its own branch, diff review and pull request; many harnesses supported; self-hostable                                                                             | Vibe Kanban's README says it is sunsetting; neither project shows verification, signing, single sign-on or an audit log; kandev's roles and approvals are experimental and off by default                                                                                                                                                          | Free; Vibe Kanban is Apache-2.0, kandev is AGPL-3.0                                                                                                                    | Vibe Kanban about 29,000 stars; kandev about 1,300                                                                                                                                      |

## Recommendation

Among the products checked there is a gap, and it is narrower than the idea
assumed.

Two groups of products each solve half of the problem. The trackers (OPT-2,
OPT-3, OPT-4) put the agent's activity on the ticket, for whole
organisations, but what they show is the vendor's own account of the work:
none of the pages read describes gates the work must pass, a record a third
party can verify, or a way to host it yourself. The proof products (OPT-5,
OPT-6, OPT-7) keep signed or hash-chained records that can be checked, but
none was found to hold tickets, specifications or teams, or to show its proof
on a ticket. No product found does both, among those checked. The gap is verifiable proof of agents'
work, shown on the ticket, for an organisation, on its own servers.

Three findings count against the idea as first written:

- **The tracker itself is taken.** The established tracker and Linear already assign work to
  agents and show their progress. A new standalone tracker competes with
  them directly. The part nobody was found to offer is the proof, and that
  part can sit beside the established tracker.
- **The proof idea is not unique.** At least three small products sell
  signed or hash-chained evidence of agents' work, and one draft standard
  describes the record. RootBlocks is closest: its receipt ties a merge to a
  human approval and verifies offline. What these lack, and lilcaddie has, is
  the work in between: phases, gates that must pass, acceptance criteria
  traced to tests, and review findings that keep their ids.
- **The large vendors can close the gap.** Each already has the ticket and
  the audience. That tracker's vendor or GitHub adding verifiable evidence to an agent's
  session would cover most of this for cloud customers. Self-hosting and a
  record the vendor cannot rewrite are what would remain.

This view would change if: a tracker is found to show independently
verifiable evidence on the ticket; the people in A-1 turn out to trust a
vendor's own account of the work; or organisations with the problem turn out
to be content with cloud-only tools.

What could not be found out:

- The established tracker's community article and its comments, and its
  pricing page, could not be read, so no user complaints about its agents are recorded
  and no dollar price is stated. One independent article was found by search
  and not opened.
- Whether agents in the established tracker are generally available: one search result said May
  2026, the support page still describes a beta.
- Any independent measure of how many organisations use the proof products.
  All their numbers are missing or their own.
- Devin, Factory, Kiro and other agent platforms were not looked up.
- No source was found on how much enterprises distrust agents' reports of
  finished work, which is A-1.

## Sources

All read on 2026-12-14 unless marked. Six searches led to these pages; their
wording is kept in the run's `research` evidence record. Their subjects:
agents in an established tracker; Linear's agents and prices; GitHub Agent HQ; self-hosted
boards for coding agents; verifiable audit trails of agents' work; independent
analysis of the established tracker's agents.

The addresses of the first four are left out, since they hold the tracker's or
its vendor's name.

- The established tracker's vendor, its blog — agents in the tracker,
  announcement.
- The same vendor, its support page on working with AI agents
  — what shows on a work item, credits, limits.
- The same vendor, its licensing page — credit allowances; reported by a
  search result, page not opened.
- TechInformed, an article on the tracker's agents
  — independent article; found by search, not opened.
- https://linear.app/docs/agents-in-linear — delegating issues to agents.
- https://linear.app/docs/linear-cloud-coding-agent — what the coding agent
  shows and where it runs.
- https://linear.app/pricing — plan prices and the customer count.
- https://www.devclass.com/development/2026/03/27/linear-moves-sideways-to-agentic-ai-as-ceo-declares-issue-tracking-dead/5211661
  — independent article on Linear's agents.
- https://github.blog/news-insights/company-news/welcome-home-agents/ — Agent
  HQ announcement.
- https://venturebeat.com/ai/githubs-agent-hq-aims-to-solve-enterprises-biggest-ai-coding-problem-too
  — independent article on Agent HQ.
- https://helpnetsecurity.com/2026/02/05/github-enables-coding-agents/ —
  independent article on agents in repositories.
- https://github.com/features/copilot/plans — Copilot plan prices.
- https://rootblocks.com/ — RootBlocks, its receipts and prices.
- https://cordum.io/blog/ai-agent-audit-trail — Cordum's record and what it
  does not prove.
- https://cordum.io/pricing — Cordum's tiers.
- https://vericommand.net/audit-trail — VeriCommand's record and limits.
- https://vericommand.net/ — VeriCommand's audience and price.
- https://github.com/BloopAI/vibe-kanban — Vibe Kanban's README, its sunset
  notice, licence and stars.
- https://alternativeto.net/software/vibe-kanban/about — independent listing
  of Vibe Kanban.
- https://github.com/kdlbs/kandev — kandev's README, licence and stars.
- https://aat-standard.org/ — the Agent Audit Trail draft and its status.
