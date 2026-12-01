# Reference design draft (JavaScript) — not working code

**Status: never executed.** These files are what remains of lilcaddie's first
design pass, written in plain JavaScript before the project moved to
TypeScript. They were never run, tested or linted.

Everything else in that draft has been ported to `packages/` and `apps/`, and
the ported files were removed from this directory so that nothing here can be
mistaken for the current design. The originals are in the repository's first
commit.

Treat what is left as **notes to design from, not code to copy**:

- Do not import from it. Nothing in `packages/` or `apps/` may depend on it.
- When a piece is built, follow `docs/ENGINEERING.md`, and delete its file
  here.
- Expect the draft to be wrong in the ways the ported parts were: it did not
  close resources on failure paths, it trusted input without parsing it, and
  it coerced values where it should have refused them.

## What is left, and why

| File             | What it sketches                                                           | Needed for                                     |
| ---------------- | -------------------------------------------------------------------------- | ---------------------------------------------- |
| `frontmatter.js` | A small YAML-subset parser for `SKILL.md` frontmatter                      | `sync` (compiling skills and commands)         |
| `config.js`      | Headless invocations for each harness ("drivers"), and sandbox defaults    | the autonomous driver (`lilcaddie run`), sandbox |
| `bin_lilcaddie.js` | A CLI entry that answers the per-tool-call hook without loading the engine | making hooks fast (see `ARCHITECTURE.md` §8)   |

`config.js` also contains project discovery and config merging, which were
ported to `packages/core/src/project`; only its driver and sandbox defaults
are still of interest.

Never designed, even as a draft: `sync` itself, the autonomous driver's loop,
and the Docker sandbox image and runner. `sync` and the sandbox have since
been built without these files (`packages/harness/src/sync.ts`,
`packages/harness/src/sandbox.ts`); the autonomous driver has not.
