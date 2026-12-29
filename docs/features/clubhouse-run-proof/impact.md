# Fuller proof on the page of a run — impact

`R/`, `RT/` and `W/` are the folders named in `investigation.md`.

## Files and modules touched

| File or module                        | New, changed or removed | What depends on it                                           |
| ------------------------------------- | ----------------------- | ------------------------------------------------------------ |
| `R/RunView.kt`                        | changed                 | `R/RepeatCheck.kt`, `R/RecordRoutes.kt`, `RT/RunViewTest.kt` |
| a file for the acts, beside it        | new                     | `R/RepeatCheck.kt`                                           |
| `R/RepeatCheck.kt`                    | changed                 | `R/RecordRoutes.kt`                                          |
| `R/RecordRoutes.kt`                   | changed                 | the page; anybody who reads the interface with a key         |
| `W/clubhouse_api.ts`                  | changed                 | every page of Clubhouse                                      |
| `W/run_parts.tsx`                     | changed                 | the Board, Needs you, a ticket, the page of a run            |
| `W/run_page.tsx`                      | changed                 | people in Clubhouse                                          |
| a file that shows the acts, beside it | new                     | `W/run_page.tsx`                                             |
| the READMEs of both apps              | changed                 | readers                                                      |

## Behaviour that changes

- The page of a run has a new part: what people did.
- A phase whose only failed checks are advisory turns from failed to passed, on the page and in every bar.
- The words of a phase's count name the required and the advisory checks where it has both.
- **Readers of a project see names and, at `full`, notes and reasons that the server held and showed nowhere.** They could see the run and its goal already, and the level was a person's choice.
- The answer of `GET /api/checkouts/{checkout}/runs/{run}` gains fields. None is taken away or renamed.

## Risks

| Risk                                                                                 | Likelihood        | Effect                                        | How it will be caught                                                                   |
| ------------------------------------------------------------------------------------ | ----------------- | --------------------------------------------- | --------------------------------------------------------------------------------------- |
| The page says or suggests that nothing was let past, when a standing waiver was used | high without care | false trust, the worst thing this page can do | tests of the sentence on standing waivers, with acts and without                        |
| A record that cannot be read looks like one without acts                             | medium            | the same                                      | tests at the server and on the page                                                     |
| A real failure is taken for advice                                                   | low               | a failed phase looks passed                   | tests: a check without the field, or with one of another kind, is required              |
| An odd payload breaks the answer for the whole run                                   | medium            | the page of the run fails                     | test with fields missing and of other kinds                                             |
| A record made to be large makes a large answer                                       | low               | a slow page and Board                         | tests of 200 acts, 2,000 characters and 20 paths                                        |
| A person's text is drawn as markup                                                   | low               | script in a reader's browser                  | test with markup in a reason; the page draws text only                                  |
| A caller without the right sees acts                                                 | low               | a leak                                        | the route judges first; the existing test of 404 is extended to the acts                |
| An older server or page meets a newer one                                            | medium            | an error in place of the page                 | tests of an answer without the new fields; the older page drops fields it does not know |

No new dependency is recommended, so there is no risk of one.

## Data and migrations

None. Records are stored as they came and read again at each request, so those received before show their acts too.

## Rollback

Reverting the change takes the new part away and nothing else: nothing is stored.
