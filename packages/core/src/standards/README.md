# standards

The `standards` gate: holding a run's work to published standards (OWASP
ASVS, NIST SP 800-63B, CWE, architecture patterns) through fixed checks
that the agent cannot edit, skip or pass for itself. The library is data, in
`@lilcaddie/standards`; this folder reads it, resolves what a run owes, and
judges it. Why it is built this way is in
[`docs/design/rule-packs.md`](../../../../docs/design/rule-packs.md).

| File          | Holds                                                                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `schema.ts`   | The zod schemas: the library, a project's own pack, a binding, the profile, a catalogue, and the five kinds of check                                                                                   |
| `library.ts`  | `parseLibrary` (hashed with `canonicalJson`), `checkLibrary` and `checkProjectPack`, the ASVS import, the library as Markdown                                                                          |
| `project.ts`  | Reading `.lilcaddie/standards/`: `profile.json`, `bindings/`, `packs/`, `catalogues/`; every file read is hashed                                                                                       |
| `spec.ts`     | `readTags`: the `## Capabilities` section of a specification                                                                                                                                           |
| `resolve.ts`  | `resolveObligations`: the level from the profile, the packs the tags pull in, the patterns the signals call for, the manifest and its hash                                                             |
| `grep.ts`     | The files a check reads, from the repository or from memory (for samples), bounded at 50,000                                                                                                           |
| `checks.ts`   | Judging a control: `grep`, `cases` (JSON lines to the project's adapter), `http` (requests to the running service), `concept`, `command`                                                               |
| `backstop.ts` | Capabilities the code shows and the specification never tagged                                                                                                                                         |
| `bindings.ts` | `tryBinding`: every check against its good and bad samples, a `command` check in a git repository of its own under `.lilcaddie/state/standards`; `approvedBinding`: the one a person approved, by hash |
| `record.ts`   | What a gate records: the stage, the manifest, the library's version and hash, the level, the controls and each result                                                                                  |
| `render.ts`   | The obligations as Markdown, the verdict lines, `explainStandard`                                                                                                                                      |
| `gate.ts`     | `standardsGate`: the four stages                                                                                                                                                                       |

## The four stages

| Stage      | Where                      | Passes when                                                                                                                                                                                                                                                                         |
| ---------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resolve`  | End of a specification     | The spec's tags are read, the profile and every project pack stand as a person approved them (one approved and then removed fails), the backstop could read every file it had to and finds nothing untagged, and nothing resolved earlier in the run was dropped without a sign-off |
| `enforce`  | Verification               | `resolve` held earlier in the run, and every obligation's checks pass. A check that cannot be judged fails                                                                                                                                                                          |
| `bindings` | The `bind` flow's draft    | Every binding is valid and each `grep` check tells its samples apart                                                                                                                                                                                                                |
| `approved` | The `bind` flow's approval | A person approved the binding as it stands, and every check, the `command` checks too, tells its samples apart                                                                                                                                                                      |

## How data moves

```
spec.md ## Capabilities ─┐
profile.json ────────────┤
library (bundled, or     ├─► resolveObligations ─► manifest + hash ─► gate_results.evidence
 kept by hash) ──────────┤                                               (the ledger: standards.*)
approved packs, sign-offs┘
                                     │ enforce
                                     ▼
                 judgeControl ◄── approved binding, adapter, running service
```

The library is copied into `standard_documents` by hash the first time a
gate uses it (`keepBundledLibrary` in `../engine/standards.ts`), and a run
reads back the hash its first record names: an upgrade mid-run changes
nothing. A person's decisions are `standard_signoffs`, each a signed
`standards.signed` event: `approve` (the profile, a binding or a
pack, by hash; a binding's hash covers the files its adapter runs),
`not-applicable` (a control, or `capability:<tag>`), `drop` (for one run),
`lower-level`. Each has a reason, and `standards.revoked` ends one.

## Adding a kind of check

1. Add its schema to `projectCheck` in `schema.ts`, and to `libraryCheck`
   too unless it runs a program (only a pack a person approved may).
2. Judge it in `judgeCheck` in `checks.ts`; the `switch` ends in
   `assertNever`, so typecheck names the place.
3. Test its failure path: a check that cannot judge says `unjudged`, which
   fails the gate.
