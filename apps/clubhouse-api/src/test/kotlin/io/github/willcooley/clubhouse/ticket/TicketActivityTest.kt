package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.FIRST_RECEIVED
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.runsIn
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import java.time.Duration
import java.time.Instant

/** What was done to a ticket, as the record of use holds it and the ticket's own address for it gives it. */
class TicketActivityTest : CompanyServerTest() {
    /** The project Shop, which lists `shop` and names Ada, with the run `r_7` of its checkout `c_shop`. */
    private fun shopWithARun(): String {
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        checkoutIn(database, "c_shop", "shop")
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_7", minute(1))))
        return shop
    }

    /** One row of an activity. */
    private fun row(
        at: Instant,
        who: String?,
        kind: String,
        what: String,
    ): Map<String, Any?> = mapOf("at" to written(at), "who" to who, "kind" to kind, "what" to what)

    private fun activity(vararg rows: Map<String, Any?>): JsonNode = json(asJson(mapOf("activity" to rows.toList())))

    /** Adds to the record of use [number] rows of [kind] that say [what], by Ada, a minute apart from a minute after [FIRST_RECEIVED] on. */
    private fun usedIn(
        kind: String,
        what: String,
        number: Int = 1,
    ) {
        database
            .sql(
                """
                insert into use_record (happened_at, who, kind, what)
                select cast(:at as timestamptz) + n * interval '1 minute', :who, :kind, :what from generate_series(1, :number) n
                """.trimIndent(),
            ).param("at", FIRST_RECEIVED.toString())
            .param("who", ADA)
            .param("kind", kind)
            .param("what", what)
            .param("number", number)
            .update()
    }

    @Test
    fun `gives what was done to a ticket, the newest first, with when, who, which kind, and what the record says`() {
        // Arrange
        val shop = shopWithARun()
        val administrator = administrator()
        val ada = signedInAs(ADA)
        forgetWhatWasUsed()
        val run = mapOf("checkout" to "c_shop", "run" to "r_7")
        val done =
            listOf(
                "/api/tickets" to mapOf("project" to shop, "title" to "Fix the door", "description" to ""),
                "/api/tickets/T-1" to mapOf("version" to 1, "title" to "Fix the front door", "description" to "", "state" to "open"),
                "/api/tickets/T-1/assignee" to mapOf("email" to ADA),
                "/api/tickets/T-1/runs" to run,
                "/api/tickets/T-1/runs/removal" to run,
                "/api/tickets/T-1/state" to mapOf("state" to "done"),
            )
        val start = clock.instant()
        val statuses =
            done.mapIndexed { index, (path, body) ->
                clock.pass(Duration.ofMinutes(1))
                posted(path, body, if (index % 2 == 0) administrator else ada).status
            }

        // Act
        val answer = got("/api/tickets/T-1/activity", ada)

        // Assert
        val at = { minutes: Long -> start + Duration.ofMinutes(minutes) }
        assertEquals(listOf(200, 204, 204, 204, 204, 204), statuses)
        assertEquals(
            200 to
                activity(
                    row(at(6), ADA, "ticket-changed", "T-1"),
                    row(at(5), AN_ADMINISTRATOR, "ticket-run-removed", "T-1, run r_7 of checkout c_shop"),
                    row(at(4), ADA, "ticket-run-added", "T-1, run r_7 of checkout c_shop"),
                    row(at(3), AN_ADMINISTRATOR, "ticket-assigned", "T-1"),
                    row(at(2), ADA, "ticket-changed", "T-1"),
                    row(at(1), AN_ADMINISTRATOR, "ticket-made", "T-1"),
                ),
            answer,
        )
    }

    @Test
    fun `gives no activity for a ticket nothing is recorded of`() {
        // Arrange
        val shop = project("Shop")
        ticketsIn(database, shop, 1..1)
        val administrator = administrator()
        forgetWhatWasUsed()

        // Act
        val answer = got("/api/tickets/T-1/activity", administrator)

        // Assert
        assertEquals(200 to activity(), answer)
    }

    @Test
    fun `gives a ticket nothing of what was done to a ticket whose key begins with its own`() {
        // Arrange
        val shop = shopWithARun()
        ticketsIn(database, shop, 1..12)
        val administrator = administrator()
        forgetWhatWasUsed()
        val run = mapOf("checkout" to "c_shop", "run" to "r_7")
        val statuses =
            listOf(
                "/api/tickets/T-12/state" to mapOf("state" to "done"),
                "/api/tickets/T-12/runs" to run,
                "/api/tickets/T-1/runs" to run,
                "/api/tickets/T-11/assignee" to mapOf("email" to ADA),
            ).map { (path, body) -> posted(path, body, administrator).status }

        // Act
        val activities = listOf("T-1", "T-12", "T-11", "T-2").map { activityOf(it, administrator) }

        // Assert
        assertEquals(listOf(204, 204, 204, 204), statuses)
        assertEquals(
            listOf(
                listOf(listOf("ticket-run-added", "T-1, run r_7 of checkout c_shop")),
                listOf(listOf("ticket-run-added", "T-12, run r_7 of checkout c_shop"), listOf("ticket-changed", "T-12")),
                listOf(listOf("ticket-assigned", "T-11")),
                emptyList(),
            ),
            activities,
        )
    }

    @Test
    fun `gives a ticket only the rows that say its key and nothing more, or its key, a comma and a space and more`() {
        // Arrange
        val shop = project("Shop")
        ticketsIn(database, shop, 1..1)
        val administrator = administrator()
        forgetWhatWasUsed()
        val said = listOf("T-1", "T-1, run r_1 of checkout c_1", "T-1,run r_1", "T-1 ", "T-10", "T-1x", "t-1", " T-1", "See T-1", "T-")
        said.forEach { usedIn("ticket-changed", it) }

        // Act
        val activity = activityOf("T-1", administrator)

        // Assert
        assertEquals(10L, rowsIn("use_record"))
        assertEquals(listOf(listOf("ticket-changed", "T-1, run r_1 of checkout c_1"), listOf("ticket-changed", "T-1")), activity)
    }

    @Test
    fun `gives a ticket no row of the record of use that is of another kind than what is done to tickets that are held`() {
        // Arrange
        val shop = project("Shop")
        ticketsIn(database, shop, 1..1)
        val administrator = administrator()
        forgetWhatWasUsed()
        val kinds =
            listOf("ticket-made", "refused", "ticket-changed", "ticket-deleted", "ticket-assigned", "signed-in", "ticket-run-added", "ticket-run-removed")
        kinds.forEach { usedIn(it, "T-1") }

        // Act
        val activity = activityOf("T-1", administrator)

        // Assert
        assertEquals(8L, rowsIn("use_record"))
        assertEquals(
            listOf("ticket-run-removed", "ticket-run-added", "ticket-assigned", "ticket-changed", "ticket-made").map { listOf(it, "T-1") },
            activity,
        )
    }

    @Test
    fun `gives the 100 newest of the 101 rows about a ticket, the newest first`() {
        // Arrange
        val shop = project("Shop")
        ticketsIn(database, shop, 1..1)
        val administrator = administrator()
        forgetWhatWasUsed()
        usedIn("ticket-changed", "T-1", number = 101)

        // Act
        val answer = got("/api/tickets/T-1/activity", administrator)

        // Assert
        val times = answer.second.required("activity").toList().map { it.required("at").stringValue() }
        assertEquals(200, answer.first)
        assertEquals((101 downTo 2).map { written(minute(it)) }, times)
    }

    @Test
    fun `gives all 100 rows about a ticket that has exactly 100`() {
        // Arrange
        val shop = project("Shop")
        ticketsIn(database, shop, 1..1)
        val administrator = administrator()
        forgetWhatWasUsed()
        usedIn("ticket-changed", "T-1", number = 100)

        // Act
        val activity = activityOf("T-1", administrator)

        // Assert
        assertEquals(100, activity.size)
    }

    @Test
    fun `answers 404 for the activity of a ticket that does not exist, though rows say its key, and of a key of another form`() {
        // Arrange
        val shop = project("Shop")
        ticketsIn(database, shop, 1..1)
        val administrator = administrator()
        usedIn("ticket-deleted", "T-2")
        usedIn("ticket-changed", "T-2")
        val keys = listOf("T-2", "T-01", "t-1", "1", "T-1x")

        // Act
        val answers = keys.map { got("/api/tickets/$it/activity", administrator) }

        // Assert
        assertEquals(List(5) { refusedWith(404, NO_TICKET_HELD) }, answers)
    }

    @Test
    fun `answers a person with 404 for the activity of a ticket of a project that does not name them, saying nothing of it`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        project("Mine", people = listOf(BOB))
        madeTicket(shop, "Fix the door", administrator())
        val bob = signedInAs(BOB)
        val missing = got("/api/tickets/T-999/activity", bob)

        // Act
        val answer = got("/api/tickets/T-1/activity", bob)

        // Assert
        assertEquals(refusedWith(404, NO_TICKET_HELD), answer)
        assertEquals(missing, answer)
        assertEquals(listOf(listOf("ticket-made", "T-1")), activityOf("T-1", signedInAs(ADA)))
    }

    @Test
    fun `records nothing for reading what was done to a ticket`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        madeTicket(shop, "Fix the door", administrator())
        val ada = signedInAs(ADA)
        forgetWhatWasUsed()

        // Act
        val answer = got("/api/tickets/T-1/activity", ada)

        // Assert
        assertEquals(200 to activity(), answer)
        assertEquals(0L, rowsIn("use_record"))
    }
}
