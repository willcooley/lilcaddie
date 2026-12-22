package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.atOnce
import io.github.willcooley.clubhouse.testing.reasonOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import java.time.Duration

/** Changing a ticket's title, description and state. */
class TicketChangesTest : CompanyServerTest() {
    private fun change(
        key: String,
        session: MockHttpSession,
        version: Any? = 1,
        title: Any? = "Fix the door",
        description: Any? = "It sticks.",
        state: Any? = "open",
    ): MockHttpServletResponse =
        posted("/api/tickets/$key", mapOf("version" to version, "title" to title, "description" to description, "state" to state), session)

    /** The project Shop, which names Ada, holding T-1, "Fix the door", described "It sticks.", open; the record of use empty. */
    private fun shopWithATicket(): String {
        val shop = project("Shop", people = listOf(ADA))
        madeTicket(shop, "Fix the door", administrator(), description = "It sticks.")
        forgetWhatWasUsed()
        return shop
    }

    private val asMade = listOf(listOf("1", "Fix the door", "It sticks.", "open", null, "1"))

    @Test
    fun `keeps the new title, description and state an administrator gives a ticket, and when it was changed`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()
        val made = clock.instant()
        clock.pass(Duration.ofHours(3))

        // Act
        val answer = change("T-1", administrator, title = "Fix the front door", description = "It sticks.\nOil both hinges.", state = "in progress")

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(listOf(listOf("1", "Fix the front door", "It sticks.\nOil both hinges.", "in progress", null, "2")), ticketsKept())
        assertEquals(
            openedTicketOf(
                listedTicket("T-1", "Fix the front door", shop to "Shop", state = "in progress"),
                description = "It sticks.\nOil both hinges.",
                madeBy = AN_ADMINISTRATOR,
                madeAt = made,
                changedAt = clock.instant(),
                version = 2,
            ),
            openedTicket("T-1", administrator),
        )
    }

    @Test
    fun `keeps the new title a person the ticket's project names gives it`() {
        // Arrange
        shopWithATicket()
        val ada = signedInAs(ADA)

        // Act
        val answer = change("T-1", ada, title = "Fix the back door")

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf("1", "Fix the back door", "It sticks.", "open", null, "2")), ticketsKept())
    }

    @Test
    fun `keeps the new description an editor gives a ticket, an empty one too`() {
        // Arrange
        shopWithATicket()
        val ada = signedInAs(ADA)

        // Act
        val answer = change("T-1", ada, description = "")

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "2")), ticketsKept())
    }

    @Test
    fun `keeps each of the states in progress, done and open that an editor gives a ticket`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()
        madeTicket(shop, "Paint the wall", administrator)
        madeTicket(shop, "Mow the lawn", administrator)
        posted("/api/tickets/T-3", mapOf("version" to 1, "title" to "Mow the lawn", "description" to "", "state" to "done"), administrator)
        val changes = listOf(Triple("T-1", 1, "in progress"), Triple("T-2", 1, "done"), Triple("T-3", 2, "open"))

        // Act
        val statuses = changes.map { (key, version, state) -> change(key, administrator, version = version, state = state).status }

        // Assert
        assertEquals(listOf(204, 204, 204), statuses)
        assertEquals(listOf<String?>("in progress", "done", "open"), ticketsKept().map { it[3] })
    }

    @Test
    fun `refuses with 400 a change that names a state that is none of the three, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val states = listOf("closed", "Open", "in-progress", "", 7, null)

        // Act
        val answers = states.map { reasonOf(change("T-1", administrator, title = "Another title", state = it)) }

        // Assert
        assertEquals(List(6) { 400 to NO_CHANGE_SAID }, answers)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `keeps a changed title of exactly 200 characters and a changed description of exactly 10,000`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        val title = "t".repeat(200)
        val description = "d".repeat(10_000)

        // Act
        val answer = change("T-1", administrator, title = title, description = description)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf("1", "t".repeat(200), "d".repeat(10_000), "open", null, "2")), ticketsKept())
    }

    @Test
    fun `refuses with 400 a change whose title a new ticket would be refused for, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        // 201 characters, empty, only spaces, a line break, a zero-width space, and no text at all.
        val titles = listOf("t".repeat(201), "", "   ", "Fix\nthe door", "Fix\u200bthe door", 7, null)

        // Act
        val statuses = titles.map { change("T-1", administrator, title = it, state = "done").status }

        // Assert
        assertEquals(listOf(400, 400, 400, 400, 400, 400, 400), statuses)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 400 a change whose description a new ticket would be refused for, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        // 10,001 characters, a NUL, a bell and an escape.
        val descriptions = listOf("d".repeat(10_001), "Open\u0000it", "Open\u0007it", "Open\u001bit")

        // Act
        val statuses = descriptions.map { change("T-1", administrator, description = it, state = "done").status }

        // Assert
        assertEquals(listOf(400, 400, 400, 400), statuses)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 409 a change of a ticket that was changed after the editor read it, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        val ada = signedInAs(ADA)
        change("T-1", administrator, version = 1, title = "Fix the front door")
        forgetWhatWasUsed()

        // Act
        val answer = change("T-1", ada, version = 1, title = "Fix the back door", state = "done")

        // Assert
        assertEquals(409 to CHANGED_MEANWHILE_SAID, reasonOf(answer))
        assertEquals(listOf(listOf("1", "Fix the front door", "It sticks.", "open", null, "2")), ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 409 a change that names a version the ticket has not reached, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()

        // Act
        val answer = change("T-1", administrator, version = 2, title = "Fix the back door")

        // Assert
        assertEquals(409 to CHANGED_MEANWHILE_SAID, reasonOf(answer))
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 400 a change whose version is no whole number, or that gives none, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val text = mapOf("title" to "Another title", "description" to "It sticks.", "state" to "done")
        // The ticket's version as a text, a number that is not whole, one written with a fraction, nothing, and no version at all.
        val bodies = listOf(text + ("version" to "1"), text + ("version" to 1.5), text + ("version" to 1.0), text + ("version" to null), text)

        // Act
        val statuses = bodies.map { posted("/api/tickets/T-1", it, administrator).status }

        // Assert
        assertEquals(listOf(400, 400, 400, 400, 400), statuses)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 400 a change whose version is a whole number past what a version can be, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val text = mapOf("title" to "Another title", "description" to "It sticks.", "state" to "done")
        // One past the highest whole number of 32 bits, and one past twice that, which as 32 bits would read as 1, the ticket's version.
        val bodies = listOf(text + ("version" to 2_147_483_648L), text + ("version" to 4_294_967_297L))

        // Act
        val answers = bodies.map { reasonOf(posted("/api/tickets/T-1", it, administrator)) }

        // Assert
        assertEquals(List(2) { 400 to NO_CHANGE_SAID }, answers)
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(asMade, ticketsKept())
    }

    @Test
    fun `refuses with 400 a change that gives no description as text, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val rest = mapOf("version" to 1, "title" to "Another title", "state" to "done")
        // No description, a number, and nothing.
        val bodies = listOf(rest, rest + ("description" to 7), rest + ("description" to null))

        // Act
        val answers = bodies.map { reasonOf(posted("/api/tickets/T-1", it, administrator)) }

        // Assert
        assertEquals(List(3) { 400 to NO_CHANGE_SAID }, answers)
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(asMade, ticketsKept())
    }

    @Test
    fun `keeps one of two changes made at once to the same version of a ticket, and refuses the other with 409`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        val ada = signedInAs(ADA)
        forgetWhatWasUsed()
        val asked =
            listOf(
                { change("T-1", administrator, version = 1, title = "The administrator's").status },
                { change("T-1", ada, version = 1, title = "Ada's").status },
            )

        // Act
        val statuses = atOnce(asked)

        // Assert
        assertEquals(listOf(204, 409), statuses.sorted())
        val kept = if (statuses[0] == 204) "The administrator's" else "Ada's"
        assertEquals(listOf(listOf("1", kept, "It sticks.", "open", null, "2")), ticketsKept())
        assertEquals(listOf<String?>("ticket-changed"), used().map { it[1] })
    }

    @Test
    fun `changes a ticket from a request of exactly 64 KiB`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        val body = asJsonOf(LARGEST_TICKET_BODY, mapOf("version" to 1, "title" to "Fix the door", "description" to "As large as may be", "state" to "done"))

        // Act
        val answer = postedText("/api/tickets/T-1", body, administrator)

        // Assert
        assertEquals(65_536, body.toByteArray().size)
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf("1", "Fix the door", "As large as may be", "done", null, "2")), ticketsKept())
    }

    @Test
    fun `refuses with 413 a request to change a ticket that is one byte larger than 64 KiB, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val body = asJsonOf(LARGEST_TICKET_BODY + 1, mapOf("version" to 1, "title" to "Fix the door", "description" to "One byte too large", "state" to "done"))

        // Act
        val answer = postedText("/api/tickets/T-1", body, administrator)

        // Assert
        assertEquals(65_537, body.toByteArray().size)
        assertEquals(413 to TICKET_BODY_TOO_LONG_SAID, reasonOf(answer))
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `answers 404 for a change of a ticket that does not exist, or whose key is of another form, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val keys = listOf("T-2", "T-01", "t-1")

        // Act
        val answers = keys.map { reasonOf(change(it, administrator, title = "Another title")) }

        // Assert
        assertEquals(List(3) { 404 to NO_TICKET_HELD }, answers)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }
}
