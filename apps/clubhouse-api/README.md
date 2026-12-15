# @lilcaddie/clubhouse-api

The Clubhouse server, in Kotlin and Spring Boot. It is an empty application so
far: the build, the locked dependencies and an entry point. What it will do is
in [`docs/features/clubhouse-record-link`](../../docs/features/clubhouse-record-link/architecture.md).

## Building it

It needs JDK 25, through `JAVA_HOME` or on the `PATH`. `mise install` at the
root of the repository installs the one named in `mise.toml`. Gradle comes with
the wrapper, which checks what it downloads against a checksum.

```sh
pnpm --filter @lilcaddie/clubhouse-api build
pnpm --filter @lilcaddie/clubhouse-api test
```

## Changing a dependency

Versions come from Spring Boot's own list. `gradle.lockfile` holds the exact
ones; after a change to `build.gradle.kts`, write it again:

```sh
node scripts/gradle.mjs dependencies --write-locks
```
