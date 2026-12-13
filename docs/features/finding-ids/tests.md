# Review findings keep their ids — tests

Two behaviours are tested that spec.md does not word, both from the plan audit and the reading of the existing flow tests: a row whose severity is not one of the three words fails the gate (plan-audit F-1), and a review that sends the work back with no finding read from its table fails the gate, because such a review would otherwise keep nothing and a later review would be asked for nothing. The audit must carry both.

## Unit

What a gate may keep (`packages/core/src/loop/kept_review.test.ts`, `keptReviewSchema`):

- AC-1, AC-2 — "holds a verdict, whether it approved, findings and answers"; "keeps the first 300 characters of a problem"; "refuses a review with no verdict field"; "refuses the id …"
- AC-20 — "keeps a problem as one line with no control characters"
- AC-6 — "holds 200 findings"; "refuses more than 200 findings"
- AC-13 — "refuses the answer 'fixed' / 'Closed' / ''"
- "refuses the severity 'Blocker' / 'critical' / '' / 3" (plan-audit F-1)

The gate, given a document and the earlier findings by hand (`packages/harness/src/gate_findings_answered.test.ts`):

- AC-1 — "keeps each row of the findings table: its id, severity and problem"; "keeps no finding for a review that says there are none"; "reads the severity whatever its case or emphasis"; "takes the problem from the cells after the severity when no column is headed Problem"; "reads a cell that holds an escaped bar as one cell"; "reads a document with Windows line endings"; "keeps the first 300 characters of a problem"; "does not take an id in a sentence for a finding"; "does not take a table row inside a code block for a finding"; "fails when the review document is missing"; "fails when the document has no findings section"
- AC-2 — "keeps the verdict the run has recorded, and whether it approves"
- AC-5 — "fails on an id two rows have, naming it, and keeps the first row of each id"
- AC-6 — "passes a review of 200 findings"; "fails a review of more than 200 findings, saying 200 is the most"
- AC-8 — "asks for none when there is no earlier finding"; "asks for none when it is given no way to ask for earlier findings"
- AC-9 — "passes when every earlier finding is answered, and keeps the answers"; "reads an answer written as a table row / bold and a colon / a numbered line"
- AC-10, AC-12 — "fails when an earlier finding has no answer, naming it and showing the line to write"; "fails when the document has no section for the answers"; "does not take an answer from outside the answers section"; "still keeps the review when an answer is missing"
- AC-11 — "names 20 of the missing ids and gives the total"
- AC-13 — "takes another status word / a word before the status / a status inside a longer word / no status / the id after the status for no answer"; "counts a finding answered both ways as open"
- AC-14 — "takes no explanation / only punctuation for an explanation for no answer"
- AC-15 — "fails an approving review that leaves a Critical / an Important finding open, naming it"; "does not fail a review that sends the work back for leaving a finding open"
- AC-16 — "lets an approving review leave a Minor finding open"
- AC-17 — "judges a finding by the severity it was kept with, not the one the document gives it now"
- AC-23 — "passes without reading anything when its condition is not met"; "fails, telling a person, when its ids option cannot name a kind of id"
- AC-24 — "reads the ids, sections, output and approving word its options name"
- Beyond the specification — "fails on a row whose severity is not one of the three, naming the row"; "fails a review that sends the work back with its findings written as a list / a sentence / a table with no row, saying where a finding goes"; "asks for no finding of a review whose verdict is not set yet"

## Integration

The engine with a stand-in gate that keeps what the test tells it (`packages/core/src/engine/review_findings.test.ts`):

- AC-1, AC-2 — "is written into the event of the judging, with its verdict, findings and answers"; "is kept when the gate passes too"; "keeps the first 300 characters of a problem, on one line"; "leaves the ledger a chain that verifies"
- AC-6, AC-23 — "is left out when it does not fit, and the verdict of the gate stands"; "is left out when it holds more than 200 findings"
- AC-7 — "keeps nothing when the caller is refused"
- AC-8 — "are none on the first visit"; "are none in a new run"
- AC-9, AC-10 — "are the findings the visit before kept, each with its severity and problem"
- AC-4 — "do not include what an earlier judging of the same visit kept"; "count a visit as its last judging kept it"
- AC-17 — "keep the severity and problem a finding was first kept with"
- AC-18 — "are those of every earlier visit, answered before or not"
- AC-25 — "are none after a visit whose judging kept nothing"; "says the same for a run whose judgings kept nothing"
- AC-19 — "lists each earlier finding with its id, severity and problem"; "says how an earlier finding is answered"; "shows 50 of them with the total when there are more"; "has no such section on a first visit / in a phase that kept no review / when no run is open"; and, for the session that writes the review, "name no earlier finding on a first visit", "list the earlier findings on a later visit", "keep one fingerprint whether or not there are earlier findings"
- AC-3 — "shows the findings as they were kept, whatever is said afterwards"
- AC-20 — "prints a finding on one line, without control characters"; "prints the first 120 characters of a long problem, and keeps the whole of it in the view" (added on the return visit: the status text has a limit of its own, so a line shows the start of a problem)
- AC-26 — "reads 200 findings from each of nine visits within 500 ms"
- AC-21 — "lists each finding of a review that sent the work back, with how it ended"; "gives a finding the answer of the last visit that answered it"; "calls a finding not answered while the work is still out for changes"
- AC-22 — "says in one line when no review sent the work back"

The shipped flows as installed (`packages/harness/src/flows_finding_ids.test.ts`), for each of feature, bug, migration, security and tech-debt:

- AC-24 — "holds its review phase to the findings of earlier reviews"; "asks for it in no other phase"; "installs the gate"
- AC-23 — "quick / spike / onboard does not ask for it"
- AC-12, AC-27 — "tells the reviewing session how an earlier finding is answered"
- AC-21, AC-22 — "has a report that lists the findings that sent the work back, or says none did"
- AC-19 — "print the earlier findings as material, inside a tag that carries the fingerprint"

## End to end

The engine with the shipped gate and a review document on disk, through two and three visits (`packages/harness/src/gate_findings_answered_engine.test.ts`):

- AC-3, AC-10 — "does not pass with a document rewritten without the earlier findings"; "does not pass by giving an earlier id to another finding"
- AC-9, AC-16 — "passes when each earlier finding is answered"
- AC-15 — "does not approve over a Critical finding answered open"
- AC-18 — "asks again on a third visit for what the second closed"
- AC-19 — "is told in the status which findings to answer"
- AC-8 — "is asked for no answer"

Added on the return visit from the first review (review.md R-1, R-3, R-4):

- AC-1, AC-23 (R-1) — `packages/core/src/loop/gates_kept_review.test.ts`: "is carried on the result of a gate that passes"; "… that fails"; "is absent from the result of a gate that hands none back"; "is left out when it does not fit, and the verdict and message of the gate stand"; "is still carried when a waiver sets every finding of the gate aside"; "is still carried when a waiver sets only some findings aside". These pass against the build as it stands: they hold a line that had no test.
- AC-20 (R-3) — "print an earlier problem without angle brackets, so it cannot close the tag it is printed in" (`review_findings.test.ts`). Fails until T-32.
- AC-1 (R-4) — "takes the id a first cell starts with, whatever follows it there" (`gate_findings_answered.test.ts`). Fails until T-33.

An existing test was corrected on a return visit from the build: "all fifteen install side by side" (`packages/harness/src/flows.test.ts`) lists every shipped gate by name, and now lists `findings-answered` (AC-24).

AC-27 is a document; the flow tests above check the words of the skills, and the guide is read in the audit.

Not tested: the 5,000-event limit of the reading (plan-audit F-4).
