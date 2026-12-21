# @lilcaddie/standards

lilcaddie's rule packs, as data: what the `standards` gate holds work to.
It holds no logic beyond exporting the files; the engine reads, checks and
judges them (`packages/core/src/standards/`). Why it is built this way is in
[`docs/design/rule-packs.md`](../../docs/design/rule-packs.md).

| File                                     | Holds                                                                                                                                                    |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/library/library.json`               | The library's version                                                                                                                                    |
| `src/library/controls.json`              | The controls: ids of lilcaddie's own (`auth.password.min-length`), what each requires, its kind, level and fixed check                                   |
| `src/library/crosswalk.json`             | One row for each control and a standard it answers to: ASVS 5.0.0, NIST SP 800-63B, CWE, or an architecture pattern                                      |
| `src/library/packs.json`                 | Packs: groups of controls, and the capability tags that pull each in                                                                                     |
| `src/library/capabilities.json`          | The capability tags a specification may list, and the signals the backstop looks for in code                                                             |
| `src/library/patterns.json`              | Architecture patterns, written once and free of any language: the signals that call for each, what it leads to, and the controls that hold it            |
| `src/library/concepts.json`              | The concepts a binding maps to a framework ("reusable unit", "request validation"), with hints for each                                                  |
| `src/library/interfaces.json`            | The operations an adapter answers (`password.accept`, …) and the requests an `http` check sends                                                          |
| `src/library/catalogues/asvs-5.0.0.json` | ASVS 5.0.0's requirement ids, levels and chapters, for the ones the library cites                                                                        |
| `src/library/bindings/*.json`            | Example bindings for 20 web and command-line frameworks, shown by `lilcaddie standards example`; a project's own are in `.lilcaddie/standards/bindings/` |
| `src/adapters.ts`                        | The adapter templates (Node, Python) that `lilcaddie standards adapter` prints                                                                           |

## Adding to it

1. Add the control to `controls.json`, with a check that needs no model to
   judge it: `grep`, `cases`, `http` or `concept`.
2. Add a crosswalk row for every standard it answers to. A security control
   cites at least one; its level is the lowest level among the ASVS
   requirements it cites.
3. Put it in a pack, or the library's own check calls it unused.
4. Bump `library.json`'s version. The library is hashed: a run already
   started keeps the version it was resolved with.
5. Regenerate the page people read, `docs/standards/library.md`:
   `pnpm --filter @lilcaddie/core build && pnpm --filter @lilcaddie/core standards:page`.
   A test fails while it differs from the JSON. So does the guide's copy:
   `pnpm --filter @lilcaddie/viewer... build`, `pnpm --filter @lilcaddie/viewer docs:library`,
   `pnpm format`, then build again and `pnpm --filter @lilcaddie/viewer docs:site`.
6. Run `pnpm --filter @lilcaddie/core test`. `checkLibrary` refuses a
   duplicate id, an unknown reference, an uncited security control, and an
   ASVS id the catalogue does not hold or holds at another level.

## Sources and licences

- **OWASP ASVS 5.0.0.** The requirement ids, levels and chapter names were
  read from OWASP's repository (`OWASP/ASVS`) at tag `v5.0.0`. ASVS is
  © OWASP Foundation and licensed under
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). This
  package holds its identifiers and levels, not the text of its
  requirements; each control's own wording is lilcaddie's. A person may
  import OWASP's full JSON export with `lilcaddie standards import-asvs`.
- **NIST SP 800-63B** (revision 4), a work of the United States government,
  is cited by section.
- **CWE** ids are cited from MITRE's list; entries MITRE marks deprecated or
  discouraged for mapping are not cited.
- **Architecture patterns** cite where each comes from, with a link:
  microservices.io, the Azure Architecture Center's cloud design patterns
  (CC BY 4.0), the Amazon Builders' Library, Martin Fowler's catalogue of
  enterprise patterns, The Twelve-Factor App (CC BY 4.0), Microsoft's REST
  API guidelines and the IETF's Idempotency-Key draft (version 09, a draft,
  not an RFC). Several of these reserve all rights, so every problem,
  context, force and solution here is lilcaddie's own wording, and only the
  name and the link are taken from the source.
- **Command-line patterns** cite the Command Line Interface Guidelines
  (clig.dev, CC BY-SA 4.0: paraphrased, never copied), POSIX.1-2024's
  Utility Syntax Guidelines, the GNU Coding Standards, NO_COLOR, the XDG
  Base Directory Specification 0.8 and CWE-214.
