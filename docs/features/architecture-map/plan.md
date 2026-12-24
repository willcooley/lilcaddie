# Architecture map — plan

## Review of inputs

- (a) spec.md against investigation.md: every criterion has a place. The graph, the counts and the profile come from the code map (AC-1 to AC-17, AC-27 to AC-33); proposals from the run-less decisions (AC-55 to AC-57, AC-63, AC-64); the page from the viewer's routes. File length (AC-29) is not stored, so it is read from the files, which the investigation measured as fast enough at 744 files. No conflicts.
- (b) spec.md against impact.md: every risk is covered. R1: T-18 and T-19. R2: T-20, T-23. R3: T-24, T-38. R4: T-15, T-16. R5: T-11, T-17. R6: T-4, T-7. R7: T-9, T-10. R8: T-3, T-24. R9: T-42, T-45. R10: avoided, see the next line. R11: T-41, T-42. R12: T-29 to T-35, three tools. No conflicts.
- impact.md expected a new table, with a one-way migration. Planning found that neither is needed: an approved proposal can be read from its decision with its event, and the last rule check from the last event of its kind, which has an index (`events_kind`). This touches less than impact.md allowed for. Its `high` rating stays, since rows in the ledger cannot be taken back.
- (c) Unknowns in investigation.md: none blocks a criterion. The time for 5,000 files (AC-60) and how a diagram of 40 parts reads (AC-16) are settled by tests and screenshots.
- (d) research.md against investigation.md: OPT-2 fits. Each level is its own diagram, so dagre's fault with nested groups is not met. The owner agreed to `@dagrejs/dagre` on 2026-12-22. Version 3.1.5 is older than the 7-day release wait. No conflicts.
- (e) Names: the documents agree on part, module, feature, connection, measured, written and rule. No conflicts.
- plan-audit.md, first audit: F-1 is fixed by T-23 and T-49, F-3 by T-26, F-5 by T-54, F-6 by T-16. F-2 and F-4 are limits written in architecture.md; T-5 and T-9 now say what bounds the lists instead.
- review.md, first review: every Critical and Important finding has a task below, by its id. The owner agreed on 2026-12-22 that the files no unit owned join U-3, U-4, U-8 and U-9, and that a rule check asks for trust even where nothing is defined. `packages/core/src/engine/context.ts` and `packages/core/src/project/project.ts` were not in the list the owner saw: they only carry that check to the engine. Nor was `packages/core/src/loop/remote_exec.ts`, which carries "output was cut" back from the sandbox.
- review.md, tests only: R-25, R-26, R-27 and R-28 are met by tests written in the tests phase; the code is right.
- review.md, findings added after the review: R-39 in U-6, with its document in U-9; R-40 in U-8; R-41 was fixed with T-78 in U-5 and now has a test; R-42 is a test, corrected in the tests phase. The owner agreed on 2026-12-22 to fix R-39 and R-40 in this run.
- review.md, Minor findings, each fixed with the tasks of the unit that owns its file: R-29 in U-1; R-30 in U-2; R-31, R-32, R-33 and the core half of R-38 in U-3; R-34 in U-5; R-35, R-36 and the page half of R-38 in U-8; R-37 in U-3, U-4, U-8 and U-9.
- review.md, second review, R-43 to R-66: each has a task below, but for R-51, R-52 and R-53, which are met by tests written in the tests phase. The owner agreed on 2026-12-22 that the sandbox's gap is closed for loops too, that an agreement made before the rule check is asked for once more, and that `packages/core/src/loop/runner.ts` joins U-3, `apps/cli/src/commands/sandbox.ts` U-4 and `packages/harness/src/sandbox.ts` U-6.
- review.md, R-67 to R-74: what had been noted and left. The owner asked on 2026-12-22 for all of it, so `packages/shared/src/errors.ts` and `packages/core/src/engine/report.ts` join U-3, and two more sections of the guide U-9. `architecture.md` is corrected with this visit (R-66).
- review.md, third review, R-75 to R-117: each has a task below, but for these. Met by tests written or corrected in the tests phase: R-83, R-93, R-94, R-98, R-99, R-100, R-101, R-102 and R-112. R-97 is corrected in `architecture.md`. The owner asked on 2026-12-22 for all that is outstanding, so the files no unit owned join U-1, U-3, U-4, U-6 and U-9, and U-10 holds the shipped gates.
- review.md, fourth review, R-118 to R-168: each has a task below, but for these. Met by tests written or corrected in the tests phase: R-141, R-142, R-151, R-152, R-153, R-154, R-155 and R-162. R-164 is left: the wait has a limit of 30 seconds, as it had before this work. R-168 is left until the owner says yes: the five files are older and no unit owns them. The files of the code map, of the worktrees and some of the viewer’s had no unit: U-11 owns the first two, U-4, U-6 and U-8 the others.
- review.md, R-85 to R-88, older than this work: the owner chose on 2026-12-22 to close them in this run. The files they need join U-3, and the map's own files move from U-3 to U-1, so that both can be built at the same time.
- review.md, fifth review, R-169 to R-205: each has a task below, but for these. Met by tests written in the tests phase: R-174, R-188, R-201, R-202 and R-203. R-177 is done: the file is deleted. R-189 is corrected in `architecture.md` with this visit. The owner said on 2026-12-23 to fix all issues, so R-168 is no longer left: the files of every gate that runs a command join U-10. `signing_page.ts` joins U-3, `update.ts` U-4, and the drawings with text of a fixed size U-8.
- Found while the fifth review's findings were built, and answered in the same tasks: T-343 to T-348. `command.ts` joins U-4; the README of the harness package and the drawing on the site join U-9. Where review.md names AC-5 at R-184, it means AC-23; where it names AC-37 at R-195, no criterion asks for it.
- review.md, sixth review, R-206 to R-230: each has a task below, but for these, met by tests written in the tests phase: R-211, R-217, R-218, R-220, R-223, R-225, R-226, R-228, R-229 and R-230. Of R-208, the folders are still not on the map; the map now says so.
- review.md, seventh review, R-231 to R-246: each has a task below, but for these, met by tests written in the tests phase: R-235, R-242 and R-245. Three are fixed otherwise than review.md recommends. R-233: an existing test holds that a script the command does not start leaves a check current, so not every script counts, only those a followed command mentions. R-239: `Loading` and `Spinner` go back to the dashboard, since the other page never used them. R-234: what a Python project lists as dependencies is still not read, and the guide says so (R-246). The files of `packages/ui` and the README of the Clubhouse page that no unit owned join U-8 and U-9, and `python_modules.ts` is new in U-11.
- Found while the findings of the seventh review were built, and answered in the same units: T-404 and T-405. Two tests that held the way it was before are corrected in the tests phase, for R-232 and R-239.
- review.md, eighth review, R-247 to R-259: each has a task below, but for these, met in the tests phase: R-251, R-254 and R-257 by tests; R-258 and R-259 by one helper in `packages/testing`, which the tests of the kit, the Clubhouse page and the dashboard now share. For it `packages/ui` and the Clubhouse page list `@lilcaddie/testing`, a package of this repository. R-253 keeps one case apart from what review.md recommends, as in the seventh review: an existing test holds that a script which a plain `npm run <name>` does not start leaves a check current.
- Found while the findings of the eighth review were built, and answered in the same units: T-422 to T-424. `key enroll` and `device confirm` read and wrote a list of approvers through a link (R-255), and a single linked skill was still called left over (R-252). One new test expected the refusal without the advice that follows it, and is corrected.
- review.md, ninth review, R-260 to R-273: R-260, R-261, R-263, R-265 and R-266 each have a task below, and R-269 is corrected with R-265. Met in the tests phase: R-262, R-264, R-267, R-268, R-270 and R-271 by tests, and R-272 and R-273 by samples and a wider search in `packages/testing/src/text_sizes.ts`. Of R-260, a project with a broken file still lets the agent carry on, against the recommendation: an older test and `docs/ENGINEERING.md` say so on purpose. Of R-271, `zoomOnScroll` is held by no test, for without it nothing changes that a person can see. Two files that no unit had join U-4: `packages/harness/src/hooks.ts` and `packages/harness/src/agents_toml.ts`.
- review.md, tenth review, R-274 to R-288: R-274 to R-278, R-281 to R-283 and R-285 each have a task below. Met in the tests phase: R-279, R-280, R-286 and R-287 by tests, R-284 by dropping the column, R-288 by samples. Of R-278 only the first of its three places is open to a link to a device: the other two refuse it as a path outside the repository, so they are left. Five files that no unit had join U-3 and U-9.
- review.md, eleventh review, R-289 to R-305: R-289, R-292 to R-296, R-298 to R-300, R-304 and R-305 each have a task below. Met in the tests phase: R-290, R-291, R-297, R-302 and R-303 by new tests, R-301 by correcting the test it names. Two files that no unit had join U-3 and U-9.
- review.md, twelfth review, R-306 to R-322: R-306, R-307, R-309, R-311 to R-314 and R-317 each have a task below. Met in the tests phase: R-308, R-310, R-315, R-316, R-318, R-320 and R-322 by new tests, R-319 by correcting the test it names, R-321 in tests.md. One file that no unit had joins U-11 and two join U-4.
- review.md, thirteenth review, R-323 to R-330: R-326, R-327, R-329 and R-330 each have a task below. Met in the tests phase: R-323, R-324, R-325 and R-328 by new tests.
- Unknowns carried forward: whether three memory tests pass outside an agent's process; how rules are laid out in other repositories, which fixtures stand in for.

## Approach

The facts come first, then what records and answers, then what shows it. U-1
(the graph), U-2 (the rules) and U-7 (the layout) depend on nothing and can be
built at the same time. U-3 joins the first two in the engine. After it, U-4
(command line), U-5 (agents' tools) and U-6 (the dashboard's server) can be
built at the same time. U-8, the page, needs U-6 and U-7. U-9, the documents,
comes last, when names are settled. U-10, the shipped gates, depends on nothing.

How a rule gets its state, since most of the risk is there:

1. Rules are read from the project's own files, each with its line.
2. A rule is judged by a tool only where its text names one, as `Enforced by:
**lint**` does. That name leads to the project's own lint or typecheck
   command. Tests are not run by the rule check.
3. A message that carries a rule's id breaks that rule. "Met" needs a command
   that ended without an error. When a command fails, the rules it did not
   mention are "not checked", because it may have stopped early.
4. Results of rule packs are those of the last time a standards gate judged
   them in any run, passed or failed. That record holds each control's result,
   with no place in the code, and the page says so.

## Work units

### U-11 The code map and the worktrees

Files: `packages/core/src/codemap/codemap.ts`, `packages/core/src/codemap/languages.ts`, `packages/core/src/codemap/extract.ts`, `packages/core/src/codemap/README.md`, `packages/core/src/orchestrator/worktree.ts`, `packages/core/src/codemap/python_modules.ts`, `packages/core/src/codemap/describe.ts`
Depends on: none

- [x] T-212 [R-127] Record the files that are not read by their extension (`packages/core/src/codemap/codemap.ts`)
- [x] T-213 [R-128] Look for a script of a page in its folder, its package and `public` (`packages/core/src/codemap/codemap.ts`)
- [x] T-214 [R-126] Find `.d.ts` files, a path with a query and the `main` of a folder (`packages/core/src/codemap/codemap.ts`)
- [x] T-215 [R-134] Give no connection where another file fits too, and follow `exports` (`packages/core/src/codemap/codemap.ts`)
- [x] T-216 [R-135] Read `import x = require()` and a fixed path in backticks (`packages/core/src/codemap/languages.ts`, `packages/core/src/codemap/extract.ts`)
- [x] T-217 [R-137] Record how many files were past the limit (`packages/core/src/codemap/codemap.ts`)
- [x] T-218 [R-147] Export the one way to split the name of a package (`packages/core/src/codemap/codemap.ts`)
- [x] T-219 [R-126] Correct the README of the code map (`packages/core/src/codemap/README.md`)
- [x] T-220 [R-125] List ignored files where asked to (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-221 [R-150] Take a time limit for the listing of worktrees (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-290 [R-178] Follow `exports`, then `main`, for a package imported by its name alone (`packages/core/src/codemap/codemap.ts`)
- [x] T-291 [R-179] Lead a relative import of built output to its source (`packages/core/src/codemap/codemap.ts`)
- [x] T-292 [R-182] Give no file where several fit an import (`packages/core/src/codemap/codemap.ts`)
- [x] T-293 [R-183] Search by the end of a path only among files with no known package (`packages/core/src/codemap/codemap.ts`)
- [x] T-294 [R-183] Keep the `*` of a Kotlin import (`packages/core/src/codemap/languages.ts`, `packages/core/src/codemap/extract.ts`)
- [x] T-295 [R-186] Work the connections out anew where a manifest changed (`packages/core/src/codemap/codemap.ts`)
- [x] T-296 [R-187] Read `new URL`, the `jest` and `vi` forms and a reference path as imports (`packages/core/src/codemap/languages.ts`, `packages/core/src/codemap/extract.ts`)
- [x] T-297 [R-193] Heed `<base href>`, and tell the link of a page from its script (`packages/core/src/codemap/languages.ts`, `packages/core/src/codemap/extract.ts`, `packages/core/src/codemap/codemap.ts`)
- [x] T-298 [R-186] [R-187] Correct the README of the folder (`packages/core/src/codemap/README.md`)
- [x] T-299 [R-172] Compare the definitions that were loaded with the text of the base (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-349 [R-206] Look for a Python module in every folder above the file (`packages/core/src/codemap/codemap.ts`)
- [x] T-350 [R-208] Record how many source files were passed over outside git, by language (`packages/core/src/codemap/codemap.ts`)
- [x] T-351 [R-209] Write an import in an inline module of Rust as seen from its file (`packages/core/src/codemap/extract.ts`, `packages/core/src/codemap/languages.ts`, `packages/core/src/codemap/codemap.ts`)
- [x] T-352 [R-210] Read `mock.module` as an import (`packages/core/src/codemap/languages.ts`)
- [x] T-353 [R-212] Leave an import open where a near match stands beside a folder of that name (`packages/core/src/codemap/codemap.ts`)
- [x] T-354 [R-213] Leave a package open where `types` or `module` names another file than its index (`packages/core/src/codemap/codemap.ts`)
- [x] T-355 [R-206] Say in the README of the code map how each of these is followed (`packages/core/src/codemap/README.md`)
- [x] T-356 [R-215] List every file a branch changed, by its path from the project (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-357 [R-215] Tell what a commit has at a path, without a link being followed (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-381 [R-234] Add the names of the modules that come with Python 3.13, with those that are part of the interpreter told apart (`packages/core/src/codemap/python_modules.ts`)
- [x] T-382 [R-234] Connect a bare import of a module that comes with Python only to a file at the top, and never where it is part of the interpreter (`packages/core/src/codemap/codemap.ts`)
- [x] T-383 [R-243] Read the path in the `mock.module` of a test's context (`packages/core/src/codemap/languages.ts`)
- [x] T-384 [R-234] [R-243] Raise the version of the extractor to 8, so that an older index is made again (`packages/core/src/codemap/extract.ts`)
- [x] T-385 [R-244] Leave the files lilcaddie works from out of what is counted as not read (`packages/core/src/codemap/codemap.ts`)
- [x] T-386 [R-234] [R-243] Describe both in the README of the code map (`packages/core/src/codemap/README.md`)
- [x] T-406 [R-249] Count the modules that are frozen into the interpreter with those built into it (`packages/core/src/codemap/python_modules.ts`)
- [x] T-407 [R-247] [R-248] Settle an import of a module that comes with Python only for a file at the top, by a file or an `__init__` package at the top (`packages/core/src/codemap/codemap.ts`)
- [x] T-408 [R-253] Record with each refresh the folders of every `package.json`, members of the workspace or not (`packages/core/src/codemap/codemap.ts`)
- [x] T-409 [R-247] [R-253] Raise the version of the extractor to 9, so that an older index is made again (`packages/core/src/codemap/extract.ts`)
- [x] T-410 [R-247] [R-248] [R-249] Describe these rules for Python in the README of the code map (`packages/core/src/codemap/README.md`)
- [x] T-425 [R-265] [R-266] Settle no import of a module that comes with Python on a file here (`packages/core/src/codemap/codemap.ts`)
- [x] T-426 [R-265] [R-266] [R-269] Correct what is said of modules that come with Python (`packages/core/src/codemap/README.md`)
- [x] T-440 [R-282] Say when the version of the index goes up (`packages/core/src/codemap/README.md`)
- [x] T-451 [R-292] Find once per file where its code begins (`packages/core/src/codemap/extract.ts`)
- [x] T-452 [R-296] Give the reading of a file a time limit (`packages/core/src/codemap/extract.ts`)
- [x] T-453 [R-296] Leave a file that was stopped until it changes (`packages/core/src/codemap/codemap.ts`, `packages/core/src/codemap/README.md`)
- [x] T-467 [R-296] Keep rare spaces from the grammars of C# and Kotlin, which never come back from a long run of them (`packages/core/src/codemap/extract.ts`)
- [x] T-468 [R-314] Count, in what a refresh answers, the files of more than 1 MB and those stopped for taking too long (`packages/core/src/codemap/codemap.ts`)
- [x] T-469 [R-314] Name both in the notes on what is missing (`packages/core/src/codemap/describe.ts`, `packages/core/src/codemap/README.md`)

### U-1 The graph of an application

Files: `packages/core/src/architecture/parts.ts`, `packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/advice.ts`, `packages/core/src/architecture/topics.ts`, `packages/shared/src/text.ts`, `packages/core/src/architecture/view.ts`, `packages/core/src/architecture/describe.ts`, `packages/core/src/architecture/README.md`, `packages/shared/src/check_words.ts`, `packages/shared/src/index.ts`, `packages/shared/package.json`, `packages/shared/README.md`, `packages/core/src/architecture/reach.ts`, `packages/shared/src/language_words.ts`
Depends on: U-11

- [x] T-1 [AC-1] [AC-2] [AC-11] [AC-53] Add the ids of parts with a parser that bounds their length: the application, `package:`, `module:`, `file:`, `feature:` (`packages/core/src/architecture/parts.ts`)
- [x] T-2 [AC-52] Add `closestParts`, returning up to 5 parts with the nearest names (`packages/core/src/architecture/parts.ts`)
- [x] T-3 [AC-1] [AC-2] [AC-5] [AC-6] [AC-60] Add `readGraph`, which reads `indexed_files` with `code_refs` once into packages, modules, files (`packages/core/src/architecture/graph.ts`)
- [x] T-4 [AC-3] [AC-4] [AC-17] Add `connections`, counting the importing files between any two parts, with the imports that were not resolved (`packages/core/src/architecture/graph.ts`)
- [x] T-5 [AC-5] [AC-6] [AC-7] [AC-8] [AC-9] [AC-12] [AC-13] [AC-14] Add `levelOf`, giving the contents of a part, its outside neighbours, its path from the application, which 40 are drawn, with every part kept in the list (`packages/core/src/architecture/graph.ts`)
- [x] T-6 [AC-27] [AC-28] [AC-29] [AC-31] [AC-32] [AC-33] Add `adviceFor` with the checks for circles, hubs, long files, ordered by dependents (`packages/core/src/architecture/advice.ts`)
- [x] T-7 [AC-30] Add the check for modules no test imports, left out where the language's imports are not resolved (`packages/core/src/architecture/advice.ts`)
- [x] T-8 [AC-23] [AC-24] Add `topicsOf`, giving what is measured about each of the eight topics (`packages/core/src/architecture/topics.ts`)
- [x] T-56 [R-6] Leave the circle and hub checks out of `clear` where a language is not followed (`packages/core/src/architecture/advice.ts`)
- [x] T-57 [R-12] Judge Java, Kotlin and Rust tests by how those languages place them (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/advice.ts`)
- [x] T-58 [R-14] Say how many rules were met, broken, not checked, or that none was checked (`packages/core/src/architecture/topics.ts`)
- [x] T-59 [R-15] Word the hub advice for a package’s entry file (`packages/core/src/architecture/advice.ts`)
- [x] T-98 [R-46] Use one rule for the languages a part’s imports are not followed in, for the facts as for the advice (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/advice.ts`)
- [x] T-99 [R-47] Count an import through an alias as not followed (`packages/core/src/architecture/graph.ts`)
- [x] T-100 [R-47] Leave a module not judged where a test may import it through an alias (`packages/core/src/architecture/advice.ts`)
- [x] T-101 [R-61] Keep one plural helper (`packages/core/src/architecture/parts.ts`, `packages/core/src/architecture/topics.ts`)
- [x] T-134 [R-67] Count only names that end in `IT` as a word of its own as Java tests (`packages/core/src/architecture/graph.ts`)
- [x] T-150 [R-75] [R-76] [R-77] Decide in one function what could hide a connection (`packages/core/src/architecture/graph.ts`)
- [x] T-151 [R-75] [R-91] Call a check clear only where nothing could hide what it looks for (`packages/core/src/architecture/advice.ts`)
- [x] T-152 [R-76] Name as not connected only packages without doubt (`packages/core/src/architecture/topics.ts`)
- [x] T-153 [R-96] Advise a test only for a language a test can import (`packages/core/src/architecture/advice.ts`)
- [x] T-154 [R-95] Stop exporting `MAX_DRAWN` (`packages/core/src/architecture/graph.ts`)
- [x] T-155 [R-116] Move `counted` to the shared text helpers (`packages/shared/src/text.ts`, `packages/shared/src/index.ts`, `packages/core/src/architecture/parts.ts`, `packages/core/src/architecture/topics.ts`)
- [x] T-156 [R-75] [R-77] [R-91] State an absence only where nothing could hide it (`packages/core/src/architecture/view.ts`)
- [x] T-157 [R-75] Say once in the text answer what is in doubt (`packages/core/src/architecture/describe.ts`)
- [x] T-158 [R-110] Say that the text names something else that enforces the rule (`packages/core/src/architecture/describe.ts`)
- [x] T-159 [R-109] Keep the note on a checkout inside the limit of a rule check answer (`packages/core/src/architecture/describe.ts`)
- [x] T-160 [R-95] Stop exporting `Walkthrough` (`packages/core/src/architecture/view.ts`)
- [x] T-161 [R-92] State what the map cannot see (`packages/core/src/architecture/README.md`)
- [x] T-222 [R-126] State every absence as what was found, and take an import that leads to no file here for certain only where it cannot lead to one (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/view.ts`, `packages/core/src/architecture/advice.ts`, `packages/core/src/architecture/topics.ts`, `packages/core/src/architecture/describe.ts`)
- [x] T-223 [R-127] Name the kinds of file that are not read, and count them as doubt (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/view.ts`, `packages/core/src/architecture/describe.ts`)
- [x] T-224 [R-129] Go by the declared package in Java and Kotlin (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/advice.ts`)
- [x] T-225 [R-130] Take a name for one from outside only where nothing here could carry it (`packages/core/src/architecture/graph.ts`)
- [x] T-226 [R-131] Know test files by the names in common use (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/advice.ts`)
- [x] T-227 [R-132] Show that a command named a rule whose place could not be read, and what a rule that is met rests on (`packages/core/src/architecture/view.ts`, `packages/core/src/architecture/describe.ts`)
- [x] T-228 [R-136] Say where the length of a file could not be judged (`packages/core/src/architecture/advice.ts`, `packages/core/src/architecture/view.ts`)
- [x] T-229 [R-137] Count files past the limit of the index as doubt (`packages/core/src/architecture/graph.ts`)
- [x] T-230 [R-139] Leave out of the libraries an import that could lead to a file here (`packages/core/src/architecture/topics.ts`)
- [x] T-231 [R-140] Leave the declaration of a module in Rust out of the circles (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/advice.ts`)
- [x] T-232 [R-143] Correct what the README says the map cannot see (`packages/core/src/architecture/README.md`)
- [x] T-233 [R-146] Keep `MAX_ANSWER_CHARS` to its file (`packages/core/src/architecture/describe.ts`)
- [x] T-234 [R-147] Use the one way to split the name of a package (`packages/core/src/architecture/graph.ts`)
- [x] T-235 [R-148] Look among packages of Node only for an import in TypeScript (`packages/core/src/architecture/graph.ts`)
- [x] T-236 [R-121] Drop the control characters above U+007F in `oneLine` (`packages/shared/src/text.ts`)
- [x] T-281 [R-126] Write the words for each check of the advice once, for the page and for agents (`packages/shared/src/check_words.ts`, `packages/shared/src/index.ts`, `packages/core/src/architecture/describe.ts`)
- [x] T-283 [R-127] Write the names of the languages once, as people write them (`packages/shared/src/language_words.ts`, `packages/core/src/architecture/reach.ts`)
- [x] T-284 [R-126] Export the words for checks and for languages so that the page can import them (`packages/shared/package.json`, `packages/shared/src/index.ts`)
- [x] T-285 [R-126] Move the part that says where an import could lead to a file of its own (`packages/core/src/architecture/reach.ts`, `packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/README.md`)
- [x] T-286 [R-126] Name the new files in the README of the package (`packages/shared/README.md`)
- [x] T-300 [R-179] Put in doubt every file an import that is not settled could mean, never none (`packages/core/src/architecture/reach.ts`, `packages/core/src/architecture/graph.ts`)
- [x] T-301 [R-184] Say that no connection was found outside tests (`packages/core/src/architecture/topics.ts`)
- [x] T-302 [R-185] Count an index that never recorded what it did not read as in doubt (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/reach.ts`)
- [x] T-303 [R-190] Tell agents the languages in the shared words (`packages/core/src/architecture/describe.ts`)
- [x] T-304 [R-194] Count a folder `test` as tests only where tests stand (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/advice.ts`)
- [x] T-305 [R-180] Say which tool was not seen in what the command runs (`packages/core/src/architecture/describe.ts`, `packages/core/src/architecture/view.ts`)
- [x] T-306 [R-170] Show each character that hides or turns text as its code (`packages/shared/src/text.ts`, `packages/shared/src/index.ts`, `packages/shared/README.md`)
- [x] T-307 [R-187] Name in the README what is still not read (`packages/core/src/architecture/README.md`)
- [x] T-358 [R-208] Name the folders passed over outside git among what is not read (`packages/core/src/architecture/reach.ts`)
- [x] T-359 [R-216] Show in quoted text each character a reader would not see (`packages/shared/src/text.ts`)
- [x] T-378 [R-210] Name in the README of the map the ways to load a file that are not read (`packages/core/src/architecture/README.md`)
- [x] T-380 [R-216] Show the names, ids and paths of parts with each character a reader would not see (`packages/core/src/architecture/describe.ts`)
- [x] T-387 [R-234] Take a module that is part of the interpreter of Python as from outside, though a file has its name (`packages/core/src/architecture/reach.ts`)
- [x] T-388 [R-233] [R-234] Say which scripts a check rests on, how a module that comes with Python is read, and that dependencies a Python project lists are not (`packages/core/src/architecture/README.md`)
- [x] T-405 [R-231] [R-233] Name every way a command is sent to a package, the pattern of pnpm, how a word may name a script, and what git is asked while the map is read (`packages/core/src/architecture/README.md`)
- [x] T-411 [R-250] Look at the first part alone of the name of a module that comes with Python (`packages/core/src/architecture/reach.ts`)
- [x] T-412 [R-250] Leave in doubt only the files that have that name or stand in a folder of it (`packages/core/src/architecture/reach.ts`)
- [x] T-413 [R-248] [R-250] [R-253] Describe what holds for modules of Python and for the scripts a check rests on (`packages/core/src/architecture/README.md`)
- [x] T-427 [R-265] [R-266] [R-269] Correct what is said of modules that come with Python (`packages/core/src/architecture/README.md`)
- [x] T-428 [R-261] Correct what is said of the scripts a command rests on (`packages/core/src/architecture/README.md`)
- [x] T-454 [R-296] Name the files that take too long to read (`packages/core/src/architecture/graph.ts`, `packages/core/src/architecture/reach.ts`, `packages/core/src/architecture/README.md`)

### U-2 The rules of a project

Files: `packages/core/src/architecture/rules.ts`, `packages/core/src/architecture/rule_output.ts`
Depends on: none

- [x] T-9 [AC-34] [AC-44] [AC-45] Add `findRulesFiles`, returning the agent instruction files, the standards documents they name, what was looked for, what could not be read or was too large, with no limit on the rules in a file (`packages/core/src/architecture/rules.ts`)
- [x] T-10 [AC-34] [AC-35] Add `parseRules`, reading rules from headings, bold ids, plain list items, each with its line (`packages/core/src/architecture/rules.ts`)
- [x] T-11 [AC-36] [AC-40] Read from a rule's own text which kind of command enforces it (`packages/core/src/architecture/rules.ts`)
- [x] T-12 [AC-34] [AC-35] Add the controls of rule packs the project has taken up, through `readProjectPacks`, `approvedPacks`, `bundledLibrary` (`packages/core/src/architecture/rules.ts`)
- [x] T-13 [AC-37] [AC-39] Add `brokenRules`, finding rule ids with a file position in a command's output (`packages/core/src/architecture/rule_output.ts`)
- [x] T-60 [R-8] Mark a rule that something besides a command enforces (`packages/core/src/architecture/rules.ts`)
- [x] T-61 [R-9] Ask for a separator or brackets after an id in a heading (`packages/core/src/architecture/rules.ts`)
- [x] T-62 [R-10] Carry "under rules" into deeper headings (`packages/core/src/architecture/rules.ts`)
- [x] T-63 [R-13] Place a violation by its folder prefix or the repository root (`packages/core/src/architecture/rule_output.ts`)
- [x] T-102 [R-48] Take every clause that is not wholly a known command as another enforcer (`packages/core/src/architecture/rules.ts`)
- [x] T-103 [R-50] Read the package names npm and Yarn workspaces write (`packages/core/src/architecture/rule_output.ts`)
- [x] T-104 [R-62] Take out a comment, not its lines (`packages/core/src/architecture/rules.ts`)
- [x] T-162 [R-89] Count a command alone only where the text says so plainly (`packages/core/src/architecture/rules.ts`)
- [x] T-163 [R-90] Leave the names of lint rules out of the test for a negation (`packages/core/src/architecture/rules.ts`)
- [x] T-164 [R-95] Keep `findRulesFiles` exported from its file, which its own tests need, and out of the package's index (`packages/core/src/architecture/rules.ts`)
- [x] T-237 [R-132] Give the ids that a command’s output names anywhere (`packages/core/src/architecture/rule_output.ts`)
- [x] T-238 [R-133] Take the whole text of a rule for what limits a command (`packages/core/src/architecture/rules.ts`)
- [x] T-239 [R-145] Delete `findRulesFiles` (`packages/core/src/architecture/rules.ts`)
- [x] T-308 [R-180] Let only general words stand for the project’s command, and name the tool otherwise (`packages/core/src/architecture/rules.ts`)
- [x] T-309 [R-181] Keep the names of the checks a rule’s text gives (`packages/core/src/architecture/rules.ts`)
- [x] T-310 [R-191] Pass over text that is struck out (`packages/core/src/architecture/rules.ts`)
- [x] T-311 [R-181] [R-192] Find a rule by the names of its checks, and in either letter case (`packages/core/src/architecture/rule_output.ts`)
- [x] T-455 [R-293] Trim a sentence in linear time (`packages/core/src/architecture/rules.ts`)
- [x] T-456 [R-294] Find a code fence in linear time (`packages/core/src/architecture/rules.ts`)

### U-3 The engine records and answers

Files: `packages/core/src/engine/map_proposals.ts`, `packages/core/src/engine/rule_check.ts`, `packages/core/src/engine/architecture.ts`, `packages/core/src/engine/records.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/wording.ts`, `packages/core/src/store/schema.ts`, `packages/core/src/store/ledger.ts`, `packages/core/src/index.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/project/project.ts`, `packages/core/src/project/trust.ts`, `packages/core/src/project/would_run.ts`, `packages/core/src/loop/gates.ts`, `packages/core/src/loop/remote_exec.ts`, `packages/core/src/engine/README.md`, `packages/core/src/loop/runner.ts`, `packages/shared/src/errors.ts`, `packages/core/src/engine/report.ts`, `packages/core/src/profile/manifests.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/routing.ts`, `packages/core/src/engine/standards_preview.ts`, `packages/core/src/standards/checks.ts`, `packages/core/src/standards/gate.ts`, `packages/core/src/standards/bindings.ts`, `packages/core/src/project/ci.ts`, `packages/core/src/project/landing.ts`, `packages/core/src/project/gate_test.ts`, `packages/core/src/project/README.md`, `packages/core/src/loop/README.md`, `packages/core/src/project/custom_gates.ts`, `packages/core/src/project/gate_modules.ts`, `packages/core/src/project/beside.ts`, `packages/core/src/project/prepare.ts`, `packages/core/src/project/work_checkout.ts`, `packages/core/src/project/rehearse.ts`, `packages/core/src/project/replay.ts`, `packages/core/src/project/tune.ts`, `packages/core/src/engine/signing.ts`, `packages/core/src/engine/instructions.ts`, `packages/core/src/engine/phone.ts`, `packages/core/src/engine/run_artifacts.ts`, `packages/core/src/device/signing_page.ts`, `packages/core/src/standards/project.ts`, `packages/core/src/profile/profile.ts`, `packages/core/src/profile/README.md`
Depends on: U-1, U-2

- [x] T-14 [AC-46] Add the event kind `rules.checked` (`packages/core/src/store/ledger.ts`)
- [x] T-15 [AC-47] [AC-48] Add `checkRules`, refusing an untrusted checkout before anything runs (`packages/core/src/engine/rule_check.ts`)
- [x] T-16 [AC-46] [AC-49] Run the enforcing commands of the application profile through `execCommand`, once the index is refreshed (`packages/core/src/engine/rule_check.ts`)
- [x] T-17 [AC-36] [AC-40] [AC-41] [AC-46] Record the bounded results with the fingerprint of the indexed source in one event (`packages/core/src/engine/rule_check.ts`)
- [x] T-18 [AC-55] Add the decision source `map` (`packages/core/src/store/schema.ts`)
- [x] T-19 [AC-18] [AC-56] Make `settleDecision` end at an approved map proposal, so that it is not written to memory (`packages/core/src/engine/records.ts`)
- [x] T-20 [AC-55] [AC-57] Add `proposeForMap`, keeping an explanation, a feature, a walkthrough or a reading of a rule as a pending decision with the hashes of the files it describes (`packages/core/src/engine/map_proposals.ts`)
- [x] T-21 [AC-18] [AC-22] [AC-25] [AC-42] Add `approvedNotes`, returning the newest approved text for each subject with the files that changed since (`packages/core/src/engine/map_proposals.ts`)
- [x] T-22 [AC-63] [AC-64] Add `mapProposals`, listing the proposals that wait (`packages/core/src/engine/map_proposals.ts`)
- [x] T-23 [AC-18] [AC-19] [AC-20] [AC-21] [AC-26] [AC-7] [AC-37] [AC-38] [AC-42] [AC-43] [AC-62] [AC-63] Add `architectureView`, joining the level, notes, advice, rule states of one part, each statement labelled, with the approved features for the application (`packages/core/src/architecture/view.ts`)
- [x] T-24 [AC-50] [AC-54] [AC-59] Add `describeArchitecture`, the same view as text cut at a whole entry (`packages/core/src/architecture/describe.ts`)
- [x] T-25 [AC-51] [AC-52] [AC-60] [AC-61] Add `architectureOf`, gathering the inputs of a view from the store (`packages/core/src/engine/architecture.ts`)
- [x] T-26 [AC-36] [AC-41] Add `lastStandardsJudging`, reading each control's result from the newest judging at the enforce stage in `gate_results`, passed or failed (`packages/core/src/engine/architecture.ts`)
- [x] T-27 [AC-50] Expose the four operations on `Engine` (`packages/core/src/engine/engine.ts`)
- [x] T-28 [AC-50] Export what the apps need (`packages/core/src/index.ts`)
- [x] T-29 [AC-50] Name the commands that stand for the three new tools (`packages/core/src/engine/wording.ts`)
- [x] T-30 [AC-23] Describe the folder in its README (`packages/core/src/architecture/README.md`)
- [x] T-64 [R-2] Refuse a rule check where no agreement is recorded, defined or not (`packages/core/src/project/trust.ts`, `packages/core/src/project/project.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/rule_check.ts`, `packages/core/src/index.ts`)
- [x] T-65 [R-23] List the lint and typecheck commands a rule check runs (`packages/core/src/project/would_run.ts`)
- [x] T-66 [R-4] Count what a tool found apart from what an agent read (`packages/core/src/architecture/view.ts`, `packages/core/src/architecture/describe.ts`)
- [x] T-67 [R-6] Name the languages whose imports are not followed (`packages/core/src/architecture/view.ts`, `packages/core/src/architecture/describe.ts`)
- [x] T-68 [R-7] Count no rule as met by a command whose output was cut (`packages/core/src/loop/gates.ts`, `packages/core/src/loop/remote_exec.ts`, `packages/core/src/engine/rule_check.ts`)
- [x] T-69 [R-8] Show a partly enforced rule as not checked (`packages/core/src/architecture/view.ts`, `packages/core/src/engine/rule_check.ts`, `packages/core/src/architecture/describe.ts`)
- [x] T-70 [R-11] Count broken rules by their ids (`packages/core/src/architecture/view.ts`)
- [x] T-71 [R-19] Give a command that works as copied (`packages/core/src/architecture/view.ts`)
- [x] T-72 [R-21] Record that a command timed out or did not run (`packages/core/src/engine/rule_check.ts`, `packages/core/src/architecture/view.ts`)
- [x] T-73 [R-22] Let a new proposal replace a damaged record (`packages/core/src/engine/map_proposals.ts`)
- [x] T-74 [R-24] Describe a rule check in one place (`packages/core/src/architecture/describe.ts`)
- [x] T-105 [R-43] Check the agreement in the runner for each command the sandbox sends (`packages/core/src/loop/runner.ts`, `packages/core/src/project/trust.ts`)
- [x] T-106 [R-44] Refuse a loop’s command there where its definitions were not agreed to, or are gone (`packages/core/src/loop/runner.ts`, `packages/core/src/project/trust.ts`)
- [x] T-107 [R-43] Ask the runner for the agreement before a rule check starts (`packages/core/src/loop/remote_exec.ts`, `packages/core/src/loop/gates.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/rule_check.ts`)
- [x] T-108 [R-56] Record the agreement to the project’s own commands beside the one to its definitions (`packages/core/src/project/trust.ts`)
- [x] T-109 [R-57] Say what an agreement rests on where nothing is defined (`packages/core/src/project/trust.ts`)
- [x] T-110 [R-45] Put an id into the offered command only where every shell leaves it as it is (`packages/core/src/architecture/view.ts`)
- [x] T-111 [R-46] State a count of dependents as measured only where imports are followed (`packages/core/src/architecture/view.ts`)
- [x] T-112 [R-49] Label the files of a feature as written (`packages/core/src/architecture/view.ts`, `packages/core/src/architecture/describe.ts`)
- [x] T-113 [R-58] Count notes within the limit of an answer (`packages/core/src/architecture/describe.ts`)
- [x] T-114 [R-59] Say that a rule check ran no command (`packages/core/src/architecture/view.ts`, `packages/core/src/engine/rule_check.ts`, `packages/core/src/engine/architecture.ts`)
- [x] T-115 [R-60] Give the number of proposals that wait without the whole view (`packages/core/src/engine/engine.ts`, `packages/core/src/engine/map_proposals.ts`)
- [x] T-116 [R-61] Remove the exports nothing imports (`packages/core/src/index.ts`)
- [x] T-117 [R-61] Work out a feature’s summary alone (`packages/core/src/architecture/view.ts`)
- [x] T-135 [R-69] Export the limit on a proposal’s text (`packages/core/src/index.ts`)
- [x] T-136 [R-70] Derive the type of an error code from one list (`packages/shared/src/errors.ts`)
- [x] T-137 [R-70] Use the one plural helper in the run report (`packages/core/src/engine/report.ts`)
- [x] T-165 [R-75] Read the names of the dependencies every manifest lists (`packages/core/src/profile/manifests.ts`, `packages/core/src/engine/architecture.ts`)
- [x] T-166 [R-78] Make the runner's refusal an error of its own (`packages/core/src/loop/remote_exec.ts`)
- [x] T-167 [R-78] [R-79] End a judging on a refusal, also where a gate caught it (`packages/core/src/loop/gates.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/routing.ts`)
- [x] T-168 [R-79] Judge nothing by a command that did not run, whatever exit code is expected (`packages/core/src/loop/gates.ts`)
- [x] T-169 [R-78] Pass a refusal on from the checks of rule packs (`packages/core/src/standards/checks.ts`, `packages/core/src/standards/gate.ts`, `packages/core/src/standards/bindings.ts`)
- [x] T-170 [R-84] Record no rule check that was refused (`packages/core/src/engine/rule_check.ts`)
- [x] T-171 [R-80] Record only the definitions a person was shown (`packages/core/src/project/trust.ts`)
- [x] T-172 [R-81] Let a worktree's own git name who may vouch for it (`packages/core/src/project/trust.ts`)
- [x] T-173 [R-82] Give the command of a rule pack its own kind (`packages/core/src/engine/standards_preview.ts`, `packages/core/src/loop/remote_exec.ts`, `packages/core/src/loop/runner.ts`, `packages/core/src/loop/gates.ts`)
- [x] T-174 [R-114] Keep the advice on trust in one constant (`packages/core/src/project/trust.ts`, `packages/core/src/loop/runner.ts`, `packages/core/src/project/ci.ts`, `packages/core/src/project/landing.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/index.ts`)
- [x] T-175 [R-117] Correct what these say of trust, the runner and an answer that was cut (`packages/core/src/project/README.md`, `packages/core/src/loop/README.md`, `packages/core/src/project/gate_test.ts`)
- [x] T-176 [R-85] [R-87] Read the definitions once, with their digest (`packages/core/src/project/trust.ts`)
- [x] T-177 [R-85] [R-87] Make the project from what was read (`packages/core/src/project/project.ts`, `packages/core/src/engine/signing.ts`)
- [x] T-178 [R-85] [R-88] Serve gates and what they import from memory (`packages/core/src/project/gate_modules.ts`, `packages/core/src/project/custom_gates.ts`)
- [x] T-179 [R-85] [R-87] Ask about what was loaded, once for each judging (`packages/core/src/project/trust.ts`, `packages/core/src/project/project.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/run_artifacts.ts`, `packages/core/src/engine/instructions.ts`, `packages/core/src/engine/phone.ts`, `packages/core/src/engine/routing.ts`)
- [x] T-180 [R-85] [R-87] Ask about what was loaded in every other place that runs it (`packages/core/src/project/beside.ts`, `packages/core/src/project/ci.ts`, `packages/core/src/project/landing.ts`, `packages/core/src/project/prepare.ts`, `packages/core/src/project/work_checkout.ts`, `packages/core/src/project/gate_test.ts`, `packages/core/src/project/rehearse.ts`, `packages/core/src/project/replay.ts`, `packages/core/src/project/tune.ts`)
- [x] T-181 [R-86] Ask the runner before definitions are used in the sandbox (`packages/core/src/loop/remote_exec.ts`, `packages/core/src/loop/runner.ts`, `packages/core/src/engine/context.ts`)
- [x] T-182 [R-86] Send with each command the digest of what was loaded (`packages/core/src/loop/remote_exec.ts`, `packages/core/src/loop/runner.ts`, `packages/core/src/loop/gates.ts`)
- [x] T-211 [R-80] Refuse an agreement, keeping none, while a file it would cover cannot be read (`packages/core/src/project/trust.ts`)
- [x] T-240 [R-118] Refuse an agreement, and end one, where a folder of the definitions is passed over by the walk (`packages/core/src/project/trust.ts`, `packages/core/src/project/gate_test.ts`)
- [x] T-241 [R-119] Say in the README that a gate which sets out to can load other code (`packages/core/src/project/README.md`)
- [x] T-242 [R-120] Delete `loopCommandProblem` (`packages/core/src/project/trust.ts`, `packages/core/src/index.ts`)
- [x] T-243 [R-121] Show names and commands on one line with no control character (`packages/core/src/project/would_run.ts`)
- [x] T-244 [R-122] List a `standards` gate that runs commands (`packages/core/src/project/would_run.ts`)
- [x] T-245 [R-123] Wait for the commands under way before a gate’s answer is taken (`packages/core/src/loop/gates.ts`)
- [x] T-246 [R-124] Say that documents may be written before a command is refused (`packages/core/src/loop/README.md`, `packages/core/src/engine/README.md`)
- [x] T-247 [R-125] Ask for ignored definitions too (`packages/core/src/project/ci.ts`, `packages/core/src/project/landing.ts`)
- [x] T-248 [R-127] Read from the record what was not indexed (`packages/core/src/engine/architecture.ts`)
- [x] T-249 [R-130] Leave out of the dependencies those that come from a folder (`packages/core/src/profile/manifests.ts`)
- [x] T-250 [R-132] Record the rules that a command names without a place (`packages/core/src/engine/rule_check.ts`)
- [x] T-251 [R-136] Measure the length of a file of any size as a stream (`packages/core/src/engine/rule_check.ts`, `packages/core/src/engine/architecture.ts`)
- [x] T-252 [R-138] Take a rule’s text into what a reading describes (`packages/core/src/engine/map_proposals.ts`)
- [x] T-253 [R-146] Keep `lastStandardsJudging` to its file (`packages/core/src/engine/architecture.ts`)
- [x] T-312 [R-180] Judge a rule that names a tool only where the command runs that tool (`packages/core/src/engine/rule_check.ts`, `packages/core/src/profile/manifests.ts`)
- [x] T-313 [R-181] Record a rule whose check the output names as neither met nor broken (`packages/core/src/engine/rule_check.ts`)
- [x] T-314 [R-169] List the options of a gate, the command of a route and each case before a person agrees (`packages/core/src/project/would_run.ts`)
- [x] T-315 [R-170] Take the rule for hidden characters from the shared constant (`packages/core/src/project/would_run.ts`, `packages/core/src/device/signing_page.ts`)
- [x] T-316 [R-171] Give the text of each definition that was read for the agreement (`packages/core/src/project/trust.ts`)
- [x] T-317 [R-171] Take each case of `gate test` from that text (`packages/core/src/project/gate_test.ts`)
- [x] T-318 [R-172] Refuse a judging from a base where what was loaded is not what the base has (`packages/core/src/project/ci.ts`, `packages/core/src/project/landing.ts`)
- [x] T-319 [R-173] Close the context of a gate once its answer is taken (`packages/core/src/loop/gates.ts`, `packages/core/src/loop/README.md`)
- [x] T-320 [R-176] Take the bytes of a file that is no text into the digest (`packages/core/src/project/trust.ts`)
- [x] T-321 [R-171] [R-173] Correct the README of the folder (`packages/core/src/project/README.md`)
- [x] T-343 [R-172] Refuse `ci` from inside the sandbox as `land` does, saying why (`packages/core/src/project/ci.ts`)
- [x] T-360 [R-207] Put the scripts and the configuration of the tools into the fingerprint of a rule check (`packages/core/src/engine/rule_check.ts`)
- [x] T-361 [R-214] Count a tool as seen only where every package that the command reaches runs it (`packages/core/src/engine/rule_check.ts`)
- [x] T-362 [R-215] Refuse to land a branch that changes a definition by another letter case (`packages/core/src/project/landing.ts`, `packages/core/src/project/trust.ts`)
- [x] T-363 [R-215] Refuse to land on a base whose definitions stand behind a link (`packages/core/src/project/landing.ts`, `packages/core/src/project/trust.ts`)
- [x] T-364 [R-215] Prepare and judge a landing in the folder of the project (`packages/core/src/project/landing.ts`)
- [x] T-365 [R-221] Name the folder that a listed command runs in (`packages/core/src/project/would_run.ts`)
- [x] T-389 [R-231] Show the rules without the packs, each named as unread with the reason, where git tracks the record of approvals; ask for approvals only where there is a pack (`packages/core/src/engine/rule_check.ts`)
- [x] T-390 [R-232] Name a folder of definitions that is a link alone, before it is walked or read (`packages/core/src/project/trust.ts`)
- [x] T-391 [R-233] Take into what a check rests on each script whose name a followed command mentions, with the ones npm runs before and after it, in every package where the command is sent to one (`packages/core/src/engine/rule_check.ts`)
- [x] T-392 [R-236] Read the rules only for a proposal that is a reading of one (`packages/core/src/engine/map_proposals.ts`)
- [x] T-393 [R-240] Read the rules before the transaction opens, and correct the comment there (`packages/core/src/engine/architecture.ts`)
- [x] T-394 [R-231] [R-232] [R-233] Correct what the READMEs of the engine and of the project folder say of these (`packages/core/src/engine/README.md`, `packages/core/src/project/README.md`)
- [x] T-404 [R-233] Take into what a check rests on every script of the package where pnpm is given a pattern of names, as in `pnpm run "/^lint:/"` (`packages/core/src/engine/rule_check.ts`)
- [x] T-414 [R-253] Follow only a command that runs one script of its own package, and where any other mentions a script, a package manager, a runner or another folder count every script of every `package.json` (`packages/core/src/engine/rule_check.ts`)
- [x] T-415 [R-255] Look at each file of settings before it is read, and read none that is a link (`packages/core/src/project/trust.ts`)
- [x] T-416 [R-252] [R-255] Refuse by name a folder of loops, gates or artifacts, or a file of settings, that is a link (`packages/core/src/project/project.ts`)
- [x] T-417 [R-252] [R-253] Describe both in the READMEs (`packages/core/src/project/README.md`, `packages/core/src/engine/README.md`)
- [x] T-422 [R-255] Refuse to read a list of approvers that is a link, so that nothing is written through it (`packages/core/src/engine/signing.ts`)
- [x] T-429 [R-260] Give the mode of the guard where the project cannot be loaded (`packages/core/src/project/project.ts`)
- [x] T-430 [R-261] Follow a script that is handed options only where it starts none, and a name without `run` only for `test` or `start` (`packages/core/src/engine/rule_check.ts`)
- [x] T-431 [R-261] Leave out only the entry of `scripts` that is no text (`packages/core/src/profile/manifests.ts`)
- [x] T-432 [R-263] Read a manifest only where it is an ordinary file (`packages/core/src/profile/manifests.ts`)
- [x] T-433 [R-260] Say what gives the mode of the guard (`packages/core/src/project/README.md`)
- [x] T-441 [R-276] Tell the refusal of a link from any other (`packages/core/src/project/trust.ts`)
- [x] T-442 [R-281] Name the folder of a template that is a link (`packages/core/src/project/project.ts`)
- [x] T-443 [R-278] Read a document of the standards only where it is an ordinary file (`packages/core/src/standards/project.ts`)
- [x] T-444 [R-283] Leave out of the profile only the entry of `scripts` that is no text (`packages/core/src/profile/profile.ts`, `packages/core/src/profile/manifests.ts`)
- [x] T-457 [R-295] Find a table of TOML in linear time (`packages/core/src/profile/manifests.ts`)
- [x] T-458 [R-305] Say when `BUILDER_VERSION` is raised (`packages/core/src/profile/README.md`)
- [x] T-466 [R-295] Read an entry of `pnpm-workspace.yaml` in linear time (`packages/core/src/profile/manifests.ts`)

### U-4 The command line

Files: `apps/cli/src/commands/map.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/commands/approval.ts`, `apps/cli/src/commands/README.md`, `apps/cli/src/commands/sandbox.ts`, `apps/cli/src/commands/bundle.ts`, `apps/cli/src/commands/tune.ts`, `apps/cli/src/commands/gate.ts`, `apps/cli/src/commands/setup.ts`, `packages/harness/src/sync.ts`, `apps/cli/src/commands/sync.ts`, `apps/cli/src/commands/update.ts`, `apps/cli/src/command.ts`, `packages/harness/src/hooks.ts`, `packages/harness/src/agents_toml.ts`, `packages/harness/src/index.ts`, `apps/cli/src/commands/hooks.ts`
Depends on: U-3

- [x] T-31 [AC-50] [AC-51] Add `lilcaddie map part [<part>]` (`apps/cli/src/commands/map.ts`)
- [x] T-32 [AC-46] [AC-47] Add `lilcaddie map check` (`apps/cli/src/commands/map.ts`)
- [x] T-33 [AC-20] [AC-55] Add `lilcaddie map propose <kind>` (`apps/cli/src/commands/map.ts`)
- [x] T-34 [AC-64] Add `lilcaddie map proposals`, showing each draft with its approve command (`apps/cli/src/commands/map.ts`)
- [x] T-75 [R-1] Ask for trust before `map check` is sent to the sandbox (`apps/cli/src/cli.ts`)
- [x] T-76 [R-2] Let `lilcaddie trust` record an agreement where nothing is defined (`apps/cli/src/commands/approval.ts`)
- [x] T-77 [R-24] Print the one description of a rule check (`apps/cli/src/commands/map.ts`)
- [x] T-118 [R-43] Have every command that starts a runner say whether trust is needed (`apps/cli/src/commands/sandbox.ts`)
- [x] T-119 [R-58] Give the notes to the description (`apps/cli/src/commands/map.ts`)
- [x] T-120 [R-60] Ask the engine for the number that waits (`apps/cli/src/commands/map.ts`)
- [x] T-138 [R-68] Say in the hint what trust covers (`apps/cli/src/commands/sandbox.ts`)
- [x] T-183 [R-80] Pass on the digest that was read before the listing (`apps/cli/src/commands/approval.ts`)
- [x] T-184 [R-114] Use the one constant for the advice on trust (`apps/cli/src/commands/approval.ts`, `apps/cli/src/commands/bundle.ts`, `apps/cli/src/commands/tune.ts`, `apps/cli/src/commands/gate.ts`, `apps/cli/src/commands/setup.ts`)
- [x] T-185 [R-85] Leave the question of agreement to core, after the load (`apps/cli/src/commands/gate.ts`, `apps/cli/src/commands/bundle.ts`, `apps/cli/src/commands/tune.ts`)
- [x] T-254 [R-118] Write nothing out from a folder nobody agreed to (`apps/cli/src/commands/approval.ts`, `packages/harness/src/sync.ts`)
- [x] T-255 [R-121] Show the names of the files agreed to with no control character (`apps/cli/src/commands/approval.ts`)
- [x] T-287 [R-121] Show the names of the files `sync` writes with no control character (`apps/cli/src/commands/sync.ts`)
- [x] T-322 [R-171] Write out the skills and commands from the definitions that were agreed to (`packages/harness/src/sync.ts`, `apps/cli/src/commands/sync.ts`, `apps/cli/src/commands/approval.ts`, `apps/cli/src/commands/setup.ts`, `apps/cli/src/commands/update.ts`)
- [x] T-323 [R-170] Show hidden characters in the names of files as codes (`packages/harness/src/sync.ts`, `apps/cli/src/commands/sync.ts`, `apps/cli/src/commands/approval.ts`)
- [x] T-345 [R-171] Take the agreed definitions always, so that writing out reads nothing again (`apps/cli/src/commands/approval.ts`)
- [x] T-346 [R-171] Delete `unsyncable`, which nothing uses (`apps/cli/src/command.ts`)
- [x] T-366 [R-216] Show the subject of a proposal with each character a reader would not see (`apps/cli/src/commands/map.ts`)
- [x] T-418 [R-252] Refuse by name a folder of skills or commands that is a link, where they are checked too (`packages/harness/src/sync.ts`)
- [x] T-423 [R-252] Refuse by name each link among the skills and commands, not only their two folders (`packages/harness/src/sync.ts`)
- [x] T-434 [R-260] Refuse a write that could not be checked because a definition is a link (`packages/harness/src/hooks.ts`)
- [x] T-435 [R-263] Refuse an `agents.toml` that is no ordinary file (`packages/harness/src/agents_toml.ts`)
- [x] T-445 [R-276] Hold the agent only where a link keeps the project from loading (`packages/harness/src/hooks.ts`)
- [x] T-446 [R-275] Refuse a write that goes through a link out of the repository (`packages/harness/src/hooks.ts`)
- [x] T-447 [R-274] [R-277] Refuse a discarding git command, a change of name and a write to the settings where the guard failed (`packages/harness/src/hooks.ts`)
- [x] T-459 [R-289] Have the write guard answer on the host where a link keeps a sandboxed project from loading (`apps/cli/src/cli.ts`)
- [x] T-460 [R-304] Recognise the settings through a link of their folder (`packages/harness/src/hooks.ts`)
- [x] T-470 [R-306] Refuse a write to `.lilcaddie/sandbox.json` as one to the settings (`packages/harness/src/hooks.ts`)
- [x] T-471 [R-309] Take out the comparison that never decides (`packages/harness/src/hooks.ts`)
- [x] T-472 [R-311] Reduce the long form, the device form and the data stream of a Windows path to its ordinary name (`packages/harness/src/hooks.ts`)
- [x] T-473 [R-312] Read the patch that OpenCode names `patchText` (`packages/harness/src/hooks.ts`)
- [x] T-474 [R-307] Find the project of a hook by one rule, in the command line as in the hook (`apps/cli/src/cli.ts`, `apps/cli/src/commands/hooks.ts`, `packages/harness/src/hooks.ts`, `packages/harness/src/index.ts`)
- [x] T-479 [R-326] Pay no regard to letter case in the sandbox (`packages/harness/src/hooks.ts`)
- [x] T-480 [R-327] Take dots and spaces off the end of each name in a Windows path (`packages/harness/src/hooks.ts`)

### U-5 The agents' tools

Files: `apps/mcp/src/server.ts`
Depends on: U-3

- [x] T-35 [AC-50] [AC-51] [AC-52] [AC-53] [AC-54] Add the tool `map_part` through `fromMap` (`apps/mcp/src/server.ts`)
- [x] T-36 [AC-55] [AC-56] [AC-57] Add the tool `map_propose` (`apps/mcp/src/server.ts`)
- [x] T-37 [AC-46] [AC-47] Add the tool `map_check` (`apps/mcp/src/server.ts`)
- [x] T-78 [R-24] Print the one description of a rule check (`apps/mcp/src/server.ts`)
- [x] T-121 [R-43] Leave the question of agreement to the engine (`apps/mcp/src/server.ts`)
- [x] T-122 [R-58] Leave room for every note added to an answer (`apps/mcp/src/server.ts`)
- [x] T-139 [R-69] Import the limit on a proposal’s text (`apps/mcp/src/server.ts`)
- [x] T-186 [R-109] Hand the note on a checkout to the rule check answer (`apps/mcp/src/server.ts`)

### U-6 The dashboard's server

Files: `packages/viewer/src/api.ts`, `packages/viewer/src/architecture.ts`, `packages/viewer/src/server.ts`, `packages/viewer/src/wide_reads.ts`, `packages/viewer/src/wide_reads_worker.ts`, `apps/cli/scripts/bundle.mjs`, `apps/cli/package.json`, `packages/harness/src/sandbox.ts`, `packages/viewer/src/act.ts`, `packages/viewer/src/work.ts`, `packages/viewer/src/installed.ts`
Depends on: U-3

- [x] T-38 [AC-50] [AC-59] Add the schema of the view with its path (`packages/viewer/src/api.ts`)
- [x] T-39 [AC-49] [AC-60] [AC-61] Add `architectureAnswer`, calling `engine.architectureOf` (`packages/viewer/src/architecture.ts`)
- [x] T-40 [AC-53] [AC-58] [AC-62] Answer `GET /api/architecture` behind the key check (`packages/viewer/src/server.ts`)
- [x] T-79 [R-4] Pass on the counts by reading, with the languages not followed (`packages/viewer/src/api.ts`)
- [x] T-89 [R-39] Add the thread that reads the views across checkouts (`packages/viewer/src/wide_reads_worker.ts`)
- [x] T-90 [R-39] Add `startWideReads`, which asks that thread with a time limit (`packages/viewer/src/wide_reads.ts`)
- [x] T-91 [R-39] Answer `/api/work`, `/api/live`, `/api/applications`, `/api/usage`, `/api/fleet` through it (`packages/viewer/src/server.ts`)
- [x] T-92 [R-39] Publish the thread's script beside the command line (`apps/cli/scripts/bundle.mjs`, `apps/cli/package.json`)
- [x] T-123 [R-54] Keep the folder found for a checkout’s id (`packages/viewer/src/server.ts`)
- [x] T-124 [R-64] Refuse only the read that took too long (`packages/viewer/src/wide_reads.ts`)
- [x] T-125 [R-65] Name the thread’s script in the check before a sandbox image is built (`packages/harness/src/sandbox.ts`)
- [x] T-140 [R-74] List the checkouts in a thread (`packages/viewer/src/server.ts`, `packages/viewer/src/wide_reads.ts`, `packages/viewer/src/wide_reads_worker.ts`)
- [x] T-141 [R-70] Use the one list of error codes (`packages/viewer/src/wide_reads.ts`)
- [x] T-187 [R-80] [R-115] Record what the page showed, naming both agreements (`packages/viewer/src/act.ts`)
- [x] T-188 [R-105] Give up looking for a checkout before the page does (`packages/viewer/src/server.ts`, `packages/viewer/src/wide_reads.ts`)
- [x] T-256 [R-127] Send what was not read (`packages/viewer/src/api.ts`)
- [x] T-257 [R-132] Send that a command named a rule (`packages/viewer/src/api.ts`)
- [x] T-258 [R-150] Look for a checkout one application at a time, each with a time limit (`packages/viewer/src/work.ts`, `packages/viewer/src/server.ts`, `packages/viewer/src/wide_reads_worker.ts`)
- [x] T-259 [R-156] Delete the branch that cannot be reached (`packages/viewer/src/wide_reads.ts`)
- [x] T-260 [R-160] Let the next thread read what waited behind one that died, once (`packages/viewer/src/wide_reads.ts`)
- [x] T-261 [R-161] Move `installed` to a file of its own job (`packages/viewer/src/wide_reads.ts`, `packages/viewer/src/server.ts`, `packages/viewer/src/installed.ts`)
- [x] T-262 [R-167] Leave the comparison to `recordTrust` (`packages/viewer/src/act.ts`)
- [x] T-288 [R-161] Move `hasRecord` to the file about checkouts (`packages/viewer/src/wide_reads.ts`, `packages/viewer/src/work.ts`, `packages/viewer/src/server.ts`, `packages/viewer/src/wide_reads_worker.ts`)
- [x] T-324 [R-195] Look each second whether git added a checkout, and look into it at once (`packages/viewer/src/server.ts`, `packages/viewer/src/wide_reads_worker.ts`)
- [x] T-325 [R-196] Tell each page once when the first listing arrives (`packages/viewer/src/server.ts`)
- [x] T-326 [R-197] List each repository and each checkout once (`packages/viewer/src/wide_reads_worker.ts`)
- [x] T-327 [R-198] Keep what was listed where git gave no answer in time (`packages/viewer/src/server.ts`, `packages/viewer/src/wide_reads_worker.ts`, `packages/viewer/src/wide_reads.ts`)
- [x] T-328 [R-199] Give the listing a thread of its own, with a pause after a failure (`packages/viewer/src/server.ts`)
- [x] T-344 [R-171] Give the definitions that were agreed to, as recorded, to what is done after the agreement (`packages/viewer/src/act.ts`)
- [x] T-367 [R-224] Move the merge of two listings to `wide_reads.ts` as `mergedListing` (`packages/viewer/src/wide_reads.ts`, `packages/viewer/src/server.ts`)
- [x] T-368 [R-222] Keep a checkout that is watched among the 50 as long as it is listed (`packages/viewer/src/wide_reads.ts`, `packages/viewer/src/server.ts`)
- [x] T-369 [R-227] List every checkout in the thread, up to 1,000 with a record and 1,000 without (`packages/viewer/src/wide_reads.ts`, `packages/viewer/src/wide_reads_worker.ts`)
- [x] T-461 [R-300] Correct what is said of a request that names no digest (`packages/viewer/src/act.ts`)
- [x] T-481 [R-330] Say what puts a broken setting of the sandbox right (`packages/harness/src/sandbox.ts`)

### U-7 The layout of a diagram

Files: `packages/viewer/package.json`, `pnpm-lock.yaml`, `packages/viewer/src/web/architecture_layout.ts`
Depends on: none

- [x] T-41 [AC-3] Add `@dagrejs/dagre` 3.1.5 as a development dependency of the viewer, whose page is bundled (`packages/viewer/package.json`, `pnpm-lock.yaml`)
- [x] T-42 [AC-3] [AC-12] Add `layOut`, returning a position for each part drawn, the only place that calls dagre (`packages/viewer/src/web/architecture_layout.ts`)
- [x] T-80 [R-16] Wrap rows wider than the greatest width (`packages/viewer/src/web/architecture_layout.ts`)
- [x] T-142 [R-72] Return the points of each connection (`packages/viewer/src/web/architecture_layout.ts`)
- [x] T-143 [R-73] Lay out a dense level with less work (`packages/viewer/src/web/architecture_layout.ts`)
- [x] T-189 [R-103] Size the cards by the text (`packages/viewer/src/web/architecture_layout.ts`)
- [x] T-190 [R-106] Use the cheaper ranking from 120 connections on (`packages/viewer/src/web/architecture_layout.ts`)

### U-8 The page

Files: `packages/viewer/src/web/route.ts`, `packages/viewer/src/web/client.ts`, `packages/viewer/src/web/app.tsx`, `packages/viewer/src/web/architecture_page.tsx`, `packages/viewer/src/web/architecture_diagram.tsx`, `packages/viewer/src/web/architecture_panels.tsx`, `packages/viewer/src/web/events.ts`, `packages/viewer/src/web/kit.tsx`, `packages/viewer/src/web/app.css`, `packages/viewer/src/web/diagram.tsx`, `packages/viewer/src/web/docs_page.tsx`, `packages/viewer/src/web/markdown_view.tsx`, `packages/viewer/src/web/teach_page.tsx`, `packages/viewer/src/web/run_graph.tsx`, `packages/viewer/src/web/run_graph_stage.ts`, `packages/viewer/src/web/drawings_e.css`, `packages/ui/src/layout.tsx`, `packages/ui/src/styles.css`
Depends on: U-6, U-7

- [x] T-43 [AC-11] Add the page `architecture` with its part to the routes (`packages/viewer/src/web/route.ts`)
- [x] T-44 [AC-1] Add `useArchitecture`, reading one part through `read` (`packages/viewer/src/web/client.ts`)
- [x] T-45 [AC-3] [AC-4] [AC-8] [AC-15] [AC-26] [AC-37] [AC-38] Draw a level with `@xyflow/react`, each part a focusable button, with its marks (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-46 [AC-17] [AC-18] [AC-19] [AC-20] [AC-21] [AC-22] [AC-23] [AC-24] [AC-25] Show the explanation, the counts, the topics, the walkthrough (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-47 [AC-31] [AC-33] Show the advice with its measurement (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-48 [AC-34] [AC-35] [AC-36] [AC-39] [AC-40] [AC-41] [AC-42] [AC-43] [AC-44] [AC-45] Show the rules with their state (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-49 [AC-5] [AC-6] [AC-7] [AC-9] [AC-10] [AC-13] [AC-14] [AC-16] [AC-61] [AC-62] [AC-64] Compose the page: path, diagram, text list, the features to open, panels, empty states (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-50 [AC-1] Give the page its place in the navigation (`packages/viewer/src/web/app.tsx`)
- [x] T-81 [R-3] Name the command that lists what waits (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-82 [R-4] Label what an agent read or chose as written (`packages/viewer/src/web/architecture_page.tsx`, `packages/viewer/src/web/architecture_diagram.tsx`, `packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-83 [R-5] Highlight the card that holds the part of a step (`packages/viewer/src/web/architecture_page.tsx`, `packages/viewer/src/web/architecture_diagram.tsx`, `packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-84 [R-16] Open a level at a size that can be read (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-85 [R-17] Move the focus to the heading of an opened part (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-86 [R-18] Move the page only when the step or the part changes (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-87 [R-20] Say that only relative imports are counted (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-93 [R-40] Keep the part before it on the page while the next one opens (`packages/viewer/src/web/client.ts`, `packages/viewer/src/web/architecture_page.tsx`, `packages/viewer/src/web/app.tsx`)
- [x] T-94 [R-40] Say why a part did not arrive, with a button that asks again (`packages/viewer/src/web/client.ts`, `packages/viewer/src/web/architecture_page.tsx`, `packages/viewer/src/web/app.tsx`)
- [x] T-95 [R-40] Read the wide views one after the other, never twice at a time (`packages/viewer/src/web/client.ts`)
- [x] T-126 [R-55] Leave the focus where the person has taken it (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-127 [R-63] Keep one failure for each of the two readings (`packages/viewer/src/web/client.ts`)
- [x] T-128 [R-63] Wait longer on the page than the server does (`packages/viewer/src/web/client.ts`)
- [x] T-129 [R-63] Ask for the last-day report first (`packages/viewer/src/web/client.ts`)
- [x] T-144 [R-71] Open a diagram with names that can be read (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-145 [R-72] Draw each line through its points (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-146 [R-55] Keep the page in place when a notice appears (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-191 [R-75] Show what is in doubt and what was not judged (`packages/viewer/src/web/architecture_page.tsx`, `packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-192 [R-103] Lay the diagram out at the size of the text (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-193 [R-104] Show a part as opening when it is asked for afresh (`packages/viewer/src/web/client.ts`)
- [x] T-194 [R-107] Say what to do when the dashboard did not answer (`packages/viewer/src/web/client.ts`)
- [x] T-195 [R-108] Open the overview for a malformed address (`packages/viewer/src/web/route.ts`)
- [x] T-196 [R-110] Say that the text names something else that enforces the rule (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-197 [R-111] Say "import" where aliases are counted too (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-198 [R-113] Place the failure notice below the page (`packages/viewer/src/web/app.tsx`)
- [x] T-263 [R-149] Open a level that is too wide on its first row or card (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-264 [R-163] Keep the view a person moved to when the frame changes (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-265 [R-126] Say of a listed part what was found (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-266 [R-127] Name what was not read (`packages/viewer/src/web/architecture_page.tsx`)
- [x] T-267 [R-132] Say that a command names a rule whose place could not be read (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-268 [R-133] Say what a rule that is met rests on (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-269 [R-157] Open a refused stream of changes again (`packages/viewer/src/web/client.ts`)
- [x] T-270 [R-158] Correct what is said of the time limits (`packages/viewer/src/web/client.ts`)
- [x] T-271 [R-159] Use words for checks and languages (`packages/viewer/src/web/architecture_panels.tsx`, `packages/viewer/src/web/architecture_page.tsx`)
- [x] T-272 [R-161] Move `Loading` to the kit (`packages/viewer/src/web/kit.tsx`, `packages/viewer/src/web/architecture_page.tsx`, `packages/viewer/src/web/app.tsx`)
- [x] T-273 [R-165] Set text sizes as shares of the browser’s (`packages/viewer/src/web/app.css`, `packages/viewer/src/web/app.tsx`, `packages/viewer/src/web/diagram.tsx`, `packages/viewer/src/web/docs_page.tsx`, `packages/viewer/src/web/markdown_view.tsx`, `packages/viewer/src/web/teach_page.tsx`)
- [x] T-274 [R-166] Let a row of the sidebar shrink (`packages/viewer/src/web/app.tsx`)
- [x] T-282 [R-126] Take the words for each check from `packages/shared/src/check_words.ts` (`packages/viewer/src/web/architecture_panels.tsx`)
- [x] T-329 [R-200] Let the opening view follow the size of the text (`packages/viewer/src/web/architecture_diagram.tsx`)
- [x] T-330 [R-204] Ask once for the state where the stream is refused, and show the answer (`packages/viewer/src/web/client.ts`, `packages/viewer/src/web/app.tsx`)
- [x] T-331 [R-205] Ask once where the part and the changes move together (`packages/viewer/src/web/client.ts`)
- [x] T-332 [R-200] Set the text of the other drawings as a share of the browser’s (`packages/viewer/src/web/run_graph_stage.ts`, `packages/viewer/src/web/run_graph.tsx`, `packages/viewer/src/web/drawings_e.css`)
- [x] T-395 [R-239] Move `Loading` and `Spinner` back to the kit of the dashboard, the only page that uses them, and give `Loading` the role of a status (`packages/viewer/src/web/kit.tsx`, `packages/ui/src/layout.tsx`)
- [x] T-396 [R-239] Move the size of code back to the styles of the dashboard (`packages/viewer/src/web/app.css`, `packages/ui/src/styles.css`)
- [x] T-397 [R-239] Take them from there in each page that uses them (`packages/viewer/src/web/app.tsx`, `packages/viewer/src/web/architecture_page.tsx`, `packages/viewer/src/web/diagram.tsx`)

### U-9 The documents

Files: `apps/cli/README.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/README.md`, `apps/mcp/README.md`, `packages/core/README.md`, `packages/viewer/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/index.html`, `site/docs.html`, `packages/viewer/src/docs/sections/use.ts`, `packages/viewer/src/docs/sections/security.ts`, `packages/viewer/src/docs/sections/howto.ts`, `docs/ENGINEERING.md`, `docs/THREAT_MODEL.md`, `README.md`, `packages/harness/README.md`, `site/run-graph.js`, `packages/ui/README.md`, `apps/clubhouse-web/README.md`, `packages/viewer/src/docs/sections/faq.ts`, `packages/viewer/src/docs/sections/terms.ts`, `docs/agent-instructions/lilcaddie/conventions.md`, `docs/agent-instructions/lilcaddie/design.md`
Depends on: U-4, U-5, U-8

- [x] T-51 [AC-50] List the three tools, now thirty-eight in all, wherever tools are counted (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `apps/mcp/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/index.html`)
- [x] T-52 [AC-20] [AC-46] Explain the map, the rule check, the proposals (`docs/GUIDE.md`, `packages/viewer/README.md`, `packages/viewer/src/docs/sections/commands.ts`)
- [x] T-53 [AC-23] Add the new README to the index of documents (`docs/README.md`)
- [x] T-54 [AC-23] Add the folder to the list of the engine's folders with what it imports (`packages/core/README.md`)
- [x] T-55 [AC-20] Generate the web copy of the guide with its own script (`site/docs.html`)
- [x] T-88 [R-1] Tell the guide’s readers that trust is always asked for (`docs/GUIDE.md`, `site/docs.html`)
- [x] T-96 [R-39] Name the thread among the parts of the viewer (`packages/viewer/README.md`)
- [x] T-97 [R-39] Name the script of the thread among the published files (`apps/cli/README.md`)
- [x] T-130 [R-66] Correct what the guide says the map opens on (`docs/GUIDE.md`)
- [x] T-131 [R-66] Say that tests from source start the built thread (`packages/viewer/README.md`)
- [x] T-132 [R-56] Say what an earlier agreement covers (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/use.ts`)
- [x] T-133 [R-44] Say when the sandbox refuses a command (`docs/GUIDE.md`)
- [x] T-147 [R-68] Correct what the guide says of trust (`packages/viewer/src/docs/sections/security.ts`)
- [x] T-148 [R-68] List all that `exec` answers (`packages/viewer/src/docs/sections/howto.ts`)
- [x] T-149 [R-68] Add the map to the status tables (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `site/index.html`)
- [x] T-199 [R-92] Say in the guide what the map cannot see (`docs/GUIDE.md`)
- [x] T-200 [R-108] Name the limit on open tabs of the dashboard (`docs/GUIDE.md`)
- [x] T-201 [R-110] Correct what the guide says of a rule something else enforces (`docs/GUIDE.md`)
- [x] T-202 [R-117] Correct what the documents say of trust and the runner (`docs/ENGINEERING.md`, `docs/THREAT_MODEL.md`, `docs/ARCHITECTURE.md`, `README.md`)
- [x] T-203 [R-85] [R-86] [R-87] [R-88] State what an agreement covers, what a gate may import, and what is not held back (`docs/THREAT_MODEL.md`, `docs/ARCHITECTURE.md`, `docs/GUIDE.md`)
- [x] T-275 [R-119] Name as open that a gate can load other code (`docs/THREAT_MODEL.md`, `docs/GUIDE.md`, `packages/viewer/src/docs/sections/security.ts`, `packages/viewer/src/docs/sections/howto.ts`)
- [x] T-276 [R-118] Say which folders are refused (`docs/GUIDE.md`, `docs/THREAT_MODEL.md`)
- [x] T-277 [R-124] Say that documents may be written before a refusal (`docs/ARCHITECTURE.md`, `docs/GUIDE.md`)
- [x] T-278 [R-143] Correct what the map cannot see (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`)
- [x] T-279 [R-144] Say how a rule’s id has to stand in the output, and what is counted of a large file (`docs/GUIDE.md`)
- [x] T-280 [R-158] Correct the time limits, and name the folder of test helpers (`packages/viewer/README.md`)
- [x] T-289 [R-118] Name as open that `sync` reads the files again after the agreement was checked (`docs/THREAT_MODEL.md`)
- [x] T-333 [R-187] Say in the guide what is read as an import, what is not, and when an import is settled (`docs/GUIDE.md`)
- [x] T-334 [R-180] Say in the guide when a rule that names a tool is judged (`docs/GUIDE.md`)
- [x] T-335 [R-169] [R-171] [R-172] [R-173] Correct what the guide says of the agreement (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/security.ts`, `packages/viewer/src/docs/sections/howto.ts`)
- [x] T-336 [R-171] [R-175] Correct the known holes (`docs/THREAT_MODEL.md`)
- [x] T-337 [R-197] [R-199] [R-200] Correct the README of the viewer (`packages/viewer/README.md`)
- [x] T-347 [R-171] Say in “How sync flows” that sync is given the definitions that were agreed to (`packages/harness/README.md`)
- [x] T-348 [R-200] Generate the pages of the site from what they are made of (`site/docs.html`, `site/run-graph.js`)
- [x] T-370 [R-207] Say in the guide on what the result of a rule check rests (`docs/GUIDE.md`)
- [x] T-371 [R-208] Say in the guide what is not read outside git (`docs/GUIDE.md`)
- [x] T-372 [R-210] Name in the guide the ways to load a file that are not read (`docs/GUIDE.md`)
- [x] T-373 [R-214] Say in the guide when a tool counts as seen in several packages (`docs/GUIDE.md`)
- [x] T-374 [R-215] Say in the guide which changes of a branch `land` refuses (`docs/GUIDE.md`)
- [x] T-375 [R-219] Say in the guide that a definition that is not UTF-8 is compared to the byte (`docs/GUIDE.md`)
- [x] T-376 [R-222] Say in the README of the dashboard how the 50 are chosen (`packages/viewer/README.md`)
- [x] T-377 [R-206] Say in the guide where a module of Python is looked for (`docs/GUIDE.md`)
- [x] T-379 [R-207] Generate the page of the guide again (`site/docs.html`)
- [x] T-398 [R-237] Name the file that now holds the sizes of the text, for both pages (`packages/viewer/README.md`)
- [x] T-399 [R-238] Write the rule for the size of text once, where the sizes are (`packages/ui/README.md`)
- [x] T-400 [R-238] Point to that rule (`apps/clubhouse-web/README.md`)
- [x] T-401 [R-241] Name `origins.json` and `clubhouse.json` among what an agreement covers, and say that any definition that is a link stops one (`docs/THREAT_MODEL.md`, `packages/viewer/src/docs/sections/security.ts`)
- [x] T-402 [R-233] [R-246] Say which scripts a check rests on, and what holds for modules of Python: those that come with it are known, dependencies a project lists are not read (`docs/GUIDE.md`)
- [x] T-403 [R-241] Generate the page of the guide again (`site/docs.html`)
- [x] T-419 [R-247] [R-248] [R-249] [R-250] [R-253] Correct what the guide says of modules that come with Python, and of the scripts a check rests on (`docs/GUIDE.md`)
- [x] T-420 [R-252] [R-255] [R-256] Name the six folders, and say what a link among the definitions does where the project is loaded (`docs/ARCHITECTURE.md`, `docs/GUIDE.md`)
- [x] T-421 [R-258] [R-259] Say what the tests of the size of text read now (`packages/ui/README.md`)
- [x] T-424 [R-252] Say in “How sync flows” that a link among the sources is refused (`packages/harness/README.md`)
- [x] T-436 [R-265] [R-266] [R-269] Correct what the guide says of modules that come with Python (`docs/GUIDE.md`)
- [x] T-437 [R-261] Correct what the guide says of the scripts a check may rest on (`docs/GUIDE.md`)
- [x] T-438 [R-260] Say what the guard does while a link keeps the project from loading (`docs/GUIDE.md`, `docs/ENGINEERING.md`, `packages/harness/README.md`)
- [x] T-439 [R-273] Say which sizes the tests find (`packages/ui/README.md`)
- [x] T-448 [R-274] [R-275] [R-276] [R-277] Correct what is said of the guard where it failed (`docs/GUIDE.md`, `docs/ENGINEERING.md`, `docs/ARCHITECTURE.md`, `packages/harness/README.md`, `README.md`)
- [x] T-449 [R-281] Say how a linked folder of a template is named (`docs/GUIDE.md`)
- [x] T-450 [R-285] Name the exception wherever a hook is said to fail open (`packages/viewer/src/docs/sections/faq.ts`, `packages/viewer/src/docs/sections/terms.ts`, `site/index.html`, `site/docs.html`, `docs/agent-instructions/lilcaddie/conventions.md`)
- [x] T-462 [R-299] Name both conditions of the exception (`packages/viewer/src/docs/sections/faq.ts`, `packages/viewer/src/docs/sections/terms.ts`, `site/index.html`, `site/docs.html`, `README.md`, `docs/agent-instructions/lilcaddie/conventions.md`)
- [x] T-463 [R-298] [R-305] Correct three sentences on what a hook refuses (`docs/ARCHITECTURE.md`, `docs/ENGINEERING.md`, `docs/agent-instructions/lilcaddie/design.md`)
- [x] T-464 [R-289] [R-304] Say what is guarded with the record in the sandbox (`docs/GUIDE.md`, `docs/THREAT_MODEL.md`, `docs/ENGINEERING.md`, `docs/ARCHITECTURE.md`, `packages/harness/README.md`)
- [x] T-465 [R-296] Name the files that take too long to read (`docs/GUIDE.md`)
- [x] T-475 [R-306] Say that a write to `sandbox.json` is refused, and that a broken one stops the hooks of any project (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/ENGINEERING.md`, `docs/THREAT_MODEL.md`)
- [x] T-476 [R-311] Name a path through a share of this machine under the known holes (`docs/THREAT_MODEL.md`)
- [x] T-477 [R-313] Say that no store is opened on the host (`docs/ARCHITECTURE.md`, `packages/harness/README.md`)
- [x] T-478 [R-317] Say that the time of slow files adds up, and that a crash of the parser has other messages (`docs/GUIDE.md`)
- [x] T-482 [R-326] [R-327] Say which names of a file the guard knows (`docs/THREAT_MODEL.md`)
- [x] T-483 [R-329] Name the most definitions and references kept of one file (`docs/GUIDE.md`)

### U-10 The shipped gates

Files: `packages/harness/flows/shared/gates/tests-run.mjs`, `packages/harness/flows/shared/gates/lib/commands.mjs`, `packages/harness/flows/shared/gates/mutation-score.mjs`, `packages/harness/flows/shared/gates/visual-check.mjs`, `packages/harness/flows/shared/gates/lib/bench.mjs`, `packages/harness/flows/shared/gates/lib/tune.mjs`, `packages/harness/flows/shared/gates/pr-synced.mjs`, `packages/harness/flows/shared/gates/tests-repeat.mjs`, `packages/harness/flows/shared/gates/accessibility-check.mjs`, `packages/harness/flows/shared/gates/citations-resolve.mjs`, `packages/harness/flows/shared/gates/detector.mjs`, `packages/harness/flows/shared/gates/security-scan.mjs`, `packages/harness/flows/shared/gates/slop-score.mjs`, `packages/harness/flows/shared/gates/pr-ready.mjs`, `packages/harness/flows/shared/gates/pr-threads.mjs`, `packages/harness/flows/shared/gates/lib/pull-request.mjs`, `packages/harness/flows/shared/gates/lib/perf.mjs`, `packages/harness/flows/shared/gates/perf-verified.mjs`, `packages/harness/flows/shared/gates/perf-won.mjs`, `packages/harness/flows/shared/gates/bench-baseline.mjs`, `packages/harness/flows/shared/gates/bench-met.mjs`, `packages/harness/flows/shared/gates/tune-baseline.mjs`, `packages/harness/flows/shared/gates/tune-won.mjs`
Depends on: none

- [x] T-204 [R-78] Judge nothing by the exit code of a command that did not run (`packages/harness/flows/shared/gates/tests-run.mjs`, `packages/harness/flows/shared/gates/lib/commands.mjs`)
- [x] T-205 [R-78] Report a mutation run that never ran as not judged (`packages/harness/flows/shared/gates/mutation-score.mjs`)
- [x] T-206 [R-78] Report a visual check that never ran as not judged (`packages/harness/flows/shared/gates/visual-check.mjs`)
- [x] T-207 [R-78] Score no benchmark task by a command that never ran (`packages/harness/flows/shared/gates/lib/bench.mjs`)
- [x] T-208 [R-78] Take no measurement from a replay that never ran (`packages/harness/flows/shared/gates/lib/tune.mjs`)
- [x] T-209 [R-78] Read nothing about the branch from a git command that never ran (`packages/harness/flows/shared/gates/pr-synced.mjs`)
- [x] T-210 [R-78] Report repeats that never ran as not judged (`packages/harness/flows/shared/gates/tests-repeat.mjs`)
- [x] T-338 [R-175] Tell a program that is missing from a command that never ran (`packages/harness/flows/shared/gates/lib/commands.mjs`)
- [x] T-339 [R-175] Give the true reason in the gates that call a tool (`packages/harness/flows/shared/gates/accessibility-check.mjs`, `packages/harness/flows/shared/gates/citations-resolve.mjs`, `packages/harness/flows/shared/gates/detector.mjs`, `packages/harness/flows/shared/gates/security-scan.mjs`, `packages/harness/flows/shared/gates/slop-score.mjs`)
- [x] T-340 [R-175] Give the true reason in the gates for a pull request (`packages/harness/flows/shared/gates/lib/pull-request.mjs`, `packages/harness/flows/shared/gates/pr-ready.mjs`, `packages/harness/flows/shared/gates/pr-threads.mjs`, `packages/harness/flows/shared/gates/pr-synced.mjs`)
- [x] T-341 [R-175] Give the true reason in the gates for speed (`packages/harness/flows/shared/gates/lib/perf.mjs`, `packages/harness/flows/shared/gates/perf-verified.mjs`, `packages/harness/flows/shared/gates/perf-won.mjs`)
- [x] T-342 [R-168] Give the true reason in the gates for a benchmark or a tuning (`packages/harness/flows/shared/gates/lib/bench.mjs`, `packages/harness/flows/shared/gates/lib/tune.mjs`, `packages/harness/flows/shared/gates/bench-baseline.mjs`, `packages/harness/flows/shared/gates/bench-met.mjs`, `packages/harness/flows/shared/gates/tune-baseline.mjs`, `packages/harness/flows/shared/gates/tune-won.mjs`)
