# The review method on the record — research

## Question

How should a run record who reviewed a change and how independent they were of its author: as a plain field lilcaddie keeps with the review's evidence, or as a signed attestation in a format other tools read?

## Options

- **OPT-1** Write it by hand with what the repository already has: a `method` kept with the evidence record and its ledger event, using the caveat evidence already carries. No new dependency.
- **OPT-2** Record the review as an in-toto attestation, signed with the `sigstore` package: a statement naming the change and a predicate saying who reviewed it and how.
- **OPT-3** Use `@actions/attest`, GitHub's wrapper that writes an in-toto statement and signs it through Sigstore from a GitHub Actions run.

What the search found about the practice itself, which bears on all three:

- SLSA's source track makes independent review its highest level: level 4 asks that two trusted persons review every change to a protected branch. Commentary on it notes what it does not solve: collusion, rubber-stamp reviews, and one person with a second account. That is the same limit the specification states here: a stated method is not a proof.
- Studies of language models judging work find that a model rates work more favourably when it takes the work to be its own, and one finds the effect largest on incorrect code. One 2026 preprint found no such effect for revisions of text across four models. None of the pages found compares a review made in the authoring session with one made in a fresh session of the same model, so "weaker" is a reasonable caution, not a measured amount.

## Comparison

| Option | Weekly downloads | Stars                          | Last release     | Licence    | Fits our code?                                                                                                                                            | Cost of leaving later                                |
| ------ | ---------------- | ------------------------------ | ---------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| OPT-1  | n/a              | n/a                            | n/a              | n/a        | yes: evidence already has a caveat column, a gate option that refuses caveats, and a ledger event each row is held to                                     | none                                                 |
| OPT-2  | 14,422,173       | 189 (sigstore/sigstore-js)     | 9 December 2026  | Apache-2.0 | no: signing asks a public transparency log and an identity provider over the network, and lilcaddie's ledger and its own signing already bind each record | medium: a second signing path to keep and to explain |
| OPT-3  | 35,624           | 5,922 (actions/toolkit, whole) | 26 February 2026 | MIT        | no: it runs inside GitHub Actions, and a review here is recorded on a developer's machine during a run                                                    | medium                                               |

The stars of OPT-3 are those of the whole `actions/toolkit` repository, which holds many packages; they say little about this one.

## Recommendation

OPT-1, because the record this feature needs is two words and a caveat, and the place for them exists: an evidence row, the event it is held to, and a gate that can already refuse a record with a caveat when lilcaddie ran the command itself. An attestation format answers a different question, whether a party outside can verify who signed what, and neither package helps with the hard part, which is knowing that a session that says it is separate truly is. Adding either would be a new dependency and a network call for no gain in what a person approving a run can rely on.

What would change this recommendation: a need to hand a review's record to a system outside lilcaddie that reads in-toto attestations (a registry, a deployment gate); then OPT-2, as an export of what OPT-1 records. Or a way for lilcaddie to observe the reviewing session's identity, which would make a signed statement by that session worth having.

## Sources

- https://slsa.dev/spec/v1.2/source-requirements — source track level 4: two trusted persons review every change to protected branches. Read on 12 December 2026 (through a search result's summary of the page).
- https://nhimg.org/slsa-source-track-guide — what two-party review does not address: collusion, rubber-stamp reviews, a second account. Read on 12 December 2026 (search summary).
- https://arxiv.org/html/2603.04582v1 — models rate an action more favourably when it is framed as their own; largest on incorrect code. Read on 12 December 2026 (search summary).
- https://arxiv.org/abs/2606.20093 — a preprint finding no detectable self-preference in revisions across four models. Read on 12 December 2026 (search summary).
- https://www.npmjs.com/package/sigstore — version 5.0.2, Apache-2.0, released 9 December 2026; 14,422,173 downloads in the week of 5 to 11 December 2026 (from `api.npmjs.org/downloads/point/last-week/sigstore` and `registry.npmjs.org/sigstore`). Read on 12 December 2026.
- https://github.com/sigstore/sigstore-js — 189 stars, last push 11 December 2026, not archived (from the GitHub API). Read on 12 December 2026.
- https://www.npmjs.com/package/@actions/attest — version 3.2.0, MIT, released 26 February 2026; 35,624 downloads in the same week; it writes in-toto statements signed with a Sigstore certificate. Read on 12 December 2026.
- https://github.com/actions/toolkit — 5,922 stars for the whole toolkit, last push 12 December 2026. Read on 12 December 2026.
- https://github.com/in-toto/attestation — the attestation format's repository: 407 stars, last push 11 December 2026. Read on 12 December 2026.
