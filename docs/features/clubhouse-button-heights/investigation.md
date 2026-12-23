# Clubhouse buttons at their old height, and a hint shown whole — investigation

## How it works today

**The buttons.** `apps/clubhouse-web/src/styles.scss` has one rule, `button[matButton]`, added by the last run. It sets Material's three container-height tokens to `auto` through `mat.button-overrides`, and gives `min-height: 2.5rem` and `padding-block: 0.5rem`. Material's own button styles (`node_modules/@angular/material/fesm2022/button.mjs`) set the label's font, size and weight from tokens, but no line height other than `inherit` and `normal` on inner parts: they rely on a fixed height. So a button's label takes the body's line height. The body is `font: var(--mat-sys-body-large)`, whose line height is 24 px. Measured in Chrome at the last verification: the label's line is 24 px, the padding 8 px above and below, and the outlined button has a 1 px border with `box-sizing: border-box`. That is 24 + 16 + 2 = 42 px for "Check again" and "Revoke". The filled and text buttons have no border: 24 + 16 = 40 px. Material's label type scale gives `label-large-line-height: 1.25rem` (`core/tokens/m3/_md-sys-typescale.scss:73`), 20 px, which the buttons do not use.

**The hint.** `apps/clubhouse-web/src/app/checkouts_page.ts:152-164` has the one field with a hint: `<mat-form-field appearance="outline">` holding the Repository input and `<mat-hint>The name to list the checkout under</mat-hint>`. Material's form field (`fesm2022/_form-field-chunk.mjs`) keeps one line of room under a field by default (`subscriptSizing` is `fixed`): the hint's wrapper is laid over that room, out of the flow. Its input `subscriptSizing="dynamic"` puts the wrapper in the flow (`.mat-mdc-form-field-subscript-dynamic-size .mat-mdc-form-field-hint-wrapper { position: static }`) and drops the reserved line (`::before { content: unset }`). Measured in Chrome at the last verification, text at 200% and 320 wide: the hint takes three lines, 2410 to 2506 px, the reserved room ends at 2442 px, and the button starts at 2474 px. At 375 wide it takes two lines and ends where the button starts. At the default size it is one line, 778 to 797 px, and the button starts at 813 px.

**The refusal.** The field has no `mat-error`. When the server refuses the form, `checkouts_page.ts:165-167` shows `<p class="problem" role="alert">` between the field and the button, in the flow. The Key field on the sign-in page (`sign_in_page.ts`) has no hint and the same kind of `<p class="problem">`.

**The tests.** `apps/clubhouse-web/src/app/running_text.test.ts` loads `styles.scss` in jsdom and reads computed styles: the buttons' height `auto`, least height and padding (`boxOf`). jsdom lays nothing out, so no test sees a laid-out height; those were measured in Chrome at verification. Run today: `npx ng test --no-watch --include src/app/running_text.test.ts`, 20 of 20 passed.

## Relevant code

- `apps/clubhouse-web/src/styles.scss` — the `button[matButton]` rule (lines 75-88) and its two variables: where a line height for the label would go.
- `apps/clubhouse-web/src/app/checkouts_page.ts` — the Repository field and its hint (152-164): where `subscriptSizing` would be set.
- `apps/clubhouse-web/src/app/running_text.test.ts` — `boxOf`, `buttonSaying`, `checkAgain`, `signInPage`, `signedInHeader`, `checkoutsPage`: the helpers a new test would call.
- `apps/clubhouse-web/src/app/sign_in_page.ts` — the Key field, without a hint: not to be changed, or its reserved line would go and the button would move.
- `apps/clubhouse-web/src/app/run_page.ts`, `checkout_page.ts`, `show_more.ts`, `app.ts` — the other buttons, all `matButton`, all covered by the one rule.
- `node_modules/@angular/material` 22.3.2 — `label-large-line-height`, and the form field's `subscriptSizing` input (`types/_form-field-chunk.d.ts:174`). Existing things to use, not to write again.

## Constraints

- (a) Source is grouped by the part of the product: `apps/clubhouse-web/src/app/run_page.ts`, `apps/clubhouse-web/src/app/checkouts_page.ts`. The page's one stylesheet is `apps/clubhouse-web/src/styles.scss`.
- (b) A test sits beside its code: `src/app/running_text.test.ts`, `src/app/sign_in_page.test.ts`.
- (c) Files are snake_case with `.test.ts` for tests: `trust_mark.ts`, `trust_mark.test.ts`.
- (d) Styles shared by every screen are in `src/styles.scss`; shared code in `src/app` (`show_more.ts`, `clubhouse_api.ts`).
- (e) The page imports Angular and Material only; nothing imports the page.
- Tests have three parts marked `// Arrange`, `// Act`, `// Assert`, and compare exact values.
- No dependency may be added without the owner (AGENTS.md). No lint rule may be switched off.
- A value with a meaning gets one named definition: the stylesheet's variables at its top.

## Unknowns

- Whether `subscriptSizing="dynamic"` leaves the button exactly where it was at the default text size (AC-7). The reserved line and the hint's own line may differ by a pixel or two. To be measured in Chrome before and after.
- Whether jsdom resolves `var(--mat-sys-label-large-line-height)` to a length in a computed style, or gives the text of the declaration. A test will show which, and the expected value is written to suit what a caller of `getComputedStyle` sees.
- Whether a label of two lines at 200% (130 px today for "Check again" at 320) changes height with the smaller line: it will, and AC-4 asks only that the label is inside.
