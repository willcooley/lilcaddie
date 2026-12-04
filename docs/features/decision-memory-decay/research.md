# A run's decisions stop crowding later runs — research

## Question

When a tool keeps what agents learned and shows some of it unasked, how
should items that were about one piece of work stop being shown?

## Options

None is a package; each is a rule written with what the repository has.

- **OPT-1** Decay by use of the loop: a decision is shown to the run it came from and to a set number of later runs, then only on a search. No new dependency.
- **OPT-2** Compaction: old items are replaced by a summary an agent writes, the originals kept aside. No new dependency. This is what Beads calls "memory decay": its README lists "Compaction: Semantic 'memory decay' summarizes old closed tasks to save context window", and its reference shows `bd admin compact`, which lists candidates closed thirty days or more and applies an agent-written summary, with `bd restore` to bring the original back.
- **OPT-3** Scope a decision to its run: never shown to another run. No new dependency. The simplest rule, and what the loop's scope would be if decisions were written to a scope of the run.

## Comparison

| Option              | Weekly downloads | Stars                      | Last release                           | Licence | Fits our code?                                                                                                                                        | Cost of leaving later                                    |
| ------------------- | ---------------- | -------------------------- | -------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| OPT-1               | n/a              | n/a                        | n/a                                    | n/a     | yes: a memory already carries the run it came from and when it was written, and runs carry their loop and start; one filter where memories are chosen | none: a setting restores today's behaviour               |
| OPT-2 (as in Beads) | n/a: an approach | 29,360 (gastownhall/beads) | not found: releases were not looked up | MIT     | partly: lilcaddie never rewrites a memory and asks no model itself; a summary would be a new memory superseding many, written by an agent in a run    | medium: summaries, once written, are what later runs see |
| OPT-3               | n/a              | n/a                        | n/a                                    | n/a     | yes, but the one useful decision in the project's own trial (a house rule carried forward) would have been lost to the very next run                  | none                                                     |

What the project's own research already holds on this
(`docs/ROADMAP.md` §4, November 2026, not re-read at its sources today):
online context curation edits a playbook one item at a time and does not
rewrite it whole, because rewrites drift toward short, generic text; and
generated context raised cost without raising success, since agents follow
what they are shown literally. Both argue against OPT-2's summaries and for
showing less.

## Recommendation

OPT-1, with the number of later runs a setting: three unless told, zero for
OPT-3's behaviour, and a word for today's. It removes the crowding that was
measured, keeps the short window in which the one useful decision helped,
writes nothing and rewrites nothing.

What would change this recommendation: evidence that decisions from far
earlier runs help often (then a longer window or none), or a need to keep
the gist of many old decisions in front of agents (then OPT-2).

Not found out: how other tools decide which memories to inject unasked;
Beads' `bd prime` injects what `bd remember` stored, and its rule for
choosing among them was not read. No measurement beyond the project's four
runs exists.

## Sources

- https://github.com/gastownhall/beads (README) — "Compaction" as semantic memory decay; `bd remember` and `bd prime`. Read on 2026-12-03.
- https://github.com/gastownhall/beads/blob/main/docs/reference/advanced.md — `bd admin compact --analyze`, `--apply --summary`, candidates closed thirty days or more, `bd restore`. Read on 2026-12-03.
- https://github.com/gastownhall/beads — 29,360 stars, MIT (GitHub API, read earlier on 2026-12-03).
- `docs/ROADMAP.md` §4 in this repository — the four-run measurement, and the earlier research on curation and generated context. Read on 2026-12-03.
