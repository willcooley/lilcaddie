# open-component-kit — feature report

**Goal:** Replace the viewer's Untitled UI-derived components and @untitledui/icons with shadcn/ui components and Lucide icons, keeping lilcaddie's own theme, every page responsive and accessible, so nothing in the dashboard depends on Untitled UI's code, icons or name.

**Run:** r_mxb2qzpt32bd15 · **Status:** active · **Risk:** medium

**Summary:** The dashboard's controls are shadcn/ui's Base UI edition with Lucide icons, drawn in lilcaddie's own palette, and the former kit is gone from the packages, the source and the documents.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | fail    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/open-component-kit/idea.md is complete.
 - output:slug: PASS — slug = "open-component-kit"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/open-component-kit/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/open-component-kit/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/open-component-kit/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/open-component-kit/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/open-component-kit/plan.md is complete.
 - custom:units-isolated: PASS — 5 work unit(s) own 57 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 26 AC item(s) from docs/features/open-component-kit/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/open-component-kit/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/open-component-kit/research.md are covered.
 - custom:units-isolated: PASS — 5 work unit(s) own 57 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/open-component-kit/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 26 AC item(s) from docs/features/open-component-kit/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 30 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/open-component-kit/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 26 AC item(s) from docs/features/open-component-kit/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 5 work unit(s) own 57 file(s), none shared.
 - custom:tasks-done: PASS — All 51 task(s) are done.
 - trace:R:review>plan: PASS — All 8 R item(s) from docs/features/open-component-kit/review.md are covered.
 - output:summary: PASS — summary = "The dashboard's controls are shadcn/ui's Base UI edition with Lucide icons, drawn in lilcaddie's own palette, and the former kit is gone from the packages, the source and the documents."
 - protect: PASS — 208 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 208 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/open-component-kit/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 208 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/open-component-kit/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 208 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/open-component-kit/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 208 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/open-component-kit/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 18 real screenshot(s) in docs/features/open-component-kit/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 208 protected file(s) unchanged.
- [current] Final audit
 - custom:doc-complete: PASS — docs/features/open-component-kit/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 26 AC item(s) from docs/features/open-component-kit/spec.md are covered.
 - custom:tasks-done: PASS — All 51 task(s) are done.
 - custom:output-equals: FAIL — audit_verdict is "fail", and this phase only passes on "pass". If the verdict is right, call loop_advance again: once this phase has failed its allowed number of times, lilcaddie sends the work back to the phase that changes it. Do not change the verdict without changing the work.
 - output:audit_verdict: PASS — audit_verdict = "fail"
 - protect: PASS — 208 protected file(s) unchanged.
- [pending] Shipping approval


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) Which primitive library does the dashboard's copy of shadcn/ui sit on, and with which packages? → D-1: OPT-2, the Base UI edition: @base-ui/react 1.9.0, lucide-react 1.83.0, class-variance-authority 0.7.1 — shadcn/ui's default since July 2026, MIT, five dependencies; the owner agreed to these three packages on 2026-12-05. Only ui/ imports them, so a revert undoes it.
- (agent, two-way, applied) Are cn, tw-animate-css or the shadcn package added? → D-2: No, none of the three — ui/cx.ts on tailwind-merge already merges classes, tailwindcss-animate already gives the animation classes, and the copied components do not import the shadcn package.
- (agent, two-way, applied) What happens to the former kit's colour names in theme.css and the pages? → D-3: Replace them with shadcn/ui's names, defined from lilcaddie's palette, and move every page to them — The copied source uses shadcn/ui's names, and primary and secondary mean different colours in the two vocabularies, so both cannot be defined at once. About 900 uses change by one mapping; undone by the mapping backwards.
- (agent, two-way, applied) Is shadcn/ui's accent colour name defined? → D-4: No; accent stays lilcaddie's brand colour — The palette already defines --accent and pages use bg-accent and text-accent for it; the Base UI edition uses muted for hover.
- (agent, two-way, applied) How are shades that shadcn/ui has no name for expressed? → D-5: A few names of lilcaddie's own beside shadcn/ui's, each from the palette — Status text on a tinted badge needs a darker shade for contrast, and AC-9 asks for the palette's colours.
- (agent, two-way, applied) Does the table stay a grid with arrow-key movement? → D-6: No; shadcn/ui's plain HTML table, plus TableRowHead for a row's header — No table sorts, selects or has a control in a row; a plain table is the kit's and reads well to a screen reader. This changes keyboard behaviour inside tables: arrow keys no longer move between cells.
- (agent, two-way, applied) Is shadcn/ui's source used as published or ported? → D-7: Ported by hand to the repository's rules — Lint, typecheck and AGENTS.md require named function exports, readonly props and as-const tuples; the shadcn tool writes files that fail them.
- (agent, two-way, applied) Do tabs switch on focus or on Enter and Space? → D-8: On Enter and Space, as today — A criterion asks that nothing a person could do changes. One prop to undo.
- (agent, two-way, applied) Are tailwind-merge and tailwindcss-animate kept? → D-9: Yes, both — Both are already dependencies and the new kit uses them as the old did.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: protect.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.

## Evidence

- investigate · investigation: Counted the former kit's use in the viewer: 15 kit source files, 18 files importing its icons, 12 importing react-aria-components, 25 importing the kit; no .test.tsx; axe-core imported by nothing
- research · research: Looked up shadcn/ui's two editions and every package they need on npm and GitHub; Base UI edition recommended
- tests · test-run: pnpm run test: 34 new tests fail (behaviour missing), 266 pass, 5 of the 39 new ones pass because they prove what must stay the same; exit 1
- run-tests · test-run: pnpm run test exited 0: 3246 tests passed, 0 failed, 0 skipped, in 208 test files across 6 packages
- review · review: Read the diff of 3b66de0 against 7e9fca2 (51 files) and rendered the kit's parts to markup; verdict changes: R-1 to R-4 Important, R-5 to R-8 Minor
- tests · test-run: Return visit after the code review: 8 tests added to packages/viewer/src/web/ui/kit.test.tsx for R-1, R-3 and R-4; vitest run of that file: 2 failed (ButtonLink does not exist yet), 23 passed
- run-tests · test-run: Second visit: pnpm run test exited 0: 3254 tests passed, 0 failed, 0 skipped, in 208 test files across 6 packages
- review · review: Second visit: read the whole change again with the eight files changed since the first visit; R-1 to R-5 closed, R-6 to R-8 Minor; verdict approve
- security · security-scan: semgrep exit 0 (0 findings, 265 rules, 1067 files); trivy exit 0; gitleaks exit 1 with 2 false positives in built output, exit 0 after .gitleaksignore the owner chose
- accessibility · accessibility-check: axe-core (WCAG 2.2 AA tags) on 17 pages, the run page and its 4 tabs, glossary and go-to dialogs, light and dark: 0 violations each after the theme switch had finished; keyboard pass: go-to dialog does not return focus on Escape (A11Y-1, Medium, breaks AC-20); 320px: empty-card text clipped on #/ (A11Y-2, pre-existing)
- verify · visual-review: Visual review of the dashboard after the kit change: 18 screenshots, 2 important findings, both there before the change; does not pass
- verify · verification: Verified 26 criteria: 24 pass; AC-20 fails (go-to dialog does not return focus, caused by this change) and AC-25 fails as written (page loading text not announced, as before the change); tests and pnpm verify exit 0

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
