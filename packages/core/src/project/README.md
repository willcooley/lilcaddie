# project

Turns a directory on disk into a running engine. This is the only folder that
knows where files live; everything below it is handed parsed values.

| Module            | Holds                                                                    |
| ----------------- | ------------------------------------------------------------------------ |
| `locate.ts`       | `findProjectRoot`: walk up to the directory holding `.looprig/`          |
| `project.ts`      | `loadProject` (read and validate), `openProject` (plus store and engine) |
| `record.ts`       | `openRecord`: the store alone, for reading history                       |
| `log_activity.ts` | `logActivity`: record one call, never throwing                           |

## What a project is

```
<repository>/
  .looprig/
    config.json             optional: policy overrides
    loops/<name>.json       loop definitions
    orchestrator.json       optional: routes between loops
    artifacts/<name>.json   { "output": "...", "template": "<file>" }
    artifacts/<file>        the template body that JSON names
    state/looprig.db        the store, created on first use (not committed)
```

Everything is JSON: data, never code. Loading a project executes nothing from
the repository.

## Opening one

```
openProject(cwd, {actor, gates})
  │
  ├─ findProjectRoot(cwd)        LOOPRIG_ROOT, or the nearest parent with .looprig/
  │
  ├─ loadProject                 read → strip BOM → JSON.parse → zod schema
  │     config.json      → Policy          (defaults filled in)
  │     loops/*.json     → Map<name, Loop> (each hashed)
  │     artifacts/*.json → Map<name, ArtifactTemplate> (compiled)
  │     orchestrator.json → Orchestrator   (routes checked against the loops)
  │
  │   everything above is validated BEFORE the store is opened
  │
  ├─ openStore(file)             LOOPRIG_DB, or .looprig/state/looprig.db; migrates
  │
  └─ new Engine({...})           if this throws, the store is closed again
        → { project, engine, close }
```

The CLI and the MCP server call this once per command or tool call and close
it afterwards. Nothing is held open, so editing a definition takes effect on
the next call, and a broken one is reported on the next call rather than
crashing a server.

## Three ways in, on purpose

| Function      | Loads definitions | Used for                                                   |
| ------------- | ----------------- | ---------------------------------------------------------- |
| `openProject` | Yes               | Anything that runs or moves a loop                         |
| `openRecord`  | No                | `ledger`, `activity`: readable while a loop file is broken |
| `logActivity` | No                | Recording a call, whatever state the project is in         |

## Rules

- **Parse, never cast.** Every file goes through its zod schema; unknown keys
  are errors, so a typo is reported instead of ignored. (D1)
- **An error names the file** and says how to fix it.
- **Validate before acquiring; release on every path.** (D2)
- **Custom gates are code, so they cannot come from these files.** A caller
  passes them as `openProject(cwd, {gates})`. The shipped CLI and MCP server
  pass none; loading them from files is on the roadmap.

## Adding a project file

Give it a strict zod schema in `project.ts`, read it in `loadProject` with
`readJson` (which strips a byte-order mark and names the file in errors), and
add it to the `Project` interface. If an artifact could overwrite it, add its
location to the reserved paths in `../artifact/artifact.ts`.
