package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.FIRST_RECEIVED
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.asListed
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.listedRuns
import io.github.willcooley.clubhouse.testing.written
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Instant

/** The largest body, in bytes, that makes or changes a ticket: 64 KiB. */
const val LARGEST_TICKET_BODY = 65_536

private val mapper = JsonMapper.builder().build()

/** [fields] as a JSON object, each text escaped as JSON escapes it: a line break as `\n`, a control character as `\u…`. */
fun asJson(fields: Map<String, Any?>): String = mapper.writeValueAsString(fields)

/** [fields] as a JSON object of exactly [size] bytes: spaces, which mean nothing in JSON, stand before its last brace. */
fun asJsonOf(
    size: Int,
    fields: Map<String, Any?>,
): String {
    val written = asJson(fields)
    val padded = written.dropLast(1) + " ".repeat(size - written.toByteArray().size) + "}"
    check(padded.toByteArray().size == size) { "The padding made ${padded.toByteArray().size} bytes, not $size." }
    return padded
}

/** Sends [body] as JSON, as it is written, with the page's token. */
fun ServerTest.postedText(
    path: String,
    body: String,
    session: MockHttpSession?,
): MockHttpServletResponse = call(post(path).contentType(MediaType.APPLICATION_JSON).content(body), session)

/** Sends [body], which is JSON, as plain text, with the page's token. */
fun ServerTest.postedAsPlainText(
    path: String,
    body: String,
    session: MockHttpSession?,
): MockHttpServletResponse = call(post(path).contentType(MediaType.TEXT_PLAIN).content(body), session)

/** Sends [fields] as a JSON object, or no body where they are null, with the page's token. */
fun ServerTest.posted(
    path: String,
    fields: Map<String, Any?>?,
    session: MockHttpSession?,
): MockHttpServletResponse = if (fields == null) call(post(path), session) else postedText(path, asJson(fields), session)

/** The key of a ticket [session] makes in [project]. */
fun ServerTest.madeTicket(
    project: String,
    title: String,
    session: MockHttpSession,
    description: String = "",
): String {
    val answer = posted("/api/tickets", mapOf("project" to project, "title" to title, "description" to description), session)
    check(answer.status == 200) { "Making the ticket $title answered ${answer.status}: ${answer.contentAsString}" }
    return ServerTest.json(answer.contentAsString).required("key").stringValue()
}

/** What the server answers [session] at [path]: its status and its body as JSON. */
fun ServerTest.got(
    path: String,
    session: MockHttpSession?,
): Pair<Int, JsonNode> {
    val answer = call(get(path), session)
    return answer.status to ServerTest.json(answer.contentAsString.ifEmpty { "null" })
}

/** What [got] gives where the server refuses with [status] and says [reason], and nothing else. */
fun refusedWith(
    status: Int,
    reason: String,
): Pair<Int, JsonNode> = status to ServerTest.json(asJson(mapOf("reason" to reason)))

/** The ticket under [key] as the server gives it to [session]. */
fun ServerTest.openedTicket(
    key: String,
    session: MockHttpSession,
): JsonNode = got("/api/tickets/$key", session).second

/** How many rows [table] holds. */
fun ServerTest.rowsIn(table: String): Long = database.sql("select count(*) from $table").query(Long::class.java).single()

/** Every ticket the storage holds, lowest number first: its number, title, description, state, assignee and version. */
fun ServerTest.ticketsKept(): List<List<String?>> =
    database
        .sql("select number::text, title, description, state, assignee, version::text from tickets order by number")
        .query { row, _ -> (1..6).map(row::getString) }
        .list()

/** Every run on a ticket as the storage holds it: the ticket's number, the checkout and the run, in that order. */
fun ServerTest.runsKeptOnTickets(): List<List<String?>> =
    database
        .sql("select ticket_number::text, checkout_id, run_id from ticket_runs order by ticket_number, checkout_id, run_id")
        .query { row, _ -> (1..3).map(row::getString) }
        .list()

/** The number of the ticket made last, as the storage counts it; nothing where no ticket was ever made. */
fun ServerTest.lastNumber(): List<Long> = database.sql("select last from ticket_counter").query { row, _ -> row.getLong(1) }.list()

/** The record of use, oldest first: who, kind and what of each row. */
fun ServerTest.used(): List<List<String?>> =
    database.sql("select who, kind, what from use_record order by id").query { row, _ -> (1..3).map(row::getString) }.list()

/** What the server gives [session] as the activity of the ticket under [key]: the kind and what of each row, in its order. */
fun ServerTest.activityOf(
    key: String,
    session: MockHttpSession,
): List<List<String?>> =
    got("/api/tickets/$key/activity", session).second.required("activity").toList().map { row ->
        listOf(row.required("kind").stringValue(), row.required("what").stringValue())
    }

/** When each row of the record of use happened, oldest first. */
fun ServerTest.usedAt(): List<Instant> =
    database.sql("select happened_at from use_record order by id").query { row, _ -> row.getTimestamp(1).toInstant() }.list()

fun ServerTest.forgetWhatWasUsed() {
    database.sql("delete from use_record").update()
}

// What the server says where it refuses, as the page shows it to a person: each sentence whole.

const val NO_TICKET_HELD = "No ticket is held under this key."

const val NO_PROJECT_HELD = "No project is held under this id."

const val TOO_MANY_TICKETS_SAID = "A project holds at most 5,000 tickets, and this one does. No ticket was made."

const val CHANGED_MEANWHILE_SAID =
    "This ticket was changed after you read it. Nothing was changed: read it again, and make your change to what it says now."

const val NOT_IN_THE_PROJECT_SAID = "This ticket's project does not name this person. Nothing was changed: add them to the project first."

const val NO_RUN_HELD = "No run of this ticket's project is held under this checkout and id. Nothing was changed."

const val RUN_ON_THE_TICKET_SAID = "This run is on this ticket already. Nothing was changed."

const val TOO_MANY_RUNS_SAID = "A ticket has at most 200 runs, and this one does. Nothing was changed: remove a run first."

const val TICKET_BODY_TOO_LONG_SAID = "Send at most 65536 bytes."

const val NO_SUCH_PAGE_SAID = "\"after\" is not what an earlier page gave as \"next\"."

const val NOT_ALLOWED_SAID = "You are signed in, but may not do this."

private const val WHAT_A_TICKET_SAYS =
    "\"title\" is a text of 1 to 200 characters, none of them a line break or another character a reader would not see, " +
        "and whose \"description\" is a text of at most 10000 characters, none of them a control character other than " +
        "a line break or a tab, a carriage return being part of a line break only directly before a line feed, and none of them " +
        "half a surrogate pair"

const val NO_NEW_TICKET_SAID =
    "Send a JSON object of at most 65536 bytes whose \"project\" is the id of a project, whose $WHAT_A_TICKET_SAYS. No ticket was made."

const val NO_CHANGE_SAID =
    "Send a JSON object of at most 65536 bytes whose \"version\" is the whole number the ticket gave as its version, whose " +
        "\"state\" is one of \"open\", \"in progress\", \"done\", whose $WHAT_A_TICKET_SAYS. Nothing was changed."

const val NO_STATE_SAID =
    "Send a JSON object of at most 8192 bytes whose \"state\" is one of \"open\", \"in progress\", \"done\". Nothing was changed."

const val NO_SUCH_STATE_SAID = "\"state\" is none of \"open\", \"in progress\", \"done\"."

const val SEARCH_TOO_LONG_SAID = "\"q\" is longer than 200 characters."

const val NO_ASSIGNEE_SAID =
    "Send a JSON object of at most 8192 bytes whose \"email\" is null, for nobody, or an email address of at most 254 " +
        "characters: text, one @, text, with no space in it. Nothing was changed."

const val NO_RUN_NAMED_SAID =
    "Send a JSON object of at most 8192 bytes whose \"checkout\" is the id of a checkout and whose \"run\" is the id of a run of it. " +
        "Nothing was changed."

/**
 * A ticket as a list of tickets gives it: last changed at [changedAt], which is now unless the test says otherwise,
 * and with [latestRun] as the run on it that was received most recently, or none.
 */
fun ServerTest.listedTicket(
    key: String,
    title: String,
    project: Pair<String, String>,
    state: String = "open",
    assignee: String? = null,
    assigneeInProject: Boolean = false,
    changedAt: Instant = clock.instant(),
    latestRun: HeldRunRow? = null,
): Map<String, Any?> =
    mapOf(
        "key" to key,
        "title" to title,
        "state" to state,
        "assignee" to assignee,
        "assigneeInProject" to assigneeInProject,
        "project" to mapOf("id" to project.first, "name" to project.second),
        "changedAt" to written(changedAt),
        "latestRun" to latestRun?.let { ServerTest.json(it.asListed()) },
    )

/** A list of tickets holding [tickets] in the order given, with [next] as where the next page starts. */
fun ticketList(
    tickets: List<Map<String, Any?>>,
    next: String? = null,
): JsonNode = ServerTest.json(asJson(mapOf("tickets" to tickets, "next" to next)))

/**
 * A ticket as its own address gives it: [listed] and what only that address gives, with [runs] on it, the first of
 * which is its latest run. It was last changed at [changedAt], whatever [listed] says of that.
 */
fun openedTicketOf(
    listed: Map<String, Any?>,
    description: String,
    madeBy: String,
    madeAt: Instant,
    changedAt: Instant = madeAt,
    version: Int = 1,
    runs: List<HeldRunRow> = emptyList(),
): JsonNode {
    val own =
        mapOf("description" to description, "madeBy" to madeBy, "madeAt" to written(madeAt), "changedAt" to written(changedAt), "version" to version)
    val latestRun = runs.firstOrNull()?.let { ServerTest.json(it.asListed()) }
    return ServerTest.json(asJson(listed + own + ("latestRun" to latestRun) + ("runs" to ServerTest.json(listedRuns(runs)))))
}

/**
 * Holds the tickets numbered [numbers] in [project], each "Ticket" and its number, open, with no assignee, made by
 * `admin@example.com` at [FIRST_RECEIVED], and counts [last] as the number of the ticket made last.
 */
fun ticketsIn(
    database: JdbcClient,
    project: String,
    numbers: IntRange,
    last: Int = numbers.last,
) {
    database
        .sql(
            """
            insert into tickets (number, project_id, title, description, state, assignee, version, made_by, made_at, changed_at)
            select n, :project, 'Ticket ' || n, '', 'open', null, 1, 'admin@example.com', cast(:at as timestamptz), cast(:at as timestamptz)
            from generate_series(:first, :last) n
            """.trimIndent(),
        ).param("project", project)
        .param("at", FIRST_RECEIVED.toString())
        .param("first", numbers.first)
        .param("last", numbers.last)
        .update()
    database
        .sql("insert into ticket_counter (id, last) values (1, :last) on conflict (id) do update set last = excluded.last")
        .param("last", last)
        .update()
}

/**
 * Holds [number] runs of [checkout], `r_held_1` and on, each received a minute after the one before from
 * [FIRST_RECEIVED] on, and each on the ticket numbered [ticket].
 */
fun runsOnTicketIn(
    database: JdbcClient,
    ticket: Int,
    checkout: String,
    number: Int,
) {
    database
        .sql(
            """
            insert into runs
              (checkout_id, id, loop, state, level, mark, received_at, checked_at, digest, events, events_digest)
            select :checkout, 'r_held_' || n, 'ship', 'completed', 'full', 'verified',
              cast(:at as timestamptz) + n * interval '1 minute', cast(:at as timestamptz) + n * interval '1 minute',
              'digest-of-held-' || n, 5, 'events'
            from generate_series(1, :number) n
            """.trimIndent(),
        ).param("checkout", checkout)
        .param("at", FIRST_RECEIVED.toString())
        .param("number", number)
        .update()
    database
        .sql(
            """
            insert into ticket_runs (ticket_number, checkout_id, run_id, added_at)
            select :ticket, :checkout, 'r_held_' || n, cast(:at as timestamptz)
            from generate_series(1, :number) n
            """.trimIndent(),
        ).param("ticket", ticket)
        .param("checkout", checkout)
        .param("at", FIRST_RECEIVED.toString())
        .param("number", number)
        .update()
}

/** The events of a run whose start names [ticket], as `lilcaddie start --ticket` writes it into `run.started`. */
fun eventsNaming(
    ticket: Any?,
    runId: String = "r_1",
): List<MadeEvent> = eventsOfRun(runId).map { if (it.kind == "run.started") it.copy(payload = it.payload + ("ticket" to ticket)) else it }
