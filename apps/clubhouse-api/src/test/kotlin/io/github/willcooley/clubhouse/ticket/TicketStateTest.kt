package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

/** Changing a ticket's state alone, from whatever version it is at. */
class TicketStateTest : CompanyServerTest() {
    private fun setState(
        key: String,
        state: Any?,
        session: MockHttpSession,
    ): MockHttpServletResponse = posted("/api/tickets/$key/state", mapOf("state" to state), session)

    /** The project Shop, which names Ada, holding T-1, "Fix the door", described "It sticks.", open; the record of use empty. */
    private fun shopWithATicket(): String {
        val shop = project("Shop", people = listOf(ADA))
        madeTicket(shop, "Fix the door", administrator(), description = "It sticks.")
        forgetWhatWasUsed()
        return shop
    }

    private val asMade = listOf(listOf("1", "Fix the door", "It sticks.", "open", null, "1"))

    @Test
    fun `keeps the new state an administrator gives a ticket, raising its version and saying when it was changed, and nothing else of it`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()
        val made = clock.instant()
        clock.pass(Duration.ofHours(3))

        // Act
        val answer = setState("T-1", "in progress", administrator)

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(listOf(listOf("1", "Fix the door", "It sticks.", "in progress", null, "2")), ticketsKept())
        assertEquals(
            openedTicketOf(
                listedTicket("T-1", "Fix the door", shop to "Shop", state = "in progress"),
                description = "It sticks.",
                madeBy = AN_ADMINISTRATOR,
                madeAt = made,
                changedAt = clock.instant(),
                version = 2,
            ),
            openedTicket("T-1", administrator),
        )
    }

    @Test
    fun `keeps each of the states a person the ticket's project names gives it one after the other, whatever version it is at`() {
        // Arrange
        shopWithATicket()
        val ada = signedInAs(ADA)
        val states = listOf("done", "open", "in progress", "done")

        // Act
        val kept =
            states.map { state ->
                val status = setState("T-1", state, ada).status
                listOf(status.toString()) + ticketsKept().single().slice(listOf(3, 5))
            }

        // Assert
        assertEquals(
            listOf(listOf("204", "done", "2"), listOf("204", "open", "3"), listOf("204", "in progress", "4"), listOf("204", "done", "5")),
            kept,
        )
    }

    @Test
    fun `refuses with 409 a change of a ticket made from a reading older than a change of its state, keeping the new state`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        val read = openedTicket("T-1", administrator).required("version").intValue()
        val moved = setState("T-1", "done", administrator)
        val stale = mapOf("version" to read, "title" to "Fix the front door", "description" to "It sticks.", "state" to "open")

        // Act
        val answer = posted("/api/tickets/T-1", stale, administrator)

        // Assert
        assertEquals(listOf(1, 204), listOf(read, moved.status))
        assertEquals(409 to CHANGED_MEANWHILE_SAID, reasonOf(answer))
        assertEquals(listOf(listOf("1", "Fix the door", "It sticks.", "done", null, "2")), ticketsKept())
    }

    @Test
    fun `changes and records nothing where a ticket is given the state it is in, and answers 204`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val made = clock.instant()
        clock.pass(Duration.ofHours(1))

        // Act
        val answer = setState("T-1", "open", administrator)

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(asMade, ticketsKept())
        assertEquals(written(made), openedTicket("T-1", administrator).required("changedAt").stringValue())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `records who changed a ticket's state, by its key, and when`() {
        // Arrange
        shopWithATicket()
        val ada = signedInAs(ADA)
        forgetWhatWasUsed()
        clock.pass(Duration.ofHours(1))

        // Act
        val answer = setState("T-1", "done", ada)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf<String?>(ADA, "ticket-changed", "T-1")), used())
        assertEquals(listOf(clock.instant()), usedAt())
    }

    @Test
    fun `refuses with 400 a state that is none of the three, or is no text, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val states = listOf("closed", "Open", "in-progress", "", 7, null, listOf("done"))

        // Act
        val answers = states.map { reasonOf(setState("T-1", it, administrator)) }

        // Assert
        assertEquals(List(7) { 400 to NO_STATE_SAID }, answers)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 400 a body that names no state, is no JSON object, or is longer than 8,192 bytes, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val bodies = listOf("{}", """{"State":"done"}""", """["done"]""", "\"done\"", "not json", "", asJsonOf(8_193, mapOf("state" to "done")))

        // Act
        val answers = bodies.map { reasonOf(postedText("/api/tickets/T-1/state", it, administrator)) }

        // Assert
        assertEquals(List(7) { 400 to NO_STATE_SAID }, answers)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `keeps the state a body of exactly 8,192 bytes gives a ticket`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()

        // Act
        val answer = postedText("/api/tickets/T-1/state", asJsonOf(8_192, mapOf("state" to "done")), administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf("1", "Fix the door", "It sticks.", "done", null, "2")), ticketsKept())
    }

    @Test
    fun `answers 404 for the state of a ticket that does not exist, and of a key of another form, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val keys = listOf("T-2", "T-01", "t-1", "1", "T-1x")

        // Act
        val answers = keys.map { reasonOf(setState(it, "done", administrator)) }

        // Assert
        assertEquals(List(5) { 404 to NO_TICKET_HELD }, answers)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `answers a person with 404 for the state of a ticket of a project that does not name them, whether it would change or not, changing nothing`() {
        // Arrange
        shopWithATicket()
        val bob = signedInAs(BOB)
        forgetWhatWasUsed()

        // Act
        val answers = listOf("done", "open").map { reasonOf(setState("T-1", it, bob)) }

        // Assert
        assertEquals(List(2) { 404 to NO_TICKET_HELD }, answers)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses a change of a ticket's state that comes without the page's token with 401, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()
        val withoutToken = post("/api/tickets/T-1/state").contentType(MediaType.APPLICATION_JSON).content("""{"state":"done"}""").session(administrator)

        // Act
        val answer = mvc.perform(withoutToken).andReturn().response

        // Assert
        assertEquals(401, answer.status)
        assertEquals(asMade, ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }
}
