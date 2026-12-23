package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.FIRST_RECEIVED
import io.github.willcooley.clubhouse.testing.said
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import tools.jackson.databind.JsonNode
import java.time.Duration

/** The lists of tickets, and one ticket opened, for an administrator and for a person a project names. */
class TicketReadingTest : CompanyServerTest() {
    /** The mark a page gave for the next one, as it stands in an address; where it gave none, a text that is no mark. */
    private fun nextOf(page: JsonNode): String {
        val next = page.path("next")
        return if (next.isString) next.stringValue() else if (next.isNumber) next.toString() else "no-mark-was-given"
    }

    @Test
    fun `lists for an administrator the tickets of every project, the newest key first, each with its key, title, state, assignee and project's name`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val billing = project("Billing")
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator, description = "Listed without this.")
        madeTicket(billing, "Send the bill", administrator)
        madeTicket(shop, "Paint the wall", administrator)
        posted("/api/tickets/T-1/assignee", mapOf("email" to ADA), administrator)
        posted("/api/tickets/T-2", mapOf("version" to 1, "title" to "Send the bill", "description" to "", "state" to "in progress"), administrator)

        // Act
        val answer = got("/api/tickets", administrator)

        // Assert
        assertEquals(
            200 to
                ticketList(
                    listOf(
                        listedTicket("T-3", "Paint the wall", shop to "Shop"),
                        listedTicket("T-2", "Send the bill", billing to "Billing", state = "in progress"),
                        listedTicket("T-1", "Fix the door", shop to "Shop", assignee = ADA, assigneeInProject = true),
                    ),
                ),
            answer,
        )
    }

    @Test
    fun `lists no ticket where none was made`() {
        // Arrange
        project("Shop")
        val administrator = administrator()
        val held = rowsIn("tickets")

        // Act
        val answer = got("/api/tickets", administrator)

        // Assert
        assertEquals(0L, held)
        assertEquals(200 to ticketList(emptyList()), answer)
    }

    @Test
    fun `lists exactly 100 tickets on one page, with no next page`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        ticketsIn(database, shop, 1..100)

        // Act
        val answer = got("/api/tickets", administrator)

        // Assert
        assertEquals(200 to ticketList((100 downTo 1).map { listedTicket("T-$it", "Ticket $it", shop to "Shop", changedAt = FIRST_RECEIVED) }), answer)
    }

    @Test
    fun `lists 100 of 101 tickets on the first page with a mark for the next, and the oldest on the next page`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        ticketsIn(database, shop, 1..101)
        val first = got("/api/tickets", administrator).second

        // Act
        val second = got("/api/tickets?after=${nextOf(first)}", administrator)

        // Assert
        assertEquals((101 downTo 2).map { "T-$it" }, first.required("tickets").toList().map { it.required("key").stringValue() })
        assertEquals(true, first.required("next").let { it.isString || it.isNumber })
        assertEquals(200 to ticketList(listOf(listedTicket("T-1", "Ticket 1", shop to "Shop", changedAt = FIRST_RECEIVED))), second)
    }

    @Test
    fun `lists for a person who is no administrator only the tickets of the projects that name them`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val billing = project("Billing", people = listOf(BOB))
        val tools = project("Tools", people = listOf(BOB, ADA))
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        madeTicket(billing, "Send the bill", administrator)
        madeTicket(tools, "Sharpen the saw", administrator)
        val ada = signedInAs(ADA)

        // Act
        val answer = got("/api/tickets", ada)

        // Assert
        assertEquals(
            200 to ticketList(listOf(listedTicket("T-3", "Sharpen the saw", tools to "Tools"), listedTicket("T-1", "Fix the door", shop to "Shop"))),
            answer,
        )
    }

    @Test
    fun `lists no ticket for a person no project names`() {
        // Arrange
        val shop = project("Shop", people = listOf(BOB))
        madeTicket(shop, "Fix the door", administrator())
        val ada = signedInAs(ADA)

        // Act
        val answer = got("/api/tickets", ada)

        // Assert
        assertEquals(200 to ticketList(emptyList()), answer)
    }

    @Test
    fun `lists only the tickets of the one project asked for`() {
        // Arrange
        val shop = project("Shop")
        val billing = project("Billing")
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        madeTicket(billing, "Send the bill", administrator)
        madeTicket(shop, "Paint the wall", administrator)

        // Act
        val answer = got("/api/tickets?project=$shop", administrator)

        // Assert
        assertEquals(
            200 to ticketList(listOf(listedTicket("T-3", "Paint the wall", shop to "Shop"), listedTicket("T-1", "Fix the door", shop to "Shop"))),
            answer,
        )
    }

    @Test
    fun `lists 100 of one project's 101 tickets on the first page, and its oldest on the next, leaving out another project's`() {
        // Arrange
        val shop = project("Shop")
        val billing = project("Billing")
        val administrator = administrator()
        ticketsIn(database, billing, 1..1)
        ticketsIn(database, shop, 2..102)
        val first = got("/api/tickets?project=$shop", administrator).second

        // Act
        val second = got("/api/tickets?project=$shop&after=${nextOf(first)}", administrator)

        // Assert
        assertEquals((102 downTo 3).map { "T-$it" }, first.required("tickets").toList().map { it.required("key").stringValue() })
        assertEquals(200 to ticketList(listOf(listedTicket("T-2", "Ticket 2", shop to "Shop", changedAt = FIRST_RECEIVED))), second)
    }

    @Test
    fun `lists for a person a project names that project's tickets where it is the one asked for`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val tools = project("Tools", people = listOf(ADA))
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        madeTicket(tools, "Sharpen the saw", administrator)
        val ada = signedInAs(ADA)

        // Act
        val answer = got("/api/tickets?project=$tools", ada)

        // Assert
        assertEquals(200 to ticketList(listOf(listedTicket("T-2", "Sharpen the saw", tools to "Tools"))), answer)
    }

    @Test
    fun `gives a person nothing of the tickets of a project that does not name them where it is the one asked for`() {
        // Arrange
        val shop = project("Shop", people = listOf(BOB))
        project("Mine", people = listOf(ADA))
        madeTicket(shop, "Fix the door", administrator())
        val ada = signedInAs(ADA)

        // Act
        val answer = got("/api/tickets?project=$shop", ada)

        // Assert
        assertEquals(listOf(false, false, false), listOf("Fix the door", "T-1", "Shop").map { it in answer.second.toString() })
        assertEquals(200 to ticketList(emptyList()), answer)
    }

    @Test
    fun `opens a ticket with its key, title, description, state, assignee, project's name, who made it, when it was made and last changed, and no runs`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val ada = signedInAs(ADA)
        madeTicket(shop, "Fix the door", ada, description = "It sticks.\nOil the hinge.")
        val made = clock.instant()
        clock.pass(Duration.ofHours(2))

        // Act
        val answer = got("/api/tickets/T-1", administrator())

        // Assert
        assertEquals(
            200 to
                openedTicketOf(
                    listedTicket("T-1", "Fix the door", shop to "Shop"),
                    description = "It sticks.\nOil the hinge.",
                    madeBy = ADA,
                    madeAt = made,
                ),
            answer,
        )
    }

    @Test
    fun `opens a ticket for a person its project names as an administrator is given it`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator, description = "It sticks.")
        val made = clock.instant()
        val ada = signedInAs(ADA)

        // Act
        val answer = got("/api/tickets/T-1", ada)

        // Assert
        assertEquals(
            200 to
                openedTicketOf(
                    listedTicket("T-1", "Fix the door", shop to "Shop"),
                    description = "It sticks.",
                    madeBy = AN_ADMINISTRATOR,
                    madeAt = made,
                ),
            answer,
        )
    }

    @Test
    fun `answers a person with 404 for a ticket of a project that does not name them, as for a ticket that does not exist, saying nothing of it`() {
        // Arrange
        val shop = project("Shop", people = listOf(BOB))
        project("Mine", people = listOf(ADA))
        madeTicket(shop, "Fix the door", administrator(), description = "It sticks.")
        val ada = signedInAs(ADA)
        val missing = got("/api/tickets/T-999", ada)

        // Act
        val answer = got("/api/tickets/T-1", ada)

        // Assert
        assertEquals(List(2) { refusedWith(404, NO_TICKET_HELD) }, listOf(missing, answer))
        assertEquals(missing.second, answer.second)
        assertEquals(listOf(false, false, false), listOf("Fix the door", "It sticks.", "Shop").map { it in answer.second.toString() })
    }

    @Test
    fun `answers 404 for a key of another form, though a ticket has its number`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        val keys = listOf("T-01", "t-1", "1", "T-1x", "T-0", "T-99999999999999999999")

        // Act
        val answers = keys.map { got("/api/tickets/$it", administrator) }

        // Assert
        assertEquals(List(6) { refusedWith(404, NO_TICKET_HELD) }, answers)
    }

    @Test
    fun `refuses with 400 a list of tickets asked for after a place no page gave`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        // No number, a number below the first ticket's, and a number written with a leading zero.
        val places = listOf("abc", "0", "01")

        // Act
        val answers = places.map { got("/api/tickets?after=$it", administrator) }

        // Assert
        assertEquals(List(3) { refusedWith(400, NO_SUCH_PAGE_SAID) }, answers)
    }

    @Test
    fun `lists no ticket where the project asked for is a text no project's id can be`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        // The project's id with a line break in it, and with a NUL, which the storage takes in no text.
        val projects = listOf("$shop\n", "$shop\u0000")

        // Act
        val answers = projects.map { said(call(get("/api/tickets").param("project", it), administrator)) }

        // Assert
        assertEquals(listOf(200 to ticketList(emptyList()), 200 to ticketList(emptyList())), answers)
    }
}
