package io.github.willcooley.clubhouse.testing

import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Duration
import java.time.Instant

/**
 * The time the first run a test holds was received: the one run [holdingRun] holds, and the start [minute] counts from
 * for the runs [heldRunIn] holds.
 */
val FIRST_RECEIVED: Instant = Instant.parse("2026-03-01T11:00:00Z")

/**
 * How long after it was received a run a test holds was checked, unless the test says otherwise. It is not a whole
 * minute, so that no run's time of checking is any run's time of receipt, and an answer that gives one time for the
 * other cannot match.
 */
private val CHECKED_AFTER: Duration = Duration.ofSeconds(30)

/**
 * [minutes] after [FIRST_RECEIVED]. The runs a test holds are received a minute apart, so their order is known, unless
 * the test gives two of them the same time.
 */
fun minute(minutes: Int): Instant = FIRST_RECEIVED + Duration.ofMinutes(minutes.toLong())

/** The reasons a project needs attention, in the order a project gives them, each from the latest run of a checkout. */
const val WAITING_FOR_A_PERSON = "a run is waiting for a person"
const val A_RUN_FAILED = "a run failed"
const val COULD_NOT_BE_VERIFIED = "a run could not be verified"

/** A run a test holds, as a list of runs across checkouts gives it. */
class HeldRunRow(
    val checkout: String,
    val repository: String,
    val id: String,
    val receivedAt: Instant,
    val state: String = "completed",
    val mark: String = "verified",
    val loop: String = "ship",
    val checkedAt: Instant = receivedAt + CHECKED_AFTER,
)

/** The run as JSON, with the fields a run has in a checkout's runs list and its checkout and repository besides. */
fun HeldRunRow.asListed(): String =
    """{"checkout":"$checkout","repository":"$repository","id":"$id","loop":"$loop","state":"$state",""" +
        """"mark":"$mark","receivedAt":"${written(receivedAt)}","checkedAt":"${written(checkedAt)}"}"""

/** The runs as a JSON array, in the order given. */
fun listedRuns(runs: List<HeldRunRow>): String = runs.joinToString(",", "[", "]") { it.asListed() }

/** Each text as a JSON string, in a JSON array, in the order given. None holds a character JSON escapes. */
private fun textsAsJson(texts: List<String>): String = texts.joinToString(",", "[", "]") { "\"$it\"" }

/**
 * A project as the list of projects gives it, and as one project is given: its repository names and its people's
 * addresses, its latest runs newest first, and its reasons for attention.
 */
fun projectAsListed(
    id: String,
    name: String,
    repositories: List<String> = emptyList(),
    people: List<String> = emptyList(),
    latestRuns: List<HeldRunRow> = emptyList(),
    attention: List<String> = emptyList(),
): String =
    """{"id":"$id","name":"$name","repositories":${textsAsJson(repositories)},"people":${textsAsJson(people)},""" +
        """"latestRuns":${listedRuns(latestRuns)},"attention":${textsAsJson(attention)}}"""

/**
 * A checkout linked as [id] for [repository], holding no run yet, as linking leaves one.
 *
 * `linkedIn` of StoredRuns does not fit here: it links every checkout for `shop`, and takes the key of a
 * [TestCheckout], which makes a new key pair. The tests that hold runs list checkouts of several repositories, and
 * never sign anything, so this one takes the repository and stores a key written out from the id.
 */
fun checkoutIn(
    database: JdbcClient,
    id: String,
    repository: String,
) {
    database
        .sql("insert into checkouts (id, repository, public_key, stored_bytes) values (:id, :repository, :key, 0)")
        .param("id", id)
        .param("repository", repository)
        .param("key", "public-key-of-$id")
        .update()
}

/**
 * Holds [run] as the latest record of its run gives it, received and checked at its own times, with [digest] as the
 * digest of that record. Unless a record is stored beside it, the digest is only a text written out from the run.
 */
fun heldRunIn(
    database: JdbcClient,
    run: HeldRunRow,
    digest: String = "digest-of-${run.checkout}-${run.id}",
) {
    database
        .sql(
            """
            insert into runs
              (checkout_id, id, loop, state, level, mark, received_at, checked_at, digest, events, events_digest)
            values (:checkout, :id, :loop, :state, 'full', :mark, cast(:received as timestamptz),
              cast(:checked as timestamptz), :digest, 5, 'events')
            """.trimIndent(),
        ).param("checkout", run.checkout)
        .param("id", run.id)
        .param("loop", run.loop)
        .param("state", run.state)
        .param("mark", run.mark)
        .param("received", run.receivedAt.toString())
        .param("checked", run.checkedAt.toString())
        .param("digest", digest)
        .update()
}

/** Holds each of [runs]. */
fun runsIn(
    database: JdbcClient,
    runs: List<HeldRunRow>,
) {
    runs.forEach { heldRunIn(database, it) }
}

/** A project made as storage holds one, with its repositories and its people, for tests that need many. */
fun projectIn(
    database: JdbcClient,
    id: String,
    name: String,
    repositories: List<String> = emptyList(),
    people: List<String> = emptyList(),
) {
    database.sql("insert into projects (id, name) values (:id, :name)").param("id", id).param("name", name).update()
    repositories.forEach {
        database
            .sql("insert into project_repositories (repository, project_id) values (:repository, :project)")
            .param("repository", it)
            .param("project", id)
            .update()
    }
    people.forEach {
        database
            .sql("insert into project_people (project_id, email) values (:project, :email)")
            .param("project", id)
            .param("email", it)
            .update()
    }
}
