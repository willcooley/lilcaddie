package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.FIRST_RECEIVED
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.listedRuns
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.projectIn
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.runsIn
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpSession

/**
 * Who may reach tickets on a server with keys and accounts of its own: the reader's key reads and changes nothing,
 * nobody reaches anything, and a person reaches only the tickets of the projects that name them.
 */
class TicketAccessTest : AccountServerTest() {
    /** The run [shopWithATicket] holds on T-1. */
    private val onTheTicket = HeldRunRow("c_shop", "shop", "r_held_1", minute(1), checkedAt = minute(1))

    /** A run of the project Shop that is on no ticket. */
    private val notOnATicket = HeldRunRow("c_shop", "shop", "r_2", minute(2))

    private val asHeld = listOf(listOf("1", "Ticket 1", "", "open", null, "1"))

    /**
     * The project Shop, `p_shop`, which lists `shop` and names Ada, holding T-1, "Ticket 1", with [onTheTicket] on it and
     * [notOnATicket] beside it; and the project Mine, `p_mine`, which names Bob. The record of use is empty.
     */
    private fun shopWithATicket() {
        projectIn(database, "p_shop", "Shop", repositories = listOf("shop"), people = listOf(ADA))
        projectIn(database, "p_mine", "Mine", people = listOf(BOB))
        checkoutIn(database, "c_shop", "shop")
        ticketsIn(database, "p_shop", 1..1)
        runsOnTicketIn(database, ticket = 1, checkout = "c_shop", number = 1)
        runsIn(database, listOf(notOnATicket))
        forgetWhatWasUsed()
    }

    /** Every change of T-1 there is an address for, and the making of a ticket, as [session] asks for them. */
    private fun everyChange(session: MockHttpSession?): List<Int> = everyAnswer(session).map { it.first }

    /** The status and the reason of what [everyChange] asks for, in its order. */
    private fun everyAnswer(session: MockHttpSession?): List<Pair<Int, String?>> =
        listOf(
            "/api/tickets" to mapOf("project" to "p_shop", "title" to "Not to be made", "description" to ""),
            "/api/tickets/T-1" to mapOf("version" to 1, "title" to "Not to be kept", "description" to "", "state" to "done"),
            "/api/tickets/T-1/assignee" to mapOf("email" to ADA),
            "/api/tickets/T-1/deletion" to null,
            "/api/tickets/T-1/runs" to mapOf("checkout" to "c_shop", "run" to "r_2"),
            "/api/tickets/T-1/runs/removal" to mapOf("checkout" to "c_shop", "run" to "r_held_1"),
        ).map { (path, body) -> reasonOf(posted(path, body, session)) }

    @Test
    fun `refuses every request about tickets with 401 where nobody is signed in, changing nothing`() {
        // Arrange
        shopWithATicket()
        val reads = listOf("/api/tickets", "/api/tickets?project=p_shop", "/api/tickets/T-1", "/api/tickets/T-1/runs/addable")

        // Act
        val statuses = reads.map { got(it, null).first } + everyChange(null)

        // Assert
        assertEquals(List(10) { 401 }, statuses)
        assertEquals(asHeld, ticketsKept())
        assertEquals(listOf(listOf("1", "c_shop", "r_held_1")), runsKeptOnTickets())
        assertEquals(listOf(listOf(1L), 0L), listOf(lastNumber(), rowsIn("use_record")))
    }

    @Test
    fun `refuses the reader making a ticket with 403, making nothing`() {
        // Arrange
        shopWithATicket()
        val reader = signedIn(READER)
        forgetWhatWasUsed()

        // Act
        val answer = posted("/api/tickets", mapOf("project" to "p_shop", "title" to "Not to be made", "description" to ""), reader)

        // Assert
        assertEquals(403 to json("""{"reason":"You are signed in, but may not do this."}"""), answer.status to json(answer.contentAsString))
        assertEquals(asHeld, ticketsKept())
        assertEquals(listOf(1L), lastNumber())
        assertEquals(listOf(listOf<String?>("the reader's key", "refused")), used().map { it.take(2) })
    }

    @Test
    fun `refuses the reader changing, assigning or deleting a ticket, or adding a run to one or removing one from it, with 403, changing nothing`() {
        // Arrange
        shopWithATicket()
        val reader = signedIn(READER)
        forgetWhatWasUsed()

        // Act
        val answers = everyAnswer(reader).drop(1)

        // Assert
        assertEquals(List(5) { 403 to NOT_ALLOWED_SAID }, answers)
        assertEquals(asHeld, ticketsKept())
        assertEquals(listOf(listOf("1", "c_shop", "r_held_1")), runsKeptOnTickets())
        // The making of a ticket, asked for with the rest, is the first of six refusals.
        assertEquals(List(6) { listOf<String?>("the reader's key", "refused") }, used().map { it.take(2) })
    }

    @Test
    fun `refuses the reader the runs that can be added to a ticket with 403`() {
        // Arrange
        shopWithATicket()
        val reader = signedIn(READER)

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", reader)

        // Assert
        assertEquals(403 to json("""{"reason":"You are signed in, but may not do this."}"""), answer)
        assertEquals(asHeld, ticketsKept())
    }

    @Test
    fun `lists for the reader the tickets of every project, the newest key first, each with its project's name`() {
        // Arrange
        shopWithATicket()
        ticketsIn(database, "p_mine", 2..2)
        val reader = signedIn(READER)

        // Act
        val answer = got("/api/tickets", reader)

        // Assert
        assertEquals(
            200 to ticketList(listOf(listedTicket("T-2", "Ticket 2", "p_mine" to "Mine"), listedTicket("T-1", "Ticket 1", "p_shop" to "Shop"))),
            answer,
        )
    }

    @Test
    fun `opens a ticket for the reader, with the runs on it`() {
        // Arrange
        shopWithATicket()
        val reader = signedIn(READER)

        // Act
        val answer = got("/api/tickets/T-1", reader)

        // Assert
        assertEquals(
            200 to
                openedTicketOf(
                    listedTicket("T-1", "Ticket 1", "p_shop" to "Shop"),
                    description = "",
                    madeBy = "admin@example.com",
                    madeAt = FIRST_RECEIVED,
                    runs = listOf(onTheTicket),
                ),
            answer,
        )
    }

    @Test
    fun `refuses with 404 a person changing or assigning a ticket of a project that does not name them, or adding a run to it or removing one from it, changing nothing`() {
        // Arrange
        shopWithATicket()
        account("Bob Example", BOB)
        val bob = signedInWith(BOB)
        forgetWhatWasUsed()

        // Act
        val answers = everyAnswer(bob).filterIndexed { index, _ -> index in listOf(1, 2, 4, 5) }

        // Assert
        assertEquals(List(4) { 404 to NO_TICKET_HELD }, answers)
        assertEquals(asHeld, ticketsKept())
        assertEquals(listOf(listOf("1", "c_shop", "r_held_1")), runsKeptOnTickets())
        // Making a ticket in a project that does not name him is refused as for no such project, and deleting one is
        // refused to anybody who is no administrator: of the six only that one is recorded, as every such refusal is.
        assertEquals(listOf(listOf<String?>(BOB, "refused")), used().map { it.take(2) })
    }

    @Test
    fun `refuses with 404 a person removing a run from a ticket of a project that does not name them, though a project that names them holds a ticket, changing nothing`() {
        // Arrange
        shopWithATicket()
        // The project Mine, which names Bob, holds a ticket of its own, T-2.
        ticketsIn(database, "p_mine", 2..2)
        account("Bob Example", BOB)
        val bob = signedInWith(BOB)
        forgetWhatWasUsed()

        // Act
        val answer = posted("/api/tickets/T-1/runs/removal", mapOf("checkout" to "c_shop", "run" to "r_held_1"), bob)

        // Assert
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(404 to NO_TICKET_HELD, reasonOf(answer))
        assertEquals(listOf(listOf("1", "c_shop", "r_held_1")), runsKeptOnTickets())
    }

    @Test
    fun `answers a person with 404 for a ticket of a project that does not name them as for one that does not exist, at each of its addresses`() {
        // Arrange
        shopWithATicket()
        account("Bob Example", BOB)
        val bob = signedInWith(BOB)
        val addresses = listOf("", "/runs/addable")
        val missing = addresses.map { got("/api/tickets/T-999$it", bob) }

        // Act
        val answers = addresses.map { got("/api/tickets/T-1$it", bob) }

        // Assert
        assertEquals(List(2) { refusedWith(404, NO_TICKET_HELD) }, answers)
        assertEquals(missing, answers)
        assertEquals(asHeld, ticketsKept())
    }

    @Test
    fun `lets a person with an account whom the project names change and assign its ticket and add a run to it and remove one`() {
        // Arrange
        shopWithATicket()
        account("Ada Example", ADA)
        val ada = signedInWith(ADA)
        forgetWhatWasUsed()

        // Act
        val statuses = everyChange(ada).filterIndexed { index, _ -> index != 3 }

        // Assert
        assertEquals(listOf(200, 204, 204, 204, 204), statuses)
        assertEquals(
            listOf(listOf("1", "Not to be kept", "", "done", ADA, "2"), listOf("2", "Not to be made", "", "open", null, "1")),
            ticketsKept(),
        )
        assertEquals(listOf(listOf("1", "c_shop", "r_2")), runsKeptOnTickets())
        assertEquals(json("""{"runs":${listedRuns(listOf(onTheTicket))}}"""), got("/api/tickets/T-1/runs/addable", ada).second)
    }

    @Test
    fun `names the administrator's key as who made a ticket, in the ticket and in the record of use`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()

        // Act
        val answer = posted("/api/tickets", mapOf("project" to "p_shop", "title" to "Fix the door", "description" to ""), administrator)

        // Assert
        assertEquals(200 to json("""{"key":"T-2"}"""), answer.status to json(answer.contentAsString))
        assertEquals("the administrator's key", openedTicket("T-2", administrator).required("madeBy").stringValue())
        assertEquals(listOf(listOf<String?>("the administrator's key", "ticket-made")), used().map { it.take(2) })
        assertEquals(listOf(true), used().map { "T-2" in it[2].orEmpty() })
    }
}
