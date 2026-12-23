# Clubhouse buttons at their old height, and a hint shown whole — research

## Question

Which way of bringing the outlined buttons back to 40 px, and of giving the Repository field's hint room for every line, uses what Angular Material already offers rather than rules written against its inner parts?

## Options

- **OPT-1** No new dependency. Give the buttons Material's own label line height, the system token `label-large-line-height`, in the page's one button rule. Set the form field's own input `subscriptSizing="dynamic"` on the Repository field alone.
- **OPT-2** No new dependency. Keep the body's line height on the buttons and take the outlined button's 1 px border off its padding. Keep the field's fixed room and write page styles against the form field's inner classes, so the hint's wrapper sits in the flow.
- **OPT-3** No new dependency. OPT-1's line height, with `subscriptSizing: 'dynamic'` set for every form field through `MAT_FORM_FIELD_DEFAULT_OPTIONS`.

No option adds a package. Each uses `@angular/material`, already a dependency at 22.3.2.

## Comparison

| Option | Weekly downloads       | Stars | Last release | Licence | Fits our code?                                                                                                   | Cost of leaving later                                          |
| ------ | ---------------------- | ----- | ------------ | ------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| OPT-1  | n/a: no new dependency | n/a   | n/a          | n/a     | yes: one declaration in the existing rule, one attribute on one field                                            | none: two lines                                                |
| OPT-2  | n/a: no new dependency | n/a   | n/a          | n/a     | partly: the padding would differ by kind of button, and the styles would name classes Material does not document | none, but it can break when Material changes its inner classes |
| OPT-3  | n/a: no new dependency | n/a   | n/a          | n/a     | partly: the Key field on the sign-in page has no hint, so its reserved line would go and "Sign in" would move up | low: one provider                                              |

For the dependency all three already rest on: `angular/components` shows 25.1k stars and an MIT licence on its repository page. Its weekly downloads and latest release date were not found: the npm page refused the request (HTTP 403).

What the sources say:

- The form field's `subscriptSizing` is `'fixed' | 'dynamic'`, with `'fixed'` the default. Fixed keeps room for one line of hint or error. Dynamic lets the room grow from nothing with the content, and the source warns that the layout then shifts when the hint or error text changes. `MatFormFieldDefaultOptions` has the same field.
- The button's tokens cover the label's font, size, tracking, weight and transform, and the container's height (40 px at density 0). There is no token for the label's line height, and the button's token file does not set one.
- The type scale gives `label-large-size: 0.875rem` and `label-large-line-height: 1.25rem`; `body-large-line-height` is `1.5rem` and `body-small-line-height` is `1rem`.

## Recommendation

OPT-1, because both halves use something Material names and supports: a system token for the line a label of that size is meant to have, and an input made for a hint longer than one line. The hint on this field never changes, so the layout shift the source warns of does not arise there; the refusal is a separate line already in the flow. What would change this: if `dynamic` moves the button at the default text size (AC-7), measured in Chrome, then the room under the field is made up in the page's own style for that form, still without naming Material's inner classes.

## Sources

- https://raw.githubusercontent.com/angular/components/main/src/material/form-field/form-field.ts — `SubscriptSizing`, its default, what each value does, and the default options' field. Read on 2026-12-18.
- https://raw.githubusercontent.com/angular/components/main/src/material/button/_m3-button.scss — the button's label and container-height tokens; no line-height token. Read on 2026-12-18.
- https://raw.githubusercontent.com/angular/components/main/src/material/core/tokens/m3/_md-sys-typescale.scss — the label-large and body line heights. Read on 2026-12-18.
- https://github.com/angular/components — stars and licence. Read on 2026-12-18.
- https://www.npmjs.com/package/@angular/material — not read: HTTP 403.
- https://material.angular.dev/components/form-field/api, https://material.angular.dev/components/button/styling and https://m3.material.io/styles/typography/type-scale-tokens — opened, but only their titles came back, since the pages are drawn by script. Nothing is taken from them.
