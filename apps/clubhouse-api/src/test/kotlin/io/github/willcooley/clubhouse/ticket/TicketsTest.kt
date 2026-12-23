package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.reasonOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession

/** Making a ticket, and what it is given when it is made. */
class TicketsTest : CompanyServerTest() {
    private fun make(
        project: String,
        title: Any?,
        session: MockHttpSession,
        description: Any? = "",
    ): MockHttpServletResponse = posted("/api/tickets", mapOf("project" to project, "title" to title, "description" to description), session)

    private fun madeBy(): List<String?> = database.sql("select made_by from tickets order by number").query { row, _ -> row.getString(1) }.list()

    @Test
    fun `keeps a ticket an administrator makes, open, with no assignee, and answers with its key`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()

        // Act
        val answer = make(shop, "Fix the door", administrator)

        // Assert
        assertEquals(200 to json("""{"key":"T-1"}"""), answer.status to json(answer.contentAsString))
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(listOf<String?>(AN_ADMINISTRATOR), madeBy())
    }

    @Test
    fun `keeps a ticket made by a person its project names, and answers with its key`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val ada = signedInAs(ADA)

        // Act
        val answer = make(shop, "Fix the door", ada)

        // Assert
        assertEquals(200 to json("""{"key":"T-1"}"""), answer.status to json(answer.contentAsString))
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(listOf<String?>(ADA), madeBy())
    }

    @Test
    fun `gives the second ticket of the server the key T-2, though it is the first of its project`() {
        // Arrange
        val shop = project("Shop")
        val billing = project("Billing")
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)

        // Act
        val answer = make(billing, "Send the bill", administrator)

        // Assert
        assertEquals(200 to json("""{"key":"T-2"}"""), answer.status to json(answer.contentAsString))
        assertEquals(listOf("1", "2"), ticketsKept().map { it[0] })
        assertEquals(listOf(2L), lastNumber())
    }

    @Test
    fun `keeps a description as it was written, its line breaks, tabs and outer spaces included`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        val description = "  Steps:\n\t1. Open the door\n\n2. Close it\n"

        // Act
        val answer = make(shop, "Fix the door", administrator, description)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf<String?>("  Steps:\n\t1. Open the door\n\n2. Close it\n"), ticketsKept().map { it[2] })
        assertEquals("  Steps:\n\t1. Open the door\n\n2. Close it\n", openedTicket("T-1", administrator).required("description").stringValue())
    }

    @Test
    fun `makes a ticket whose title is exactly 200 characters`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        val title = "t".repeat(200)

        // Act
        val answer = make(shop, title, administrator)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf<String?>("t".repeat(200)), ticketsKept().map { it[1] })
    }

    @Test
    fun `refuses with 400 a ticket whose title is 201 characters, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        val title = "t".repeat(201)

        // Act
        val answer = make(shop, title, administrator)

        // Assert
        assertEquals(400, answer.status)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `refuses with 400 a ticket whose title is empty, only spaces, or holds a line break or a character a reader would not see, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        // The last three hold a line break, a NUL and a zero-width space.
        val titles = listOf("", "   ", "Fix\nthe door", "Fix\u0000the door", "Fix\u200bthe door")

        // Act
        val statuses = titles.map { make(shop, it, administrator).status }

        // Assert
        assertEquals(listOf(400, 400, 400, 400, 400), statuses)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `refuses with 400 a ticket whose title holds a line break, a tab or a separator of lines at one of its ends, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        // A line break before the title, a tab after it, a separator of lines after it, and a separator of paragraphs before it.
        val titles = listOf("\nFix the door", "Fix the door\t", "Fix the door\u2028", "\u2029Fix the door")

        // Act
        val statuses = titles.map { make(shop, it, administrator).status }

        // Assert
        assertEquals(listOf(400, 400, 400, 400), statuses)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `keeps a title without the space separators of any kind around it, and with the one inside it`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        // A narrow no-break space and a space before, a no-break space inside, a space and an ideographic space after.
        val title = "\u202F Fix\u00A0the door \u3000"

        // Act
        val answer = make(shop, title, administrator)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf<String?>("Fix\u00A0the door"), ticketsKept().map { it[1] })
    }

    @Test
    fun `keeps a title without the spaces around it`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()

        // Act
        val answer = make(shop, "  Fix the door ", administrator)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf<String?>("Fix the door"), ticketsKept().map { it[1] })
    }

    @Test
    fun `refuses with 400 a body that gives no title as text, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        val bodies = listOf("""{"project":"$shop","description":""}""", """{"project":"$shop","title":7,"description":""}""", "not json")

        // Act
        val statuses = bodies.map { postedText("/api/tickets", it, administrator).status }

        // Assert
        assertEquals(listOf(400, 400, 400), statuses)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `refuses with 400 a body that gives no project as the id of one, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        // No project, a number, and the project's id with a NUL and with a line break in it, written as JSON escapes them.
        val bodies =
            listOf(
                """{"title":"Fix the door","description":""}""",
                """{"project":7,"title":"Fix the door","description":""}""",
                """{"project":"$shop\u0000","title":"Fix the door","description":""}""",
                """{"project":"$shop\n","title":"Fix the door","description":""}""",
            )

        // Act
        val answers = bodies.map { reasonOf(postedText("/api/tickets", it, administrator)) }

        // Assert
        assertEquals(List(4) { 400 to NO_NEW_TICKET_SAID }, answers)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `refuses with 400 a body that gives no description as text, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        // No description, a number, and nothing.
        val bodies =
            listOf(
                """{"project":"$shop","title":"Fix the door"}""",
                """{"project":"$shop","title":"Fix the door","description":7}""",
                """{"project":"$shop","title":"Fix the door","description":null}""",
            )

        // Act
        val answers = bodies.map { reasonOf(postedText("/api/tickets", it, administrator)) }

        // Assert
        assertEquals(List(3) { 400 to NO_NEW_TICKET_SAID }, answers)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `makes a ticket whose description is exactly 10,000 characters`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        val description = "d".repeat(10_000)

        // Act
        val answer = make(shop, "Fix the door", administrator, description)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf<String?>("d".repeat(10_000)), ticketsKept().map { it[2] })
    }

    @Test
    fun `refuses with 400 a ticket whose description is 10,001 characters, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        val description = "d".repeat(10_001)

        // Act
        val answer = make(shop, "Fix the door", administrator, description)

        // Assert
        assertEquals(400, answer.status)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `refuses with 400 a ticket whose description holds a control character other than a line break or a tab, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        // A NUL, a bell, an escape and a delete.
        val descriptions = listOf("Open\u0000it", "Open\u0007it", "Open\u001bit", "Open\u007fit")

        // Act
        val statuses = descriptions.map { make(shop, "Fix the door", administrator, it).status }

        // Assert
        assertEquals(listOf(400, 400, 400, 400), statuses)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `keeps a description as it was written where its line breaks have a carriage return before them, or it holds a joiner or a separator of lines`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        // Line breaks as Windows writes them; a family joined by the zero-width joiner; a separator of lines.
        val descriptions = listOf("Steps:\r\n1. Open the door\r\n", "For \uD83D\uDC69\u200D\uD83D\uDC67", "One\u2028Two")

        // Act
        val statuses = descriptions.map { make(shop, "Fix the door", administrator, it).status }

        // Assert
        assertEquals(listOf(200, 200, 200), statuses)
        assertEquals(listOf<String?>("Steps:\r\n1. Open the door\r\n", "For \uD83D\uDC69\u200D\uD83D\uDC67", "One\u2028Two"), ticketsKept().map { it[2] })
        assertEquals(
            listOf("Steps:\r\n1. Open the door\r\n", "For \uD83D\uDC69\u200D\uD83D\uDC67", "One\u2028Two"),
            listOf("T-1", "T-2", "T-3").map { openedTicket(it, administrator).required("description").stringValue() },
        )
    }

    @Test
    fun `refuses with 400 a ticket whose description holds a carriage return before no line feed, or half a surrogate pair, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        // The half of a pair is written as JSON escapes it, since no text that is sent can hold it otherwise.
        val bodies =
            listOf(
                asJson(mapOf("project" to shop, "title" to "Fix the door", "description" to "Open\rit")),
                """{"project":"$shop","title":"Fix the door","description":"Open\ud83dit"}""",
            )

        // Act
        val statuses = bodies.map { postedText("/api/tickets", it, administrator).status }

        // Assert
        assertEquals(listOf(400, 400), statuses)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `says, where it refuses a description, that a description holds no control character other than a line break or a tab`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()

        // Act
        val answer = make(shop, "Fix the door", administrator, "Open\u0007it")

        // Assert
        val (status, reason) = reasonOf(answer)
        assertEquals(400, status)
        assertEquals(true, "a control character other than a line break or a tab" in reason.orEmpty(), reason)
        assertEquals(false, "would not see other than" in reason.orEmpty(), reason)
    }

    @Test
    fun `makes a ticket whose title is exactly 200 characters that each take two units of a text`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        // A grinning face, U+1F600: 200 of them are 400 units of a text, and 200 characters as the storage counts.
        val title = "\uD83D\uDE00".repeat(200)

        // Act
        val answer = make(shop, title, administrator)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf<String?>("\uD83D\uDE00".repeat(200)), ticketsKept().map { it[1] })
    }

    @Test
    fun `refuses with 400 a ticket whose title is 201 characters that each take two units of a text, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        val title = "\uD83D\uDE00".repeat(201)

        // Act
        val answer = make(shop, title, administrator)

        // Assert
        assertEquals(400, answer.status)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `makes a ticket whose description is exactly 10,000 characters that each take two units of a text`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        val description = "\uD83D\uDE00".repeat(10_000)

        // Act
        val answer = make(shop, "Fix the door", administrator, description)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf<String?>("\uD83D\uDE00".repeat(10_000)), ticketsKept().map { it[2] })
    }

    @Test
    fun `refuses with 400 a ticket whose description is 10,001 characters that each take two units of a text, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        val description = "\uD83D\uDE00".repeat(10_001)

        // Act
        val answer = make(shop, "Fix the door", administrator, description)

        // Assert
        assertEquals(400, answer.status)
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `makes a ticket from a request of exactly 64 KiB`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        val body = asJsonOf(LARGEST_TICKET_BODY, mapOf("project" to shop, "title" to "Fix the door", "description" to "As large as may be"))

        // Act
        val answer = postedText("/api/tickets", body, administrator)

        // Assert
        assertEquals(65_536, body.toByteArray().size)
        assertEquals(200 to json("""{"key":"T-1"}"""), answer.status to json(answer.contentAsString))
        assertEquals(listOf(listOf("1", "Fix the door", "As large as may be", "open", null, "1")), ticketsKept())
    }

    @Test
    fun `refuses with 413 a request to make a ticket that is one byte larger than 64 KiB, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        forgetWhatWasUsed()
        val body = asJsonOf(LARGEST_TICKET_BODY + 1, mapOf("project" to shop, "title" to "Fix the door", "description" to "One byte too large"))

        // Act
        val answer = postedText("/api/tickets", body, administrator)

        // Assert
        assertEquals(65_537, body.toByteArray().size)
        assertEquals(413 to TICKET_BODY_TOO_LONG_SAID, reasonOf(answer))
        assertEquals(listOf(0L, 0L, 0L), listOf("tickets", "ticket_counter", "use_record").map(::rowsIn))
    }

    @Test
    fun `makes the 5,000th ticket of a project`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        ticketsIn(database, shop, 1..4_999)

        // Act
        val answer = make(shop, "The 5,000th", administrator)

        // Assert
        assertEquals(200 to json("""{"key":"T-5000"}"""), answer.status to json(answer.contentAsString))
        assertEquals(5_000L, rowsIn("tickets"))
    }

    @Test
    fun `refuses with 409 a new ticket in a project that holds 5,000, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        ticketsIn(database, shop, 1..5_000)
        forgetWhatWasUsed()

        // Act
        val answer = make(shop, "The 5,001st", administrator)

        // Assert
        assertEquals(409 to TOO_MANY_TICKETS_SAID, reasonOf(answer))
        assertEquals(listOf(5_000L, 0L), listOf("tickets", "use_record").map(::rowsIn))
        assertEquals(listOf(5_000L), lastNumber())
    }

    @Test
    fun `makes a ticket in a project while another project holds 5,000`() {
        // Arrange
        val shop = project("Shop")
        val billing = project("Billing")
        val administrator = administrator()
        ticketsIn(database, shop, 1..5_000)

        // Act
        val answer = make(billing, "Send the bill", administrator)

        // Assert
        assertEquals(200 to json("""{"key":"T-5001"}"""), answer.status to json(answer.contentAsString))
        assertEquals(5_001L, rowsIn("tickets"))
    }

    @Test
    fun `refuses with 404 a ticket made by a person the project does not name, as for a project that does not exist, making nothing`() {
        // Arrange
        val shop = project("Shop", people = listOf(BOB))
        project("Mine", people = listOf(ADA))
        val ada = signedInAs(ADA)
        ticketsIn(database, shop, 1..1)
        forgetWhatWasUsed()

        // Act
        val answers = listOf(shop, "p_none").map { make(it, "Not mine to make", ada) }

        // Assert
        assertEquals(List(2) { 404 to NO_PROJECT_HELD }, answers.map(::reasonOf))
        assertEquals(json(answers[1].contentAsString), json(answers[0].contentAsString))
        assertEquals(listOf(listOf("1", "Ticket 1", "", "open", null, "1")), ticketsKept())
        assertEquals(listOf(listOf(1L), 0L), listOf(lastNumber(), rowsIn("use_record")))
    }

    @Test
    fun `refuses with 404 a ticket an administrator makes in a project that does not exist, making nothing`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        ticketsIn(database, shop, 1..1)
        forgetWhatWasUsed()

        // Act
        val answer = make("p_none", "Nowhere to go", administrator)

        // Assert
        assertEquals(404 to NO_PROJECT_HELD, reasonOf(answer))
        assertEquals(listOf(1L, 0L), listOf("tickets", "use_record").map(::rowsIn))
        assertEquals(listOf(1L), lastNumber())
    }
}
