package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** Deleting a ticket, which is an administrator's alone. */
class TicketDeletionTest : CompanyServerTest() {
    @Test
    fun `lists and opens no longer a ticket an administrator deletes`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        madeTicket(shop, "Paint the wall", administrator)

        // Act
        val answer = posted("/api/tickets/T-1/deletion", null, administrator)

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(200 to ticketList(listOf(listedTicket("T-2", "Paint the wall", shop to "Shop"))), got("/api/tickets", administrator))
        assertEquals(404, got("/api/tickets/T-1", administrator).first)
        assertEquals(listOf(listOf("2", "Paint the wall", "", "open", null, "1")), ticketsKept())
    }

    @Test
    fun `keeps every run that was on a deleted ticket, with its record`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"))
        val administrator = administrator()
        val linked = linked("shop")
        send(linked, linked.checkout.seal(madeRecord("results")))
        madeTicket(shop, "Fix the door", administrator)
        posted("/api/tickets/T-1/runs", mapOf("checkout" to linked.id, "run" to "r_1"), administrator)
        val before = listOf("runs", "records", "ticket_runs").map(::rowsIn)

        // Act
        val answer = posted("/api/tickets/T-1/deletion", null, administrator)

        // Assert
        assertEquals(listOf(1L, 1L, 1L), before)
        assertEquals(204, answer.status)
        assertEquals(listOf(1L, 1L, 0L, 0L), listOf("runs", "records", "ticket_runs", "tickets").map(::rowsIn))
        assertEquals(200, got("/api/checkouts/${linked.id}/runs/r_1", administrator).first)
    }

    @Test
    fun `keeps the runs on another ticket when a ticket is deleted, taking off only the runs that were on the deleted one`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"))
        val administrator = administrator()
        val linked = linked("shop")
        send(linked, linked.checkout.seal(madeRecord("results")))
        listOf("Fix the door", "Paint the wall").forEach { madeTicket(shop, it, administrator) }
        val added = listOf("T-1", "T-2").map { posted("/api/tickets/$it/runs", mapOf("checkout" to linked.id, "run" to "r_1"), administrator).status }

        // Act
        val answer = posted("/api/tickets/T-1/deletion", null, administrator)

        // Assert
        assertEquals(listOf(204, 204), added)
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf("2", "Paint the wall", "", "open", null, "1")), ticketsKept())
        assertEquals(listOf(listOf("2", linked.id, "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `gives the key of a deleted ticket to no later ticket, though it was the newest`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        madeTicket(shop, "Paint the wall", administrator)
        posted("/api/tickets/T-2/deletion", null, administrator)

        // Act
        val answer = posted("/api/tickets", mapOf("project" to shop, "title" to "Mow the lawn", "description" to ""), administrator)

        // Assert
        assertEquals(200 to json("""{"key":"T-3"}"""), answer.status to json(answer.contentAsString))
        assertEquals(listOf("1", "3"), ticketsKept().map { it[0] })
    }

    @Test
    fun `refuses with 403 a person who is no administrator deleting a ticket of a project that names them, deleting nothing`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val ada = signedInAs(ADA)
        madeTicket(shop, "Fix the door", ada)
        forgetWhatWasUsed()

        // Act
        val answer = posted("/api/tickets/T-1/deletion", null, ada)

        // Assert
        assertEquals(403 to json("""{"reason":"You are signed in, but may not do this."}"""), answer.status to json(answer.contentAsString))
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(listOf<String?>("refused"), used().map { it[1] })
    }

    @Test
    fun `answers 404 for deleting a ticket that does not exist, deleting nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        forgetWhatWasUsed()

        // Act
        val answer = posted("/api/tickets/T-2/deletion", null, administrator)

        // Assert
        assertEquals(404 to NO_TICKET_HELD, reasonOf(answer))
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }
}
