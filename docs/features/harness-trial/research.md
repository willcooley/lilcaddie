# Try a harness against lilcaddie for real — research

## Question

How do projects that sit between an agent runtime and a set of rules find
out that an integration really works: by fixed tests against recorded
shapes, by a live run with real credentials, or by a published schema that
both sides check?

## Options

None is a package; each is a practice.

- **OPT-1** A live trial: start the real harness on a fixed script in an isolated place, and check afterwards what it left. No new dependency. This is what OpenAI's Symphony specification calls its "Real Integration Profile".
- **OPT-2** Fixed tests against recorded payloads: capture what each harness really sends to a hook, keep it as test data, and test the adapters against it. No new dependency. It is the deterministic half of the same specification ("Core Conformance"), and what lilcaddie's hook tests already do with payloads written from documentation.
- **OPT-3** A published schema the harness and lilcaddie both validate against. No new dependency for lilcaddie. This is how the Agent Client Protocol keeps its two sides honest: generated JSON Schema files, versioned, with wire compatibility settled by a protocol version exchanged at start.

## Comparison

| Option                                  | Weekly downloads | Stars                                             | Last release                           | Licence    | Fits our code?                                                                                                                                                      | Cost of leaving later |
| --------------------------------------- | ---------------- | ------------------------------------------------- | -------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| OPT-1 (as in Symphony §17.8)            | n/a: a practice  | 28,284 (openai/symphony)                          | not found: releases were not looked up | Apache-2.0 | yes: `demo` already makes and removes a throwaway folder, the driver already has a command line per harness, and every hook leaves something in the record to check | low: one command      |
| OPT-2 (as in Symphony §17.1 to §17.7)   | n/a              | the same                                          | the same                               | Apache-2.0 | yes, and it exists; but the payloads were written from documentation, which is the thing in doubt                                                                   | none                  |
| OPT-3 (as in the Agent Client Protocol) | n/a              | 4,812 (agentclientprotocol/agent-client-protocol) | not found                              | Apache-2.0 | no: hooks are each harness's own format, which lilcaddie does not define and no harness publishes as a schema lilcaddie could check against                         | n/a                   |

What Symphony's specification says of a live profile, which bears on the
design: such checks are recommended before production use and may be
skipped where credentials or network are unavailable; they should use
isolated workspaces and clean up after themselves; and "a skipped
real-integration test SHOULD be reported as skipped, not silently treated
as passed".

## Recommendation

OPT-1, with two things from the sources: a check that could not be tried is
reported as not tried and never as passed, and the trial is isolated and
cleans up. OPT-2 should follow from it and is not part of this work: once a
trial has run in a harness, the payloads its hooks really received are
worth keeping as test data in place of the ones written from documentation.

What would change this recommendation: a harness publishing a schema for
its hooks (then OPT-3 for that harness), or trials proving too costly to
run by hand (then recorded payloads carry more of the weight).

Not found out: what a trial costs in tokens; whether each harness's
run-once mode fires its hooks; how the other tools in this space test their
harness integrations, which none of the READMEs read today says.

## Sources

- https://github.com/openai/symphony/blob/main/SPEC.md — §17, the validation profiles, and §17.8, the real integration profile: isolated, cleaned up, skipped reported as skipped. Read on 2026-12-03.
- https://github.com/openai/symphony — 28,284 stars, Apache-2.0 (GitHub API). Read on 2026-12-03.
- https://github.com/agentclientprotocol/agent-client-protocol (README) — generated, versioned JSON Schema artifacts; compatibility settled by `protocolVersion` at `initialize`; 4,812 stars, Apache-2.0 (GitHub API). Read on 2026-12-03.
