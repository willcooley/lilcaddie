package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import java.time.Duration

/**
 * A run that named a ticket when it started: its first record puts it on that ticket, and no later one does. A ticket
 * that is open when its run is put on it is in progress from then on.
 */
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
    fun `adds to the record of use a row naming the ticket's key and the run and no person, and one that the open ticket was changed, when a run is added to the ticket it names`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf(null, "ticket-run-added"), listOf(null, "ticket-changed")), used().map { it.take(2) })
        assertEquals(listOf(listOf(true, true), listOf(true, false)), used().map { row -> listOf("T-1", "r_1").map { it in row[2].orEmpty() } })
        assertEquals("T-1", used()[1][2])
        assertEquals(List(2) { clock.instant() }, usedAt())
    }

    @Test
    fun `moves an open ticket to in progress when the run that names it is put on it, raising its version and saying when it was changed`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()
        val made = clock.instant()
        val linked = linked("shop")
        clock.pass(Duration.ofHours(2))

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf("1", "Fix the door", "", "in progress", null, "2")), ticketsKept())
        val opened = openedTicket("T-1", administrator)
        assertEquals(
            listOf("in progress", "2", written(clock.instant()), written(made)),
            listOf("state", "version", "changedAt", "madeAt").map { opened.required(it).asString() },
        )
        assertEquals(
            ticketList(listOf(listedTicket("T-1", "Fix the door", shop to "Shop", state = "in progress") + ("latestRun" to opened.required("runs")[0]))),
            got("/api/tickets", administrator).second,
        )
    }

    @Test
    fun `refuses with 409 a change of a ticket made from a reading older than the run that moved it to in progress`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        val linked = linked("shop")
        val stale = mapOf("version" to 1, "title" to "Fix the front door", "description" to "", "state" to "open")
        sendRecord(linked, "results", eventsNaming("T-1"))

        // Act
        val answer = posted("/api/tickets/T-1", stale, administrator)

        // Assert
        assertEquals(409 to CHANGED_MEANWHILE_SAID, reasonOf(answer))
        assertEquals(listOf(listOf("1", "Fix the door", "", "in progress", null, "2")), ticketsKept())
    }

    @Test
    fun `leaves a ticket that is in progress or done as it is when the run that names it is put on it, recording only the run`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()
        madeTicket(shop, "Paint the wall", administrator)
        posted("/api/tickets/T-1/state", mapOf("state" to "in progress"), administrator)
        posted("/api/tickets/T-2/state", mapOf("state" to "done"), administrator)
        val changed = clock.instant()
        val linked = linked("shop")
        forgetWhatWasUsed()
        clock.pass(Duration.ofHours(2))

        // Act
        val statuses = listOf("T-1" to "r_1", "T-2" to "r_2").map { (key, run) -> sendRecord(linked, "results", eventsNaming(key, runId = run)).status }

        // Assert
        assertEquals(listOf(200, 200), statuses)
        assertEquals(
            listOf(listOf("1", "Fix the door", "", "in progress", null, "2"), listOf("2", "Paint the wall", "", "done", null, "2")),
            ticketsKept(),
        )
        assertEquals(listOf(listOf("1", linked.id, "r_1"), listOf("2", linked.id, "r_2")), runsKeptOnTickets())
        assertEquals(List(2) { written(changed) }, listOf("T-1", "T-2").map { openedTicket(it, administrator).required("changedAt").stringValue() })
        assertEquals(listOf<String?>("ticket-run-added", "ticket-run-added"), used().map { it[1] })
    }

    @Test
    fun `leaves an open ticket open where the run that names it is not put on it`() {
        // Arrange
        shopWithATicket()
        project("Billing", repositories = listOf("billing"))
        val linked = linked("billing")
        forgetWhatWasUsed()

        // Act
        val answer = sendRecord(linked, "results", eventsNaming("T-1"))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `leaves an open ticket open when a person adds a run to it by hand`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        val linked = linked("shop")
        sendRecord(linked, "results", eventsOfRun())
        forgetWhatWasUsed()

        // Act
        val answer = posted("/api/tickets/T-1/runs", mapOf("checkout" to linked.id, "run" to "r_1"), administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf("1", linked.id, "r_1")), runsKeptOnTickets())
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(listOf<String?>("ticket-run-added"), used().map { it[1] })
    }

    @Test
    fun `gives as what was done to a ticket the run that put itself on it and the change that followed, naming nobody`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        val linked = linked("shop")
        forgetWhatWasUsed()
        sendRecord(linked, "results", eventsNaming("T-1"))

        // Act
        val answer = got("/api/tickets/T-1/activity", administrator)

        // Assert
        val at = written(clock.instant())
        assertEquals(
            200 to
                json(
                    asJson(
                        mapOf(
                            "activity" to
                                listOf(
                                    mapOf("at" to at, "who" to null, "kind" to "ticket-changed", "what" to "T-1"),
                                    mapOf("at" to at, "who" to null, "kind" to "ticket-run-added", "what" to "T-1, run r_1 of checkout ${linked.id}"),
                                ),
                        ),
                    ),
                ),
            answer,
        )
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
        assertEquals(listOf<String?>("ticket-run-added", "ticket-changed"), used().map { it[1] })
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
        assertEquals(listOf<String?>("ticket-run-added", "ticket-changed"), used().map { it[1] })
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
