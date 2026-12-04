# The driver recovers from a stalled or failed round — research

## Question

How should a driver of long-running agent processes decide that a round has
failed in a way worth trying again, and how long should it wait between
tries?

## Options

- **OPT-1** Write it by hand in the driver: a fixed list of endings, a watch on the record for quiet, and a doubling wait with a ceiling. No new dependency. This is what OpenAI's Symphony specification describes for its orchestrator.
- **OPT-2** Use the `p-retry` package for the retry and its wait, and write only the endings and the watch by hand.
- **OPT-3** Classify failures from a fixed list and leave retrying to the existing wait-and-start-all-again (`waits`), adding nothing new to it. No new dependency. This is the smaller half of OPT-1: Archon records a fixed failure class for a run and does not retry by class.

## Comparison

| Option | Weekly downloads                             | Stars                                                  | Last release      | Licence               | Fits our code?                                                                                                                                                                                    | Cost of leaving later |
| ------ | -------------------------------------------- | ------------------------------------------------------ | ----------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| OPT-1  | n/a                                          | n/a (Symphony: 28,284; a specification, not a package) | n/a               | Apache-2.0 (Symphony) | yes: `driveRun` already has a loop, a budget of rounds and an injected `sleep`                                                                                                                    | none                  |
| OPT-2  | 75.6 million (`p-retry`, week to 2026-12-02) | 1,042                                                  | 9.0.0, 2026-11-02 | MIT                   | partly: it wraps one promise in retries, but here a retry is another turn of a loop that also chooses the agent, counts rounds and checks the run's status between tries; the wait is three lines | low: one call         |
| OPT-3  | n/a                                          | n/a (Archon: 24,055)                                   | n/a               | MIT (Archon)          | yes, but it does not meet AC-11 to AC-15                                                                                                                                                          | none                  |

What the sources say:

- Symphony's specification retries a failed worker after `min(10000 * 2^(attempt - 1), max)` milliseconds with the maximum defaulting to 300,000, cancels any earlier retry for the same issue, and uses a short fixed delay for an ordinary continuation. Each tick it also checks every running worker: if the time since its last event exceeds a stall timeout, it terminates the worker and queues a retry; a stall timeout of zero or less switches the check off.
- Archon's README lists a fixed set of failure classes recorded where the first failed node failed (`fatal`, `transient`, `unknown` for provider errors; `timeout`, `exec_failed`, `output_contract`, `max_iterations`, `child_failed`, `cancelled`, `config` for causes the engine detects), "never raw error text".
- `p-retry` is widely used and maintained; it is a wrapper for retrying one promise-returning function with exponential backoff.

## Recommendation

OPT-1, with Symphony's numbers (10 seconds doubling to a ceiling of 300) and
its rule that a stall check is off unless a time is set, and Archon's rule
that a class is told from how the engine saw the round end and never from
the text it printed.

What would change this recommendation: retry rules growing beyond a doubling
wait (jitter, per-class schedules, retries spread across processes), at
which point a library earns its place.

Not found out: how often real harness rounds fail in ways that pass on a
second try; no measurement of that exists here.

## Sources

- https://github.com/openai/symphony/blob/main/SPEC.md — §8.4 retry and backoff, §8.5 stall detection and reconciliation. Read on 2026-12-03.
- https://github.com/openai/symphony — stars, licence (GitHub API). Read on 2026-12-03.
- https://github.com/coleam00/Archon (README) — the fixed failure classes. Read on 2026-12-03.
- https://www.npmjs.com/package/p-retry — version 9.0.0, licence MIT, last modified 2026-11-02 (registry, `pnpm view`); 75,590,152 downloads in the week to 2026-12-02 (api.npmjs.org). Read on 2026-12-03.
- https://github.com/sindresorhus/p-retry — 1,042 stars, last push 2026-11-02, MIT (GitHub API). Read on 2026-12-03.
