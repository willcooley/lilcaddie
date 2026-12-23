package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse

/** A run that named a ticket when it started: its first record puts it on that ticket, and no later one does. */
class RunsNamingTicketsTest : CompanyServerTest() {
    private fun sendRecord(
        from: Linked,
        level: String,
        events: List<MadeEvent>,
        status: String = "completed",
    ): MockHttpServletResponse = send(from, from.checkout.seal(madeRecord(level, events, status)))

    /** The project Shop, which lists `shop`, holding T-1, "Fix the door"; the record of use empty. */
    private fun shopWithATicket(): String {
        val shop = project("Shop", repositories = listOf("shop"))
        madeTicket(shop, "Fix the door", administrator())
        forgetWhatWasUsed()
        return shop
    }

    private fun runsOnTicket(key: String): List<String> =
        openedTicket(key, administrator()).required("runs").toList().map { "${it.required("checkout").stringValue()}/${it.required("id").stringValue()}" }

    @Test
    fun `keeps a run on the ticket it names when its first record arrives, at the level results`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf("1", linked.id, "r_1")), runsKeptOnTickets())
        assertEquals(listOf("${linked.id}/r_1"), runsOnTicket("T-1"))
    }

    @Test
    fun `keeps a run on the ticket it names when its first record arrives, at the level full`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "full", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf("1", linked.id, "r_1")), runsKeptOnTickets())
        assertEquals(listOf("${linked.id}/r_1"), runsOnTicket("T-1"))
    }

    @Test
    fun `adds one row to the record of use, naming the ticket's key and the run and no person, when a run is added to the ticket it names`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf(null, "ticket-run-added")), used().map { it.take(2) })
        assertEquals(listOf(listOf(true, true)), used().map { row -> listOf("T-1", "r_1").map { it in row[2].orEmpty() } })
        assertEquals(listOf(clock.instant()), usedAt())
    }

    @Test
    fun `keeps the record of a run that names a key no ticket has, and adds the run to no ticket`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-2"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(1L, 1L, 0L, 0L), listOf("runs", "records", "ticket_runs", "use_record").map(::rowsIn))
    }

    @Test
    fun `keeps the record of a run that names a ticket of a project that does not list the checkout's repository, and adds the run to no ticket`() {
        // Arrange
        shopWithATicket()
        project("Billing", repositories = listOf("billing"))
        val linked = linked("billing")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(1L, 1L, 0L, 0L), listOf("runs", "records", "ticket_runs", "use_record").map(::rowsIn))
        assertEquals(emptyList<String>(), runsOnTicket("T-1"))
    }

    @Test
    fun `keeps the record of a run whose start names something that is no key, and adds the run to no ticket`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        forgetWhatWasUsed()
        val named = listOf("T-01", "t-1", "1", 1, mapOf("key" to "T-1"))

        // Act
        val statuses = named.mapIndexed { index, ticket -> sendRecord(linked, "results", eventsNaming(ticket, runId = "r_$index")).status }

        // Assert
        assertEquals(listOf(200, 200, 200, 200, 200), statuses)
        assertEquals(listOf(5L, 5L, 0L, 0L), listOf("runs", "records", "ticket_runs", "use_record").map(::rowsIn))
    }

    @Test
    fun `keeps on the ticket it names the run that is the ticket's 200th`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        runsOnTicketIn(database, ticket = 1, checkout = linked.id, number = 199)
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(200L, 200L), listOf("runs", "ticket_runs").map(::rowsIn))
        assertEquals(listOf<String?>("ticket-run-added"), used().map { it[1] })
    }

    @Test
    fun `keeps the record of a run that names a ticket that has 200 runs, and adds the run to no ticket`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        runsOnTicketIn(database, ticket = 1, checkout = linked.id, number = 200)
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(201L, 1L, 200L, 0L), listOf("runs", "records", "ticket_runs", "use_record").map(::rowsIn))
        assertEquals(0L, database.sql("select count(*) from ticket_runs where run_id = 'r_1'").query(Long::class.java).single())
    }

    @Test
    fun `keeps a run on the ticket it names, though the ticket holds 200 runs of a repository its project lists no longer`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop", "shop-web"))
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        checkoutIn(database, "c_web", "shop-web")
        runsOnTicketIn(database, ticket = 1, checkout = "c_web", number = 200)
        postedText("/api/projects/$shop/repositories/removal", """{"name":"shop-web"}""", administrator)
        val linked = linked("shop")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf<String?>("ticket-run-added"), used().map { it[1] })
        assertEquals(listOf("${linked.id}/r_1"), runsOnTicket("T-1"))
        assertEquals(1L, database.sql("select count(*) from ticket_runs where checkout_id = :checkout").param("checkout", linked.id).query(Long::class.java).single())
    }

    @Test
    fun `adds a run a person removed to no ticket when a later record of it arrives`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val administrator = administrator()
        sendRecord(linked, "results", eventsNaming("T-1").take(3), status = "active")
        val added = runsKeptOnTickets()
        posted("/api/tickets/T-1/runs/removal", mapOf("checkout" to linked.id, "run" to "r_1"), administrator)
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(listOf(listOf("1", linked.id, "r_1")), added)
        assertEquals(200, answer.status)
        assertEquals(listOf<String?>("completed"), database.sql("select state from runs").query(String::class.java).list())
        assertEquals(listOf(0L, 0L), listOf("ticket_runs", "use_record").map(::rowsIn))
    }

    @Test
    fun `keeps a run once on the ticket it names when a later record of it arrives`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        sendRecord(linked, "results", eventsNaming("T-1").take(3), status = "active")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf("1", linked.id, "r_1")), runsKeptOnTickets())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `adds a run to no ticket when a later record of it arrives, though the ticket it names was made since its first`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"))
        val linked = linked("shop")
        val administrator = administrator()
        sendRecord(linked, "results", eventsNaming("T-1").take(3), status = "active")
        madeTicket(shop, "Fix the door", administrator)
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(listOf(0L, 0L), listOf("ticket_runs", "use_record").map(::rowsIn))
    }

    @Test
    fun `adds a run that names no ticket to none`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsOfRun())

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(1L, 0L, 0L), listOf("runs", "ticket_runs", "use_record").map(::rowsIn))
    }
}
