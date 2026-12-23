# Clubhouse buttons at their old height, and a hint shown whole — architecture

## Approach

Two declarations, each using what Angular Material already gives. The page's one button rule gets the line height Material's type scale has for a label of that size, so a one-line label with its padding and border no longer passes the 40 px least height. The Repository field gets the form field's own `subscriptSizing="dynamic"`, so the room under it is as tall as its hint. The rest of the last run's work stays as built: the `auto` height, the least height and the padding of the buttons.

## Components

- `apps/clubhouse-web/src/styles.scss` — the `button[matButton]` rule gains a `line-height`, from a variable at the top of the file. The `.short-form` rule changes only if the distance under the Repository field moves at the default text size. Changed.
- `apps/clubhouse-web/src/app/checkouts_page.ts` — the Repository field's `mat-form-field` gains `subscriptSizing="dynamic"`. Changed.

## File placement

None: no new file.

## Data flow

1. **A button.** Angular renders any `matButton`. Its label takes `line-height: var(--mat-sys-label-large-line-height)`, 1.25rem, from the page's rule: 20 px at the default text size, 40 px at 200%. With `padding-block: 0.5rem`, and the outlined button's 1 px border, a one-line label needs 36 or 38 px at the default size and 72 or 74 px at 200%. Both are under the `min-height` of 2.5rem, so the button is 40 px, or 80 px at 200%. A two-line label needs more than the least height, and the `auto` height lets the button grow.
2. **The Repository field.** Angular renders the field with `subscriptSizing="dynamic"`. Material then lays the hint's wrapper in the flow, and reserves no fixed line. The field's box ends where the hint's last line ends, and the form's own `gap` puts the next thing, the problem line or the button, after it.
3. **A refusal.** The problem line is already an element of the form between the field and the button, in the flow. Nothing changes for it.

No data arrives from outside the process in this change: no request, file or stored value is read. The hint's text is fixed in the template. Nothing loops over anything a caller sizes.

## Decisions

- **D-1** Use OPT-1: Material's `label-large-line-height` for the buttons' labels, and `subscriptSizing="dynamic"` on the Repository field alone. Why: each is something Material names and supports, where OPT-2 writes styles against inner classes that can change. Reversible: yes, two lines.
- **D-2** Put the line height in the existing `button[matButton]` rule, for every kind of button, not for the outlined ones alone. Why: all three kinds share one label size, the filled and text buttons already come to 40 px either way, and one rule keeps one fact in one place. Reversible: yes.
- **D-3** Name the token's use once, as `$button-label-line-height` beside the two button variables at the top of the stylesheet. Why: a value with a meaning gets one named definition, as the least height and the padding have. Reversible: yes.
- **D-4** Hold AC-7 by measuring: if `dynamic` changes the distance from the field to the button at the default text size, make it up in the `.short-form` rule for a field with dynamic sizing, without naming Material's inner classes. Why: the reserved line under a fixed field and the hint's own box may differ by a pixel or two, and AC-7 asks for no change. Reversible: yes.

## Alternatives rejected

- OPT-2, the border taken off the padding and styles against the form field's inner classes: rejected because the padding would differ by kind of button, and classes Material does not document can change in a minor release.
- OPT-3, `dynamic` for every form field through the default options: rejected because the Key field on the sign-in page has no hint, so its reserved line would go and "Sign in" would move up, which AC-3's screen must not show and no criterion asks for.
