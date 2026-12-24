# Company sign-in: what its audit asked for — research

## Question

How should the project page ask an administrator before it removes a repository or a person, so that the question is modal, keeps the keyboard inside it, and gives focus back when it closes?

## Options

- **OPT-1** Ask in the page itself, as the checkout page does before it revokes: the Remove button is replaced by a sentence with two buttons. No dialog, nothing new.
- **OPT-2** The dialog of Angular Material, `@angular/material/dialog`. The package is a dependency of the page already (22.3.2 in `apps/clubhouse-web/package.json`), so nothing is added.
- **OPT-3** The browser's own `<dialog>` element, opened with `showModal()`. No package.

## Comparison

| Option | Weekly downloads                                | Stars                      | Last release                                                     | Licence | Fits our code?                                                                                                                                                                                                                                                                                                                     | Cost of leaving later                 |
| ------ | ----------------------------------------------- | -------------------------- | ---------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| OPT-1  | n/a                                             | n/a                        | n/a                                                              | n/a     | partly: it copies `checkout_page.ts:143-173`, but it is not a dialog, does not keep the keyboard in, and the specification's AC-6, AC-8 and AC-9 ask for a dialog                                                                                                                                                                  | none                                  |
| OPT-2  | not found: npm's page refused the request (403) | 25.1k (angular/components) | not found on the page read; the version installed here is 22.3.2 | MIT     | yes: the page's buttons and fields are this library's; read from the installed package, the dialog moves focus to its first control, keeps Tab inside, closes on Escape and gives focus back, and has a test harness. It needs no animations provider. Not confirmed: that its overlay passes the server's content security policy | low: one small component and one call |
| OPT-3  | n/a                                             | n/a                        | n/a: in every current browser since March 2022                   | n/a     | yes: `showModal()` makes the rest of the page inert, moves focus in, closes on Escape and has a `close` event with a value; it needs no overlay, so the content security policy is not in question. Not confirmed: how far jsdom, which the page's tests run in, carries out `showModal()`                                         | low: one element in one template      |

The pattern the question fits is the alert dialog: a modal that interrupts to get an answer, named by its title and described by its message. For an action hard to undo, the guidance is to put focus on the least destructive button when it opens, and to give focus back to what opened it unless that is gone.

## Recommendation

OPT-2, because the page is built from this library, the dialog does by default each thing AC-8 and AC-9 ask (focus in, kept in, Escape, focus back), and its harness lets the tests press its buttons. Open it with the role `alertdialog` and focus on Cancel.

What would change this: if the overlay's styles are refused by the server's content security policy in a real browser, which only a running server shows, OPT-3 does the same job with nothing the policy could refuse. If jsdom cannot run the library's focus trap, the tests can still hold what is asked and what is sent, and the keyboard is checked in a browser at verification.

Not found out: the package's downloads and the date of its last release; the library's own page on the dialog, which is drawn by script and came back empty.

## Sources

- https://github.com/angular/components — stars and licence of the library. Read on 2026-12-19.
- https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog — what `showModal()` does, its events, and that it is widely available since March 2022. Read on 2026-12-19.
- https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/ — that a confirmation is an alert dialog, with a label and a description. Read on 2026-12-19.
- https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ — where focus goes on opening and closing, the trap and Escape. Read on 2026-12-19.
- https://www.npmjs.com/package/@angular/material — asked for and refused with 403; nothing is taken from it.
