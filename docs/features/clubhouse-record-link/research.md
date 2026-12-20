# Clubhouse: a checkout's record reaches the organisation's server — research

Every number was read on 2026-12-15 from the page named under Sources.

## Question

Given a server in Kotlin and Spring Boot and a page in Angular, as the owner
decided, what should the server keep records with, and what should check them
and show them, at which exact versions?

## Options

Keeping records on the server:

- **OPT-1** Add no dependency: extend lilcaddie's own Node viewer and SQLite
  store to receive records. Does not meet the owner's choice of stack; here
  because it is what the repository already has.
- **OPT-2** Spring's `JdbcClient` with SQL written by hand, PostgreSQL, and
  Flyway for the migration scripts.
- **OPT-3** Spring Data JPA with Hibernate, PostgreSQL and Flyway.
- **OPT-4** JetBrains Exposed, PostgreSQL and Flyway.
- **OPT-5** jOOQ, PostgreSQL and Flyway.

Recomputing an event's hash in Kotlin:

- **OPT-6** Write lilcaddie's canonical form by hand in Kotlin, held to
  examples that lilcaddie itself generates.
- **OPT-7** Use the `java-json-canonicalization` package (RFC 8785).

Showing the page:

- **OPT-8** Angular with Angular Material.
- **OPT-9** Angular with its CDK only, and components of our own.

## Comparison

Maven Central's public pages gave no download counts, so those cells say "not
found" and stars stand in.

| Option | Used                                                                         | Last release                                                                   | Licence                                                         | Fits our code?                                                                                                     | Cost of leaving later                           |
| ------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| OPT-1  | n/a                                                                          | n/a                                                                            | n/a                                                             | no: not Kotlin, not Angular                                                                                        | n/a                                             |
| OPT-2  | Spring Boot 81,907 stars; Flyway 10,254 stars; PostgreSQL driver 1,751 stars | Boot 4.2.0, 2026-11-19; Flyway 13.14.0, 2026-12-10; driver 42.7.15, 2026-12-14 | Apache-2.0; Apache-2.0; BSD-2-Clause                            | yes: four or five plain tables, written once and never edited                                                      | low: SQL stays valid elsewhere                  |
| OPT-3  | Hibernate 6,493 stars                                                        | pushed 2026-12-15; Boot pins 7.4.15                                            | Apache-2.0                                                      | partly: built around objects that change, and these rows do not                                                    | medium: entities spread through the code        |
| OPT-4  | 9,300 stars                                                                  | 1.6.2, 2026-12-14                                                              | Apache-2.0                                                      | yes: Kotlin's own; not among the versions Spring Boot pins                                                         | medium: its own query language                  |
| OPT-5  | 6,813 stars                                                                  | 3.21.10, 2026-11-17                                                            | Apache-2.0 for the open-source edition, which covers PostgreSQL | yes: types come from the schema, at the price of a generating step in the build                                    | medium: generated code                          |
| OPT-6  | n/a                                                                          | n/a                                                                            | n/a                                                             | yes: can follow whole-number keys as lilcaddie writes them                                                         | none                                            |
| OPT-7  | 23 stars                                                                     | 1.1, 2018-08-18; last pushed 2020-10-13                                        | Apache-2.0                                                      | no: the RFC sorts every key as text, lilcaddie's form puts whole-number keys first. Little used and not maintained | low                                             |
| OPT-8  | 3,433,437 downloads a week; 25,054 stars                                     | 22.3.3, 2026-12-10                                                             | MIT                                                             | yes: the owner's choice; keyboard and screen-reader work largely done                                              | medium: its look and parts run through the page |
| OPT-9  | 6,363,668 downloads a week                                                   | 22.3.3, 2026-12-10                                                             | MIT                                                             | partly: every component written and tested for access by us                                                        | low                                             |

Versions that fit together:

| Part                                               | Version                        | Why this one                                                                                                     |
| -------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Java                                               | 25 (Temurin)                   | Long-term release, to 2033; Spring Boot 4.2 takes 17 to 27. 27 ends in March 2027                                |
| Spring Boot                                        | 4.2.0                          | Current; open-source support to 2027-12-31                                                                       |
| Kotlin                                             | 2.4.21                         | What Spring Boot 4.2.0 pins. 2.5.0 is 13 days old                                                                |
| Gradle                                             | 9.9.x                          | Boot 4.2 takes 8.14 or later and 9.x. 9.9.4 is 5 days old, so inside lilcaddie's seven-day wait until 2026-12-17 |
| Flyway, PostgreSQL driver, Jackson, Testcontainers | 12.11.0, 42.7.14, 3.1.8, 2.0.5 | What Spring Boot 4.2.0 pins, tested together; all older than the wait                                            |
| PostgreSQL server                                  | 18.7                           | 19.0 is a month old; 18 is supported to November 2030                                                            |
| Angular, CLI, Material, CDK                        | 22.3.x                         | Current; supported to June 2028                                                                                  |
| TypeScript                                         | 6.0.x                          | Angular 22 needs 6.0 and below 6.1, which the workspace catalogue already has                                    |
| Vitest                                             | 5.1.x                          | Angular 22's build takes 4 or 5; the catalogue already has 5.1                                                   |

What the pages say that the design has to respect:

- Angular 22 runs on Node `^22.22.3 || ^24.15.0 || >=26`. The repository
  promises 22.18 or newer, its `mise.toml` pins 22.23.5, which fits, and this
  machine's own Node is 24.7.0, which does not.
- Angular escapes interpolated text always, supports Trusted Types, and takes a
  nonce or hashes for a strict content security policy.
- Angular's CLI now tests with Vitest by default.
- Spring Boot's Flyway support needs its own starter and, for PostgreSQL,
  Flyway's PostgreSQL module.
- Spring Boot recommends splitting the jar into layers for a container image.
- Gradle can lock the exact versions of every dependency in a file kept in git.
- Testcontainers needs a Docker that runs Linux containers. Windows containers
  are not supported.

## Recommendation

**OPT-2, OPT-6 and OPT-8**, at the versions above.

- OPT-2, because records are written once and read back: there is little for a
  mapper to do, and SQL that can be read plainly suits a product whose point is
  that its record can be checked. It adds the least beyond Spring itself.
- OPT-6, because RFC 8785 is nearly lilcaddie's form and not quite. Number
  printing is the hard part; the RFC's own samples and records made by
  lilcaddie can both hold it.
- OPT-8, because the owner chose it and it brings accessible tables, dialogs
  and forms.

What would change this: many filters and joins on the pages to come would
favour OPT-5; a trial showing that Kotlin cannot print numbers as JavaScript
does without much code would reopen how numbers are handled.

Not found out: how much any Maven package is downloaded; whether
`JdbcClient`'s class mapping takes Kotlin data classes (the page shows Java
only); how to run Flyway apart from the server as Spring Boot recommends it
(the page read does not say); what Gradle's dependency verification gives (the
page did not yield its text). No measured comparison of OPT-2 to OPT-5 was
found, only opinions.

## Sources

Read on 2026-12-15:

- https://docs.spring.io/spring-boot/system-requirements.html : Boot version, Java and Gradle ranges.
- https://docs.spring.io/spring-boot/reference/features/kotlin.html : Kotlin 2.2 or later and what it needs.
- https://repo1.maven.org/maven2/org/springframework/boot/spring-boot-dependencies/4.2.0/spring-boot-dependencies-4.2.0.pom : the versions Boot pins.
- https://repo1.maven.org/maven2/org/flywaydb/flyway-core/maven-metadata.xml : Flyway's last release; the same file for each other Maven package.
- https://repo1.maven.org/maven2/io/github/erdtman/java-json-canonicalization/maven-metadata.xml : last release of OPT-7.
- https://api.github.com/repos/erdtman/java-json-canonicalization : stars, licence, last push; the same address for each other repository.
- https://docs.spring.io/spring-framework/reference/data-access/jdbc/core.html : what `JdbcClient` is.
- https://docs.spring.io/spring-boot/how-to/data-initialization.html : Flyway's starter and modules.
- https://www.jooq.org/download/ : the open-source edition and its databases.
- https://www.rfc-editor.org/rfc/rfc8785.txt : number form and key order.
- https://registry.npmjs.org/@angular/core and https://registry.npmjs.org/@angular/material : versions, dates, licences, Node range; the same for each other npm package.
- https://api.npmjs.org/downloads/point/last-week/@angular%2Fmaterial : downloads; the same for the CDK.
- https://angular.dev/reference/versions : Node and TypeScript ranges.
- https://angular.dev/guide/testing : Vitest by default.
- https://angular.dev/best-practices/security : escaping, content security policy, Trusted Types.
- https://docs.gradle.org/current/userguide/dependency_locking.html : lock files.
- https://java.testcontainers.org/supported_docker_environment/ : what Testcontainers needs.
- https://docs.spring.io/spring-boot/reference/packaging/container-images/dockerfiles.html : layered images.
- https://endoflife.date/api/spring-boot.json : support dates; the same for Java, PostgreSQL, Angular, Kotlin and Gradle.
- https://services.gradle.org/versions/current : Gradle's current version and date.
