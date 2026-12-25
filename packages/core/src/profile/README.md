# profile

What lilcaddie can tell a session about the application before it reads a
file: the **application context**.

| Module           | Holds                                                           |
| ---------------- | --------------------------------------------------------------- |
| `profile.ts`     | Building the profile from the manifests; storing and reading it |
| `manifests.ts`   | Reading the manifests that are not `package.json`; workspaces   |
| `app_context.ts` | Joining the profile with the code map and with memory           |
| `describe.ts`    | The text: a few lines for every status, and the whole of it     |

## Three sources, two kinds of fact

| Source       | Gives                                                            | Kind    |
| ------------ | ---------------------------------------------------------------- | ------- |
| The profile  | Packages, entry points, commands, documents to read first        | Derived |
| The code map | Languages, which package imports which, the most-imported files  | Derived |
| Memory       | Purpose, architecture, conventions, workflow, pitfalls (`app-*`) | Judged  |

Derived facts are read from the repository and are never a model's opinion.
Judged facts are written by an agent, in the `onboard` flow, as repository
memories whose keys start with `app-`. Nothing judged is stored here: memory
already keeps it, supersedes it by key, and records every version.

## The profile

Read from manifests only (`manifests.ts` reads all but the first):

| Manifest                           | Ecosystem | Read for                                              |
| ---------------------------------- | --------- | ----------------------------------------------------- |
| `package.json`                     | node      | name, description, `bin`, `main`, scripts, workspaces |
| `Cargo.toml`                       | rust      | `name` and `description` in `[package]`               |
| `pyproject.toml`                   | python    | the same in `[project]`, else `[tool.poetry]`; pytest |
| `go.mod`                           | go        | the module path, as the name                          |
| `pom.xml`                          | maven     | its own `artifactId` and `description`                |
| `*.csproj`, `*.fsproj`, `*.vbproj` | dotnet    | the file's name, as the project's                     |
| `build.gradle`, `build.gradle.kts` | gradle    | that a package is there                               |
| `build.zig`                        | zig       | that a package is there                               |

No TOML, YAML or XML parser is used. Each reader takes a field where it is
written in the one plain way nearly every such file writes it, and reports
nothing where it is not; the package is then named by its folder.

**Which folders are packages.** Where the repository defines a workspace,
through `workspaces` in the root `package.json` or `packages` in
`pnpm-workspace.yaml`, a `package.json` counts only in the root and in the
folders those patterns name (`!` takes folders out). A `package.json`
anywhere else is then an example, a template or a fixture. Where no
workspace is defined, every `package.json` counts. Manifests of other
ecosystems always count. Manifests under `node_modules`, `vendor`,
`third_party`, `fixtures`, `__fixtures__`, `testdata` and `test-fixtures`
never do.

**Commands** are the root's. Each says where it came from:

- `script`: a script the root `package.json` declares, run with the package
  manager the repository names (`packageManager`, else its lockfile, else
  npm).
- `convention`: what the ecosystem usually runs (`cargo test`), where the
  root manifest is not a `package.json`. It is a guess and every description
  says so. Python has none, except `pytest` where its manifest configures
  pytest: saying nothing beats guessing.

The `test` script `npm init` writes, which runs nothing, is not a command.

## A refresh

The profile is rebuilt by `refreshCodeMap`, from the same listing of the
tree, so everything that refreshes the map refreshes it: `setup`, `update`,
`index`, `context`, and every map tool.

```
refreshProfile(context, tree)
  │ pick the manifests, the documents and the lockfiles out of the tree
  ▼
  stamp = hash of which exist, and each manifest's size and mtime
  │
  ├─ same stamp as stored ──► nothing read, nothing written
  ▼
  read the manifests, build the profile
  ▼
  one transaction:
    profile.refreshed event
    the one row of app_profile, replaced
```

`app_profile` is a cache of the working tree, like the map's tables, not a
projection of the ledger. Delete its row and the next refresh rebuilds it.

A failure to build the profile does not fail the map refresh it rides on.

## Stale notes

The row keeps a second hash, the **shape**: the packages and the commands,
and nothing else. `shapeChangedAt` moves only when that changes; a new
description or a new document does not move it.

```
no app-* memory                          → missing
some app-* memory older than the change  → stale
otherwise                                → current
```

A stale note is still shown, with the date the shape changed and the advice
to check it against the code. lilcaddie never rewrites a note itself; the
`onboard` flow does, and its gate requires every note to be written again in
that run.

## Where it is shown

| Where                                   | What                                             |
| --------------------------------------- | ------------------------------------------------ |
| Every status (`describeAppBrief`)       | About eight lines, and where to ask for the rest |
| `app_context` tool, `lilcaddie context` | All of it (`describeAppContext`)                 |
| The block in `CLAUDE.md` and the like   | The commands as they stood, labelled as that     |

The short form is short on purpose: context nobody asked for crowds out the
context that matters.

## What is known not to work

- Cargo and Gradle workspaces are not read: every `Cargo.toml` and build
  file in the tree is a package.
- A command is found only under the usual script names (`build`, `test`,
  `lint`, `typecheck`, `format`, `verify` and a few synonyms).
- Only `package.json` gives entry points and scripts. A name written in an
  unusual way (a multi-line string, an inline table, a Maven property) is
  not read, and the package is named by its folder.
- A workspace pattern is matched as a glob over folders; a YAML anchor or a
  flow-style list (`packages: [a, b]`) in `pnpm-workspace.yaml` is not read.
- Imports between packages are counted from resolved imports only; see the
  code map's README for what is not resolved.

## Changing it

- A new field in the profile: add it to `appProfileSchema`, build it in
  `buildFrom`, and raise `PROFILE_VERSION`.
- `PROFILE_VERSION` is raised when the stored form changes: an older profile
  is then not read at all, until the next refresh builds one.
- `BUILDER_VERSION` is raised when the form stays but the same manifests give
  another profile, such as after a correction to how one is read: an older
  profile is then still read, until the next refresh builds it again. Without
  it, an application whose manifests do not change keeps the old profile.
- A new ecosystem: add it to `ECOSYSTEMS`, `MANIFEST_ECOSYSTEM` and
  `CONVENTIONS`.
- A change to what counts as the shape makes every existing note stale once.
  That is the correct result; say so in the change.
