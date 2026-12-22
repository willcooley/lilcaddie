# architecture

The map of an application: the parts it is made of, how they depend on each
other, what could be better, and which of the project's own rules hold. The
dashboard draws it and an agent reads it as text, both from one view. The
functions here are pure or only read: what is recorded, proposed and approved
is in `../engine`.

| Module           | Holds                                                                   |
| ---------------- | ----------------------------------------------------------------------- |
| `parts.ts`       | The id of a part, such as `module:src/store`, and the closest known ids |
| `graph.ts`       | The indexed source as packages, modules and files; one level of it      |
| `advice.ts`      | What to improve: circles, hubs, long files, modules no test imports     |
| `topics.ts`      | What is measured on each of the eight topics                            |
| `rules.ts`       | The rules the project has written, and those of its rule packs          |
| `rule_output.ts` | The rules a command's output says are broken, with their places         |
| `view.ts`        | All of it joined for one part, each statement measured or written       |
| `describe.ts`    | The view as text, at most 20,000 characters                             |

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

| Topic              | Measured from                                               |
| ------------------ | ----------------------------------------------------------- |
| `entry-points`     | The entries in the package manifests                        |
| `layers`           | The imports between packages, those nothing imports first   |
| `most-depended-on` | The files that most files import                            |
| `stored-data`      | Imports of known libraries that keep data                   |
| `outside-services` | Imports of known libraries that call a service              |
| `trust-boundaries` | Nothing: the index cannot tell, so only a person can say it |
| `tests`            | The test files, and the command that runs them              |
| `rules`            | How many rules there are, and how many are broken           |

## Measured and written

- **Measured** is worked out from the index, the manifests and the last
  recorded checks, each time it is asked for.
- **Written** is text a person approved. It is marked as possibly out of date
  once a file it describes changes. A proposal nobody has approved is only
  counted, and its text is not among the inputs of a view.

## The state of a rule

The first of these that holds decides it:

1. A command or a standards gate says it is broken: **broken**.
2. An approved reading by an agent says it is broken: **broken**.
3. Every command its own text names ended without an error, or the last
   standards gate passed it: **met**.
4. Anything else, an agent's reading that says it is met included: **not
   checked**.

A result is marked as out of date once the indexed source has changed since.

## Adding a check, a topic or a kind of part

- **Advice:** add its name to `ADVICE_CHECKS`; the compiler then asks for its
  function and its action.
- **A topic:** add it to `TOPICS`; the compiler then asks for its facts.
- **A kind of part:** add it to `PART_KINDS`; the compiler then points at every
  place that needs to know what it holds.
