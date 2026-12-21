# Approve while away — tests

Four new test files, run on 2026-12-20 before any of the feature exists. Every
new test fails because the behaviour is missing, except the ones marked "(holds
today)", which hold what a criterion says must stay as it is. Apart from one named below, no test that
was there before the feature changed. A phone is stood in for by a passkey made in software: the same kind
of key and the same signed bytes. Every answer in them is handed in with an
agent's mark set, as the chat will do it.

The run came back to this phase from the build, for two reasons. One test was
wrong: "is refused where the key was added to the approvers after the run
began, by whoever edited the file" set the agent's mark before its own setup,
so the setup was refused and the feature was never reached. The mark is now set
after the setup; what the test asserts is unchanged. And `doctor --away` was
found to say something the feature makes untrue, so it has tests of its own.
Of all the new tests, only the two of those marked "(new)" fail now, because
the rest of the feature is built.

After the code review the run came back here once more. Tests were added for
R-1 to R-6 and R-11, and failed until the code was changed. The fixtures are git
repositories now, because a run whose files cannot be fingerprinted is no longer
approved from a phone. R-7 changes only words and R-10 only where one rule is
written: the tests there hold both. One more visit corrected the order of the
sandbox test's own setup, and added the round trip for a run: opening the page
in Chrome had shown that it refused every real run, which a made-up fingerprint
in its unit test hid.

The second review added R-12 to R-16. R-14 to R-16 have tests, which failed
until the code was changed; R-12 and R-13 are about documents.

The security review changed one test that was there before:
`apps/cli/src/guide.test.ts` looks a command up among whole words instead of by
a pattern made from its name, so the scanner has nothing to report. It asks no
less: a name with a hyphen must now match whole.

## Unit

- AC-21 `packages/core/src/engine/phone_code.test.ts` — "is read as the fields it holds, with the spaces a chat puts around it left out"; "is refused past 32,768 characters before anything of it is read"; and "is refused as …" for nothing, other words, a letter changed, a code cut short, a kind no phone answers with, a field too many and a run that is not one.
- AC-7, AC-9 `packages/core/src/device/signing_page.test.ts` — "shows a decision’s words from the text to be signed, and offers to approve or reject it"; "shows a character that would turn the text round as a mark"; "offers nothing to sign for …, and says so" for an answer no phone gives, a field it does not show, a word said twice, an address cut short and an address with nothing to answer.
- AC-8 `packages/core/src/device/signing_page.test.ts` — "shows a run’s phase and what it rested on, and offers no way to reject a run".
- AC-9 `packages/core/src/device/signing_page.test.ts` — "shows … as it should" for a blank that is not a space, variation selectors and heaped marks (R-4, R-5); "offers nothing to sign inside another site’s frame"; "stops unpacking an address that holds more than a request does" (R-11); "offers nothing to sign for …" a run with no fingerprint of its files (R-1), a request over an hour old and one dated ahead of the phone's clock (R-3).
- AC-7, AC-8 `packages/core/src/device/signing_page.test.ts` — "is the committed site/…" for the page's three files.
- AC-7, AC-8 `packages/core/src/orchestrator/worktree.test.ts` — "is the main checkout’s folder, from it and from a worktree of another name"; "is the folder’s own name outside a repository"; "of a worktree of the bare … is …" (R-2, R-15).
- AC-9 `packages/core/src/device/signing_page.test.ts` — "says the browser may be too old where it cannot read the pattern for unseen characters" (R-14).

## Integration

- AC-1 `packages/core/src/engine/phone.test.ts` — "records a held decision as approved by the phone’s name".
- AC-2 `packages/core/src/engine/phone.test.ts` — "records a held decision as rejected by the phone’s name".
- AC-3, AC-4 `packages/core/src/engine/phone.test.ts` — "records an approval of the run’s phase, sets an escalated run to active, and lets it complete".
- AC-5 `packages/core/src/engine/phone.test.ts` — "is refused for a run that holds decisions, naming each".
- AC-6 `packages/core/src/engine/phone.test.ts` — "is for the first held decision where nothing is named, and for each by its id".
- AC-7, AC-8 `packages/core/src/engine/phone.test.ts` — "holds the decision’s question, choice and reason, the run’s goal and the repository’s name"; "holds the run’s phase, its goal, what it rested on and the repository’s name".
- AC-9 `packages/core/src/engine/phone.test.ts` — "is refused where the phone was shown other words than the record holds".
- AC-10 `packages/core/src/engine/phone.test.ts` — "is refused for a run whose residue cannot be read".
- AC-11 `packages/core/src/engine/phone.test.ts` — "marks where its text was cut only past 6,000 characters", at 6,000 and at 6,001.
- AC-12 `packages/core/src/engine/phone.test.ts` — "is refused as human-only without a proof, and records nothing".
- AC-13 `packages/core/src/engine/phone.test.ts` — "is refused where another key made the proof, and records nothing"; "is refused for a phone nobody enrolled, and records nothing"; "is refused for a phone enrolled on a page this computer served, and records nothing"; "is refused where the key was added to the approvers after the run began, by whoever edited the file"; "is refused where the approvers changed after the run began".
- AC-14 `packages/core/src/engine/phone.test.ts` — "is refused where the proof was made for the other decision"; "… for the phase before"; "… for the run before"; "… to approve and the answer rejects".
- AC-15 `packages/core/src/engine/phone.test.ts` — "is refused where the same answer was already recorded".
- AC-16 `packages/core/src/engine/phone.test.ts` — "is refused where the run recorded something since, saying to ask again".
- AC-17 `packages/core/src/engine/phone.test.ts` — "is refused where a file changed since a run’s approval was asked for, saying to ask again".
- AC-18 `packages/core/src/engine/phone.test.ts` — "is taken an hour after it was asked for, and refused a millisecond later"; "is refused where it says it was asked for in the future".
- AC-20 `packages/core/src/engine/phone.test.ts` — "cannot be given with `approve` or `reject` by an agent" (holds today).
- AC-22 `packages/core/src/engine/phone.test.ts` — "is refused where no phone is enrolled, saying how the owner enrolls one"; "is refused for a phone enrolled on a page this computer served".
- AC-23, AC-24 `packages/core/src/engine/phone.test.ts` — "keeps the proof in the record, where the check of signed actions verifies it".
- AC-25 `packages/core/src/engine/phone.test.ts` — "says how the owner answers from an enrolled phone"; "says it too where the run goes on while a decision is held"; "says nothing of a phone where nothing waits for the owner" and "… where none is enrolled on the website’s page" (both hold today).
- AC-19 `packages/core/src/device/signing_page.test.ts` — "keeps no passkey for an agent"; "keeps nothing for a code that is not whole".

- AC-25 `apps/cli/src/cli_away.test.ts` — "says a phone enrolled on the website’s page can answer from the chat, with no sandbox" (new); "does not say it of a device enrolled on a page this computer served" (holds today).
- AC-22 `apps/cli/src/cli_away.test.ts` — "says how to enroll a phone where no device is enrolled" (new).

- AC-17 `packages/core/src/engine/phone.test.ts` — "is refused for a run whose files git cannot read, sending the owner to the computer"; "is refused where the run was signed for with no fingerprint of its files" (R-1).
- AC-7, AC-8 `packages/core/src/engine/phone.test.ts` — "names the repository, not the folder, where the run is in a linked worktree"; "says the repository’s name is not known in the sandbox, where every one has the same folder"; "is refused where the record in use is not the repository’s own", for a request and for an answer (R-2); "holds why the run stopped, where approving it starts it again" (R-6).

## End to end

- AC-1, AC-2, AC-9 `packages/core/src/device/signing_page.test.ts` — "gives a code the engine takes when the owner presses approve", and reject: the page's own script, run on an address the engine wrote, gives a code the engine records.
- AC-3, AC-8 `packages/core/src/device/signing_page.test.ts` — "gives a code the engine takes for a run, whose files git can say".
- AC-19 `packages/core/src/device/signing_page.test.ts` — "makes a passkey whose code is kept to be confirmed, with the fingerprint the page shows".
- AC-1, AC-6, AC-12, AC-13, AC-19, AC-20, AC-22 `apps/cli/src/cli_device_phone.test.ts` — ten tests of `device link`, `device answer`, `device add --site` and `--code`, run as an agent's shell runs them, and `approve` and `reject` refused as before (holds today).

## Not tested

- A real phone, and whether the Claude app's own browser offers passkeys: only the owner can try those, once the page is published.
