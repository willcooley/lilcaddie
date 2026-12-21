# False blocks

A corpus of work that was correct and that a gate must therefore pass.

A gate that blocks correct work is worse than a gate that misses a fault: the
agent is sent back to "fix" something that is right, and a person soon stops
trusting the gate and switches it off. So every time one of the shared flow
gates (`../../flows/shared/gates/`) is found blocking work that was in fact
fine, the input that fooled it goes here, and it stays here.
`src/false_blocks.test.ts` runs every case against the gate as it is now and
fails if any of them is blocked again.

## A case

One JSON file per case, named `<gate>--<what-it-is>.json`:

```json
{
  "gate": "doc-complete",
  "why": "What was right about this work, and what the gate wrongly took it for.",
  "seen": "Where it happened: a run id, an issue, a date. \"seed\" for a case written to guard a behaviour, not taken from an incident.",
  "options": {"doc": "spec", "sections": ["Summary"]},
  "outputs": {"slug": "csv-export"},
  "files": {
    "docs/features/csv-export/spec.md": "## Summary\r\nExports the table.\r\n"
  }
}
```

| Field     | Meaning                                                              |
| --------- | -------------------------------------------------------------------- |
| `gate`    | The gate's file name in `flows/shared/gates/`, without `.mjs`        |
| `why`     | Why the work was correct. Shown when the case fails                  |
| `seen`    | Where the false block was seen, how it was found, or `seed`          |
| `options` | The gate's `options`, as the loop file gave them                     |
| `outputs` | The run's outputs when the gate was judged                           |
| `files`   | The repository as it stood: path to content, with `\r\n` written out |

Files are written inline, not kept as files, so that neither Prettier nor
git's line-ending conversion can change the bytes a case depends on. Write a
character that cannot be seen as its escape (`\uFEFF` for a byte-order mark).
A case for a gate that runs a command gives the command a script among its
`files`, as `tests-run--report-with-a-byte-order-mark.json` does.

## Rules

- **Add a case when a gate blocks correct work,** in the same change that
  fixes the gate. The case must fail before the fix and pass after it.
- **Never delete a case** because it started failing. A failing case means the
  gate has gone back to accusing correct work: fix the gate.
- **Only correct work belongs here.** Work a gate rightly blocks is tested in
  `src/flows.test.ts`, which also proves each gate still catches what it
  should. This corpus only guards the other direction.

- **A fix that widens what a gate accepts gets a test of the other direction**
  in `src/gates_still_catch.test.ts`: the same way of writing, with the work
  not done, must still be refused.

## Where the cases come from

`seen` says so for each, and there are four kinds:

- **5 are seeds** (`"seen": "seed"`), written when the corpus was created to
  pin behaviour worth keeping. The gates already passed them.
- **9 were found by reading the gates** on 2026-11-28 and looking for correct
  work written in a way the gate did not expect: a byte-order mark, headings
  that are underlined, numbered or emphasised, tasks in a numbered list, ids
  set with underscores, code fenced with tildes, and so on. Each was run
  against the gate and seen to be blocked before the gate was fixed. They are
  real faults in the gates, and they are not incidents: nobody was held up by
  them.
- **4 were foreseen** while a gate was designed (2026-12-05).
- **None comes from a run.** No case here records a gate blocking someone's
  actual work. When that happens, the case says where in `seen`.
