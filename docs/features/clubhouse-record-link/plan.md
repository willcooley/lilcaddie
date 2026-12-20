# Clubhouse: a checkout's record reaches the organisation's server — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place. AC-24 to AC-27 rest on the checkout's key and seal, which exist only in the uncommitted security work. Not a conflict; a condition on starting, below.
- spec.md against impact.md: every risk is met by a criterion or a task. An event removed beside a break is met in U-2: a record names the stretches it leaves out, so any other break is refused. No conflicts.
- research.md against investigation.md: OPT-2, OPT-6 and OPT-8 fit what was found. File names and lint for Kotlin have no convention here yet; the architecture decides. No conflicts.
- plan-audit.md: all 14 findings of the second audit, like the 21 of the first, are answered here or in architecture.md; none needed a change to spec.md.
- Names: "record", "level" and "mark" are used as spec.md defines them. "Bundle" means only lilcaddie's existing export. No conflicts.
- Unknowns carried forward: the owner's agreement to a JDK, Docker and the new packages, and the landing of the security work. Each stops the build and not the planning.

- Code review, first visit: every Critical and Important finding of review.md has a task below, as have the Minor ones fixed with them (R-11's address rule, R-19, R-20, R-22, R-23, R-25, R-27, R-28, R-29, R-34, R-37, R-41). Files those fixes need were added to the units that own their neighbours (D-17).
- R-9, R-12, R-15 and R-33, and the warning R-36 asks to assert, ask for tests and no change to the code: written in the tests phase and listed in tests.md. R-41's check of `messages.json` is a test too; its README line is a task.
- R-18 left: lilcaddie gives run ids of `newId`, `r_` with base-36 and hex, and loop names match `NAME_PATTERN`; both always pass the server's check. Only a record not made by lilcaddie meets the 400.
- R-21 left: `loopHash` and `endedAt` are read to refuse a record without them; keeping them unread is the format's check, not dead code.
- R-24 left: a server reached under another name than its own refuses the link with its own address in the reason, which says what to type.
- R-26 left: revoking twice changes nothing on the server, so the button offered again does no harm.
- R-30 left: a cache in CI adds an action and a supply-chain setting; that is the owner's to choose.
- R-31 left: `newId` has no kind for a claim, and adding one changes `@lilcaddie/shared`'s ids for a token that is never shown and lives only while a send is under way.
- R-32 left: `architecture.md` chose a claim without an event; it is not edited in the build phases.
- R-35 left: a lost key makes the server refuse with "not linked", whose hint says to link again; that puts it right.
- R-36's run that ends under a broken file stays unqueued: the warning names the file and its three levels, and a test now holds it.
- R-38, R-39, R-40 and R-42 left as Minor: no behaviour a person relies on.
- R-43 and R-44 left: test names and test files are not changed after the tests were written.

- Code review, second visit: every Important finding, R-45 to R-59, has a task above or a test (R-49, R-53, R-54 and R-55 ask for tests only, written in the tests phase and listed in tests.md; R-56 has both), as have the Minor ones fixed with them (R-60, R-61, R-68, R-74, R-76 to R-81, R-83). Files those fixes need were added to the units that own their neighbours, as on the first visit.
- R-62 left: a reader is a signed-in person of the organisation, and a limit for each one is a feature of its own.
- R-63 left: `UploadTimeout` limits uploads of records, the only routes that take a body of any size; `sha256` sits in `access/` beside the other digests of what a checkout sends, though only checkout and record call it (R-106). `CanonicalJsonTest` is not moved, as tests are not moved on a return visit.
- R-64 left: a loop name over 200 characters is one no loop in this repository comes near; giving lilcaddie's names a length limit changes `@lilcaddie/shared` for every loop.
- R-65 left: a page from a captive portal or a proxy is refused for good, and the person sees why in `clubhouse sent` and can send it again with `clubhouse send`; telling such answers apart from a server's needs a sample of each.
- R-66 left: every engine that sends is built by `openProject`, which always hands the check in; the tests that build one without it hand in their own sending.
- R-67 left: the rule is about addresses, which is shared's kind of primitive, and the viewer's notices are expected to use it next.
- R-69 left: the 25 ms fall on each tool call only while a record waits and sending is held, which a person ends by agreeing to the files.
- R-70 left: noted here; D8's exceptions are the owner's to write in `docs/ENGINEERING.md`, which no unit of this run owns, and until then are named in the line for R-149 (corrected for R-214).
- R-71 left: a lost key is put right by linking again and sending each held run with `clubhouse send`; holding sending where the key differs needs the linked key kept, a change of the stored link.
- R-72 left: the line raises only the time limit of that file's tests and weakens no assertion; it is named to the owner.
- R-73 left: tests are not renamed on a return visit; the test's body is right.
- R-75 left: a missing page token is the page's own fault, never a person's, and the server's answer to it is shared by every route; the session it leaves is ended by the next sign out.
- R-82 left: tests are not reworked for their form on a return visit.
- R-84 left: a Gradle cache in CI is the owner's to choose, as a change to what CI trusts.

- Code review, third visit: every Important finding, R-85 to R-98, has a task above or a test (R-87, R-88, R-89, R-91, R-96 and R-97 ask for tests only, written in the tests phase and listed in tests.md), as have the Minor ones fixed with them (R-99, R-101 to R-105, R-107, R-109, R-110, R-111, R-114 by tests, R-116 to R-120, R-123).
- R-100 left: replaying a header needs one under 5 minutes old, which only its sender or whoever reads its connection holds, and the server's address is https outside one machine.
- R-106: R-63's line above now gives the true reason.
- R-108 left: `architecture.md` is not changed by the phases that build; what is true now is written in `packages/core/src/forward/README.md` and `docs/ARCHITECTURE.md`.
- R-112, R-113 left: tests are not reworked for their form on a return visit, those added on the last one included.
- R-115 left: `--print` prints a command for a person to read and run; the held reason it leads to names `lilcaddie trust`, after which the sandbox's own command sends.
- Fourth visit to the tests: two fixed tests contradicted the third visit's, wanting the lilcaddie home to hold `trusted.json` alone; their expectations now name the `agreements` folder and the agreement file. `packages/core/src/project/README.md` belongs to no unit, so its `trust.ts` row is left as it is.
- Code review, fourth visit: every Important finding, R-125 to R-137, has a task above, apart from R-130 and R-131, which asked for tests only (written in the tests phase and listed in tests.md); R-132 holds for `currentAgreement` (T-221) and is left for `Engine.buildRecord`, the engine's own reading of a record at a level its caller chooses, through which `record.test.ts` reads every record: an open project gives tests no store of its own, so taking it away would open the store to them. Minor ones fixed with them: R-138, R-139, R-143, R-147, R-148, R-151 to R-153, R-155, R-156, R-158. R-144, R-146 and R-157 were dealt with by tests.
- R-140 left: an unlinked checkout keeps no bundle and queues nothing, so there is no record of a taken-in run to preview there.
- R-141 left: the read is bounded at about four deferrals an hour for each waiting record.
- R-142 left: `bundle export` is a person's request and its callers take `E_INVALID_INPUT`; the text of the limit is one.
- R-145 left: a running container holds its folder mounted, so it cannot be removed while one runs; each is an empty folder.
- R-149 left: the exceptions belong under D8, which is the owner's to write; until then they are named here: a claim takes a row with no event (line 20), and a deferral that changes `record_deliveries` writes `record.deferred` only once a kind an hour.
- R-150 left, its reason corrected after the fifth visit (R-174): a 4xx without Clubhouse's code is refused for good because waiting would retry, at the backed-off pace, a refusal nothing here can mend; it holds no other record back, since the record with the fewest attempts is sent first. Once it is put right a person sends a run of this checkout again with `clubhouse send`, and takes a taken-in run's bundle in again (T-246, T-247).
- R-154 left: only while a later record of the same run arrives during the opening; opening it again shows the right mark, and nothing stored is wrong.
- R-158, for the run's own `architecture.md`, left: it records the design as agreed; `docs/ARCHITECTURE.md` says what is built (T-238).
- R-159 left: hashing the definitions is a read of a few small files, done only while a record waits and a link exists.
- Code review, fifth visit: R-160 and every Important finding, R-161 to R-172, have a task above, apart from R-163, R-166, R-167 and R-169, which asked for tests only (written in the tests phase and listed in tests.md). Minor ones fixed with them: R-173, R-176 to R-187, R-189, R-191 to R-196, R-198, R-199, R-201. R-188, R-190, R-197, R-200, R-202 and R-203 were dealt with in the tests and in tests.md.
- R-174: the reason for R-150 is corrected above.
- R-173: R-145's reason was untrue: `lilcaddie trust` writes the agreement folder for every repository, as three tests of `trust.test.ts` hold, and only a repository with a Clubhouse setting has it mounted. It is left so: a folder of one small file per agreed repository, read by no container until the repository gains a setting, which then finds it ready.
- R-175: line 34's "written in docs/ENGINEERING.md" names where the exceptions belong; until the owner writes them there, they are named in the line for R-149.
- Code review, sixth visit: every Important finding needing code, and the Minor ones fixed with them, has a task above. R-204, R-207, R-215, R-222, R-224, R-227 and R-229 asked for tests only, written in the tests phase and listed in tests.md; R-233's test comments were corrected there too. R-214 is answered by the correction of the line for R-70.
- R-210 left: a container is given an agreement only to exactly the definitions, address and level a person agreed to, so a repository whose own git names a trusted one's checkouts can send only what a person agreed to send, to the server they agreed to; nothing leaves that was not agreed.
- Code review, seventh visit: every Important finding needing code, and the Minor ones fixed with them, has a task above. R-235, R-236, R-241, R-242, R-243, R-245, R-246, R-248, R-250, R-251, R-253, R-256, R-258 and R-259 asked for tests only, written in the tests phase and listed in tests.md.
- Code review, eighth visit: every Important finding needing code, and the Minor ones fixed with them, has a task above. R-260, R-261, R-262, R-266, R-267, R-272, R-275, R-278 and R-279 asked for tests only, and are answered by the tests listed in tests.md.
- Code review, ninth visit: every Important finding needing code, and the Minor ones fixed with them, has a task above. R-280, R-283, R-287, R-289, R-290 and R-291 asked for tests only, and are answered by the tests listed in tests.md.
- Code review, tenth visit: every Important finding needing code, and the Minor ones fixed with them, has a task above. R-295, R-297, R-304 and R-305 asked for tests only, and are answered by the tests listed in tests.md.
- Code review, eleventh visit: every Important finding needing code, and the Minor ones fixed with them, has a task above. R-307, R-308 and R-313 asked for tests only, and are answered by the tests listed in tests.md.
- Code review, twelfth visit: every Important finding needing code, and the Minor ones fixed with them, has a task above. R-318 is answered in the server README, as decision d_mxr8hkunbc9aad records: a key is kept out of the log where it is read as a key and by the settings reader, and a setting pointed at a key holds it as its value. R-326's case on a case-sensitive system is left: a folder differing only in case from the checkout beside it is not met in practice, and holding it would need a test that runs on one system only. R-320, R-321, R-323, R-324 and R-327 asked for tests only, and are answered by the tests listed in tests.md.
- Code review, thirteenth visit: every Important finding needing code, and the Minor ones fixed with them, has a task above. R-339 is answered by R-333's start of a folder. R-340's checkout alone before a full stop, written `..`, is left: nothing `attemptSend` reaches writes one, and writing the checkout otherwise would change what every earlier test holds. R-344: the `<state folder>` sentence of T-376 went in `packages/viewer/src/docs/sections/commands.ts`, which U-12 owns, the section that describes the Clubhouse commands, not in `security.ts`. R-334, R-335, R-336 and R-337 asked for tests only, and are answered by the tests listed in tests.md.
- Code review, fourteenth visit: R-345, R-346, R-348, R-349 and R-350 asked for tests only, and are answered by the tests listed in tests.md; R-347 has a task above. R-351: the checkout followed by its separator and a full stop, written `in ..`, is left under the thirteenth visit's note on R-340, for the same reason: nothing `attemptSend` reaches writes one. R-352 is left: the test it names is a whole test, and a test may not be deleted once written; its checks repeat the exact comparison beside it but cannot pass where that one fails.
- Code review, fifteenth visit: R-353, R-354, R-355 and R-358 asked for tests or test comments only, and are answered by the tests listed in tests.md; R-357 has a task above. R-356 is left: a state folder reached by an extended-length path (`\\?\`) needs a person to set `LILCADDIE_DB` or `LILCADDIE_ROOT` to one, and every reason built from paths lilcaddie resolves itself is rid of them; it is noted for later.
- R-121 left: an answer of another shape with a success status may be a server that kept the record under another program; sending it again could store it twice, so it is refused, and the person can send it again with `clubhouse send`.
- R-122 left: the check runs only while a record waits and a link exists, which ends at the next send that is taken.
- R-124 left: a change to `docs/ENGINEERING.md` is the owner's to make; both exceptions are written here and named to the owner.

## Approach

Before any unit is built, the owner signs off the security run `r_mxntywz0f4e7b1` and its branch `run/clubhouse-security` is merged into this one, because the record is sealed with the checkout's key it adds. Then three lines of work run side by side. In lilcaddie: where links and deliveries are kept (U-1), the record (U-2), sending (U-3), then the commands (U-4), with the examples both sides are held to (U-5). In the server: its build (U-6), then checking a record (U-7) and access (U-8) at the same time, then receiving and reading back (U-9). In the page: U-10, which needs the workspace U-6 sets up and the addresses the architecture names. Between U-6 and the end of U-10 the page's package has nothing to build, so each unit checks itself with `pnpm --filter` and the whole workspace is checked after U-10. Packaging (U-11) and documents (U-12) come last. The record comes first because everything else rests on both sides agreeing about it.

## Work units

### U-1 Where links and deliveries are kept

Files: `packages/core/src/store/schema.ts`, `packages/core/src/store/ledger.ts`, `packages/core/drizzle/0015_clubhouse.sql`, `packages/core/drizzle/meta/_journal.json`, `packages/core/drizzle/meta/0015_snapshot.json`
Depends on: none

- [x] T-1 [AC-16] [AC-20] Add the table `record_deliveries`, with who claimed a row until when (`packages/core/src/store/schema.ts`)
- [x] T-2 [AC-3] Add the table `clubhouse_link`, at most one row: the address, the server's id for this checkout (`packages/core/src/store/schema.ts`)
- [x] T-3 [AC-20] Generate the migration with `db:generate` (`packages/core/drizzle/0015_clubhouse.sql`)
- [x] T-4 [AC-16] Add the event kinds `checkout.linked`, `record.queued`, `record.sent`, `record.refused` (`packages/core/src/store/ledger.ts`)

### U-2 What a record is

Files: `packages/core/src/engine/origin.ts`, `packages/core/src/engine/bundle.ts`, `packages/core/src/forward/README.md`, `packages/core/src/forward/kept_fields.ts`, `packages/core/src/forward/record.ts`, `packages/core/src/forward/setting.ts`, `packages/core/src/forward/messages.ts`, `packages/shared/src/address.ts`, `packages/shared/src/index.ts`, `packages/core/src/project/notify.ts`, `packages/shared/src/env.ts`, `packages/shared/src/errors.ts`, `packages/shared/README.md`, `packages/shared/src/path_key.ts`
Depends on: U-1

- [x] T-5 [AC-13] State, for every kind in `EVENT_KINDS`, which fields a `results` record keeps, each by its full path (`packages/core/src/forward/kept_fields.ts`)
- [x] T-6 [AC-27] Let the callers of `sealDigest` or `originStanding` name what is sealed, with `bundle.ts` passing what it seals today (`packages/core/src/engine/origin.ts`, `packages/core/src/engine/bundle.ts`)
- [x] T-7 [AC-28] Refuse to export a run of more than 20,000 events, where it is cut in silence today (`packages/core/src/engine/bundle.ts`)
- [x] T-8 [AC-14] [AC-15] Build a `full` record from `exportBundle`, leaving out the ledger's head (`packages/core/src/forward/record.ts`)
- [x] T-9 [AC-26] Name in the record each stretch of the ledger it leaves out (`packages/core/src/forward/record.ts`)
- [x] T-10 [AC-13] [AC-26] Reduce a record to the kept fields at `results`, giving each event a fingerprint of what is kept (`packages/core/src/forward/record.ts`)
- [x] T-11 [AC-27] Seal a record as `lilcaddie.record` by calling `sealDigest` (`packages/core/src/forward/record.ts`)
- [x] T-12 [AC-28] Refuse a record larger than 32 MiB before it is sent (`packages/core/src/forward/record.ts`)
- [x] T-13 [AC-33] Check a record in TypeScript, giving the same answers as the server (`packages/core/src/forward/record.ts`)
- [x] T-14 [AC-9] [AC-12] Read `.lilcaddie/clubhouse.json`, where a missing file means `off` (`packages/core/src/forward/setting.ts`)
- [x] T-15 [AC-10] Write the level to that file with `writeFileWhole` (`packages/core/src/forward/setting.ts`)
- [x] T-16 [AC-3] Write the server's address to that file (`packages/core/src/forward/setting.ts`)
- [x] T-17 [AC-11] Refuse an agent's change of level with `assertHuman` (`packages/core/src/forward/setting.ts`)
- [x] T-18 [AC-13] Describe the folder, with how to add a kept field (`packages/core/src/forward/README.md`)
- [x] T-19 [AC-3] [AC-27] Build the signed messages of linking with those of sending, as architecture.md words them (`packages/core/src/forward/messages.ts`)
- [x] T-20 [AC-3] Write an address in its one normal form (`packages/core/src/forward/messages.ts`)
- [x] T-120 [R-11] Check a server's address with the rule notices use, kept once in `@lilcaddie/shared` (`packages/shared/src/address.ts`, `packages/shared/src/index.ts`, `packages/core/src/project/notify.ts`, `packages/core/src/forward/messages.ts`)
- [x] T-121 [R-34] Say that a preview reads the key and seals before any agreement, and that only sending waits for it (`packages/core/src/forward/README.md`)
- [x] T-150 [R-57] Drop the second name `isNotifyAddress`, so that the rule has one name (`packages/core/src/project/notify.ts`)
- [x] T-151 [R-56] Refuse a record over the largest size or count of events with a code of its own (`packages/core/src/forward/record.ts`)
- [x] T-152 [R-45] Name the place in a container where the host's agreement to the files is mounted, with a way for tests to move it (`packages/shared/src/env.ts`)
- [x] T-176 [R-118] Show in the diagram that a record is built from `bundleOf` (`packages/core/src/forward/README.md`)
- [x] T-177 [R-119] Write the most events a record may hold as export writes it (`packages/core/src/forward/record.ts`)
- [x] T-178 [R-120] Say that a sandbox reads the agreement from a folder the host keeps current, and cannot reach a server at `localhost` (`packages/core/src/forward/README.md`)
- [x] T-179 [R-123] List `address.ts` in shared's table (`packages/shared/README.md`)
- [x] T-180 [R-93] Name the folder in a container where the host's agreement is mounted, the file in it, and a way for tests to move it (`packages/shared/src/env.ts`)
- [x] T-204 [R-98] Build a record from a run's bundle, so that a run this checkout holds only as a bundle can be sent (`packages/core/src/forward/record.ts`)
- [x] T-205 [R-93] Say in "Sending" which containers are given the agreement folder, and that a person's `--print` command is not (`packages/core/src/forward/README.md`)
- [x] T-206 [R-92] [R-95] Say in "Sending" what a comma in the home folder and a definition file that is a link each do (`packages/core/src/forward/README.md`)
- [x] T-207 [R-94] Say in "Sending" that a deferral is written only where none of the same kind was in the hour before (`packages/core/src/forward/README.md`)
- [x] T-211 [R-139] Say in "Sending" step 1 that taking in a run kept on a record of its own queues its record, which goes at the next send (`packages/core/src/forward/README.md`)
- [x] T-212 [R-143] Give the refusal of a taken-in run a hint that does not say the run stays in the ledger (`packages/core/src/forward/record.ts`)
- [x] T-239 [R-162] Add one function that gives a folder's key by its real path, as a short Windows name or a link names the same folder (`packages/shared/src/path_key.ts`, `packages/shared/src/index.ts`)
- [x] T-240 [R-183] Remove the count of events in `recordOfBundle` that the bundle's schema makes unreachable (`packages/core/src/forward/record.ts`)
- [x] T-241 [R-178] Keep refusing to export a bundle of too many events with `E_INVALID_INPUT`, the code `bundle_proof.test.ts` holds it to: the review's ground, that no test held it, was untrue (`packages/core/src/engine/bundle.ts`)
- [x] T-242 [R-186] Say in "Sending" step 3 that a repository's folder is shared by its checkouts' containers, each given the agreement its own definitions were agreed with, and made to agree with `trusted.json` at each container start (`packages/core/src/forward/README.md`)
- [x] T-281 [R-205] Say in "Sending" what a person does with a settled run of a sandbox: a record refused by the server is sent again with `clubhouse send`, a sent one needs nothing (`packages/core/src/forward/README.md`)
- [x] T-282 [R-212] Say that the agreement file is rewritten at each `lilcaddie trust` and container start and removed where nothing agrees, and that it keeps the newest 20 sets of definitions (`packages/core/src/forward/README.md`)
- [x] T-283 [R-219] Say that a container is given the newest agreement to its own definitions (`packages/core/src/forward/README.md`)
- [x] T-284 [R-221] List `path_key.ts` and `pathKey` in the table (`packages/shared/README.md`)
- [x] T-285 [R-213] Write the limit on a bundle's events from its one constant in both messages (`packages/core/src/forward/record.ts`)
- [x] T-310 [R-234] Say in "Sending" that a run's records are sent in the order queued, and that once one is sent the run's other kept bundles whose records do not wait are dropped (`packages/core/src/forward/README.md`)
- [x] T-326 [R-274] Define the name of the folder where the sandbox keeps its bundles beside the one for its agreements (`packages/shared/src/env.ts`, `packages/shared/src/index.ts`)
- [x] T-327 [R-269] Say in "Sending" that a bundle older than a record already sent, taken in afterwards, is refused by the server and kept, and that no command takes one in today (`packages/core/src/forward/README.md`)
- [x] T-328 [R-270] Say in "Sending" that a person's send makes the record from the bundle taken in last, and that an older bundle kept aside is removed once a record of the run is sent (`packages/core/src/forward/README.md`)
- [x] T-340 [R-284] Name the sandbox's folders and files in the row for `env.ts` (`packages/shared/README.md`)

### U-3 Linking and sending

Files: `packages/core/src/forward/link.ts`, `packages/core/src/forward/deliveries.ts`, `packages/core/src/forward/send.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/runs.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/status.ts`, `packages/core/src/engine/describe.ts`, `packages/core/src/project/project.ts`, `packages/core/src/project/trust.ts`, `packages/core/src/index.ts`, `packages/harness/src/sandbox.ts`, `packages/viewer/src/act.ts`, `packages/viewer/src/server.ts`, `packages/core/README.md`, `packages/viewer/src/applications.ts`, `packages/viewer/src/fleet.ts`, `packages/viewer/src/usage.ts`, `packages/viewer/src/work.ts`, `packages/core/src/project/README.md`
Depends on: U-2

- [x] T-21 [AC-3] [AC-6] Link a checkout by sending its public key with a signature over a message typed as a link (`packages/core/src/forward/link.ts`)
- [x] T-22 [AC-4] Refuse a code that is not in the form the server makes, before signing (`packages/core/src/forward/link.ts`)
- [x] T-23 [AC-3] Refuse an address other than the one the repository already names, before anything is sent (`packages/core/src/forward/link.ts`)
- [x] T-24 [AC-3] Keep the link, writing the address for the repository (`packages/core/src/forward/link.ts`)
- [x] T-25 [AC-5] Refuse an agent's link with `assertHuman` (`packages/core/src/forward/link.ts`)
- [x] T-26 [AC-17] [AC-20] Queue a run's record in the transaction that ends the run (`packages/core/src/engine/runs.ts`, `packages/core/src/forward/deliveries.ts`)
- [x] T-27 [AC-22] Claim a waiting row with a conditional write that expires, unless another row of its run is claimed (`packages/core/src/forward/deliveries.ts`)
- [x] T-28 [AC-27] [AC-32] Put the signed message of sending into each request's headers (`packages/core/src/forward/send.ts`)
- [x] T-29 [AC-23] Send one record, giving up 5 seconds after the attempt began (`packages/core/src/forward/send.ts`)
- [x] T-30 [AC-20] Send every waiting record within those 5 seconds, fewest attempts first, then oldest (`packages/core/src/forward/send.ts`)
- [x] T-31 [AC-16] Keep the server's answer to each while the claim is still held, with the number of attempts (`packages/core/src/forward/deliveries.ts`)
- [x] T-32 [AC-17] [AC-19] Send after `advance` has committed, turning a failure into a warning as `notify` does (`packages/core/src/engine/advance.ts`)
- [x] T-33 [AC-17] Offer the sending of what waits as one operation of the engine (`packages/core/src/engine/engine.ts`)
- [x] T-34 [AC-17] Send after the dashboard aborts a run, closing the project when that has ended (`packages/viewer/src/act.ts`)
- [x] T-35 [AC-17] Wait for the action where `perform` is called (`packages/viewer/src/server.ts`)
- [x] T-36 [AC-18] Queue a run that is still going when a person asks (`packages/core/src/engine/engine.ts`)
- [x] T-37 [AC-21] Say in the status how many records wait (`packages/core/src/engine/status.ts`, `packages/core/src/engine/describe.ts`)
- [x] T-38 [AC-21] Say in the status why records wait, where the link and the repository name different servers, the files are not agreed to, or the server gave a reason a person can put right (`packages/core/src/engine/describe.ts`)
- [x] T-39 [AC-17] Hand sending to the engine where `notify` is handed in (`packages/core/src/project/project.ts`, `packages/core/src/engine/context.ts`)
- [x] T-40 [AC-11] Add `clubhouse.json` to the files a person agrees to (`packages/core/src/project/trust.ts`)
- [x] T-41 [AC-11] Protect `clubhouse.json` in the sandbox (`packages/harness/src/sandbox.ts`)
- [x] T-42 [AC-15] Export what the command line needs (`packages/core/src/index.ts`)
- [x] T-122 [R-11] Ask whether a person agreed to the files through the engine's context, not `project/trust` (`packages/core/src/forward/send.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/project/project.ts`)
- [x] T-123 [R-11] Place `forward` in core's table of folders, beside `engine`, which it imports and which imports it (`packages/core/README.md`)
- [x] T-124 [R-10] Write `record.deferred` only where the reason differs from the one the record last waited for (`packages/core/src/forward/deliveries.ts`)
- [x] T-125 [R-37] Take a 2xx answer without a valid mark as refused, with the reason (`packages/core/src/forward/send.ts`)
- [x] T-153 [R-45] Decide in the sandbox whether a person agreed to the files as the host does, so that a sandboxed repository sends (`packages/core/src/project/project.ts`, `packages/harness/src/sandbox.ts`)
- [x] T-154 [R-46] Compare a deferral by the kind of its outcome, not its text (`packages/core/src/forward/deliveries.ts`)
- [x] T-155 [R-56] Take only that code as the sender's own refusal for good (`packages/core/src/forward/send.ts`)
- [x] T-156 [R-68] Name each of the two `readAnswer` functions for what it reads (`packages/core/src/forward/link.ts`, `packages/core/src/forward/send.ts`)
- [x] T-181 [R-92] Refuse a comma in the home folder only where an agreement is to be mounted (`packages/harness/src/sandbox.ts`)
- [x] T-182 [R-93] Give a container the host's agreement through a folder the host keeps current, so that agreeing after it started counts (`packages/harness/src/sandbox.ts`, `packages/core/src/project/trust.ts`)
- [x] T-183 [R-117] Mount an empty agreement read-only where the host gives none, so that nothing in the container can stand for one (`packages/harness/src/sandbox.ts`)
- [x] T-184 [R-116] Write no agreement file of a run or a helper of its own, so that none is left behind (`packages/harness/src/sandbox.ts`)
- [x] T-185 [R-94] Write a deferral for a record only where none of the same kind was written for it in the hour before (`packages/core/src/forward/deliveries.ts`)
- [x] T-186 [R-95] Refuse a definition file that is a link, so that what is agreed to is what is read (`packages/core/src/project/trust.ts`)
- [x] T-187 [R-98] Queue the record of a run imported from a record of its own where this checkout is linked (`packages/core/src/engine/engine.ts`)
- [x] T-208 [R-98] Keep the bundle of a run imported from a record of its own until its record is sent (`packages/core/src/engine/engine.ts`)
- [x] T-209 [R-98] Send an imported run's record from its kept bundle (`packages/core/src/forward/send.ts`)
- [x] T-213 [R-125] Queue a taken-in run's record, and keep its bundle, only where the caller says it is a run kept on a record of its own (`packages/core/src/engine/engine.ts`)
- [x] T-214 [R-128] Leave no kept bundle where the import's transaction fails (`packages/core/src/forward/deliveries.ts`)
- [x] T-215 [R-129] Take a kept bundle as missing only where it is not there, leaving its record waiting on any other error to read it (`packages/core/src/forward/deliveries.ts`, `packages/core/src/forward/send.ts`)
- [x] T-216 [R-129] Let a person send the record of a run this checkout holds only as a kept bundle (`packages/core/src/forward/send.ts`)
- [x] T-217 [R-138] Queue no record again for a bundle whose record of the same digest was sent (`packages/core/src/forward/deliveries.ts`)
- [x] T-218 [R-126] Mount the agreement folder only for a repository with a Clubhouse setting, giving any other an empty read-only folder (`packages/harness/src/sandbox.ts`)
- [x] T-219 [R-127] Make the agreement folder's file agree with the record of what was agreed to when a container starts, removing it where the record agrees to nothing (`packages/core/src/project/trust.ts`)
- [x] T-220 [R-133] Give a worktree's containers the folder of the repository it belongs to, so that agreeing in the main checkout reaches them (`packages/core/src/project/trust.ts`)
- [x] T-221 [R-132] Stop exporting `currentAgreement`, which only its own file uses (`packages/core/src/project/trust.ts`)
- [x] T-243 [R-161] Give each checkout's containers the agreement its own definitions were agreed with, where several checkouts of a repository are agreed (`packages/core/src/project/trust.ts`)
- [x] T-244 [R-162] Key a folder with the shared function in place of `realKey` (`packages/core/src/project/trust.ts`)
- [x] T-245 [R-162] Key a folder with the shared function in place of `canonical` (`packages/viewer/src/applications.ts`)
- [x] T-246 [R-164] [R-176] Refuse sending or previewing a run whose record was settled and whose bundle is no longer kept, saying so and how to send it again (`packages/core/src/forward/send.ts`)
- [x] T-247 [R-164] Queue again the record of a bundle taken in again after its record was refused for good (`packages/core/src/forward/deliveries.ts`)
- [x] T-248 [R-165] Remove `Engine.buildRecord`, which only a test used (`packages/core/src/engine/engine.ts`)
- [x] T-249 [R-173] Keep writing a repository's agreement folder at `lilcaddie trust` whatever its setting, as `trust.test.ts` holds, and mount it only for a repository with a Clubhouse setting; R-145's reason is corrected under "Review of inputs" (`packages/core/src/project/trust.ts`)
- [x] T-250 [R-177] Find a record's last deferral from the newest event back (`packages/core/src/forward/deliveries.ts`)
- [x] T-251 [R-179] Queue no record for a bundle whose record of the same digest still waits (`packages/core/src/forward/deliveries.ts`)
- [x] T-252 [R-180] Keep each waiting record's bundle, so that a record is made from the bundle it was queued with (`packages/core/src/forward/deliveries.ts`)
- [x] T-253 [R-181] Give the refusal of a run that does not exist a hint (`packages/core/src/engine/context.ts`)
- [x] T-254 [R-182] Keep the import's own failure where leaving no kept bundle behind fails too (`packages/core/src/engine/engine.ts`)
- [x] T-255 [R-184] Key a repository by its common git directory, so that a bare repository's worktrees share one (`packages/core/src/project/trust.ts`)
- [x] T-256 [R-185] Refuse with a hint where the Clubhouse setting cannot be examined (`packages/core/src/project/trust.ts`)
- [x] T-286 [R-205] Keep a sandbox's own run's bundle when the server refuses its record for good, so that sending the run again queues it from that bundle (`packages/core/src/forward/deliveries.ts`)
- [x] T-287 [R-205] Send again the run of a kept bundle whose record was refused for good, and refuse only a run whose record was sent and whose bundle is gone, saying it needs no sending (`packages/core/src/forward/send.ts`)
- [x] T-288 [R-208] Send a run's records in the order they were queued (`packages/core/src/forward/deliveries.ts`)
- [x] T-289 [R-209] Send or show the record of a run that still waits in an earlier bundle, where its newer record was sent (`packages/core/src/forward/send.ts`)
- [x] T-290 [R-211] Give a container whose definitions no agreement matches the host's own reason (`packages/core/src/project/trust.ts`)
- [x] T-291 [R-206] Import `pathKey` from the shared package (`packages/viewer/src/fleet.ts`, `packages/viewer/src/usage.ts`, `packages/viewer/src/work.ts`)
- [x] T-292 [R-206] Remove the second name `canonical` (`packages/viewer/src/applications.ts`)
- [x] T-311 [R-234] Claim no record while an earlier record of its run waits, whether or not it was tried in this pass (`packages/core/src/forward/deliveries.ts`)
- [x] T-312 [R-234] Once a record of a run is sent, drop the run's other kept bundles whose records do not wait (`packages/core/src/forward/deliveries.ts`, `packages/core/src/forward/send.ts`)
- [x] T-313 [R-238] Name the folder where the sandbox keeps its bundles in the refusal where no record can be made (`packages/core/src/forward/deliveries.ts`)
- [x] T-314 [R-239] Export the default and the most records listed once, and say there may be older ones by the limit applied (`packages/core/src/forward/deliveries.ts`)
- [x] T-315 [R-240] Find a run's newest delivery with its digest through one helper (`packages/core/src/forward/deliveries.ts`)
- [x] T-316 [R-237] Give a container whose definitions no agreement matches one reason true both where nobody agreed and where the definitions changed since (`packages/core/src/project/trust.ts`)
- [x] T-329 [R-274] Take the sandbox's bundles folder from `@lilcaddie/shared` (`packages/core/src/forward/deliveries.ts`, `packages/harness/src/sandbox.ts`, `packages/core/src/index.ts`)
- [x] T-330 [R-274] Say in the refusal where no record can be made that the bundle may still be among the newest kept in lilcaddie's home, wherever LILCADDIE_HOME puts it (`packages/core/src/forward/deliveries.ts`)
- [x] T-341 [R-282] Keep lilcaddie's hint whole where the reason a kept bundle cannot be made into a record is cut (`packages/core/src/forward/send.ts`)
- [x] T-347 [R-296] Keep the paths of the checkout and its state folder out of the reason a record could not be made (`packages/core/src/forward/send.ts`)
- [x] T-348 [R-298] Put one separator before the hint in that reason, leaving no arrow in the part that is cut (`packages/core/src/forward/send.ts`)
- [x] T-349 [R-299] Clean the hint in that reason as the rest is cleaned, without cutting it (`packages/core/src/forward/send.ts`)
- [x] T-350 [R-300] Name `clubhouse.json` among the files of `.lilcaddie/` (`packages/core/src/project/README.md`)
- [x] T-351 [R-303] Wrap the comment of `agreementMount` as its neighbours (`packages/harness/src/sandbox.ts`)
- [x] T-359 [R-310] Rewrite the longer of the checkout and its state folder first, and end a folder's path only at a separator, a quote, white space or the end (`packages/core/src/forward/send.ts`)
- [x] T-360 [R-311] Say the reason is kept in the deliveries and the ledger and shown by `clubhouse sent` and the status, not that it leaves the machine (`packages/core/src/forward/send.ts`)
- [x] T-368 [R-325] End a folder's path also at punctuation followed by white space or the end (`packages/core/src/forward/send.ts`)
- [x] T-369 [R-326] Strip trailing separators from the checkout and the state folder before matching (`packages/core/src/forward/send.ts`)
- [x] T-370 [R-328] Name `clubhouse send` and the warning when a run ends among the places the reason goes (`packages/core/src/forward/send.ts`)
- [x] T-379 [R-333] Strip a folder's end separators only down to its root, and let a folder's path start only at the start of the text, after white space, a quote or an opening bracket (`packages/core/src/forward/send.ts`)
- [x] T-380 [R-338] End a folder's path also at a run of marks followed by white space, a closing quote or the end (`packages/core/src/forward/send.ts`)
- [x] T-381 [R-340] Write the checkout followed only by separators as the checkout (`packages/core/src/forward/send.ts`)
- [x] T-382 [R-341] Escape `.` and braces in a folder's path, and trim end separators without a pattern (`packages/core/src/forward/send.ts`)

### U-4 The commands

Files: `apps/cli/src/commands/clubhouse.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/commands/README.md`, `apps/cli/src/commands/run.ts`, `apps/cli/src/commands/sandbox.ts`, `apps/cli/src/commands/bundle.ts`
Depends on: U-3

- [x] T-43 [AC-3] [AC-4] Add `clubhouse link <address> <code>`, saying that `lilcaddie trust` is needed next (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-44 [AC-10] [AC-12] Add `clubhouse level <off|results|full>`, saying that `lilcaddie trust` is needed next (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-45 [AC-15] Add `clubhouse preview <run-id>`, which sends nothing (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-46 [AC-16] Add `clubhouse sent` (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-47 [AC-18] Add `clubhouse send [run-id]` (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-48 [AC-17] Send what waits after `abort` or `start --force` (`apps/cli/src/commands/run.ts`)
- [x] T-49 [AC-3] Register the commands in the table (`apps/cli/src/cli.ts`)
- [x] T-50 [AC-3] List the file in the folder's README (`apps/cli/src/commands/README.md`)
- [x] T-222 [R-125] Say, where a sandbox's run kept on a record of its own is taken in, that it is one (`apps/cli/src/commands/sandbox.ts`)
- [x] T-223 [R-139] Say in `bundle import` and the sandbox's messages whether the run's record now waits to be sent (`apps/cli/src/commands/bundle.ts`, `apps/cli/src/commands/sandbox.ts`)
- [x] T-317 [R-239] Take the default number of records listed from the engine's one constant (`apps/cli/src/commands/clubhouse.ts`)
- [x] T-331 [R-271] Say what is listed at the cap by `MAX_SENT_LIMIT`, in the summary and where there may be older ones (`apps/cli/src/commands/clubhouse.ts`)

### U-5 Examples both sides are held to

Files: `packages/core/scripts/record_examples.mjs`, `packages/testing/records/canonical.json`, `packages/testing/records/records.json`, `packages/testing/records/messages.json`, `packages/testing/README.md`
Depends on: U-2

- [x] T-51 [AC-33] Write a script that makes the examples from lilcaddie's own functions (`packages/core/scripts/record_examples.mjs`)
- [x] T-52 [AC-33] Generate values with their canonical form, the samples of RFC 8785 among them (`packages/testing/records/canonical.json`)
- [x] T-53 [AC-24] [AC-25] [AC-26] Generate whole records, good ones beside spoiled ones, each with its expected answer (`packages/testing/records/records.json`)
- [x] T-54 [AC-3] [AC-27] Generate signed messages with the key they verify under, made for the purpose (`packages/testing/records/messages.json`)
- [x] T-126 [R-41] Say what `records/` holds and who reads it (`packages/testing/README.md`)

### U-6 Both applications in the workspace

Files: `package.json`, `CONTRIBUTING.md`, `apps/clubhouse-web/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `apps/clubhouse-api/package.json`, `apps/clubhouse-api/README.md`, `apps/clubhouse-api/scripts/gradle.mjs`, `apps/clubhouse-api/settings.gradle.kts`, `apps/clubhouse-api/build.gradle.kts`, `apps/clubhouse-api/gradle.lockfile`, `apps/clubhouse-api/gradlew`, `apps/clubhouse-api/gradlew.bat`, `apps/clubhouse-api/gradle/wrapper/gradle-wrapper.jar`, `apps/clubhouse-api/gradle/wrapper/gradle-wrapper.properties`, `apps/clubhouse-api/src/main/resources/application.yaml`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ClubhouseApplication.kt`, `mise.toml`, `turbo.json`, `.gitignore`, `.prettierignore`, `packages/core/package.json`
Depends on: none

- [x] T-55 [AC-46] Set up the Gradle build at the versions in research.md, with locked dependencies (`apps/clubhouse-api/build.gradle.kts`, `apps/clubhouse-api/settings.gradle.kts`, `apps/clubhouse-api/gradle.lockfile`)
- [x] T-56 [AC-46] Add the Gradle wrapper with the checksum of its download (`apps/clubhouse-api/gradle/wrapper/gradle-wrapper.properties`, `apps/clubhouse-api/gradle/wrapper/gradle-wrapper.jar`, `apps/clubhouse-api/gradlew`, `apps/clubhouse-api/gradlew.bat`)
- [x] T-57 [AC-46] Run Gradle from the workspace's scripts, naming what is missing where there is no JDK or no Docker (`apps/clubhouse-api/package.json`, `apps/clubhouse-api/scripts/gradle.mjs`)
- [x] T-58 [AC-46] Name the JDK in the tools a build needs (`mise.toml`)
- [x] T-59 [AC-34] Add the page's packages to the workspace (`apps/clubhouse-web/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`)
- [x] T-60 [AC-34] Raise the Node at the root to `>=22.22`, leaving the published packages at 22.18 (`package.json`, `CONTRIBUTING.md`)
- [x] T-61 [AC-34] Name the exact range Angular accepts in the page's manifest (`apps/clubhouse-web/package.json`)
- [x] T-62 [AC-46] Declare the server's build outputs (`turbo.json`, `.gitignore`, `.prettierignore`)
- [x] T-63 [AC-46] Start an empty Spring Boot application (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ClubhouseApplication.kt`, `apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-64 [AC-3] [AC-46] Add the setting for the server's public address, which is this machine where it is not given (`apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-65 [AC-46] Say what the application is, with how to run it (`apps/clubhouse-api/README.md`)
- [x] T-127 [R-13] Declare `prettier` from the catalog in core, with a script that writes the examples (`packages/core/package.json`, `pnpm-lock.yaml`)
- [x] T-157 [R-51] Declare the shared examples, the compose file, the Dockerfile and the page as inputs of the server's tests (`apps/clubhouse-api/build.gradle.kts`)
- [x] T-158 [R-52] Hash the page's sources and the lockfile for the server's tests (`turbo.json`)
- [x] T-159 [R-60] [R-77] Say that only the latest body of a run is kept, and give the smallest heap as Java reports it (`apps/clubhouse-api/README.md`)
- [x] T-160 [R-81] Name the JDK and both Clubhouse applications where setup and the apps are described (`CONTRIBUTING.md`, `mise.toml`, `pnpm-workspace.yaml`)
- [x] T-161 [R-47] Bind the proxies the server trusts from `CLUBHOUSE_TRUSTED_PROXIES`, trusting none by default (`apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-162 [R-50] Bind the quota of stored bytes for each checkout from `CLUBHOUSE_CHECKOUT_QUOTA`, 1 GB by default (`apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-188 [R-90] Declare to Gradle every file the image is built from (`apps/clubhouse-api/build.gradle.kts`)
- [x] T-189 [R-90] Hash the root manifest and the two shared configurations for the server's tests (`turbo.json`)
- [x] T-190 [R-111] Take as the page's input only what the image takes of it (`apps/clubhouse-api/build.gradle.kts`, `turbo.json`)
- [x] T-191 [R-102] Turn off the web server's own reading of forwarded headers (`apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-192 [R-104] Bind the two upload settings in the settings file, as the others are (`apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-193 [R-86] Say which address of the compose network to name as the trusted proxy (`apps/clubhouse-api/README.md`)
- [x] T-194 [R-101] [R-103] Say that forwarded headers must hold bare addresses, and that records of dense small values need more heap (`apps/clubhouse-api/README.md`)
- [x] T-195 [R-110] Say that Windows CI leaves out the server (`CONTRIBUTING.md`)
- [x] T-224 [R-153] Say that trusting the gateway trusts every process and container on the machine (`apps/clubhouse-api/README.md`)
- [x] T-225 [R-155] Bind `clubhouse.page` in the settings file, as the others are (`apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-257 [R-171] Name in the server's test inputs every file the image copies, `pnpm-workspace.yaml` among them (`turbo.json`)
- [x] T-258 [R-198] Say that the outside network's subnet must not overlap Docker's own pools or another network, and that a subnet set needs its gateway (`apps/clubhouse-api/README.md`)
- [x] T-259 [R-199] Say how to give a proxy on the outside network a fixed address to trust (`apps/clubhouse-api/README.md`)
- [x] T-260 [R-194] Say where it points to the run's design which of its statements the server no longer holds to (`apps/clubhouse-api/README.md`)
- [x] T-261 [R-201] Say that the image's versions are kept to those `mise.toml` names by hand (`apps/clubhouse-api/README.md`)
- [x] T-280 [R-171] Run the harness's tests again where `turbo.json` or the image's list of files changes, since a test of the harness holds the two to each other (`turbo.json`)
- [x] T-293 [R-231] Take an empty database address or user as not given (`apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-294 [R-231] Say so in the settings table (`apps/clubhouse-api/README.md`)
- [x] T-295 [R-232] Say that an upload still arriving after `CLUBHOUSE_LONGEST_UPLOAD` is cut off (`apps/clubhouse-api/README.md`)
- [x] T-318 [R-255] Say in the settings table which keys hold the database's defaults, and that an empty address or user takes them (`apps/clubhouse-api/README.md`)
- [x] T-352 [R-303] Wrap the README's long line as its neighbours (`apps/clubhouse-api/README.md`)
- [x] T-361 [R-312] Say "This change" for the design's three statements no longer held (`apps/clubhouse-api/README.md`)
- [x] T-371 [R-318] Say to give each key only as its own setting, since a setting pointed at a key holds the key as its value and may be shown (`apps/clubhouse-api/README.md`)
- [x] T-372 [R-319] Say the server takes each key exactly as written, and that in `.env` a key holding `$` goes in single quotes (`apps/clubhouse-api/README.md`)
- [x] T-373 [R-332] Say "As built, the server and lilcaddie depart from" for the design's three statements, and rewrap (`apps/clubhouse-api/README.md`)
- [x] T-383 [R-342] Say each key resolves only its own placeholder, and that the database password goes in single quotes too (`apps/clubhouse-api/README.md`)
- [x] T-385 [R-347] Say the database password must not hold `${`, which the server resolves as a placeholder (`apps/clubhouse-api/README.md`)
- [x] T-386 [R-357] Say which placeholders in the database password the server resolves: one naming a setting that is given, or carrying a default (`apps/clubhouse-api/README.md`)

### U-7 Checking a record on the server

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/CanonicalJson.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/ReceivedRecord.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordCheck.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignedMessage.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/json/CanonicalJson.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/json/JsonFields.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Refusal.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Paging.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Names.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/time/WrittenTime.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Sha256.kt`
Depends on: U-5, U-6

- [x] T-66 [AC-33] Write canonical JSON as lilcaddie does (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/CanonicalJson.kt`)
- [x] T-67 [AC-28] [AC-29] Read a record strictly, within its limits (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/ReceivedRecord.kt`)
- [x] T-68 [AC-24] [AC-26] Recompute each event of a `full` record, or the fingerprint of what is kept at `results` (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordCheck.kt`)
- [x] T-69 [AC-25] [AC-26] Check that events follow one another, with every break named (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordCheck.kt`)
- [x] T-70 [AC-24] Hold the run's state, loop, goal with each event's run id to what the events say, its start to within 60 seconds (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordCheck.kt`)
- [x] T-71 [AC-27] Check the seal against a given key (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordCheck.kt`)
- [x] T-72 [AC-3] [AC-27] Check a signed message of linking or of sending (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignedMessage.kt`)
- [x] T-128 [R-7] Keep the one form lilcaddie writes a time in, and its parser, in one place (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/time/WrittenTime.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordCheck.kt`)
- [x] T-129 [R-8] Move canonical JSON and the reading of a field of JSON to a folder of their own, so that `access` imports nothing of `record` (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/json/CanonicalJson.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/json/JsonFields.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/CanonicalJson.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignedMessage.kt`)
- [x] T-130 [R-8] Move `Refusal`, paging, names and `sha256` to files of their own (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Refusal.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Paging.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Names.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Sha256.kt`)

### U-8 Who may call the server

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessKeys.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`
Depends on: U-6

- [x] T-73 [AC-47] Refuse to start on a missing or short key (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessKeys.kt`)
- [x] T-74 [AC-42] Refuse every address by default (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)
- [x] T-75 [AC-2] [AC-8] Keep link codes with revoking to the administrator (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)
- [x] T-76 [AC-2] [AC-8] [AC-42] Answer 401 wherever a caller may not, in place of Spring Security's 403 (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)
- [x] T-77 [AC-42] Exchange a key for a session cookie that script cannot read (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`)
- [x] T-78 [AC-41] Send a strict content security policy with Trusted Types (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)
- [x] T-131 [R-20] Refuse to start where the two keys are the same (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessKeys.kt`)
- [x] T-132 [R-19] Refuse a sign-in with a `Refusal`, as every other route does (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`)
- [x] T-362 [R-306] Read the reader's and administrator's keys exactly as written, through the settings reader, so that a placeholder in a key is text (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessKeys.kt`)
- [x] T-374 [R-330] Derive each key's variable from its setting through the settings reader (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessKeys.kt`)

### U-9 Receiving and reading back

Files: `apps/clubhouse-api/src/main/resources/db/migration/V1__checkouts_and_records.sql`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunView.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SendLimit.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SenderProof.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadSlots.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`, `apps/clubhouse-api/src/main/resources/db/migration/V2__latest_body_only.sql`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ForwardedAddress.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/time/ServerClock.kt`, `apps/clubhouse-api/src/main/resources/db/migration/V3__stored_bytes.sql`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/Settings.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/settings/Settings.kt`
Depends on: U-7, U-8

- [x] T-79 [AC-3] [AC-30] [AC-32] Create the tables, a run being unique by its checkout with its id (`apps/clubhouse-api/src/main/resources/db/migration/V1__checkouts_and_records.sql`)
- [x] T-80 [AC-1] Make link codes, keeping only a hash of each (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`)
- [x] T-81 [AC-4] Use a code once, in one conditional write (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`)
- [x] T-82 [AC-3] Return the same checkout where a fresh code comes with a key already known (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`)
- [x] T-83 [AC-7] Revoke a checkout (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`)
- [x] T-84 [AC-1] [AC-3] [AC-7] Serve codes, linking with revoking (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`)
- [x] T-85 [AC-7] [AC-27] [AC-32] Decide from the headers which linked checkout sends, before the body is read, refusing a message older than 5 minutes (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SenderProof.kt`)
- [x] T-86 [AC-22] [AC-30] Keep a record once, only where it continues the one held (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`)
- [x] T-87 [AC-32] Keep refusals of proven senders, the latest 100 for each checkout (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`)
- [x] T-88 [AC-31] Count what each proven checkout sends in a minute, all others by network address (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SendLimit.kt`)
- [x] T-89 [AC-7] [AC-27] [AC-28] [AC-29] Receive a record (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-90 [AC-26] Look for the event that does not agree where a body is not the one that was signed (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-91 [AC-34] [AC-44] List repositories with their checkouts (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`)
- [x] T-92 [AC-35] [AC-40] List a checkout's runs with its refusals, 100 at a time (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-93 [AC-36] Read a run's phases with each check's result out of its record (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunView.kt`)
- [x] T-94 [AC-38] [AC-39] Check a held record again from its stored bytes, keeping the answer (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`)
- [x] T-95 [AC-39] Check a record whenever its run is opened (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-96 [AC-39] Show the latest answer in every list, with when it was given (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`)
- [x] T-133 [R-1] Keep a refusal for a wrong time or address as the proven checkout's (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SenderProof.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-134 [R-2] Keep no refusal for a record put off by the limit (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-135 [R-3] Refuse an address over its limit before looking up who sends (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SendLimit.kt`)
- [x] T-136 [R-4] End an upload that stops for longer than its limit (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-137 [R-4] Take at most two records of one checkout at once (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadSlots.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-138 [R-5] Keep only the latest body of each run (`apps/clubhouse-api/src/main/resources/db/migration/V2__latest_body_only.sql`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`)
- [x] T-139 [R-6] Count what a request already holds before checking its body, and say where the server has too little memory (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SendLimit.kt`)
- [x] T-140 [R-8] Use the helpers where they now live, and keep `RecordMemory` and `NotNow` in a file of their own (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SenderProof.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunView.kt`)
- [x] T-141 [R-22] Say in the comment that the time to answer tells whether an id is known (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SenderProof.kt`)
- [x] T-163 [R-47] Take a caller's address from a trusted proxy only, named by a setting that trusts none by default (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ForwardedAddress.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-164 [R-48] Count a refusal for a wrong time or address by the address it came from, and keep at most one of a code a minute for a checkout (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`)
- [x] T-165 [R-50] Refuse a record that would take a checkout past its quota of stored bytes, with a reason that is kept (`apps/clubhouse-api/src/main/resources/db/migration/V3__stored_bytes.sql`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-166 [R-58] Derive the smallest heap from the largest record of the most events, and refuse for good a record that can never fit (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-167 [R-59] Move the server's clock and the time a row is stored with to `time/` (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/time/ServerClock.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`)
- [x] T-168 [R-60] Say in V2 that records are no longer kept whole once a later one continues them (`apps/clubhouse-api/src/main/resources/db/migration/V2__latest_body_only.sql`)
- [x] T-169 [R-61] Refuse an idle limit shorter than lilcaddie's wait for an answer (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`)
- [x] T-196 [R-85] Check a held record again within the memory the server starts with, releasing what loading held before checking (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-197 [R-99] Say truly that a checkout over its address's limit is refused before it proves itself (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-198 [R-104] Take the quota's and the proxies' defaults from the settings file alone (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ForwardedAddress.kt`)
- [x] T-199 [R-105] Name the longest upload's setting once (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`)
- [x] T-226 [R-134] Take a check's whole share of memory in one step, so that a request waiting for room holds none (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-227 [R-137] Let the tests read the server's share of the heap (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-228 [R-136] Take a setting given empty as not given, and refuse a malformed quota naming the setting and what it expects (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`)
- [x] T-229 [R-156] Say why the idle limit is what it is without writing its value (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`)
- [x] T-262 [R-160] Count a body from its read or load until its check ends, so that a request waiting for the check's share still holds room for its body (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-263 [R-160] Let a record be read only where it and one check fit beside the bodies held (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-264 [R-160] Let a record be loaded for checking again only where it and one check fit beside the bodies held (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`)
- [x] T-265 [R-168] Remove what only tests used of the memory's holding, and make its documentation true of the routes (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-266 [R-172] Read the server's optional settings in a file of their own, refusing a setting that refers to itself (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/Settings.kt`)
- [x] T-267 [R-172] Take the upload's limits through it (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`)
- [x] T-268 [R-172] Take the checkout quota through it (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`)
- [x] T-269 [R-195] Take the server's address through it, empty as not given (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`)
- [x] T-270 [R-196] Name in a refused setting the variable a person sets and the value as given (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/Settings.kt`)
- [x] T-296 [R-225] Reserve for an open of a record the larger of what loading it takes and one check's share, for the body's own size (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-297 [R-226] Wait for memory long enough for one check of the largest record at the smallest heap (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-298 [R-233] Say in `taking`'s documentation what is held while a body is read (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-299 [R-228] Move the settings reader to a folder that uses no product folder (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/Settings.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/settings/Settings.kt`)
- [x] T-300 [R-228] Read settings from there (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`)
- [x] T-301 [R-230] Refuse a setting naming it as given, never as resolved, and name the setting where a placeholder cannot be resolved (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/settings/Settings.kt`)
- [x] T-319 [R-249] Let a request that must grow let go of what it holds and wait, first in line, for its whole check share (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-320 [R-257] Keep one deadline across a request's waits (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-321 [R-252] Say what a wait means for lilcaddie's limit on a send (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-322 [R-254] Read the trusted proxies through the settings reader (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ForwardedAddress.kt`)
- [x] T-332 [R-265] Expose the longest wait for memory to the module's tests (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-333 [R-265] Expose lilcaddie's limit on a send to the module's tests (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`)
- [x] T-334 [R-268] Say the wait is counted from a request's first wait, its read included (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordMemory.kt`)
- [x] T-342 [R-288] Let `givenOf` return `AsWritten<String>` in place of its own class of the same fields (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/settings/Settings.kt`)
- [x] T-343 [R-292] Say lilcaddie's wait is `SERVER_LIMIT_MS` in `packages/core/src/forward/link.ts` (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/UploadTimeout.kt`)
- [x] T-353 [R-294] Return a value reached through a placeholder so that it is not parsed again (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/settings/Settings.kt`)
- [x] T-363 [R-309] Refuse a setting whose placeholder reaches another setting that cannot be read by naming only the setting as written (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/settings/Settings.kt`)
- [x] T-375 [R-322] Resolve a key's value only where it is exactly the settings file's `${VARIABLE:}`, taking any other text as written (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/settings/Settings.kt`)

### U-10 The page

Files: `apps/clubhouse-web/README.md`, `apps/clubhouse-web/angular.json`, `apps/clubhouse-web/tsconfig.json`, `apps/clubhouse-web/oxlint.config.ts`, `apps/clubhouse-web/src/index.html`, `apps/clubhouse-web/src/main.ts`, `apps/clubhouse-web/src/styles.scss`, `apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/app/routes.ts`, `apps/clubhouse-web/src/app/clubhouse_api.ts`, `apps/clubhouse-web/src/app/sign_in_page.ts`, `apps/clubhouse-web/src/app/checkouts_page.ts`, `apps/clubhouse-web/src/app/checkout_page.ts`, `apps/clubhouse-web/src/app/run_page.ts`, `apps/clubhouse-web/src/app/trust_mark.ts`, `apps/clubhouse-web/src/app/written_text.ts`, `apps/clubhouse-web/src/app/show_more.ts`
Depends on: U-6

- [x] T-97 [AC-34] Set up the Angular application (`apps/clubhouse-web/angular.json`, `apps/clubhouse-web/tsconfig.json`, `apps/clubhouse-web/oxlint.config.ts`)
- [x] T-98 [AC-34] Parse every answer of the server with zod (`apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-99 [AC-42] Ask for a key before anything is shown (`apps/clubhouse-web/src/app/sign_in_page.ts`)
- [x] T-100 [AC-42] Say that signing in needs HTTPS where the page was opened without it (`apps/clubhouse-web/src/app/sign_in_page.ts`)
- [x] T-101 [AC-34] [AC-43] Show the repositories, or how to link the first checkout (`apps/clubhouse-web/src/app/checkouts_page.ts`)
- [x] T-102 [AC-1] Let an administrator make a link code (`apps/clubhouse-web/src/app/checkouts_page.ts`)
- [x] T-103 [AC-35] [AC-40] Show a checkout's runs with its refusals (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-104 [AC-7] Let an administrator revoke a checkout after confirming (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-105 [AC-36] Show a run's phases with each check (`apps/clubhouse-web/src/app/run_page.ts`)
- [x] T-106 [AC-38] [AC-39] Let a reader check a record again (`apps/clubhouse-web/src/app/run_page.ts`)
- [x] T-107 [AC-37] Show a mark beside what it proves (`apps/clubhouse-web/src/app/trust_mark.ts`)
- [x] T-108 [AC-41] Show written text set apart, as plain text (`apps/clubhouse-web/src/app/written_text.ts`)
- [x] T-109 [AC-45] Lay the pages out for 375 pixels, with every control reachable by keyboard (`apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/app/routes.ts`, `apps/clubhouse-web/src/styles.scss`, `apps/clubhouse-web/src/index.html`, `apps/clubhouse-web/src/main.ts`)
- [x] T-110 [AC-34] Say what the application is, with how to run it (`apps/clubhouse-web/README.md`)
- [x] T-142 [R-14] Take a 401 to signing out as signed out (`apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-143 [R-23] Say on sign-in that the key was not taken, without saying why (`apps/clubhouse-web/src/app/sign_in_page.ts`)
- [x] T-144 [R-25] Name the statuses, and say until when a code works from its `expiresAt`, not from a written 15 minutes (`apps/clubhouse-web/src/app/clubhouse_api.ts`, `apps/clubhouse-web/src/app/checkouts_page.ts`)
- [x] T-145 [R-27] Show the product's name as no heading (`apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/styles.scss`)
- [x] T-170 [R-76] Show a code's expiry in the page's own format (`apps/clubhouse-web/src/app/checkouts_page.ts`)
- [x] T-171 [R-79] Say in the README which names are shown as written, set apart or not (`apps/clubhouse-web/README.md`)
- [x] T-172 [R-80] Mark the session held on signing in (`apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-173 [R-83] Say a revocation was made where only the reload after it failed (`apps/clubhouse-web/src/app/clubhouse_api.ts`, `apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-200 [R-109] Say the revocation was made where the reload after it answers in a shape the page does not know (`apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-230 [R-151] Define the date format and the app's providers once (`apps/clubhouse-web/src/app/app.ts`)
- [x] T-231 [R-151] Start the app with those providers (`apps/clubhouse-web/src/main.ts`)
- [x] T-232 [R-152] Tie a checkout page's busy states and failures to the checkout shown (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-233 [R-152] Tie a run page's busy state and failure to the run shown (`apps/clubhouse-web/src/app/run_page.ts`)
- [x] T-271 [R-187] Tie a checkout page's calls to the visit they began in, not to its id (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-272 [R-189] Export the app's providers read-only (`apps/clubhouse-web/src/app/app.ts`)
- [x] T-273 [R-189] Start the app with a copy of them (`apps/clubhouse-web/src/main.ts`)
- [x] T-274 [R-193] Show more runs of a checkout with the list page's own code, not a copy of it (`apps/clubhouse-web/src/app/checkout_page.ts`, `apps/clubhouse-web/src/app/checkouts_page.ts`)
- [x] T-302 [R-217] Move `MoreState`, `loadMore` and `ShowMore` to a file of their own (`apps/clubhouse-web/src/app/show_more.ts`, `apps/clubhouse-web/src/app/checkouts_page.ts`, `apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-303 [R-218] Make `stillHere` required (`apps/clubhouse-web/src/app/show_more.ts`, `apps/clubhouse-web/src/app/checkouts_page.ts`)
- [x] T-304 [R-216] Show a revocation's answer where the same checkout is shown again, even on a later visit, and drop it where another is shown (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-305 [R-223] Write the unreachable `shown === undefined` alike in both pages (`apps/clubhouse-web/src/app/checkout_page.ts`, `apps/clubhouse-web/src/app/checkouts_page.ts`)
- [x] T-306 [R-217] Say where "Show more" lives (`apps/clubhouse-web/README.md`)
- [x] T-323 [R-244] Clear the failure of showing more runs when a revocation succeeds (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-335 [R-277] Show the failure of a revocation made on an earlier visit only while no later revocation is under way (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-354 [R-293] Leave stale a load of more runs begun before a revocation that succeeds (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-364 [R-316] Say a call adds nothing once its rows are no longer shown and that whoever replaces them clears `adding` (`apps/clubhouse-web/src/app/show_more.ts`)

### U-11 Installing

Files: `apps/clubhouse-api/Dockerfile`, `apps/clubhouse-api/Dockerfile.dockerignore`, `apps/clubhouse-api/compose.yaml`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/MigrationStep.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`
Depends on: U-9, U-10

- [x] T-111 [AC-46] Run the migrations as a step of its own (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/MigrationStep.kt`)
- [x] T-112 [AC-46] Refuse to serve on a schema that is not the expected one (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/MigrationStep.kt`)
- [x] T-113 [AC-41] [AC-46] Serve the built page with a fresh nonce (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`)
- [x] T-114 [AC-46] Build one image that runs as an ordinary user (`apps/clubhouse-api/Dockerfile`, `apps/clubhouse-api/Dockerfile.dockerignore`)
- [x] T-115 [AC-46] [AC-47] Start the database, the migrations, then the server, with `CLUBHOUSE_ADDRESS` among its settings (`apps/clubhouse-api/compose.yaml`)
- [x] T-146 [R-29] Never fetch the image for the migration either (`apps/clubhouse-api/compose.yaml`)
- [x] T-174 [R-78] Pass the two upload settings to the server's container (`apps/clubhouse-api/compose.yaml`)
- [x] T-201 [R-86] Give the network the proxy comes through a fixed subnet (`apps/clubhouse-api/compose.yaml`)
- [x] T-234 [R-135] Let the subnet and gateway of the network the proxy comes through be set, with today's as their defaults (`apps/clubhouse-api/compose.yaml`)
- [x] T-235 [R-155] Take the page's folder from the settings file alone (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`)
- [x] T-275 [R-170] Let the image's tag be set, with today's as its default, so that a second project does not replace the first's (`apps/clubhouse-api/compose.yaml`)
- [x] T-276 [R-195] Take the page's folder through the settings reader, empty as not given (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`)
- [x] T-307 [R-228] Read the page's folder from the moved settings reader (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`)
- [x] T-324 [R-254] Log the page's folder as given, never as resolved (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`)
- [x] T-336 [R-263] Name the resolved folder in the page warning where the setting is the settings file's own default (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`)
- [x] T-337 [R-264] Refuse a page folder that is no valid path, showing the setting as written (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`)

### U-12 Documents and CI

Files: `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/README.md`, `AGENTS.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `packages/viewer/src/docs/sections/security.ts`, `site/index.html`
Depends on: U-4, U-11

- [x] T-116 [AC-3] [AC-10] Document the commands, with what each level sends (`packages/viewer/src/docs/sections/commands.ts`, `docs/GUIDE.md`)
- [x] T-117 [AC-3] Regenerate the site's guide with `docs:site` (`site/docs.html`)
- [x] T-118 [AC-46] Add both applications to the layout, with the JDK a build needs (`AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/README.md`)
- [x] T-119 [AC-46] Run the server's build in CI, once the owner agrees to the workflow's change (`.github/workflows/ci.yml`)
- [x] T-147 [R-16] Say in one way throughout what has been run (`docs/ARCHITECTURE.md`)
- [x] T-148 [R-17] Build and test in the release only what is published (`.github/workflows/release.yml`)
- [x] T-149 [R-28] Give the largest record in mebibytes (`docs/GUIDE.md`)
- [x] T-175 [R-74] Say that sending, not every command, reads no key before a person agreed (`docs/ARCHITECTURE.md`)
- [x] T-202 [R-107] Say that a sandboxed repository's records are sent once agreed, as built and tested (`docs/GUIDE.md`)
- [x] T-210 [R-93] Say which containers are given the agreement, and that a definition file that is a link is refused (`docs/GUIDE.md`)
- [x] T-203 [R-120] Say that a sandbox cannot reach a server at `localhost` (`packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`)
- [x] T-236 [R-147] Say that a sandbox's address must be `https://` and reachable from both host and container (`packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`)
- [x] T-237 [R-147] [R-148] Say in the guide what the forward README says of the agreement folder, the comma and `localhost` (`docs/GUIDE.md`)
- [x] T-238 [R-158] Say that the server keeps only the latest body of a run (`docs/ARCHITECTURE.md`)
- [x] T-277 [R-191] Say that the agreement file is written at each `lilcaddie trust` and container start, and removed where nothing agrees (`docs/GUIDE.md`)
- [x] T-278 [R-192] Say in 2b that a sandbox's own run taken in is queued with its bundle kept, and in 9 what agreement folder each sandbox container gets (`docs/ARCHITECTURE.md`)
- [x] T-279 [R-194] Say in 2b, where it points to the run's design, which of its statements the server no longer holds to (`docs/ARCHITECTURE.md`)
- [x] T-308 [R-219] Say that a container is given the newest agreement to its own definitions, up to 20 sets (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-309 [R-220] Say that `clubhouse send` sends again a refused record of a sandbox's own run from its kept bundle (`docs/GUIDE.md`)
- [x] T-325 [R-247] Say what the container says where no agreement matches (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-338 [R-273] Say the host tells which of the two it is where no agreement matches, and when a person agreed (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-339 [R-276] Say it is a run's own records that are sent in the order queued (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-344 [R-281] Say `clubhouse sent` lists up to 500 in the command reference (`packages/viewer/src/docs/sections/commands.ts`, `docs/GUIDE.md`, `site/docs.html`)
- [x] T-345 [R-285] Say the host gives the time a person agreed only to the checkout that was itself agreed (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-346 [R-286] Wrap the prose added for the agreement, the bundles folder and the order of records as its neighbours (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-355 [R-300] Name `clubhouse.json` among what a person agrees to, and among the files kept from a sandboxed run, in the guide (`packages/viewer/src/docs/sections/security.ts`, `site/docs.html`)
- [x] T-356 [R-301] Say a worktree is told nobody agreed once its definitions no longer match what was agreed (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-357 [R-302] Say "This change" for the design's three statements no longer held (`docs/ARCHITECTURE.md`)
- [x] T-358 [R-303] Wrap the long and ragged prose lines as their neighbours (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-365 [R-314] Say what `origins.json` holds, name the folders that decide what is run, and set `--limit` as code, in the guide (`packages/viewer/src/docs/sections/security.ts`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`)
- [x] T-366 [R-315] Wrap the long and ragged prose lines as their neighbours (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`)
- [x] T-367 [R-317] Say the server's tests run on Linux only in the status table (`site/index.html`)
- [x] T-376 [R-329] Say what `<state folder>` names in the reason a record could not be made (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/security.ts`, `site/docs.html`)
- [x] T-377 [R-331] Add `gate-tests/` to what `lilcaddie trust` hashes, and say what `clubhouse.json` and `origins.json` decide in the guide's words (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/security.ts`)
- [x] T-378 [R-332] Say "As built, the server and lilcaddie depart from" for the design's three statements, and rewrap the ragged lines (`docs/ARCHITECTURE.md`)
- [x] T-384 [R-343] Say "the server keeps" after "As built", and restore the sandbox paragraph this change does not touch (`docs/ARCHITECTURE.md`)
