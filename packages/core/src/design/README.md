# design

A site's theme, read from `DESIGN.md` at the root of a repository, and judged.
The format is Google's [design.md](https://github.com/google-labs-code/design.md);
the reading is ours, because theirs lets broken files through. Why, and what
is still to be built on this, is in
[`docs/design/site-design.md`](../../../../docs/design/site-design.md).

`lilcaddie design check` and `lilcaddie design build` are all that use it so
far.

| File           | Holds                                                                                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `design.ts`    | The types of a theme that could be read, the names the format knows, and every rule                                                                      |
| `blocks.ts`    | `blocksOf`: the front matter and the fenced `yaml` blocks, each with the line it starts at, and what is wrong with the headings                          |
| `yaml_tree.ts` | `fieldsOf`: a block's YAML as names, values and lines. The one file that knows the `yaml` package; anchors, tags, merge keys and repeated names end here |
| `colour.ts`    | `parseColour` and `contrast`                                                                                                                             |
| `values.ts`    | What a size, a weight, a time, an easing and a piece of CSS text look like, each with the words that say what to write                                   |
| `read.ts`      | `readDesign`: the tokens, each value of its kind, each reference followed. Gives a whole `Design`, or the problems                                       |
| `judge.ts`     | `judgeDesign`: what every theme needs and the contrast of its text, for a `Design` that could be read                                                    |
| `check.ts`     | `checkDesign` puts the two together; `checkDesignFile` and `checkProjectDesign` take a file                                                              |
| `css_names.ts` | `cssName`: the custom property each value becomes. The reader uses it too, to refuse two values that would become one                                    |
| `css.ts`       | `themeCss`: the theme as CSS, plain or for Tailwind                                                                                                      |
| `tailwind.ts`  | `tailwindClashes`: names that would change what a class of Tailwind means                                                                                |
| `build.ts`     | `buildDesign`: writes the theme file. With `check.ts`, the only file here that touches the disk                                                          |

## What to keep true

- **A problem fails, a note never does.** There is nothing between them. Each
  has a rule name, and a line where there is one.
- **One mistake is one problem.** A value that is wrong is reported where it
  stands, and not again at everything that refers to it. `Reader.follow` holds
  this; a new check has to go through it.
- **Nothing is dropped in silence.** A name the format does not have is noted,
  with the name it may have been meant to be.
- **A `Design` holds only values that are safe to write into CSS.** `values.ts`
  refuses text that could end the declaration it stands in.
- **In dark, a light colour's name means the dark one.** A component, or a
  colour outside both groups, names `{colors.light.primary}` once and is
  checked in both looks. A colour inside a group means exactly what it names.
- **The time a file takes grows with its size and no faster.** The file is at
  most 256 KB, a reference goes through at most ten others, and near names are
  looked for twenty times.

- **The same theme gives the same CSS, byte for byte.** The gate that is to come
  builds it again and compares. So nothing in `css.ts` may depend on a clock,
  a path or the machine, and a change to what it writes makes every project's
  file out of date: say so in the release.
- **Tailwind decides what clashes, not this folder.** The names in
  `tailwind.ts` were read from Tailwind, and
  `packages/viewer/src/theme_css.test.ts` tries every class it has. When that
  test fails after an update of Tailwind, add the names it prints.

## Adding a rule

Add its name to `DESIGN_PROBLEMS` or `DESIGN_NOTES`, give it where the fact is
known (`read.ts` for one value, `judge.ts` for the whole theme), and add a case
to `check.test.ts` that names the rule and the token. Then add it to the table
in the guide, under "Checking a site's theme".
