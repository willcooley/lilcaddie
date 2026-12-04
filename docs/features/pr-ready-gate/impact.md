# A gate that judges the pull request — impact

## Files and modules touched

| File or module                                                                                                             | New, changed or removed                                       | What depends on it                                                            |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `packages/harness/flows/shared/gates/pr-ready.mjs`                                                                         | new: the gate                                                 | every project that installs a flow, where it is copied to `.lilcaddie/gates/` |
| `packages/harness/flows/shared/gates/lib/answers.mjs`                                                                      | new: finds a JSON answer among other lines a tool printed     | the gate                                                                      |
| `packages/harness/src/gate_pr_ready.test.ts`                                                                               | new: the gate's tests                                         | nothing                                                                       |
| `packages/harness/src/flows.test.ts`                                                                                       | changed: the written list of installed gates gains one name   | nothing                                                                       |
| `packages/harness/README.md`                                                                                               | changed: the gate, and how its commands are set               | readers                                                                       |
| `docs/GUIDE.md`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md` | changed: the gate, a loop phase that uses it, what is untried | the web page; `lilcaddie ask`                                                 |

No file of `core`, of the command line or of the MCP server changes.

## Behaviour that changes

Nothing existing changes for a run: no shipped loop uses the gate. Two
things a person will notice:

- After the next `lilcaddie update` or flow install, `.lilcaddie/gates/`
  holds two more files, so `lilcaddie trust` asks about the definitions
  again, as it does for any change to them. `lilcaddie doctor` then counts
  one more custom gate.
- A loop that names the gate starts running `gh` when that phase is judged.

## Risks

| Risk                                                                          | Likelihood             | Effect                                                        | How it will be caught                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The gate fails correct work because it misreads the tool's answer             | medium                 | a phase that should pass is sent back, and attempts are spent | answers it cannot read are "could not judge", never "failed" (AC-16); tests with the tool's real answers as recorded today, with other lines around them (AC-21); a case added to the false-block corpus for an answer with hints before it |
| The tool changes its fields or words                                          | medium                 | the gate cannot judge                                         | it decides from JSON fields it asked for by name; an unreadable answer is not judged and shows the tool's last lines; the commands are settings                                                                                             |
| A check's name or address carries text meant to mislead the agent or flood it | low                    | the agent is shown a long or crafted line                     | names are put on one line and cut to 200 characters, 10 at most (AC-5, AC-17); tests at the limits                                                                                                                                          |
| The gate waits half an hour while a person watches a terminal                 | low                    | a slow advance                                                | the wait is 0 unless the loop sets it, 30 minutes at most (AC-8); each look is one command with its own time limit                                                                                                                          |
| The gate's command is abused to change the pull request                       | low                    | something is merged or commented by a gate                    | the gate runs only the two commands in the loop file or its two read-only defaults and builds nothing from what it reads (AC-19); the loop file is a person's and trusted                                                                   |
| The written list of gates in `flows.test.ts` is forgotten                     | certain if not planned | a failing test                                                | planned as a task, and changed in the tests phase                                                                                                                                                                                           |
| It is never tried against a pull request that fails                           | medium                 | untested paths in real use                                    | tests use recorded answers; the verification phase asks a real public pull request; what was not seen is listed in the roadmap                                                                                                              |

## Data and migrations

None. No table, no event kind, no setting in `config.json`. The gate's
options live in a loop file a person writes.

## Rollback

Take the phase out of the loop. To take the gate out of lilcaddie, revert
the code; `lilcaddie update` then leaves the two files in projects that
already have them, where they do nothing unless a loop names the gate.
