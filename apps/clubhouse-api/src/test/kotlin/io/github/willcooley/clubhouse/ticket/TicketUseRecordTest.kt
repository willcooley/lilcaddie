package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.runsIn
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Duration

/** What the record of use gains from tickets: who made, changed, assigned or deleted which, and who added or removed which run. */
class TicketUseRecordTest : CompanyServerTest() {
    /** The project Shop, which lists `shop` and names Ada, with the run `r_7` of its checkout `c_shop`. */
    private fun shopWithARun(): String {
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        checkoutIn(database, "c_shop", "shop")
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_7", minute(1))))
        return shop
    }

    @Test
    fun `records who made a ticket, by its key, and when`() {
        // Arrange
        val shop = shopWithARun()
        val ada = signedInAs(ADA)
        forgetWhatWasUsed()
        clock.pass(Duration.ofHours(1))

        // Act
        val answer = posted("/api/tickets", mapOf("project" to shop, "title" to "Fix the door", "description" to ""), ada)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf<String?>(ADA, "ticket-made")), used().map { it.take(2) })
        assertEquals(listOf(true), used().map { "T-1" in it[2].orEmpty() })
        assertEquals(listOf(clock.instant()), usedAt())
    }

    @Test
    fun `records who changed, assigned and deleted a ticket, by its key, and when`() {
        // Arrange
        val shop = shopWithARun()
        val administrator = administrator()
        val ada = signedInAs(ADA)
        madeTicket(shop, "Fix the door", administrator)
        madeTicket(shop, "Paint the wall", administrator)
        forgetWhatWasUsed()
        clock.pass(Duration.ofHours(1))

        // Act
        val answers =
            listOf(
                posted("/api/tickets/T-2", mapOf("version" to 1, "title" to "Paint the wall", "description" to "", "state" to "done"), ada),
                posted("/api/tickets/T-2/assignee", mapOf("email" to ADA), ada),
                posted("/api/tickets/T-2/assignee", mapOf("email" to null), administrator),
                posted("/api/tickets/T-2/deletion", null, administrator),
            )

        // Assert
        assertEquals(listOf(204, 204, 204, 204), answers.map { it.status })
        assertEquals(
            listOf(
                listOf<String?>(ADA, "ticket-changed"),
                listOf<String?>(ADA, "ticket-assigned"),
                listOf<String?>(AN_ADMINISTRATOR, "ticket-assigned"),
                listOf<String?>(AN_ADMINISTRATOR, "ticket-deleted"),
            ),
            used().map { it.take(2) },
        )
        assertEquals(List(4) { true }, used().map { "T-2" in it[2].orEmpty() })
        assertEquals(List(4) { clock.instant() }, usedAt())
    }

    @Test
    fun `records who added a run to a ticket and who removed it, by the ticket's key and the run, and when`() {
        // Arrange
        val shop = shopWithARun()
        val administrator = administrator()
        val ada = signedInAs(ADA)
        madeTicket(shop, "Fix the door", administrator)
        forgetWhatWasUsed()
        clock.pass(Duration.ofHours(1))

        // Act
        val answers =
            listOf(
                posted("/api/tickets/T-1/runs", mapOf("checkout" to "c_shop", "run" to "r_7"), ada),
                posted("/api/tickets/T-1/runs/removal", mapOf("checkout" to "c_shop", "run" to "r_7"), administrator),
            )

        // Assert
        assertEquals(listOf(204, 204), answers.map { it.status })
        assertEquals(
            listOf(listOf<String?>(ADA, "ticket-run-added"), listOf<String?>(AN_ADMINISTRATOR, "ticket-run-removed")),
            used().map { it.take(2) },
        )
        // Which id is the run's and which the checkout's is part of what is recorded.
        assertEquals(List(2) { listOf(true, true, true) }, used().map { row -> listOf("T-1", "run r_7", "checkout c_shop").map { it in row[2].orEmpty() } })
        assertEquals(List(2) { clock.instant() }, usedAt())
    }

    @Test
    fun `keeps the rows of the record of use that name a ticket once the ticket is deleted`() {
        // Arrange
        val shop = shopWithARun()
        val administrator = administrator()
        forgetWhatWasUsed()
        madeTicket(shop, "Fix the door", administrator)

        // Act
        val answer = posted("/api/tickets/T-1/deletion", null, administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(0L, rowsIn("tickets"))
        assertEquals(
            listOf(listOf<String?>(AN_ADMINISTRATOR, "ticket-made"), listOf<String?>(AN_ADMINISTRATOR, "ticket-deleted")),
            used().map { it.take(2) },
        )
    }

    @Test
    fun `records nothing for a change of a ticket that was refused for what it asked`() {
        // Arrange
        val shop = shopWithARun()
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        forgetWhatWasUsed()
        val refused =
            listOf(
                "/api/tickets/T-1" to mapOf("version" to 1, "title" to "", "description" to "", "state" to "open"),
                "/api/tickets/T-1" to mapOf("version" to 7, "title" to "Fix the door", "description" to "", "state" to "open"),
                "/api/tickets/T-1/assignee" to mapOf("email" to "nobody-here@example.com"),
                "/api/tickets/T-1/runs" to mapOf("checkout" to "c_shop", "run" to "r_none"),
                "/api/tickets/T-9/deletion" to null,
            )

        // Act
        val statuses = refused.map { (path, body) -> posted(path, body, administrator).status }

        // Assert
        assertEquals(listOf(400, 409, 409, 404, 404), statuses)
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
    }
}
