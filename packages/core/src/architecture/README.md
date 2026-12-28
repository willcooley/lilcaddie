# architecture

The map of an application: the parts it is made of, how they depend on each
other, what could be better, and which of the project's own rules hold. The
dashboard draws it and an agent reads it as text, both from one view. The
functions here are pure or only read: what is recorded, proposed and approved
is in `../engine`.

| Module           | Holds                                                                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parts.ts`       | The id of a part, such as `module:src/store`, and the closest known ids                                                                                    |
| `graph.ts`       | The indexed source as packages, modules and files; one level of it; what could hide a connection                                                           |
| `reach.ts`       | Where an import that leads to no file could lead, and which files are not read                                                                             |
| `advice.ts`      | What to improve: circles, hubs, long files, modules no test was found to import. A check that could not judge everything is not said to have found nothing |
| `topics.ts`      | What is measured on each of the eight topics                                                                                                               |
| `rules.ts`       | The rules the project has written, and those of its rule packs                                                                                             |
| `rule_output.ts` | The rules a command's output says are broken, with their places, and those it names in any form                                                            |
| `view.ts`        | All of it joined for one part, each statement measured or written                                                                                          |
| `describe.ts`    | The view, or a rule check, as text of at most 20,000 characters                                                                                            |

This folder does not import from `../engine`. These parts of the engine use it:

| Module                       | Does                                                            |
| ---------------------------- | --------------------------------------------------------------- |
| `../engine/architecture.ts`  | Gathers what a view needs from the store and the disk           |
| `../engine/map_proposals.ts` | Keeps text for the map until a person approves it               |
| `../engine/rule_check.ts`    | Runs the commands that enforce rules, and records what they say |

## The parts

```
app ── package:<folder> ── module:<folder> ── file:<path>
 └──── feature:<name>   the files a person agreed carry it
```

A level shows what a part holds, with the outside parts it is connected to. A
diagram draws at most 40 of them; every one is in the lists.

## The topics

The application is described under the same eight topics, each with what was
measured, or with nothing where nothing is known:

| Topic              | Measured from                                                                                                                                                                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entry-points`     | The entries in the package manifests                                                                                                                                                                                                                                          |
| `layers`           | The imports between packages, those nothing imports first, then the packages for which no connection was found, and those not judged. Imports by test files are left out; where one of them connects two packages, the list says that no connection was found _outside tests_ |
| `most-depended-on` | The files that most files import                                                                                                                                                                                                                                              |
| `stored-data`      | Imports of known libraries that keep data, but for a name that a file or folder here has and no manifest lists                                                                                                                                                                |
| `outside-services` | Imports of known libraries that call a service, but for a name that a file or folder here has and no manifest lists                                                                                                                                                           |
| `trust-boundaries` | Nothing: the index cannot tell, so only a person can say it                                                                                                                                                                                                                   |
| `tests`            | The test files, and the command that runs them                                                                                                                                                                                                                                |
| `rules`            | How many rules there are, and how many tools found broken, found met or did not check. Those only agents' readings call broken are told apart, as written                                                                                                                     |

## Measured and written

- **Measured** is worked out from the index, the manifests and the last
  recorded checks, each time it is asked for.
- **Written** is text a person approved. It is marked as possibly out of date
  once a file it describes changes; the explanation of the whole application,
  once its packages or what they import from each other change. A proposal nobody has approved is only
  counted, and its text is not among the inputs of a view.

## The state of a rule

The first of these that holds decides it:

1. A command or a standards gate says it is broken: **broken**.
2. An approved reading by an agent says it is broken: **broken**.
3. Only commands enforce it, every one its own text names passed, and each tool
   it names was seen among what they run; or the
   last standards gate passed it: **met**.
4. Anything else, an agent's reading that says it is met included: **not
   checked**.

A command passed when it ran to its end without an error and all of its output
was read. Only the end of a long output is kept, and a rule named in the part
that was dropped would be missed, so such a command proves no rule met. Nor
does one that timed out or could not be run.

`rule_output.ts` reads an output in two ways. `brokenRules` gives the rules
named in square brackets, with their places. `namedRules` gives every rule whose
id, or the name of a check that its text gives, stands in the output as a whole
word, in either letter case; a check counts also behind the name of its plugin,
as in `typescript/no-explicit-any`. A rule that is named, but
at no place that can be read, is neither broken nor met: it is not checked, and
the view says which command `named` it. So "met" always means that the command
passed and did not mention the rule.

One limit is known: a check whose name is a single word, such as `eqeqeq`, is
taken from a rule's text only where it stands alone, or in a sentence on a
command that has it in brackets or speaks of a check. Elsewhere it can be a word
of the language.

General words, such as "lint" or "compiler", stand for the project's command. A
tool that a rule calls by its name, such as `clippy`, counts only where the
command was seen to run it: the command itself or a script of the root that it
leads to names the tool, or else, where it hands on to the packages, every
package that has a script it hands on to does. A check records under `unseen` the tools it did not
see, and a rule that names one is not checked, with those tools in its
`unseenTools`. After a check that did not look for them, a rule that names a
tool is not checked either.

Text that is struck out (`~~…~~`) enforces nothing.

A rule is `partly` enforced by a command where its text names or limits more
than the command: a test, a review or a person, a word such as "only", "half",
"most" or "except", or a folder in brackets after the command. The paragraph
that says what enforces the rule counts, and the paragraphs and list items after
it; those before it do not, nor does what follows `**Why:**`. A command can find
such a rule broken, but never met: after a clean run it is not checked, with the
command as its judge. One gap is known: a single bare word in brackets, as in
"lint (`core`)", is taken for the name of a check and not for a folder.

The places come from the command's output. Which package a path is in is read
from `> name@version script` (npm, pnpm), from `[name]: ` before a line (Yarn)
and from `<folder> <script>: ` (`pnpm -r`). The bare `> name` of Yarn 1 is not
read.

An id that is written twice is listed twice and counted once.

What a command found is marked as out of date once one of these has changed
since: the indexed source, a rules file, the command itself, the text of a script
it rests on, or a known configuration file of a linter or type checker
(`TOOL_CONFIGURATIONS` in `engine/rule_check.ts`) in the root or in the folder of
a Node package. What such a file extends elsewhere is not followed, so a change
there marks nothing. What a gate found is marked once the source has changed.

Which scripts a command rests on is told by what kind of command it is:

- **It starts one script of the package it stands in, and does nothing else**:
  a package manager with `run` or `run-script`, or `node --run`, and the name of
  that script. Without `run` only `test` and `start` are followed, and only by
  npm, pnpm and yarn: any other name, as in `npm ci` or `yarn code`, may be a
  command of the package manager itself. It rests on that script and on its
  `pre` and `post`, such as `prelint` for `lint`. The commands in those are
  followed in the same way. What follows a `--` reaches the script, but not its
  `pre` and `post`. So where anything follows it, neither that nor the script's
  own text may start a script, or the command is one of the last kind: in
  `npm run code -- --workspaces`, where `code` is `npm run deep`, the option
  reaches npm again.
- **It starts none**: nothing in it is or could stand for the name of a script
  of any package, and it names no package manager and no runner of scripts or
  tasks, such as `turbo`. It rests on no script. A name that is
  only a part of a path, a file or an option, as in `src/lint`, does not count.
- **Any other**, and every command on a line that changes the folder: it rests on
  every script of every `package.json`, whether or not its package is a member
  of the workspace. An entry of `scripts` that is no text is left out, and the
  others beside it still count.

So a change to a script that does not run can mark a result too: one that is
marked too often is a small loss, one that is shown as current too long is
untrue. This decides only what is out of date, not which tools a command was
seen to run.

## Who may start a check

A rule check runs the project's own lint and typecheck commands, so a person
must have agreed to that with `lilcaddie trust`, even in a repository that
defines no loop and no gate. An agreement made before there was a rule check
covers the loops and gates only, so it is asked for once more. Until then the
check is refused before anything is read, run or recorded. In the sandbox the
machine that runs the commands is asked, before the check and again for each
command. Reading the map runs nothing of the project's and asks for no such
agreement. Where the project has a rule pack, git is asked whether the record of
approvals is tracked.

## What the map cannot see

The map says what was found, and labels that as measured. It never says that
there is no import, only that none was found, and even that only where nothing
is known that could hide one. Otherwise the check is not judged, a count is "at
least" so many, and the page and the text say why. `hiddenFrom` and `hiddenUses`
in `graph.ts` decide it for the facts, the advice and the topics alike: the
first for what may use a part, the second for what the part may use.

An import is settled only where exactly one file here fits it, or where it is
known to be from outside. **Every other import** makes no connection and puts in
doubt each file it could mean:

| Language               | Cannot lead to a file here                                                                                                                                                                                                                                                                            | Otherwise may lead to                                                                                                                                                                                                    |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TypeScript, JavaScript | A path to data, an asset or a kind of file that is not read; a name with a scheme, such as `node:`, `https:` or `virtual:`, but not `file:`; a dependency that a manifest lists from a registry; a module of Node whose name no file or folder here has; a path out of the repository                 | A relative path: the files in the folder it names and below. A package of Node here: its files. Any other name: any such file                                                                                            |
| Python                 | A module built into the interpreter or frozen into it, such as `sys` or `os`; any other module that comes with Python, where no file or folder of Python has the first part of its name; any other name no part of which is that of a file or folder of Python; a relative path out of the repository | A relative module: the files in the folder it names and below. A module that comes with Python: the Python files that have the first part of its name, and those below a folder of that name. Any other: any Python file |
| Java, Kotlin           | No file here declares a package it begins with                                                                                                                                                                                                                                                        | Any Java or Kotlin file                                                                                                                                                                                                  |
| Zig                    | `std`, `builtin` and `root`; a name without `.zig` that no file or folder here has                                                                                                                                                                                                                    | Any Zig file                                                                                                                                                                                                             |
| HTML                   | A link, a picture or a `<base>`; a script of another site                                                                                                                                                                                                                                             | A script: the TypeScript and JavaScript that has its name up to the first dot, or else any such file                                                                                                                     |

Where the folder that a relative path names holds no such file, the package that
folder is in is in doubt, so built output with no source of its path puts its
own package in doubt. Where that holds none either, or the path leaves its
package and enters no other, every file of the language is. `areaOf` in
`reach.ts` decides it, and never answers with an area that holds no file while
a wider one does.

Where a file in Java or Kotlin is not known to declare a package, imports are
held to its folders and to the names of the platform (`java.`, `kotlinx.` and
others) instead. The names of the dependencies are handed to `readGraph`; where
a manifest cannot be read, more is in doubt.

So a path alias, a path of `tsconfig.json`, a path that the `exports` of a
package do not settle, and a wildcard in Java or Kotlin are never followed, and
leave what they may lead to in doubt.

An absolute import in Python, but for that of a module that comes with Python,
is looked for in the folder of its file, in each folder above it up to the root,
and in the `src` of each. Where what fits stands only in folders that are
packages themselves (they hold an `__init__.py` or `__init__.pyi`), the root
aside, it is not settled, even if it is one file: Python does not look for a bare
name inside a package.

An absolute import of a module that comes with Python, by the names in
`../codemap/python_modules.ts`, is never settled on a file here. One that is
built into the interpreter or frozen into it on every platform is always from
outside, whatever file has its name: Python loads its own before it looks in any
folder. Any other, such as `logging`, is in doubt where a file or folder of
Python here has the first part of its name, and from outside where none has.
Which one Python takes is not known here:

- It depends on the build of Python: `math` is built into the interpreter on
  Windows, and not in the Linux image of Python 3.13.
- It depends on the folder that Python looks in first: that of the script that is
  run or, with `python -m`, the one it is started in.

A `.pyi` file is never loaded by Python. One that has such a name still leaves the
import in doubt, and never settles it.

Where such an import is in doubt, only the first part of its name counts:
`import logging.handlers` leaves in doubt each `logging.py` and the files below
each folder `logging`, and nothing else. `from unittest.mock import patch` is
from outside, even beside a `mock.py`, where nothing here is named `unittest`.

**Uses that need no import that can be followed** are in doubt by language:

- In Rust, Go and C#, a part with a file in one of them always is.
- In Java and Kotlin, files that declare one package need no import. A part is
  in doubt where another file of the package stands outside it, in whatever
  folder. A test that declares the package tests it. Where the files of one
  package stand in two modules, `circle` is not judged; where a package is so
  large that its own files could make one of them a hub, `hub` is not.
- In Python, `from app import orders` is found to lead to `app/__init__.py`. It
  may mean a file or a package beside that one, so those are in doubt.
- In Zig and Rust, a test can stand in the source, so a module that no test file
  imports is not judged.

**Files that are not read** are named in `Doubt.unread`, for the parts they could
import: Vue, Svelte, Astro and MDX files, Jupyter notebooks, Groovy and Scala
files, files of more than 1 MB, files that take too long to read or are nested
too deeply, files of a
language whose grammar is missing from the installation, files past the first
50,000, and, outside git, source in folders named like built output that people
also keep source in: `bin`, `build`, `out`, `target`, `obj` and `coverage`. In
git those are read, but for what git ignores. Outside git, `dist` and the
folders of tools are left out with no doubt told. An index that an earlier
version made does not say what it did not read, so with it every file is in
doubt until the source is indexed again.

**`mod x;` in Rust** declares a file. It is a connection, and makes no circle.
`use x;`, with a single name, is read as the same.

These are missed, with no doubt told:

- an import whose path is worked out while the program runs, and a file that a
  framework finds by its place or by a name in a configuration file;
- an import in a passage that the parser could not make sense of, or in a kind of
  file not named above;
- a class or function of Java or Kotlin written with its whole name in the code,
  with no import;
- a file named to `require.resolve`, `import.meta.resolve`, `import.meta.glob`,
  `require.context` or Python's `importlib`;
- a file named to `new Worker`, `new SharedWorker` or `importScripts`, whose path
  is from the page or the working folder and not from the file; written as
  `new URL('./job.js', import.meta.url)` it is followed;
- a type named in a JSDoc comment, as in `@type {import('./order').Order}`;
- in a page, a file named elsewhere than in `src` or `href`, and a link to a file
  that was not found;
- a module of Zig that the build file gives a name no file or folder here has;
- a name that a manifest lists from a registry, where `tsconfig.json` leads it to
  a file here;
- a dependency of a Python project that has the name of a file here: what such a
  project lists is not read, so `import redis` in `backend/app.py`, beside the
  only `redis.py`, is taken as `backend/redis.py` where `backend` is no package.

A module is advised to be tested only where no test file has an import that may
lead to it, and only where it holds something a test can import: neither pages
nor configuration alone. Tests are known by the names and folders in common use
(`isTestFile`), so the advice says that no file _recognised_ as a test was found.
A folder `test` or `tests` counts at the top, in the folder of a package and
directly under `src`; elsewhere it can be a command of that name, so the name of
the file decides. What a file in a folder `specs` imports is not judged where the
file's own name is not that of a test. `buildGraph` keeps both kinds, in `tests`
and `perhapsTests`.

## Adding a check, a topic or a kind of part

- **Advice:** add its name to `ADVICE_CHECKS`; the compiler then asks for its
  function, its action, and its words in `check_words.ts` of `@lilcaddie/shared`.
- **A topic:** add it to `TOPICS`; the compiler then asks for its facts.
- **A kind of part:** add it to `PART_KINDS`; the compiler then points at every
  place that needs to know what it holds.
